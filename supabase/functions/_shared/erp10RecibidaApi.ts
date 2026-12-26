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
// Y medido en la 99999 (18/12, runs 50261095644, 50261515497 y 50261857917): un alta con un Numero ya usado da 500 y no toca la
// que había; la misma factura otra vez se encuentra por número de factura + N.I.F. y no se escribe; el PDF sube con uploadrecibida
// y se lee con …/recibida/getfile/{ejercicio}/{empresa}/{numero}/{actividad}.
// SYN3 · El PUT de update/emitida y update/recibida contesta 200 sin cuerpo pero NO CAMBIA NADA (la fila entera de ERP10 con los
// importes nuevos, sin la fecha de introducción, solo el concepto, una sin PDF, el cuerpo del alta: seis formas; con solo la clave
// y los importes, 400 porque falta la fecha). Lo que ya está en ERP10 no se puede corregir por la API: se corrige allí a mano.

import { aaaammdd, numeroCorto } from './erp10Estimacion.ts'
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
  /** PRO1 · La casilla «Prorrata I.V.A.» de Sumied: sale con la marca ProrrataIva de ERP10. */
  prorrata?: boolean
  /** REV3 · El I.V.A. que no se deduce y va al gasto (con su signo): sale en el grupo 19, aparte de la base, y así ERP10 no lo deduce. */
  ivaGasto?: number
}

const e = (cent: number) => Math.round(cent) / 100
const suma = (xs: readonly { base: number; cuota: number }[], k: 'base' | 'cuota') => xs.reduce((s, x) => s + x[k], 0)

/** La clave de una recibida en ERP10 (su ejercicio, su actividad y su Numero). */
export const claveRecibida = (ejercicio: number, actividad: number, numero: number) => `${ejercicio}/${actividad}/${numero}`

/** Lo que paga la autónoma al proveedor (el Total de ERP10): en las autoliquidadas, sin la cuota. */
export function totalRecibida(r: Pick<RecibidaLibro, 'tramos' | 'retencion' | 'tipo'>): number {
  return suma(r.tramos, 'base') + (r.tipo === 1 ? suma(r.tramos, 'cuota') : 0) - (r.retencion?.cuota ?? 0)
}

/**
 * 18/12 · El n.º de factura que va a ERP10. ERP10 admite 20 letras (Swagger: NumeroFactura maxLength 20; con 21 y 26, 400, run
 * 50271061083) y las de Glovo traen 26 (ES2026-B000000000064711874). Lo que distingue una factura de otra del mismo proveedor va
 * al final (el prefijo es el mismo en todas), así que se mandan las 20 ÚLTIMAS, sin el guion o el espacio con que puedan empezar
 * (B000000000064711874). Siempre el mismo para la misma factura: la búsqueda de «ya está» (n.º + N.I.F.) usa este mismo. En
 * Sumied la factura sigue con su número entero, y al traer de ERP10 se reconoce por el vínculo (su Numero), no por este n.º.
 */
export function numeroFacturaErp10(n: string): string {
  const t = n.trim()
  return t.length <= 20 ? t : t.slice(-20).replace(/^[^A-Za-z0-9]+/, '')
}

/**
 * RET2b y RET3 · Las retenciones de una recibida que salen por la API, con el TipoRetencion que les pone ERP10. Medido leyendo las del despacho
 * (26/12, run 51916341669, 2025 y 2026; escritas y releídas en la 99999, run 51916951512): 15 % → 1 (75), también cuando retiene solo parte de la base (32: la asesoría lleva retención y sus
 * extras no; BaseRetencion es esa parte y lo demás va igual); 7 % → 1 (16); 19 % → 2 (85), siempre un alquiler. Y 1 % → 5 (módulos, en QBO).
 */
const RETENCIONES_ESTIMACION: readonly { pct: number; tipoRetencion: number; grupo?: string }[] = [
  { pct: 15, tipoRetencion: 1 }, { pct: 7, tipoRetencion: 1 }, { pct: 1, tipoRetencion: 5 },
  { pct: 19, tipoRetencion: 2, grupo: '12' }, // solo arrendamientos: de otra cosa al 19 % no se ha visto ninguna
]
const retencionMedida = (pct: number, grupo: string) => RETENCIONES_ESTIMACION.find((m) => Math.abs(m.pct - pct) < 0.1 && (!m.grupo || m.grupo === grupo)) ?? null
/** Su TipoRetencion, o null si está sin medir: no sale por la API, sale con el Excel. */
export const tipoRetencionErp10 = (pct: number, grupo: string): number | null => retencionMedida(pct, grupo)?.tipoRetencion ?? null
/** Por qué no sale una con esa retención. */
export const retencionSinMedir = (pct: number) => `Lleva una retención del ${String(pct).replace('.', ',')} % que aún no está medida en ERP10: sale con el Excel, no por la API.`

/** Por qué no puede ir (o null). */
export function porQueNoVaRecibida(r: RecibidaLibro): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.fecha)) return 'Falta la fecha.'
  if (!(r.numeroLibro > 0)) return 'Falta su número en el libro de Sumied.'
  if (!r.numeroFactura.trim()) return 'Falta el número de factura del proveedor.'
  if (!numeroFacturaErp10(r.numeroFactura)) return 'El número de factura del proveedor no lleva letras ni cifras.'
  if (!r.proveedor.nif.trim()) return 'Falta el N.I.F. del proveedor.'
  if (r.proveedor.nif.length > 14) return 'El N.I.F. del proveedor pasa de 14 letras.'
  if (!/^\d{2}$/.test(r.grupo)) return 'Falta el grupo de gastos.'
  if (!r.tramos.length) return 'No lleva importes.'
  if (r.tramos.length > 4) return `Lleva ${r.tramos.length} tipos de I.V.A.: ERP10 admite 4.`
  if (r.retencion && tipoRetencionErp10(r.retencion.pct, r.grupo) == null) return retencionSinMedir(r.retencion.pct)
  if (new Set(r.tramos.map((x) => x.pct)).size !== r.tramos.length) return 'Lleva dos tramos con el mismo tipo de I.V.A.'
  if (r.tipo !== 1 && r.tramos.some((x) => x.pct === 0 || x.cuota === 0)) return 'Una autoliquidada sin cuota: no se sabe cómo la quiere ERP10.'
  // REV3 · Medido en la 99999 solo así: una compra normal, en un grupo de gasto corriente y con todo su I.V.A. en el 19. Lo demás no sale: allí no se corrige.
  if (r.ivaGasto && ['19', '29', '30'].includes(r.grupo)) return `Su I.V.A. va al gasto y está en el grupo ${r.grupo}: ponle uno de gasto corriente, o apúntala en Cegid a mano.`
  if (r.ivaGasto && (r.retencion || totalRecibida(r) < 0)) return `Su I.V.A. va al gasto y ${r.retencion ? 'lleva retención' : 'es un abono'}: aún no está medida en ERP10. Apúntala en Cegid a mano.`
  if (r.ivaGasto && r.tipo !== 1) return 'Su I.V.A. va al gasto y a la vez se autoliquida: no se sabe cómo la quiere ERP10.'
  if (r.ivaGasto && r.prorrata) return 'Su I.V.A. va al gasto y a la vez lleva la marca de prorrata: quítale una de las dos.'
  if (r.ivaGasto && r.ivaGasto !== suma(r.tramos, 'cuota')) return 'El I.V.A. que va al gasto no es el de sus tipos: corrígela en Sumied y vuelve a guardarla en los libros.'
  return null
}

/** Céntimos en euros, como se leen (1.234,56). */
export const euros = (cts: number) => `${cts < 0 ? '-' : ''}${String(Math.floor(Math.abs(cts) / 100)).replace(/\B(?=(\d{3})+$)/g, '.')},${String(Math.abs(cts) % 100).padStart(2, '0')}`

/** REV3 · El grupo de gastos de ERP10 del I.V.A. que no se deduce («IVA soportado»). */
const GRUPO_IVA_AL_GASTO = '19'

/** El cuerpo de POST /api/facturasestimaciones/add/recibida, como guarda ERP10 las suyas. */
export function cuerpoRecibida(r: RecibidaLibro, o: { empresa: number; actividad: number; numero: number; deErp10?: { codigoProveedor?: number | null; pais?: string | null } }): Record<string, unknown> {
  const f = aaaammdd(r.fecha)
  const bases = suma(r.tramos, 'base')
  const c: Record<string, unknown> = {
    Ejercicio: Number(r.fecha.slice(0, 4)), Empresa: o.empresa, Actividad: o.actividad, Numero: o.numero,
    Fecha: f, FechaExpedicion: f, FechaIntroduccionFactura: f,
    NombreProveedor: r.proveedor.nombre.slice(0, 40), CifProveedor: r.proveedor.nif, NumeroFactura: numeroFacturaErp10(r.numeroFactura),
    GrupoGastos: r.grupo, ConceptoIngreso: r.concepto.slice(0, 40), ImporteGasto1: e(bases),
    TotalBases: e(bases), TotalCuota: e(suma(r.tramos, 'cuota')), Total: e(totalRecibida(r)),
    TipoFactura: r.tipo, Clave340: 1, IncluirEn347: false,
    ...(r.pais ? { Pais: r.pais } : {}),
    ...(r.prorrata ? { ProrrataIva: true } : {}),
    // REV3 · Como las teclea el despacho (COM1): la base en su grupo y el I.V.A. en el 19. Admitido y leído igual en la 99999 (24/12, run 51622017227).
    ...(r.ivaGasto ? { GrupoGastos2: GRUPO_IVA_AL_GASTO, ImporteGasto2: e(r.ivaGasto) } : {}),
    // El proveedor como lo tiene ERP10 (su código y su país, de su última recibida del mismo N.I.F.), para que sea el mismo.
    ...(o.deErp10?.codigoProveedor ? { CodigoProveedor: o.deErp10.codigoProveedor } : {}),
    ...(o.deErp10?.pais ? { Pais: o.deErp10.pais } : {}),
  }
  r.tramos.forEach((x, i) => {
    c[`Base${i + 1}`] = e(x.base)
    if (x.pct) { c[`Iva${i + 1}`] = x.pct; c[`Cuota${i + 1}`] = e(x.cuota) }
  })
  if (r.retencion) Object.assign(c, { TipoRetencion: tipoRetencionErp10(r.retencion.pct, r.grupo) ?? 1, BaseRetencion: e(r.retencion.base), PorcentajeRetencion: retencionMedida(r.retencion.pct, r.grupo)?.pct ?? r.retencion.pct /* el de la ley, no el que sale del redondeo */, CuotaRetencion: e(r.retencion.cuota) })
  return c
}

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)

/** Los importes y marcas que se comparan entre lo mandado y lo que ERP10 guarda (emitidas y recibidas). */
const IMPORTES = ['Base1', 'Cuota1', 'Base2', 'Cuota2', 'Base3', 'Cuota3', 'Base4', 'Cuota4', 'CuotaRecargo1', 'CuotaRecargo2', 'CuotaRecargo3', 'CuotaRecargo4', 'BaseRetencion', 'CuotaRetencion', 'Total', 'TotalBases', 'TotalCuota'] as const

/** ¿Lo que ERP10 guarda es lo que se mandó? Devuelve lo que no coincide (vacío si todo igual). */
export function diferenciasDoc(mandado: Record<string, unknown>, guardado: Record<string, unknown>): string[] {
  const d: string[] = []
  for (const k of IMPORTES) if (cent(mandado[k]) !== cent(guardado[k])) d.push(k)
  // REV3 · Con el I.V.A. al gasto, su reparto: sin el grupo 19, ERP10 lo deduciría.
  if (mandado.GrupoGastos2 != null) {
    if (Number(mandado.GrupoGastos2) !== Number(guardado.GrupoGastos2 ?? 0)) d.push('GrupoGastos2')
    for (const k of ['ImporteGasto1', 'ImporteGasto2'] as const) if (cent(mandado[k]) !== cent(guardado[k])) d.push(k)
  } else if (Number(guardado.GrupoGastos2 ?? 0) === Number(GRUPO_IVA_AL_GASTO)) d.push('GrupoGastos2') // y al revés: allí al gasto y en Sumied ya no
  for (const k of ['TipoFactura', 'Clave340', 'Fecha'] as const) if (mandado[k] != null && Number(mandado[k]) !== Number(guardado[k] ?? 0)) d.push(k)
  // RET3 · La retención de una recibida, con su clase: es la que decide si va al 111 o al 115.
  if (mandado.GrupoGastos != null && mandado.TipoRetencion != null) for (const k of ['TipoRetencion', 'PorcentajeRetencion'] as const) if (cent(mandado[k]) !== cent(guardado[k])) d.push(k)
  for (const k of ['GrupoGastos', 'GrupoIngresos', 'NumeroFactura', 'CifProveedor', 'CifCliente'] as const) {
    if (mandado[k] != null && String(mandado[k]).trim() !== String(guardado[k] ?? '').trim()) d.push(k)
  }
  return d
}

export type ResultadoRecibida = { numero: string; estado: 'escrita' | 'ya_estaba' | 'no_pudo' | 'no_cuadra'; numeroErp10?: number; pdf?: 'subido' | 'fallo'; motivo?: string; /** Ya estaba porque la escribió Sumied en un intento que se cortó. */ cortada?: boolean }

/** Sube el PDF de una recibida (comprimido, si no cabe) ya dada de alta, con hasta 3 intentos (ERP10 falla a ratos). */
export async function subirPdfRecibida(
  erp10: Pick<ClienteErp10, 'subirPdfRecibidaEstimacion'>,
  d: { ejercicio: number; empresa: number; actividad: number; numero: number; nombre: string; bytes: Uint8Array }, pausaMs = 1500,
): Promise<{ pdf: 'subido' | 'fallo'; motivo?: string }> {
  // El que ya cabe sube tal cual: comprimirlo no gana nada y gasta el tiempo de la función.
  const bytes = d.bytes.length > TOPE_PDF_BYTES ? await comprimirPdf(d.bytes) : d.bytes
  if (bytes.length > TOPE_PDF_BYTES) return { pdf: 'fallo', motivo: `Su PDF pesa ${Math.round(bytes.length / 104857.6) / 10} MB y ERP10 no admite más de ${Math.round(TOPE_PDF_BYTES / 104857.6) / 10} MB.` }
  const cuerpo = { Ejercicio: d.ejercicio, Empresa: d.empresa, Actividad: d.actividad, Numero: d.numero, NombreArchivo: `${d.nombre.replace(/[\\/:*?"<>|\s]+/g, '_')}.pdf`, Archivo: base64(bytes) }
  let s = await erp10.subirPdfRecibidaEstimacion(cuerpo)
  for (let k = 1; s.status !== 200 && k < 3; k++) { await new Promise((r) => setTimeout(r, pausaMs * k)); s = await erp10.subirPdfRecibidaEstimacion(cuerpo) }
  return s.status === 200 ? { pdf: 'subido' } : { pdf: 'fallo', motivo: `ERP10 no ha admitido el PDF (${s.status}): ${s.motivo ?? ''}`.trim() }
}

const cifras = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(0, 8)
const letras = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

const dia = (v: unknown) => { const c = cifras(v); return Date.UTC(Number(c.slice(0, 4)), Number(c.slice(4, 6)) - 1, Number(c.slice(6, 8))) / 86_400_000 }

/**
 * ESP7 y SUB1 · ¿Puede estar ya en ERP10, escrita a mano con otro número? La que no es de ninguna otra factura de Sumied y lleva la misma
 * fecha y el mismo importe (de quien sea), o es del mismo proveedor (su N.I.F.; sin él, su nombre) con el mismo importe a 31 días o
 * menos, o con el número abreviado. El importe, sin signo: un abono se teclea de las dos maneras. Con la duda no se escribe.
 */
export function gemelaEnErp10(r: RecibidaLibro, filas: readonly Record<string, unknown>[], conocidas: ReadonlySet<string>): Record<string, unknown> | null {
  const fecha = dia(r.fecha)
  const nombre = letras(r.proveedor.nombre).slice(0, 6)
  const total = Math.abs(totalRecibida(r))
  return filas.find((f) => {
    if (conocidas.has(claveRecibida(Number(f.Ejercicio ?? r.fecha.slice(0, 4)), Number(f.Actividad ?? 0), Number(f.Numero)))) return false
    const suyo = letras(f.CifProveedor) ? letras(f.CifProveedor) === letras(r.proveedor.nif) : !!nombre && letras(f.NombreProveedor).startsWith(nombre)
    const mismoTotal = Math.abs(cent(f.Total)) === total
    const dias = Math.abs(dia(f.Fecha) - fecha)
    return (mismoTotal && (dias === 0 || (suyo && dias <= 31))) || (suyo && numeroCorto(f.NumeroFactura, r.numeroFactura))
  }) ?? null
}
const CUANTAS_MIRA = 100

/**
 * Manda UNA recibida: 1 · la busca en ERP10 por su número de factura Y el N.I.F. del proveedor (si ya está, no escribe otra: es la
 * clave de «no sale dos veces»; con otro total no se une ni se escribe: se dice) o escrita a mano con otro número (`conocidas`; con la duda, no escribe); 2 · con su número del libro o, si allí lo
 * tiene otra, el siguiente libre (SUB1: el vínculo guarda el de ERP10); 3 · el alta
 * y la lectura de vuelta; 4 · su PDF. `entro`: si ha entrado en ERP10 (también la que no cuadra), para que quien llama la apunte.
 * `propia`: Sumied ya empezó a mandarla y se cortó; si está con su número, se compara entera, como la recién escrita.
 * `decidido`: no se ha mandado por lo que dice la factura o lo que hay en ERP10, no por un fallo: repetirlo ahora da lo mismo.
 */
export async function mandarRecibida(
  erp10: Pick<ClienteErp10, 'recibidasEstimacion' | 'altaRecibidaEstimacion' | 'subirPdfRecibidaEstimacion'>,
  r: RecibidaLibro, o: { actividad: number; empresa: number; pdf: () => Promise<Uint8Array | null>; conocidas?: ReadonlySet<string>; propia?: boolean; pausaMs?: number },
): Promise<{ r: ResultadoRecibida; entro: boolean; fila?: Record<string, unknown>; decidido?: boolean }> {
  const ejercicio = Number(r.fecha.slice(0, 4))
  const etiqueta = `${r.proveedor.nombre} ${r.numeroFactura}`.trim()
  try {
    const no = porQueNoVaRecibida(r)
    if (no) return { r: { numero: etiqueta, estado: 'no_pudo', motivo: no }, entro: false, decidido: true }
    const conSuNumero = await erp10.recibidasEstimacion({ ejercicio, actividad: o.actividad, numeroFactura: numeroFacturaErp10(r.numeroFactura), nif: r.proveedor.nif, top: 10 })
    // La que ya es de otra factura de Sumied no es esta: ERP10 tiene ahí el mismo número dos veces, o en Sumied está repetida.
    const libres = conSuNumero.filter((f) => !o.conocidas?.has(claveRecibida(Number(f.Ejercicio ?? ejercicio), Number(f.Actividad ?? o.actividad), Number(f.Numero))))
    if (conSuNumero.length && !libres.length) return { r: { numero: etiqueta, estado: 'no_pudo', motivo: `En ERP10 el número ${numeroFacturaErp10(r.numeroFactura)} de este proveedor (nº ${conSuNumero[0].Numero}) ya es de otra factura de Sumied. Mira si está repetida; si es un abono con el número de su factura, ponle el suyo.` }, entro: false, decidido: true }
    const ya = libres.find((f) => f.Total == null || cent(f.Total) === totalRecibida(r))
    // Con otro total no se une: si es un abono con el número de su factura, quedaría unido a ella y no entraría nunca.
    if (libres.length && !ya) {
      return { r: { numero: etiqueta, estado: 'no_pudo', motivo: `En ERP10 ya hay una con ese número (nº ${libres[0].Numero}) y otro total: ${euros(cent(libres[0].Total))} € allí y ${euros(totalRecibida(r))} € en Sumied. No se ha tocado: iguala la que esté mal.` }, entro: false, decidido: true }
    }
    if (ya) {
      const suNumero = Number(ya.Numero)
      // La escribió Sumied: lleva su número del libro o, si ese es de otra, uno de los siguientes.
      const cortada = o.propia === true && (suNumero === r.numeroLibro || (suNumero > r.numeroLibro && (await erp10.recibidasEstimacion({ ejercicio, actividad: o.actividad, numero: r.numeroLibro, top: 1 })).length > 0))
      const dif = cortada ? diferenciasDoc(cuerpoRecibida(r, { empresa: o.empresa, actividad: o.actividad, numero: suNumero }), ya) : []
      if (dif.length) return { r: { numero: etiqueta, estado: 'no_cuadra', numeroErp10: suNumero, motivo: `ERP10 guarda distinto: ${dif.join(', ')}` }, entro: true, fila: ya }
      return { r: { numero: etiqueta, estado: 'ya_estaba', numeroErp10: suNumero || undefined, ...(cortada ? { cortada } : {}) }, entro: true, fila: ya }
    }
    const delProveedor = await erp10.recibidasEstimacion({ ejercicio, actividad: o.actividad, nif: r.proveedor.nif, top: CUANTAS_MIRA })
    const previa = delProveedor[0]
    if (o.conocidas) {
      const gemela = gemelaEnErp10(r, [...delProveedor, ...await erp10.recibidasEstimacion({ ejercicio, actividad: o.actividad, top: CUANTAS_MIRA })], o.conocidas)
      if (gemela) return { r: { numero: etiqueta, estado: 'no_pudo', motivo: `En ERP10 hay una que puede ser esta con otro número (nº ${gemela.Numero}, «${String(gemela.NumeroFactura ?? '').trim()}», ${euros(cent(gemela.Total))} €). No se ha escrito otra. Si es la misma, ponle allí el número ${numeroFacturaErp10(r.numeroFactura)}; si es otra, tráela con «Traer de ERP10». Después sale sola o con el botón.` }, entro: false, decidido: true }
    }
    const deErp10 = previa ? { codigoProveedor: Number(previa.CodigoProveedor) || null, pais: String(previa.Pais ?? '').trim() || null } : undefined
    let numero = r.numeroLibro
    if ((await erp10.recibidasEstimacion({ ejercicio, actividad: o.actividad, numero, top: 1 })).length) {
      const ultima = (await erp10.recibidasEstimacion({ ejercicio, actividad: o.actividad, top: 1 })).map((f) => Number(f.Numero))[0]
      if (!(ultima >= numero)) return { r: { numero: etiqueta, estado: 'no_pudo', motivo: `En ERP10 el número ${numero} de las recibidas ya es de otra factura y no se ha podido saber cuál es el siguiente libre.` }, entro: false }
      numero = ultima + 1
    }
    const cuerpo = cuerpoRecibida(r, { empresa: o.empresa, actividad: o.actividad, numero, deErp10 })
    await erp10.altaRecibidaEstimacion(cuerpo)
    const vuelta = await erp10.recibidasEstimacion({ ejercicio, actividad: o.actividad, numero, top: 1 })
    const dif = vuelta.length ? diferenciasDoc(cuerpo, vuelta[0]) : ['no se lee de vuelta']
    const res: ResultadoRecibida = { numero: etiqueta, estado: dif.length ? 'no_cuadra' : 'escrita', numeroErp10: numero, ...(dif.length ? { motivo: `ERP10 guarda distinto: ${dif.join(', ')}` } : {}) }
    let bytes: Uint8Array | null = null
    try { bytes = await o.pdf() } catch (err) {
      res.pdf = 'fallo'
      res.motivo = `${res.motivo ? res.motivo + ' · ' : ''}No se ha podido leer su PDF: ${err instanceof Error ? err.message : String(err)}`
    }
    if (bytes) {
      const s = await subirPdfRecibida(erp10, { ejercicio, empresa: o.empresa, actividad: o.actividad, numero, nombre: r.numeroFactura, bytes }, o.pausaMs)
      res.pdf = s.pdf
      if (s.motivo) res.motivo = `${res.motivo ? res.motivo + ' · ' : ''}${s.motivo}`
    }
    return { r: res, entro: true, fila: vuelta[0] }
  } catch (err) {
    return { r: { numero: etiqueta, estado: 'no_pudo', motivo: err instanceof Error ? err.message : String(err) }, entro: false }
  }
}

