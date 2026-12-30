// supabase/functions/_shared/erp10VentasPapel.ts
//
// VEN2 (30/12) · LAS VENTAS DE UN CLIENTE QUE LLEGAN EN PAPEL (Drive) VAN A SUS LIBROS. La lectura las aparta («la ha emitido el propio cliente») y no
// había camino. Aquí: la venta ya leída y dada por buena (conta_venta_papel, estado «lista») se escribe en ERP10 y vuelve sola a Sumied con la traída de
// libros (TLA1), así que los dos quedan iguales y con el mismo número. No pasa por la facturación de Sumied: no es una factura que emita Sumied.
//
// REGLA DE ORO (Julio, 22/12): antes de cada alta se leen TODAS las emitidas del año de esa empresa en ERP10, y se para si ya está, también con otro número.
// ERP10 no deja borrar por la conexión: ante la duda, parada con su motivo, y la mira una persona.
// Lo que el papel no dice (TipoFactura, clave, grupo, actividad) se copia de la última factura de ese cliente en ERP10.
//
// Puro salvo `mandarVenta`, que recibe el cliente de ERP10. Importes en céntimos. Lo prueba tests/unit/modules/conta/erp10/ventasPapel.test.ts.

import { cuerpoEmitida, numeroCorto, porQueNoVa, type EmitidaEstimacion } from './erp10Estimacion.ts'
import { diferencias, siguienteNumero, subirPdf } from './erp10LibroApi.ts'
import { clavesRepetidas, rutaDelEjercicio, TEXTO_REPETIDAS } from './erp10EstimacionTraer.ts'
import type { ClienteErp10 } from './erp10Cliente.ts'

type Fila = Record<string, unknown>

/** La factura tal como la guarda la lectura (goods_receipt_ai_session.validation → factura → factura), en euros. */
export type VentaLeida = {
  numero?: string | null; fecha?: string | null; base?: number | string | null; cuota?: number | string | null; total?: number | string | null
  tipos?: { tipo: number; base: number; cuota: number; recargo?: number | null }[] | null
  retencion?: { tipo: number; importe: number } | null
  destinatario?: { nif?: string | null; nombre?: string | null } | null
  /** Solo si no son euros. */ moneda?: string | null
  /** Lo que es de verdad (NOC1). Sin decir: una factura. */ queEs?: string | null
}

/** Nada anterior se toca (Julio, 23/12). */
export const DESDE = '2026-10-01'
/** Lo que el total del papel puede separarse de base más I.V.A. menos retención (un redondeo): va el que cuadra. */
export const TOLERANCIA = 2
/** Días entre dos facturas iguales de un mismo cliente para sospechar que son la misma. */
export const DIAS_PARECIDA = 45
/** Y los que tienen que pasar para que dos iguales y seguidas sean la cuota de dos meses. */
export const DIAS_CUOTA = 25

const cent = (v: unknown): number => Math.round(Number(v ?? 0) * 100)
const letras = (v: unknown): string => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const dia = (aaaammdd: unknown): number => {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(String(aaaammdd ?? '').replace(/-/g, ''))
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86_400_000 : NaN
}
/** El número a trozos y sin ceros de más: «000-0099» y «0099» son el mismo; «X-0012» y «X-12», también. */
const trozos = (v: unknown): string => String(v ?? '').toUpperCase().split(/[^A-Z0-9]+/).map((t) => t.replace(/(^|[A-Z])0+(?=\d)/g, '$1')).filter((t) => t && t !== '0').join('/')
const partes = (v: unknown) => { const m = /^(.*?)(\d*)$/.exec(trozos(v))!; return { serie: m[1], n: m[2] ? Number(m[2]) : null } }
const mismoNumero = (a: unknown, b: unknown): boolean => !!trozos(a) && !!trozos(b) && (trozos(a) === trozos(b) || letras(a) === letras(b))
/** Dos números de la misma serie que avanzan como sus fechas (la 98 de noviembre y la 99 de diciembre): la cuota de cada mes, no la misma dos veces. */
const vaDespues = (v: VentaLeida, f: Fila): boolean => {
  const x = partes(v.numero), y = partes(f.NumeroFactura), dias = dia(v.fecha) - dia(f.Fecha)
  return x.serie === y.serie && x.n !== null && y.n !== null && x.n !== y.n && Math.abs(dias) >= DIAS_CUOTA && Math.sign(x.n - y.n) === Math.sign(dias)
}

const elNif = (v: unknown): string => letras(v).replace(/^ES(?=[A-Z0-9]{9}$)/, '')
const nifDe = (v: VentaLeida, f: Fila) => { const a = elNif(v.destinatario?.nif), b = elNif(f.CifCliente); return a && b ? a === b : null }
const nombreDe = (v: VentaLeida, f: Fila): boolean => {
  const a = letras(v.destinatario?.nombre), b = letras(f.NombreCliente)
  return a.length >= 5 && b.length >= 5 && (a.startsWith(b.slice(0, 20)) || b.startsWith(a.slice(0, 20)))
}
/** El mismo cliente, para copiar de él: manda el N.I.F. si los dos lo llevan. */
export const mismoCliente = (v: VentaLeida, f: Fila): boolean => nifDe(v, f) ?? nombreDe(v, f)
/** Puede ser el mismo, para sospechar: basta el N.I.F. o el nombre (un N.I.F. mal tecleado no esconde una repetida). */
const quizaElMismo = (v: VentaLeida, f: Fila): boolean => nifDe(v, f) === true || nombreDe(v, f)

/**
 * ¿Está ya en ERP10? El motivo por el que no se escribe, o null. `suya`: es la misma sin duda (número, total, cliente y día).
 * `otras`: los números de los demás papeles de venta de esa empresa. Una fila de ERP10 con el número de otro papel es esa otra factura, aunque valga lo mismo.
 * No si además es el mismo día y el mismo cliente: puede ser el mismo papel dos veces, uno con el número mal leído. 
 * `sonDos`: una persona ha visto que, con ese cliente y ese total, es otra. Aun así, con el mismo número (también corto) se para.
 */
export function yaEsta(v: VentaLeida, total: number, filas: readonly Fila[], otras: readonly string[] = [], sonDos = false): { motivo: string; suya: boolean; numero: number; fila: Fila } | null {
  const igual = (f: Fila) => Math.abs(cent(f.Total) - total) <= TOLERANCIA
  const con = (f: Fila, suya: boolean, motivo: (n: number) => string) => { const n = Number(f.Numero) || 0; return { motivo: motivo(n), suya, numero: n, fila: f } }
  const mismas = filas.filter((f) => mismoNumero(v.numero, f.NumeroFactura))
  if (mismas.length > 1) return con(mismas[0], false, () => 'En ERP10 hay más de una con ese número de factura.')
  if (mismas.length) {
    return igual(mismas[0]) && quizaElMismo(v, mismas[0]) ? (dia(mismas[0].Fecha) === dia(v.fecha) ? con(mismas[0], true, (n) => `Ya está en ERP10, con el n.º ${n}.`)
        : con(mismas[0], false, (n) => `Parece la n.º ${n} de ERP10, pero allí tiene otra fecha.`))
      : con(mismas[0], false, (n) => `En ERP10 hay otra con el mismo número de factura (la n.º ${n}) y no coincide el total o el cliente.`)
  }
  for (const f of filas) {
    if (!igual(f)) continue
    if (numeroCorto(v.numero, f.NumeroFactura)) return con(f, false, (n) => `Puede ser la n.º ${n} de ERP10: mismo total y el número escrito más corto.`)
    if (sonDos) continue
    const dias = Math.abs(dia(f.Fecha) - dia(v.fecha))
    if (otras.some((o) => mismoNumero(o, f.NumeroFactura)) && (dias !== 0 || !quizaElMismo(v, f))) continue
    if (dias === 0) return con(f, false, (n) => `Puede ser la n.º ${n} de ERP10: mismo total y mismo día, con otro número.`)
    if (!(dias > DIAS_PARECIDA) && quizaElMismo(v, f) && !vaDespues(v, f)) return con(f, false, (n) => `Puede ser la n.º ${n} de ERP10: mismo cliente y total, con otro número y en fechas cercanas.`)
  }
  return null
}

const masReciente = (filas: readonly Fila[]): Fila[] => [...filas].sort((a, b) => Number(b.Fecha) - Number(a.Fecha) || Number(b.Numero) - Number(a.Numero))
const sinIva = (f: Fila): boolean => cent(f.Cuota1) + cent(f.Cuota2) + cent(f.Cuota3) + cent(f.Cuota4) === 0

const elGrupoDeSiempre = (orden: readonly Fila[]): Fila => {
  const veces = (f: Fila) => orden.filter((x) => String(x.GrupoIngresos ?? '').trim() === String(f.GrupoIngresos ?? '').trim()).length
  return orden.reduce((a, b) => (veces(b) > veces(a) ? b : a))
}

/** La venta como la quiere ERP10, copiando de sus facturas anteriores lo que el papel no dice; o por qué no puede ir. */
export function prepararVenta(v: VentaLeida, filas: readonly Fila[], o: { empresa: number; hoy: string }): { cuerpo: Fila; total: number; actividad: number } | { porque: string } {
  if (v.queEs && v.queEs !== 'factura') return { porque: `No es una factura (${v.queEs.replace(/_/g, ' ')}).` }
  const fecha = String(v.fecha ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { porque: 'El papel no dice la fecha.' }
  if (fecha < DESDE) return { porque: 'Es anterior al 01/10/2026: no se toca.' }
  if (fecha > o.hoy) return { porque: 'Tiene fecha de un día que no ha llegado.' }
  if (v.moneda && v.moneda !== 'EUR') return { porque: `Está en otra moneda (${v.moneda}): la mete una persona.` }
  const numero = String(v.numero ?? '').trim()
  if (!numero) return { porque: 'El papel no dice el número.' }
  const nombre = String(v.destinatario?.nombre ?? '').trim(), nif = elNif(v.destinatario?.nif)
  if (!nombre) return { porque: 'El papel no dice el cliente.' }

  const ivas = (v.tipos ?? []).map((t) => ({ pct: Number(t.tipo), base: cent(t.base), cuota: cent(t.cuota) }))
  if (!ivas.length) return { porque: 'El papel no dice la base y el I.V.A.' }
  if ((v.tipos ?? []).some((t) => cent(t.recargo) !== 0)) return { porque: 'Lleva recargo de equivalencia: la mete una persona.' }
  if (ivas.some((t) => Math.abs(Math.round(t.base * t.pct / 100) - t.cuota) > TOLERANCIA)) return { porque: 'La cuota de I.V.A. no es la de su base.' }
  const base = ivas.reduce((s, t) => s + t.base, 0), cuota = ivas.reduce((s, t) => s + t.cuota, 0)
  if (base !== cent(v.base) || cuota !== cent(v.cuota)) return { porque: 'La base o el I.V.A. del papel no son la suma de sus tipos.' }
  const ret = v.retencion && cent(v.retencion.importe) !== 0 ? { base, pct: Number(v.retencion.tipo), cuota: cent(v.retencion.importe) } : null
  if (ret && Math.abs(Math.round(base * ret.pct / 100) - ret.cuota) > TOLERANCIA) return { porque: 'La retención no es la de su base.' }
  const total = base + cuota - (ret?.cuota ?? 0)
  if (Math.abs(total - cent(v.total)) > TOLERANCIA) return { porque: 'El total del papel no es base más I.V.A. menos la retención.' }
  if (cuota !== 0 && !nif) return { porque: 'El papel no dice el N.I.F. del cliente.' }

  const orden = masReciente(filas)
  if (!orden.length) return { porque: 'No tiene ninguna venta en ERP10 este año de la que copiar la actividad y el grupo.' }
  const suyas = orden.filter((f) => mismoCliente(v, f) && sinIva(f) === (cuota === 0))
  const parecidas = orden.filter((f) => sinIva(f) === (cuota === 0))
  // Sin I.V.A. puede ser exenta, de fuera de España o no sujeta: si no la ha tenido antes, y sus demás ventas sin I.V.A. no van todas igual, no se adivina.
  if (!suyas.length && cuota === 0 && new Set(parecidas.map((f) => `${f.TipoFactura}|${f.Clave340}`)).size !== 1) return { porque: 'No lleva I.V.A. y no hay otra de ese cliente en ERP10 de la que copiar por qué.' }
  const modelo = suyas[0] ?? parecidas[0] ?? orden[0]
  const actividad = Number(modelo.Actividad)
  if (!suyas.length && new Set(orden.map((f) => Number(f.Actividad))).size > 1) return { porque: 'Tiene varias actividades en ERP10 y ese cliente es nuevo: no se sabe cuál es.' }
  // Un cliente nuevo va al grupo de ingresos que más usa, no al de la última.
  const g = suyas.length ? modelo : elGrupoDeSiempre(orden)
  const e: EmitidaEstimacion = {
    fecha, actividad, numero, cliente: { nombre: nombre.toUpperCase(), nif }, grupo: String(g.GrupoIngresos ?? '').trim(), concepto: String(g.ConceptoIngreso ?? '').trim(), ivas, retencion: ret, total,
  }
  const no = porQueNoVa(e)
  if (no) return { porque: no }
  const cuerpo = cuerpoEmitida(e, { empresa: o.empresa })
  // Con I.V.A., como cualquiera (1 y 1, lo que pone cuerpoEmitida). Sin él, lo que lleven las suyas.
  if (typeof suyas[0]?.IncluirEn347 === 'boolean') cuerpo.IncluirEn347 = suyas[0].IncluirEn347
  if (cuota === 0) for (const k of ['TipoFactura', 'Clave340'] as const) cuerpo[k] = Number(modelo[k] ?? 0)
  if (ret) {
    // Medido en ERP10 (RET3): profesionales al 15 o al 7, tipo 1; módulos al 1, tipo 5.
    const antes = orden.find((f) => Number(f.PorcentajeRetencion) === ret.pct && cent(f.CuotaRetencion) !== 0)
    const tipo = ret.pct === 1 ? 5 : ret.pct === 15 || ret.pct === 7 ? 1 : Number(antes?.TipoRetencion ?? 0)
    if (!tipo) return { porque: `No se sabe qué tipo de retención es la del ${ret.pct} % en ERP10.` }
    cuerpo.TipoRetencion = tipo
  }
  return { cuerpo, total, actividad }
}

/** Todas las emitidas del año, de todas las actividades. Con filtro y, si ERP10 lo rechaza (400, a ratos), enteras. Una lectura a medias, o con filas repetidas, falla. */
export async function emitidasDelAnio(erp10: Pick<ClienteErp10, 'todas'>, ejercicio: number): Promise<Fila[]> {
  const ruta = '/api/facturasestimaciones/emitidas'
  const suyas = (l: Fila[]) => {
    const r = l.filter((f) => Number(f.Ejercicio) === ejercicio)
    if (clavesRepetidas(r)) throw new Error(TEXTO_REPETIDAS)
    return r
  }
  let filas: Fila[]
  try { filas = await erp10.todas<Fila>(rutaDelEjercicio(ruta, ejercicio, true), undefined, true) } catch (e) {
    if ((e as { status?: number }).status !== 400) throw e
    filas = await erp10.todas<Fila>(rutaDelEjercicio(ruta, 0, false), undefined, true)
  }
  return suyas(filas)
}

export type ResultadoVenta = {
  /** entrada: en ERP10 y releída igual · ya_estaba: no se ha escrito nada · parada: la mira una persona · fallo: se vuelve a probar */
  estado: 'entrada' | 'ya_estaba' | 'parada' | 'fallo'
  numero?: number; actividad?: number; motivo?: string; sinPdf?: boolean
}

/** Lo que ERP10 guarda y no es lo mandado, contando el N.I.F. y el tipo de retención. */
function loDistinto(cuerpo: Fila, guardada: Fila): string[] {
  const d = diferencias(cuerpo, guardada)
  if (elNif(guardada.CifCliente) !== elNif(cuerpo.CifCliente)) d.push('CifCliente')
  if (cuerpo.TipoRetencion != null && Number(guardada.TipoRetencion) !== Number(cuerpo.TipoRetencion)) d.push('TipoRetencion')
  return d
}
const distinta = (d: string[]) => (d.length ? `ERP10 la guarda distinta: ${d.join(', ')}.` : undefined)

/**
 * Manda UNA venta: lee todo el año en ERP10, se para si está, escribe con el Numero siguiente, relee y sube su PDF.
 * Si el alta falla sin saber si ha entrado, queda «fallo»: la vuelta siguiente la encuentra por su número, la compara y no la repite.
 */
export async function mandarVenta(
  erp10: Pick<ClienteErp10, 'todas' | 'altaEmitidaEstimacion' | 'subirPdfEmitidaEstimacion' | 'pdfEmitidaEstimacion'>, v: VentaLeida,
  o: { empresa: number; hoy: string; pdf: () => Promise<Uint8Array | null>; /** Un intento anterior pudo escribirla. */ reintento: boolean; otras?: readonly string[]; /** Una persona ha visto que es otra. */ sonDos?: boolean; /** Se llama justo antes de escribir; si falla, no se escribe. */ antes: () => Promise<void>; pausaMs?: number },
): Promise<ResultadoVenta> {
  const ejercicio = Number(String(v.fecha ?? '').slice(0, 4))
  const mal = (e: unknown) => (e instanceof Error ? e.message : String(e))
  const conPdf = async (numero: number, actividad: number, motivo?: string): Promise<ResultadoVenta> => {
    const bytes = await o.pdf().catch(() => null)
    const s = bytes ? await subirPdf(erp10, { ejercicio, empresa: o.empresa, actividad, numero, nombre: String(v.numero), bytes }, o.pausaMs).catch((e) => ({ pdf: 'fallo' as const, motivo: mal(e) }))
      : { pdf: 'fallo' as const, motivo: 'No se ha podido leer su PDF en Sumied.' }
    return { estado: motivo ? 'parada' : 'entrada', numero, actividad, sinPdf: s.pdf !== 'subido', ...(motivo || s.motivo ? { motivo: [motivo, s.motivo].filter(Boolean).join(' · ') } : {}) }
  }
  let filas: Fila[]
  try { filas = await emitidasDelAnio(erp10, ejercicio) } catch (e) { return { estado: 'fallo', motivo: mal(e) } }
  // Con lo que ya está en ERP10 aparte: en un reintento, ella misma no puede ser su modelo.
  const p = prepararVenta(v, filas.filter((f) => !mismoNumero(v.numero, f.NumeroFactura)), o)
  if ('porque' in p) return { estado: 'parada', motivo: p.porque }
  const ya = yaEsta(v, p.total, filas, o.otras, o.sonDos)
  if (ya) {
    const actividad = Number(ya.fila.Actividad)
    // La pudo escribir un intento anterior: su número va siempre, para que una mal guardada pare a las demás de la empresa.
    const deAntes = o.reintento && mismoNumero(v.numero, ya.fila.NumeroFactura)
    if (!ya.suya) return { estado: 'parada', motivo: ya.motivo, ...(deAntes ? { numero: ya.numero, actividad } : {}) }
    if (!deAntes) return { estado: 'ya_estaba', numero: ya.numero, actividad, motivo: ya.motivo }
    const mala = distinta(loDistinto(p.cuerpo, ya.fila))
    if (mala) return { estado: 'parada', numero: ya.numero, actividad, motivo: mala }
    try {
      const g = await erp10.pdfEmitidaEstimacion(ejercicio, actividad, ya.numero)
      if (g.status === 200 && g.bytes > 0) return { estado: 'entrada', numero: ya.numero, actividad }
    } catch (e) { return { estado: 'fallo', motivo: mal(e) } }
    return await conPdf(ya.numero, actividad)
  }
  const numero = siguienteNumero(filas.filter((f) => Number(f.Actividad) === p.actividad))
  const cuerpo: Fila = { ...p.cuerpo, Numero: numero }
  try { await o.antes(); await erp10.altaEmitidaEstimacion(cuerpo) } catch (e) { return { estado: 'fallo', motivo: mal(e) } }
  let vuelta: Fila[]
  try { vuelta = await emitidasDelAnio(erp10, ejercicio) } catch (e) { return { estado: 'fallo', motivo: mal(e) } }
  const suya = vuelta.filter((f) => mismoNumero(v.numero, f.NumeroFactura))
  if (!suya.length) return { estado: 'fallo', motivo: 'ERP10 ha contestado al alta y todavía no la enseña.' }
  const d = suya.length > 1 ? ['sale más de una vez'] : loDistinto(cuerpo, suya[0])
  // Con otro Numero u otra actividad, su PDF iría a la factura de otro: no se sube.
  const n = Number(suya[0].Numero), a = Number(suya[0].Actividad)
  if (n !== numero || a !== p.actividad) return { estado: 'parada', numero: n, actividad: a, motivo: distinta([...d, 'Numero']) }
  return await conPdf(numero, p.actividad, distinta(d))
}
