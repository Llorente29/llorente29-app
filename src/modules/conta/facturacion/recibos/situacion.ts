// src/modules/conta/facturacion/recibos/situacion.ts
//
// E9c · El informe «Situación de cobros» (maqueta e9_pdf_v2 aprobada por Julio el 11/12), por dentro. Puro: no lee nada.
// Lo dibuja situacionPdf.ts. Las cifras salen de lo MISMO que la pantalla «Recibos y cobros»: las cuotas de
// conta_impagados pasadas por el motor de impagados (clasificar, _shared/cobros/impagados.ts, con lo de K14/K14f ya en la
// base: un cobro que paga una factura previa no da recibos por pagados por suposición). Lo cargado por mes, de
// conta_gc_cobro de la empresa. Nada de consultas paralelas.
//
// Reglas de Julio que guarda:
//   · O está pagado o no está pagado. Sin «posible pago» ni «por confirmar»: lo cubierto por un cobro sin cuota asignada
//     (por revisar) cuenta como debe; pagado es solo lo que el motor da por pagado con certeza.
//   · Solo recibos desde noviembre de 2026 (IMPAGADOS_DESDE).
//   · «Qué hacer, en este orden»: cuatro grupos EXCLUYENTES que suman exactamente «Te deben» (si no, no hay informe:
//     comprobar() lo dice y el PDF no sale).
//   · Los nombres, sin las notas internas entre paréntesis ni «SOLO LABORAL».
//   · Opción A de Julio (11/12, 08:42): las cuotas devueltas de pagadores SIN FICHA son deuda real y cuentan en «Te deben»,
//     en el impago, en la antigüedad, en los grupos (por pagador, con sus mismas reglas) y en el anexo, como «Sin ficha
//     (hay que asignarlas)». Salen de la misma lectura que la pantalla (conta_recibos_cobros.sin_ficha).

import { IMPAGADOS_DESDE, claseImpagado, euros, type CuotaClasificada } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { cuentaParaTeDeben, debeDe, teDebenHoy } from './teDeben'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «2026-11» → «noviembre». */
export const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1] ?? mes
/** «noviembre», «noviembre y diciembre», «octubre, noviembre y diciembre». */
export function mesesEnPalabras(meses: readonly string[]): string {
  const n = [...new Set(meses)].sort().map(nombreMes)
  return n.length <= 1 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`
}
const mesAnterior = (mes: string) => {
  const [a, m] = mes.split('-').map(Number)
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`
}
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`

/** El nombre para el informe: sin notas entre paréntesis ni «SOLO LABORAL», en mayúsculas y sin espacios de más. */
export function nombreLimpio(nombre: string): string {
  const s = nombre.replace(/\([^)]*\)?/g, ' ').replace(/\bSOLO\s+LABORAL\b/gi, ' ').replace(/\s+/g, ' ').trim().replace(/[\s,;-]+$/, '')
  return (s || nombre.trim()).toLocaleUpperCase('es')
}

/** Por qué se devolvió, corto (como en la maqueta). */
export function motivoInforme(c: Pick<CuotaClasificada, 'estadoGc' | 'motivo' | 'clase'>): string {
  if (c.clase === 'sin_cargo') return 'No se llegó a cargar'
  if (c.estadoGc === 'charged_back' || c.estadoGc === 'chargeback_settled') return 'Lo reclamó a su banco'
  const m = (c.motivo ?? '').trim()
  if (!m) return 'Devuelto'
  return m.split(/ \(|: /)[0].replace(/^El cliente lo reclamó/, 'Lo reclamó')
}

/** Lo cargado por GoCardless en cada mes (AAAA-MM → céntimos), de las filas de conta_gc_cobro (fecha del cargo). */
export function cargadoPorMes(filas: readonly { fecha: string; importe: number | string; estado: string }[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const f of filas) {
    // Una anulada (cancelada antes de cobrarse) no se llegó a cargar: no es cargo (A19c).
    if (f.estado === 'cancelled' || f.estado === 'customer_approval_denied') continue
    const mes = String(f.fecha).slice(0, 7)
    out[mes] = (out[mes] ?? 0) + Math.round(Number(f.importe) * 100)
  }
  return out
}

export type Grupo = 'repiten' | 'reclaman' | 'mas30' | 'nuevos'
export const ORDEN_GRUPOS: readonly Grupo[] = ['repiten', 'reclaman', 'mas30', 'nuevos']

/** Una cuota devuelta de un pagador de GoCardless sin ficha (conta_recibos_cobros.sin_ficha[].cuotas[]). */
export interface CuotaSinFicha { id: string; pagadorId: string; pagador: string | null; /** El mes del recibo en que la pinta la pantalla (AAAA-MM). */ mes: string; fecha: string; cent: number; estadoGc: string; motivo: string | null }
/** El nombre de la fila de un pagador sin ficha. */
export const SIN_FICHA = 'SIN FICHA (HAY QUE ASIGNARLAS)'

export interface ClienteDebe {
  partyId: string
  nombre: string
  /** Pagador de GoCardless sin ficha: hay que asignarlo a su cliente. */
  sinFicha: boolean
  /** Su nombre en GoCardless, si es un pagador sin ficha y lo tiene (se pinta debajo de «Sin ficha»). */
  pagador: string | null
  /** Lo que debe por mes del cargo (AAAA-MM → céntimos). */
  porMes: Record<string, number>
  debeCent: number
  motivos: string[]
  /** Devolvió en 2 meses o más (y no lo reclamó a su banco). */
  repite: boolean
  /** Alguna de lo que debe la reclamó a su banco (charged_back). */
  reclamo: boolean
  /** Alguna de lo que debe tiene más de 30 días desde el cargo. */
  mas30: boolean
  grupo: Grupo
}

export interface ImpagoMes { mes: string; devueltoCent: number; cargadoCent: number; abierto: boolean }
export interface Tramo { clave: '>60' | '31-60' | '0-30'; texto: string; meses: string[]; cent: number }
export interface GrupoAccion { grupo: Grupo; titulo: string; que: string; clientes: number; cent: number }

export interface Situacion {
  hoy: string
  empresa: string
  desde: string
  teDeben: { cent: number; clientes: number }
  impago: ImpagoMes[]
  /** Lo pagado después de devolverse sobre lo devuelto, del mes cerrado más reciente. */
  recuperado: { mes: string; pagadoCent: number; devueltoCent: number }
  antiguedad: Tramo[]
  concentracion: { clientes: number; cent: number }
  grupos: GrupoAccion[]
  /** Todos los que deben, de más a menos. */
  deben: ClienteDebe[]
  /** Los meses que salen en el anexo (con algo que se debe), en orden. */
  mesesAnexo: string[]
  pagados: { partyId: string; nombre: string; cent: number }[]
  pagadoCent: number
  /** «Banco cruzado hasta el 08/12; GoCardless leído el 11/12.» (lo que haya). */
  lectura: string | null
  /** Las cuotas devueltas de pagadores sin ficha que se deben (ya dentro de «Te deben»), o null si no hay. */
  sinFicha: { cuotas: number; cent: number } | null
}

export interface EntradaSituacion {
  hoy: string
  empresa: string
  cuotas: readonly CuotaClasificada[]
  cargado: Readonly<Record<string, number>>
  /** El día hasta el que llega el banco (el más corto de sus bancos) y el día de la lectura de GoCardless. */
  bancoHasta?: string | null
  gocardlessLeido?: string | null
  /** Las cuotas de los pagadores sin ficha (todas las leídas: aquí se queda con las devueltas desde noviembre). */
  sinFicha?: readonly CuotaSinFicha[]
}

const pct = (a: number, b: number) => (b > 0 ? a / b : 0)
/** «16,8 %». */
// eslint-disable-next-line no-restricted-syntax -- cálculo local: pct() siempre da un número (0 si no hay base), nunca null.
export const porcentaje = (a: number, b: number) => `${(Math.round(pct(a, b) * 1000) / 10).toFixed(1).replace('.', ',')} %`
export { euros }

// E9d · Lo que cuenta y lo que debe cada cuota, de teDeben.ts: la misma regla que la pantalla («un único dato»).
const cuenta = cuentaParaTeDeben

/** Las cuotas sin ficha devueltas, como cuotas del motor: el pagador hace de cliente y debe lo que se devolvió. */
export function cuotasSinFicha(xs: readonly CuotaSinFicha[], hoy: string): CuotaClasificada[] {
  const vistas = new Set<string>()
  const out: CuotaClasificada[] = []
  for (const x of xs) {
    const clase = claseImpagado(x.estadoGc)
    if (!clase || vistas.has(x.id) || x.mes < IMPAGADOS_DESDE.slice(0, 7)) continue
    vistas.add(x.id)
    const dias = Math.max(0, diasEntre(x.fecha, hoy))
    out.push({
      gcId: x.id, reciboId: null, partyId: `sin-ficha:${x.pagadorId}`, cliente: x.pagador ?? '', mes: x.mes, estadoGc: x.estadoGc, fecha: x.fecha,
      devueltoEl: null, cent: x.cent, motivo: x.motivo, pagadoPor: null, pagadoEl: null, correo: null, clase, desde: x.fecha, dias,
      tramo: dias <= 30 ? '0-30' : dias <= 60 ? '31-60' : dias <= 90 ? '61-90' : '>90', recargoCent: 0, situacion: 'impagado', debeCent: x.cent, cubiertoCent: 0,
      porque: 'Pagador sin ficha: hay que asignarlo a su cliente.',
    })
  }
  return out
}
const esSinFicha = (partyId: string) => partyId.startsWith('sin-ficha:')

export function calcularSituacion(e: EntradaSituacion): Situacion {
  const conFicha = e.cuotas.filter(cuenta)
  const sinFicha = cuotasSinFicha(e.sinFicha ?? [], e.hoy)
  const cs = [...conFicha, ...sinFicha]
  const mesHoy = e.hoy.slice(0, 7)
  const mesAntes = mesAnterior(mesHoy)

  // Los que deben, por cliente.
  const porCliente = new Map<string, CuotaClasificada[]>()
  for (const c of cs) if (debeDe(c) > 0) porCliente.set(c.partyId, [...(porCliente.get(c.partyId) ?? []), c])
  const deben: ClienteDebe[] = [...porCliente.entries()].map(([partyId, xs]) => {
    const porMes: Record<string, number> = {}
    for (const c of xs) porMes[c.mes] = (porMes[c.mes] ?? 0) + debeDe(c)
    const reclamo = xs.some((c) => c.estadoGc === 'charged_back' || c.estadoGc === 'chargeback_settled')
    const repite = !reclamo && Object.keys(porMes).length >= 2
    const mas30 = xs.some((c) => diasEntre(c.fecha, e.hoy) > 30)
    const grupo: Grupo = repite ? 'repiten' : reclamo ? 'reclaman' : mas30 ? 'mas30' : 'nuevos'
    const sf = esSinFicha(partyId)
    const nombre = sf ? SIN_FICHA : nombreLimpio(xs[0].cliente)
    const pagador = sf && xs[0].cliente.trim() ? nombreLimpio(xs[0].cliente) : null
    return { partyId, nombre, sinFicha: sf, pagador, porMes, debeCent: xs.reduce((s, c) => s + debeDe(c), 0),
      motivos: [...new Set(xs.map(motivoInforme))].sort((a, b) => a.localeCompare(b, 'es')), repite, reclamo, mas30, grupo }
  }).sort((a, b) => b.debeCent - a.debeCent || a.nombre.localeCompare(b.nombre, 'es'))
  const total = deben.reduce((s, c) => s + c.debeCent, 0)
  // E9d · «Te deben» es LA cifra de teDeben.ts (la misma que la pantalla en el mes de hoy): si el reparto por cliente no
  // da lo mismo, no hay informe.
  const unico = teDebenHoy(cs)
  if (unico.cent !== total || unico.clientes !== deben.length) {
    throw new Error(`El informe no cuadra: «Te deben» es ${euros(unico.cent)} de ${unico.clientes} y por clientes sale ${euros(total)} de ${deben.length}. No se hace el PDF.`)
  }

  // Impago de los dos últimos meses: lo devuelto de los cargos de ese mes (deba o ya lo haya pagado) / lo cargado ese mes.
  const devueltoDe = (mes: string) => cs.filter((c) => c.mes === mes).reduce((s, c) => s + c.cent, 0)
  const pagadoDe = (mes: string) => cs.filter((c) => c.mes === mes && c.situacion === 'pagado').reduce((s, c) => s + c.cent, 0)
  const impago = [mesAntes, mesHoy].filter((m) => m >= IMPAGADOS_DESDE.slice(0, 7))
    .map((mes) => ({ mes, devueltoCent: devueltoDe(mes), cargadoCent: e.cargado[mes] ?? 0, abierto: mes === mesHoy }))
  const mesCerrado = mesAntes >= IMPAGADOS_DESDE.slice(0, 7) ? mesAntes : mesHoy

  // Antigüedad, por días desde el cargo de cada cuota que se debe.
  const deuda = cs.filter((c) => debeDe(c) > 0)
  const tramo = (c: CuotaClasificada): Tramo['clave'] => { const d = diasEntre(c.fecha, e.hoy); return d > 60 ? '>60' : d > 30 ? '31-60' : '0-30' }
  const hay60 = deuda.some((c) => tramo(c) === '>60')
  const TEXTO: Record<Tramo['clave'], string> = { '>60': 'Más de 60 días', '31-60': hay60 ? 'De 31 a 60 días' : 'Más de 30 días', '0-30': 'Menos de 30 días' }
  const antiguedad: Tramo[] = (hay60 ? ['>60', '31-60', '0-30'] as const : ['31-60', '0-30'] as const).map((k) => {
    const xs = deuda.filter((c) => tramo(c) === k)
    return { clave: k, texto: TEXTO[k], meses: [...new Set(xs.map((c) => c.mes))].sort(), cent: xs.reduce((s, c) => s + debeDe(c), 0) }
  })

  const de = (g: Grupo) => deben.filter((c) => c.grupo === g)
  const mesesDe = (g: Grupo) => [...new Set(de(g).flatMap((c) => Object.keys(c.porMes)))]
  const viejos = mesesEnPalabras(mesesDe('mas30').filter((m) => m < mesHoy))
  const nuevos = mesesEnPalabras(mesesDe('nuevos'))
  const repiten = mesesEnPalabras(mesesDe('repiten'))
  const QUE: Record<Grupo, [string, string]> = {
    repiten: ['1 · Llamar hoy: repiten impago', `Han devuelto ${repiten || 'en dos meses o más'}. Llamada personal, no aviso automático. Si no paga, valorar cobrar por adelantado o la baja: es cliente de riesgo.`],
    reclaman: ['2 · No volver a cargarles por GoCardless', 'Rechazaron el cargo en su banco: no es falta de saldo, es desacuerdo. Antes de otro cargo, hablar con ellos; suele anunciar una queja o una baja.'],
    mas30: [`3 · Reclamar ${viejos ? `${viejos} ` : ''}(más de 30 días)`, 'Llevan más de un mes sin pagar. Segundo aviso con los datos de transferencia; si en 7 días no paga, llamada.'],
    nuevos: [`4 · Aviso a los nuevos${nuevos ? ` de ${nuevos}` : ''}`, 'Primera devolución. Lo normal es que paguen con un aviso amable; es lo que hará «Reclamar solo» cuando se encienda.'],
  }
  const grupos = ORDEN_GRUPOS.map((g) => ({ grupo: g, titulo: QUE[g][0], que: QUE[g][1], clientes: de(g).length, cent: de(g).reduce((s, c) => s + c.debeCent, 0) }))

  // Pagado después de devolverse, por cliente.
  const pag = new Map<string, { partyId: string; nombre: string; cent: number }>()
  for (const c of cs.filter((x) => x.situacion === 'pagado')) {
    const p = pag.get(c.partyId) ?? { partyId: c.partyId, nombre: nombreLimpio(c.cliente), cent: 0 }
    p.cent += c.cent
    pag.set(c.partyId, p)
  }
  const pagados = [...pag.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))

  const lectura = [e.bancoHasta ? `Banco cruzado hasta el ${ddmm(e.bancoHasta)}` : null, e.gocardlessLeido ? `GoCardless leído el ${ddmm(e.gocardlessLeido)}` : null].filter(Boolean).join('; ')
  const s: Situacion = {
    hoy: e.hoy, empresa: e.empresa, desde: IMPAGADOS_DESDE,
    teDeben: { cent: total, clientes: deben.length },
    impago,
    recuperado: { mes: mesCerrado, pagadoCent: pagadoDe(mesCerrado), devueltoCent: devueltoDe(mesCerrado) },
    antiguedad,
    concentracion: { clientes: Math.min(5, deben.length), cent: deben.slice(0, 5).reduce((t, c) => t + c.debeCent, 0) },
    grupos,
    deben,
    mesesAnexo: [...new Set(deuda.map((c) => c.mes))].sort(),
    pagados, pagadoCent: pagados.reduce((t, p) => t + p.cent, 0),
    lectura: lectura ? `${lectura}.` : null,
    sinFicha: sinFicha.length ? { cuotas: sinFicha.length, cent: sinFicha.reduce((t, c) => t + c.cent, 0) } : null,
  }
  const mal = comprobar(s)
  if (mal.length) throw new Error(`El informe no cuadra: ${mal.join('; ')}. No se hace el PDF.`)
  return s
}

/** Lo que tiene que cuadrar siempre. Vacío si todo cuadra. */
export function comprobar(s: Situacion): string[] {
  const mal: string[] = []
  const g = s.grupos.reduce((t, x) => t + x.cent, 0)
  const n = s.grupos.reduce((t, x) => t + x.clientes, 0)
  if (g !== s.teDeben.cent) mal.push(`los cuatro grupos suman ${euros(g)} y «Te deben» es ${euros(s.teDeben.cent)}`)
  if (n !== s.teDeben.clientes) mal.push(`los cuatro grupos tienen ${n} clientes y «Te deben» ${s.teDeben.clientes}`)
  const t = s.antiguedad.reduce((x, a) => x + a.cent, 0)
  if (t !== s.teDeben.cent) mal.push(`la antigüedad suma ${euros(t)} y «Te deben» es ${euros(s.teDeben.cent)}`)
  const m = s.deben.reduce((x, c) => x + Object.values(c.porMes).reduce((y, v) => y + v, 0), 0)
  if (m !== s.teDeben.cent) mal.push(`el anexo por meses suma ${euros(m)} y «Te deben» es ${euros(s.teDeben.cent)}`)
  return mal
}

/** «Incluye 2 cuotas sin ficha (161,00 €): asígnalas a su cliente en Recibos y cobros», o null si no hay. */
export function fraseSinFicha(s: Pick<Situacion, 'sinFicha'>): string | null {
  const x = s.sinFicha
  if (!x) return null
  return x.cuotas === 1
    ? `Incluye 1 cuota sin ficha (${euros(x.cent)}): asígnala a su cliente en Recibos y cobros.`
    : `Incluye ${x.cuotas} cuotas sin ficha (${euros(x.cent)}): asígnalas a su cliente en Recibos y cobros.`
}

/** Las etiquetas de un cliente (como en la maqueta): «Repite», «Reclamó a su banco» y «+30 días» (si no repite). */
export function etiquetas(c: ClienteDebe): ('Repite' | 'Reclamó a su banco' | '+30 días')[] {
  const out: ('Repite' | 'Reclamó a su banco' | '+30 días')[] = []
  if (c.repite) out.push('Repite')
  if (c.reclamo) out.push('Reclamó a su banco')
  if (c.mas30 && !c.repite) out.push('+30 días')
  return out
}

/** El nombre del fichero: «situacion-cobros_<empresa>_<AAAA-MM-DD>.pdf». */
export function nombreFichero(empresa: string, hoy: string): string {
  const e = empresa.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40)
  return `situacion-cobros_${e || 'empresa'}_${hoy}.pdf`
}
