// supabase/functions/_shared/erp10OtrosBienesApi.ts
//
// API3 (19/12) · Los OTROS INGRESOS, los OTROS GASTOS y los BIENES DE INVERSIÓN de un autónomo en estimación, de Sumied a ERP10 POR LA API.
// Pieza pura salvo mandarOtro y mandarBien, que llaman al cliente. Mismas reglas que las recibidas (SYN2b):
//   · antes de escribir se mira en ERP10 si ya está (es la clave de «no sale dos veces»: ERP10 no frena repetidos);
//   · el Numero (otros) o el Codigo (bienes) es el de Sumied, y si lo tiene otro documento no se escribe;
//   · se lee de vuelta y se compara; lo que no cuadra se dice;
//   · lo que entra en ERP10 no se borra ni se cambia por la API (no hay DELETE ni PUT útil).
// Lo que NO se deduce (decisión del coordinador, 19/12): un bien inmaterial no sale (no se sabe qué Clasificacion le da ERP10), y un
// otro movimiento con VARIAS líneas tampoco (ERP10 lleva un grupo por apunte: aquí no se reparte, se dice).

import { aaaammdd, cuerpoOtro } from './erp10Estimacion.ts'
import type { ClienteErp10 } from './erp10Cliente.ts'

const e = (cent: number) => Math.round(cent) / 100
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)
const msg = (err: unknown) => (err instanceof Error ? err.message : String(err))

// ── Otros ingresos y otros gastos ──────────────────────────────────────────────────────────────────────────────────

/** Un otro movimiento de Sumied (una sola línea), listo para ERP10. Importe en céntimos. */
export type OtroLibro = {
  id: string
  tipo: 'ingreso' | 'gasto'
  /** Su número en Sumied (conta_otro_movimiento.numero): el Numero que se pide en ERP10. */
  numeroLibro: number
  fecha: string // AAAA-MM-DD
  grupo: string // 01…99
  concepto: string
  importe: number
  tercero: { nombre: string; nif: string } | null
}

export type ResultadoOtro = { numero: string; estado: 'escrita' | 'ya_estaba' | 'no_pudo' | 'no_cuadra'; numeroErp10?: number; motivo?: string }

/**
 * Medido en la 99999 (19/12, runs 50514577301–50515047591): el alta de un otro GASTO entra, se lee de vuelta igual y no se repite;
 * el alta de un otro INGRESO da 500 de ERP10 con el cuerpo del Swagger y con 17 variantes (grupos 01–10, 99, 1, 001, con y sin
 * cobro, sin Empresa, concepto corto). Hasta que ERP10 lo arregle, el ingreso no sale por la API: se da de alta a mano.
 */
export const OTRO_INGRESO_POR_API = false
export const PORQUE_INGRESO = 'ERP10 da error (500) al dar de alta un otro ingreso por la API: se da de alta a mano en ERP10.'

/** Por qué no puede ir (o null). */
export function porQueNoVaOtro(o: OtroLibro): string | null {
  if (o.tipo === 'ingreso' && !OTRO_INGRESO_POR_API) return PORQUE_INGRESO
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.fecha)) return 'Falta la fecha.'
  if (!(o.numeroLibro > 0)) return 'Falta su número.'
  if (!/^\d{2}$/.test(o.grupo)) return 'Falta el grupo.'
  if (!o.concepto.trim()) return 'Falta el concepto.'
  if (!o.importe) return 'El importe es cero.'
  if (o.tercero && o.tercero.nif.length > 15) return 'El N.I.F. pasa de 15 letras.'
  return null
}

/** El cuerpo de POST /api/otros/add/ingreso o /gasto: el de AUT1 y, en el gasto, el proveedor si lo tiene. */
export function cuerpoOtroApi(o: OtroLibro, x: { empresa: number; actividad: number }): Record<string, unknown> {
  const c = cuerpoOtro(o.tipo, { empresa: x.empresa, actividad: x.actividad, numero: o.numeroLibro, fecha: o.fecha, grupo: o.grupo, concepto: o.concepto, importe: o.importe })
  if (o.tipo === 'gasto' && o.tercero) Object.assign(c, { NombreProveedor: o.tercero.nombre.slice(0, 40), NifProveedor: o.tercero.nif })
  return c
}

/** ¿Lo que ERP10 guarda es lo que se mandó? Devuelve lo que no coincide (vacío si todo igual). */
export function diferenciasOtro(mandado: Record<string, unknown>, guardado: Record<string, unknown>): string[] {
  const d: string[] = []
  if (cent(mandado.Importe) !== cent(guardado.Importe)) d.push('Importe')
  for (const k of ['Fecha', 'Ejercicio', 'Actividad', 'Numero'] as const) if (Number(String(mandado[k]).slice(0, 8)) !== Number(String(guardado[k] ?? 0).replace(/-/g, '').slice(0, 8))) d.push(k)
  for (const k of ['TipoIngreso', 'TipoGasto'] as const) if (mandado[k] != null && String(mandado[k]).trim() !== String(guardado[k] ?? '').trim()) d.push(k)
  return d
}

/**
 * Manda UN otro movimiento: 1 · mira si su número ya está en ERP10 (si es el mismo —fecha, grupo, importe—, no escribe otro: «ya
 * estaba»; si es de otro, no escribe); 2 · el alta y la lectura de vuelta. `entro`: si ha entrado en ERP10 (también el que no cuadra).
 */
export async function mandarOtro(
  erp10: Pick<ClienteErp10, 'otrosEstimacion' | 'altaOtroEstimacion'>,
  o: OtroLibro, x: { actividad: number; empresa: number },
): Promise<{ r: ResultadoOtro; entro: boolean }> {
  const etiqueta = `${o.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'} ${o.numeroLibro} · ${o.concepto}`.trim()
  try {
    const no = porQueNoVaOtro(o)
    if (no) return { r: { numero: etiqueta, estado: 'no_pudo', motivo: no }, entro: false }
    const ejercicio = Number(o.fecha.slice(0, 4))
    const cuerpo = cuerpoOtroApi(o, x)
    const ya = await erp10.otrosEstimacion(o.tipo, { ejercicio, actividad: x.actividad, numero: o.numeroLibro, top: 1 })
    if (ya.length) {
      const dif = diferenciasOtro(cuerpo, ya[0])
      if (!dif.length) return { r: { numero: etiqueta, estado: 'ya_estaba', numeroErp10: o.numeroLibro }, entro: true }
      return { r: { numero: etiqueta, estado: 'no_pudo', motivo: `En ERP10 el número ${o.numeroLibro} de los otros ${o.tipo === 'ingreso' ? 'ingresos' : 'gastos'} ya es de otro apunte (distinto en ${dif.join(', ')}).` }, entro: false }
    }
    await erp10.altaOtroEstimacion(o.tipo, cuerpo)
    const vuelta = await erp10.otrosEstimacion(o.tipo, { ejercicio, actividad: x.actividad, numero: o.numeroLibro, top: 1 })
    const dif = vuelta.length ? diferenciasOtro(cuerpo, vuelta[0]) : ['no se lee de vuelta']
    return { r: { numero: etiqueta, estado: dif.length ? 'no_cuadra' : 'escrita', numeroErp10: o.numeroLibro, ...(dif.length ? { motivo: `ERP10 guarda distinto: ${dif.join(', ')}` } : {}) }, entro: true }
  } catch (err) {
    return { r: { numero: etiqueta, estado: 'no_pudo', motivo: msg(err) }, entro: false }
  }
}

// ── Bienes de inversión ────────────────────────────────────────────────────────────────────────────────────────────

/** Un bien de inversión de Sumied (conta_estimacion_bien, origen sumied), listo para ERP10. Importes en céntimos. */
export type BienLibro = {
  id: string
  /** Su código en Sumied: el Codigo que se pide en ERP10. */
  codigo: number
  descripcion: string
  proveedorErp10: number | null
  fechaFuncionamiento: string // AAAA-MM-DD
  fechaCompra: string | null
  facturaCompra: string | null
  precio: number
  valorResidual: number
  /** % anual; null = no se amortiza. */
  porcentaje: number | null
  inmaterial: boolean
  fechaBaja: string | null
  motivoBaja: 'venta' | 'baja' | null
  importeVenta: number | null
}

export type ResultadoBien = { numero: string; estado: 'escrita' | 'ya_estaba' | 'no_pudo' | 'no_cuadra'; motivo?: string }

/** Por qué no puede ir (o null). */
export function porQueNoVaBien(b: BienLibro): string | null {
  if (!(b.codigo > 0)) return 'Falta su código.'
  if (!b.descripcion.trim()) return 'Falta la descripción.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fechaFuncionamiento)) return 'Falta la fecha de puesta en funcionamiento.'
  if (b.motivoBaja === 'baja') return 'Está dado de baja sin venta: no se sabe cómo lo guarda ERP10. Se da de alta a mano en ERP10.'
  if (b.inmaterial) return 'Es un bien inmaterial: no se sabe cómo lo guarda ERP10 (Clasificacion). Se da de alta a mano en ERP10.'
  if (!(b.precio > 0)) return 'Falta el precio.'
  return null
}

/** El cuerpo de POST /api/facturasestimaciones/add/inmovilizado. TipoElemento 1 y Clasificacion 1: lo que llevan 5 de los 6 de ERP10 medidos. */
export function cuerpoBienApi(b: BienLibro, x: { empresa: number; actividad: number }): Record<string, unknown> {
  const c: Record<string, unknown> = {
    Empresa: x.empresa, Codigo: b.codigo, Actividad: x.actividad, Denominacion: b.descripcion.slice(0, 50),
    FechaDisposicion: aaaammdd(b.fechaFuncionamiento), PrecioCompra: e(b.precio), ValorResidual: e(b.valorResidual),
    PorcentAmortizacionAnual: b.porcentaje ?? 0, TipoElemento: 1, Clasificacion: 1, CalculoAmortizacion: b.porcentaje != null,
  }
  if (b.proveedorErp10) c.Proveedor = b.proveedorErp10
  if (b.fechaCompra) c.FechaCompra = aaaammdd(b.fechaCompra)
  if (b.facturaCompra?.trim()) c.NumFacturaCompra = b.facturaCompra.trim().slice(0, 15)
  if (b.fechaBaja && b.motivoBaja) { c.FechaVenta = aaaammdd(b.fechaBaja); c.ImporteVenta = e(b.importeVenta ?? 0) }
  return c
}

/** Lo que no coincide entre lo mandado y lo que ERP10 guarda. */
export function diferenciasBien(mandado: Record<string, unknown>, guardado: Record<string, unknown>): string[] {
  const d: string[] = []
  for (const k of ['PrecioCompra', 'ValorResidual', 'PorcentAmortizacionAnual', 'ImporteVenta'] as const) if (cent(mandado[k]) !== cent(guardado[k])) d.push(k)
  for (const k of ['Actividad', 'FechaDisposicion', 'FechaVenta'] as const) if (Number(mandado[k] ?? 0) !== Number(guardado[k] ?? 0)) d.push(k)
  if (String(mandado.Denominacion ?? '').trim() !== String(guardado.Denominacion ?? '').trim()) d.push('Denominacion')
  return d
}

const distinto = (codigo: number, dif: string[]) => `En ERP10 el código ${codigo} está con otros datos (distinto en ${dif.join(', ')}). Si es el mismo bien, cámbialo en ERP10; si es otro, ese código ya está ocupado.`

/** El mismo bien con otro código: mismo precio y misma fecha (de disposición o de compra) o mismo número de factura. */
function pareceElMismo(cuerpo: Record<string, unknown>, f: Record<string, unknown>): boolean {
  if (cent(cuerpo.PrecioCompra) !== cent(f.PrecioCompra)) return false
  const igual = (k: string) => !!cuerpo[k] && String(cuerpo[k]).trim() === String(f[k] ?? '').trim()
  return igual('FechaDisposicion') || igual('FechaCompra') || igual('NumFacturaCompra')
}

/**
 * Manda UN bien: mira la lista de bienes de ERP10 de la empresa (la pasa quien llama, leída una vez); si su código ya está con el
 * mismo bien → «ya estaba»; si es de otro bien → no escribe; si no → el alta y la lectura de vuelta.
 */
export async function mandarBien(
  erp10: Pick<ClienteErp10, 'inmovilizadosEstimacion' | 'altaInmovilizadoEstimacion'>,
  b: BienLibro, x: { actividad: number; empresa: number },
): Promise<{ r: ResultadoBien; entro: boolean }> {
  const etiqueta = `Bien ${b.codigo} · ${b.descripcion}`.trim()
  try {
    const no = porQueNoVaBien(b)
    if (no) return { r: { numero: etiqueta, estado: 'no_pudo', motivo: no }, entro: false }
    const cuerpo = cuerpoBienApi(b, x)
    // Por código solo (en Sumied es único por empresa): el mismo código en otra actividad cuenta como «otro bien».
    const delCodigo = async () => (await erp10.inmovilizadosEstimacion(x.empresa)).find((f) => Number(f.Codigo) === b.codigo)
    const ya = await delCodigo()
    if (ya) {
      const dif = diferenciasBien(cuerpo, ya)
      return dif.length
        ? { r: { numero: etiqueta, estado: 'no_pudo', motivo: distinto(b.codigo, dif) }, entro: false }
        : { r: { numero: etiqueta, estado: 'ya_estaba' }, entro: true }
    }
    await erp10.altaInmovilizadoEstimacion(cuerpo)
    const vuelta = await delCodigo()
    const dif = vuelta ? diferenciasBien(cuerpo, vuelta) : ['no se lee de vuelta']
    return { r: { numero: etiqueta, estado: dif.length ? 'no_cuadra' : 'escrita', ...(dif.length ? { motivo: `ERP10 guarda distinto: ${dif.join(', ')}` } : {}) }, entro: true }
  } catch (err) {
    return { r: { numero: etiqueta, estado: 'no_pudo', motivo: msg(err) }, entro: false }
  }
}

/**
 * Reparte los bienes de Sumied entre los que faltan en ERP10 y los que ya están: lee una vez los de ERP10 de la empresa (solo GET).
 * Ya está = su código Y el mismo bien. No sale, y se dice por qué: el código con otros datos, sin actividad con número de ERP10, lo
 * que no puede ir (porQueNoVaBien) y el que parece estar ya en ERP10 con otro código (ERP10 no deja borrar un alta repetida).
 */
export async function repartirBienes<T extends BienLibro & { actividadErp10: number | null }>(
  erp10: Pick<ClienteErp10, 'inmovilizadosEstimacion'>, bienes: T[], empresa: number,
): Promise<{ porSalir: T[]; noSalen: { id: string; numero: string; porque: string }[]; yaEstan: number }> {
  const enErp10 = await erp10.inmovilizadosEstimacion(empresa)
  const porCodigo = new Map(enErp10.map((f) => [Number(f.Codigo), f]))
  const cuerpo = (x: T) => cuerpoBienApi(x, { empresa, actividad: x.actividadErp10 ?? 0 })
  // Los de ERP10 que ya son otra ficha de Sumied, tal cual: dos ordenadores iguales no se frenan entre sí.
  const emparejados = new Set(bienes.filter((x) => { const f = porCodigo.get(x.codigo); return !!f && !diferenciasBien(cuerpo(x), f).length }).map((x) => x.codigo))
  const porSalir: T[] = []
  const noSalen: { id: string; numero: string; porque: string }[] = []
  let yaEstan = 0
  for (const x of bienes) {
    const fuera = (porque: string) => noSalen.push({ id: x.id, numero: `Bien ${x.codigo} · ${x.descripcion}`, porque })
    const f = porCodigo.get(x.codigo)
    if (f && x.actividadErp10) {
      const dif = diferenciasBien(cuerpo(x), f)
      if (!dif.length) yaEstan++
      else fuera(distinto(x.codigo, dif))
      continue
    }
    if (!x.actividadErp10) { fuera('Su actividad no tiene número de ERP10: ponlo en Ajustes › Actividades.'); continue }
    const no = porQueNoVaBien(x)
    if (no) { fuera(no); continue }
    const otro = enErp10.find((g) => !emparejados.has(Number(g.Codigo)) && pareceElMismo(cuerpo(x), g))
    if (otro) fuera(`Parece el bien ${Number(otro.Codigo)} de ERP10 (mismo precio y fecha o factura): no se manda para no repetirlo.`)
    else porSalir.push(x)
  }
  return { porSalir, noSalen, yaEstan }
}
