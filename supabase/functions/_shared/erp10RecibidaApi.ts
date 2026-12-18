// supabase/functions/_shared/erp10RecibidaApi.ts
//
// SYN2b (18/12) · Las facturas RECIBIDAS de un autónomo (libro de gastos) a ERP10 POR LA API, y SYN3 · el cambio (PUT) de una
// emitida o una recibida que ya está en ERP10. Pieza pura salvo mandarRecibida y cambiarEmitida, que llaman al cliente.
//
// Medido el 18/12 (workflow erp10-prueba-estimacion.yml, que=syn2b; solo lectura de la empresa de la autónoma, código 1):
//   · las recibidas de ERP10 llevan Fecha = FechaExpedicion = FechaIntroduccionFactura (la de la factura), TipoFactura (1 normal,
//     5 intracomunitaria, 7 inversión del sujeto pasivo), Clave340 1, IncluirEn347 false, TipoRetencion 0 y su grupo en GrupoGastos
//     («03»), con el concepto en ConceptoIngreso (sí, se llama así también en las recibidas) e ImporteGasto1 = la base;
//   · la intracomunitaria (5) y la de inversión (7) llevan Iva1 21 y la cuota autoliquidada en Cuota1 y TotalCuota, pero su Total es
//     SOLO la base (la cuota no se paga al proveedor); la normal, Total = bases + cuotas; la de sin I.V.A., solo Base1 y Total;
//   · ERP10 numera sus recibidas por actividad (1…75 en 2026, actividad 2): la autónoma las numera igual en Sumied (76…82 son las
//     siete que faltan), así que se manda el número de Sumied, si está libre en ERP10.
// El Swagger (18/12): POST …/add/recibida y …/uploadrecibida, PUT …/update/recibida y …/update/emitida; sin DELETE.

import { aaaammdd, cuerpoEmitida, type EmitidaEstimacion } from './erp10Estimacion.ts'
import type { ClienteErp10 } from './erp10Cliente.ts'
import { base64, TOPE_PDF_BYTES } from './erp10LibroApi.ts'
import { comprimirPdf } from './pdfComprimir.ts'

/** El TipoFactura de ERP10 de una recibida: 1 normal, 5 intracomunitaria, 7 inversión del sujeto pasivo (autoliquidadas). */
export type TipoRecibida = 1 | 5 | 7

/** Una recibida de Sumied, lista para ERP10. Importes en céntimos. */
export type RecibidaLibro = {
  id: string
  /** Su número en el libro de Sumied (conta_estimacion_grupo.numero): el Numero que se pide en ERP10. */
  numeroLibro: number
  fecha: string // AAAA-MM-DD
  proveedor: { nombre: string; nif: string }
  numeroFactura: string
  grupo: string // 01…99
  concepto: string
  tramos: { pct: number; base: number; cuota: number }[]
  retencion: { base: number; pct: number; cuota: number } | null
  tipo: TipoRecibida
  /** El país (como lo guarda ERP10) de un proveedor de fuera; null en las de España. */
  pais?: string | null
}

const e = (cent: number) => Math.round(cent) / 100
const suma = (xs: readonly { base: number; cuota: number }[], k: 'base' | 'cuota') => xs.reduce((s, x) => s + x[k], 0)

/** Lo que paga la autónoma al proveedor (el Total de ERP10): en las autoliquidadas, sin la cuota. */
export function totalRecibida(r: Pick<RecibidaLibro, 'tramos' | 'retencion' | 'tipo'>): number {
  return suma(r.tramos, 'base') + (r.tipo === 1 ? suma(r.tramos, 'cuota') : 0) - (r.retencion?.cuota ?? 0)
}

/** Por qué no puede ir (o null). */
export function porQueNoVaRecibida(r: RecibidaLibro): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.fecha)) return 'Falta la fecha.'
  if (!(r.numeroLibro > 0)) return 'Falta su número en el libro de Sumied.'
  if (!r.numeroFactura.trim()) return 'Falta el número de factura del proveedor.'
  if (r.numeroFactura.length > 20) return 'El n.º de factura pasa de 20 letras.'
  if (!r.proveedor.nif.trim()) return 'Falta el N.I.F. del proveedor.'
  if (r.proveedor.nif.length > 14) return 'El N.I.F. del proveedor pasa de 14 letras.'
  if (!/^\d{2}$/.test(r.grupo)) return 'Falta el grupo de gastos.'
  if (!r.tramos.length) return 'No lleva importes.'
  if (r.tramos.length > 4) return `Lleva ${r.tramos.length} tipos de I.V.A.: ERP10 admite 4.`
  if (new Set(r.tramos.map((x) => x.pct)).size !== r.tramos.length) return 'Lleva dos tramos con el mismo tipo de I.V.A.'
  if (r.tipo !== 1 && r.tramos.some((x) => x.pct === 0 || x.cuota === 0)) return 'Una autoliquidada sin cuota: no se sabe cómo la quiere ERP10.'
  return null
}

/** El cuerpo de POST /api/facturasestimaciones/add/recibida, como guarda ERP10 las suyas. */
export function cuerpoRecibida(r: RecibidaLibro, o: { empresa: number; actividad: number; numero: number }): Record<string, unknown> {
  const f = aaaammdd(r.fecha)
  const bases = suma(r.tramos, 'base')
  const c: Record<string, unknown> = {
    Ejercicio: Number(r.fecha.slice(0, 4)), Empresa: o.empresa, Actividad: o.actividad, Numero: o.numero,
    Fecha: f, FechaExpedicion: f, FechaIntroduccionFactura: f,
    NombreProveedor: r.proveedor.nombre.slice(0, 40), CifProveedor: r.proveedor.nif, NumeroFactura: r.numeroFactura,
    GrupoGastos: r.grupo, ConceptoIngreso: r.concepto.slice(0, 40), ImporteGasto1: e(bases),
    TotalBases: e(bases), TotalCuota: e(suma(r.tramos, 'cuota')), Total: e(totalRecibida(r)),
    TipoFactura: r.tipo, Clave340: 1, IncluirEn347: false,
    ...(r.pais ? { Pais: r.pais } : {}),
  }
  r.tramos.forEach((x, i) => {
    c[`Base${i + 1}`] = e(x.base)
    if (x.pct) { c[`Iva${i + 1}`] = x.pct; c[`Cuota${i + 1}`] = e(x.cuota) }
  })
  if (r.retencion) Object.assign(c, { TipoRetencion: 1, BaseRetencion: e(r.retencion.base), PorcentajeRetencion: r.retencion.pct, CuotaRetencion: e(r.retencion.cuota) })
  return c
}

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)

/** Los importes y marcas que se comparan entre lo mandado y lo que ERP10 guarda (emitidas y recibidas). */
const IMPORTES = ['Base1', 'Cuota1', 'Base2', 'Cuota2', 'Base3', 'Cuota3', 'Base4', 'Cuota4', 'CuotaRecargo1', 'CuotaRecargo2', 'CuotaRecargo3', 'CuotaRecargo4', 'BaseRetencion', 'CuotaRetencion', 'Total', 'TotalBases', 'TotalCuota'] as const

/** ¿Lo que ERP10 guarda es lo que se mandó? Devuelve lo que no coincide (vacío si todo igual). */
export function diferenciasDoc(mandado: Record<string, unknown>, guardado: Record<string, unknown>): string[] {
  const d: string[] = []
  for (const k of IMPORTES) if (cent(mandado[k]) !== cent(guardado[k])) d.push(k)
  for (const k of ['TipoFactura', 'Clave340', 'Fecha'] as const) if (mandado[k] != null && Number(mandado[k]) !== Number(guardado[k] ?? 0)) d.push(k)
  for (const k of ['GrupoGastos', 'GrupoIngresos', 'NumeroFactura', 'CifProveedor', 'CifCliente'] as const) {
    if (mandado[k] != null && String(mandado[k]).trim() !== String(guardado[k] ?? '').trim()) d.push(k)
  }
  return d
}

export type ResultadoRecibida = { numero: string; estado: 'escrita' | 'ya_estaba' | 'no_pudo' | 'no_cuadra'; numeroErp10?: number; pdf?: 'subido' | 'fallo'; motivo?: string }

/** Comprime y sube el PDF de una recibida ya dada de alta, con hasta 3 intentos (ERP10 falla a ratos). */
export async function subirPdfRecibida(
  erp10: Pick<ClienteErp10, 'subirPdfRecibidaEstimacion'>,
  d: { ejercicio: number; empresa: number; actividad: number; numero: number; nombre: string; bytes: Uint8Array }, pausaMs = 1500,
): Promise<{ pdf: 'subido' | 'fallo'; motivo?: string }> {
  const bytes = await comprimirPdf(d.bytes)
  if (bytes.length > TOPE_PDF_BYTES) return { pdf: 'fallo', motivo: `Su PDF pesa ${Math.round(bytes.length / 104857.6) / 10} MB y ERP10 no admite más de ${Math.round(TOPE_PDF_BYTES / 104857.6) / 10} MB.` }
  const cuerpo = { Ejercicio: d.ejercicio, Empresa: d.empresa, Actividad: d.actividad, Numero: d.numero, NombreArchivo: `${d.nombre.replace(/[\\/:*?"<>|\s]+/g, '_')}.pdf`, Archivo: base64(bytes) }
  let s = await erp10.subirPdfRecibidaEstimacion(cuerpo)
  for (let k = 1; s.status !== 200 && k < 3; k++) { await new Promise((r) => setTimeout(r, pausaMs * k)); s = await erp10.subirPdfRecibidaEstimacion(cuerpo) }
  return s.status === 200 ? { pdf: 'subido' } : { pdf: 'fallo', motivo: `ERP10 no ha admitido el PDF (${s.status}): ${s.motivo ?? ''}`.trim() }
}

/**
 * Manda UNA recibida: 1 · la busca en ERP10 por su número de factura Y el N.I.F. del proveedor (si ya está, no escribe otra: es la
 * clave de «no sale dos veces»); 2 · mira que su número del libro esté libre en ERP10 (si lo tiene otra, no escribe); 3 · el alta
 * y la lectura de vuelta; 4 · su PDF. `entro`: si ha entrado en ERP10 (también la que no cuadra), para que quien llama la apunte.
 */
export async function mandarRecibida(
  erp10: Pick<ClienteErp10, 'recibidasEstimacion' | 'altaRecibidaEstimacion' | 'subirPdfRecibidaEstimacion'>,
  r: RecibidaLibro, o: { actividad: number; empresa: number; pdf: () => Promise<Uint8Array | null>; pausaMs?: number },
): Promise<{ r: ResultadoRecibida; entro: boolean; fila?: Record<string, unknown> }> {
  const ejercicio = Number(r.fecha.slice(0, 4))
  const etiqueta = `${r.proveedor.nombre} ${r.numeroFactura}`.trim()
  try {
    const no = porQueNoVaRecibida(r)
    if (no) return { r: { numero: etiqueta, estado: 'no_pudo', motivo: no }, entro: false }
    const ya = await erp10.recibidasEstimacion({ ejercicio, actividad: o.actividad, numeroFactura: r.numeroFactura, nif: r.proveedor.nif, top: 1 })
    if (ya.length) return { r: { numero: etiqueta, estado: 'ya_estaba', numeroErp10: Number(ya[0].Numero) || undefined }, entro: true, fila: ya[0] }
    const ocupado = await erp10.recibidasEstimacion({ ejercicio, actividad: o.actividad, numero: r.numeroLibro, top: 1 })
    if (ocupado.length) return { r: { numero: etiqueta, estado: 'no_pudo', motivo: `En ERP10 el número ${r.numeroLibro} de las recibidas ya es de otra factura (${String(ocupado[0].NumeroFactura ?? '').trim()}).` }, entro: false }
    const cuerpo = cuerpoRecibida(r, { empresa: o.empresa, actividad: o.actividad, numero: r.numeroLibro })
    await erp10.altaRecibidaEstimacion(cuerpo)
    const vuelta = await erp10.recibidasEstimacion({ ejercicio, actividad: o.actividad, numero: r.numeroLibro, top: 1 })
    const dif = vuelta.length ? diferenciasDoc(cuerpo, vuelta[0]) : ['no se lee de vuelta']
    const res: ResultadoRecibida = { numero: etiqueta, estado: dif.length ? 'no_cuadra' : 'escrita', numeroErp10: r.numeroLibro, ...(dif.length ? { motivo: `ERP10 guarda distinto: ${dif.join(', ')}` } : {}) }
    const bytes = await o.pdf().catch(() => null)
    if (bytes) {
      const s = await subirPdfRecibida(erp10, { ejercicio, empresa: o.empresa, actividad: o.actividad, numero: r.numeroLibro, nombre: r.numeroFactura, bytes }, o.pausaMs)
      res.pdf = s.pdf
      if (s.motivo) res.motivo = `${res.motivo ? res.motivo + ' · ' : ''}${s.motivo}`
    }
    return { r: res, entro: true, fila: vuelta[0] }
  } catch (err) {
    return { r: { numero: etiqueta, estado: 'no_pudo', motivo: err instanceof Error ? err.message : String(err) }, entro: false }
  }
}

// ── SYN3 · Cambiar lo que ya está en ERP10 ─────────────────────────────────────────────────────────────────────────────

/** Los campos de importes, tramos y retención que un cambio reescribe enteros (los que no lleve el cuerpo nuevo van a cero). */
const REESCRIBE = [
  ...[1, 2, 3, 4].flatMap((i) => [`Base${i}`, `Iva${i}`, `Cuota${i}`, `BaseRecargo${i}`, `PorcentajeRecargo${i}`, `CuotaRecargo${i}`]),
  ...[1, 2, 3, 4, 5].flatMap((i) => [`ImporteIngreso${i}`, `ImporteGasto${i}`]),
  'BaseRetencion', 'PorcentajeRetencion', 'CuotaRetencion', 'TipoRetencion', 'Total', 'TotalBases', 'TotalCuota', 'RecargoEquivalencia',
]

/**
 * El cuerpo del PUT: la fila que ERP10 tiene AHORA, con los importes a cero, y encima lo que manda Sumied. Así se conserva lo que
 * ERP10 o el despacho pusieron allí y Sumied no lleva (el código de cliente, el país, la fecha de introducción), y lo que ya no
 * lleva el documento (una retención, un segundo tramo) no se queda colgado. La clave (Ejercicio, Actividad, Numero) es la de ERP10.
 */
export function cuerpoCambio(actual: Record<string, unknown>, nuevo: Record<string, unknown>): Record<string, unknown> {
  const c: Record<string, unknown> = { ...actual }
  for (const k of REESCRIBE) if (k in c) c[k] = typeof c[k] === 'boolean' ? false : 0
  Object.assign(c, nuevo)
  for (const k of ['Ejercicio', 'Actividad', 'Numero', 'Empresa'] as const) if (actual[k] != null) c[k] = actual[k]
  // La fecha en que se metió en ERP10 es de ERP10: no la mueve un cambio.
  if (actual.FechaIntroduccionFactura != null) c.FechaIntroduccionFactura = actual.FechaIntroduccionFactura
  return c
}

export type ResultadoCambio = { numero: string; estado: 'cambiada' | 'ya_igual' | 'no_esta' | 'no_pudo' | 'no_cuadra'; numeroErp10?: number; antes?: string[]; motivo?: string; fila?: Record<string, unknown> }

/**
 * SYN3 · Pone en ERP10 una emitida de Sumied que ya salió (por su Numero de ERP10): lee la de ERP10, y si difiere, PUT con
 * cuerpoCambio y la lee de vuelta. Nunca da de alta: si ERP10 no la tiene, 'no_esta'.
 */
export async function cambiarEmitida(
  erp10: Pick<ClienteErp10, 'emitidasEstimacion' | 'cambiarEstimacion'>,
  x: EmitidaEstimacion, o: { actividad: number; empresa: number; numeroErp10: number },
): Promise<ResultadoCambio> {
  const ejercicio = Number(x.fecha.slice(0, 4))
  try {
    const ya = (await erp10.emitidasEstimacion({ ejercicio, actividad: o.actividad, numeroFactura: x.numero, top: 2 })).filter((f) => Number(f.Numero) === o.numeroErp10)
    if (!ya.length) return { numero: x.numero, estado: 'no_esta', motivo: `ERP10 no tiene la ${x.numero} con el número ${o.numeroErp10}.` }
    const nuevo = cuerpoEmitida({ ...x, actividad: o.actividad }, { empresa: o.empresa, numero: o.numeroErp10 })
    const antes = diferenciasDoc(nuevo, ya[0])
    if (!antes.length) return { numero: x.numero, estado: 'ya_igual', numeroErp10: o.numeroErp10 }
    const s = await erp10.cambiarEstimacion('emitida', cuerpoCambio(ya[0], nuevo))
    if (s.status !== 200) return { numero: x.numero, estado: 'no_pudo', numeroErp10: o.numeroErp10, antes, motivo: `ERP10 no ha admitido el cambio (${s.status}): ${s.motivo ?? ''}`.trim() }
    const vuelta = (await erp10.emitidasEstimacion({ ejercicio, actividad: o.actividad, numeroFactura: x.numero, top: 2 })).filter((f) => Number(f.Numero) === o.numeroErp10)
    const dif = vuelta.length ? diferenciasDoc(nuevo, vuelta[0]) : ['no se lee de vuelta']
    return { numero: x.numero, estado: dif.length ? 'no_cuadra' : 'cambiada', numeroErp10: o.numeroErp10, antes, fila: vuelta[0], ...(dif.length ? { motivo: `ERP10 guarda distinto: ${dif.join(', ')}` } : {}) }
  } catch (err) {
    return { numero: x.numero, estado: 'no_pudo', motivo: err instanceof Error ? err.message : String(err) }
  }
}
