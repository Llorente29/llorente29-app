// src/modules/conta/piel/recibidas/lista.ts
//
// D2 · Lo que decide la lista de recibidas de la piel nueva, sin React (se prueba solo:
// tests/unit/modules/conta/d2recibidas/lista.test.ts).
//
//   · Los segmentos de la maqueta: Todas · Por revisar · Contabilizadas · Pendientes de pago. «Contabilizadas» junta las
//     tres pestañas de hoy con el asiento hecho (Apuntadas solas, Por pagar y Pagadas); «Pendientes de pago» es la de hoy
//     «Por pagar» (contabilizada y sin pagar). Las demás de hoy (Por aclarar, Apartadas…) siguen, en «Ver también».
//   · El pago de cada fila (pagada y cuándo; si no, lo que falta, y «Parcial» si ya tiene pagos) y lo pendiente de pago
//     del pie, que es la suma de lo que dice la columna «Pago»: ni más ni menos.
//   · D3 · Lo que la maqueta pone y la lista de hoy no tenía, de lo que ya se guarda (nada nuevo en la base): el documento
//     y el asiento de la serie 2 (conta_serie_documentos), el NIF y los tipos de IVA, la retención y la operación de las
//     anotaciones del libro de recibidas (vat_book_entry, el mismo de Libros), lo pagado de supplier_invoice_payment; y los
//     filtros «por fecha de» (introducción o factura) y «Operación».

import type { FilaDocumento } from '@/modules/conta/documentos/documentos'
import type { ExtraFactura } from '@/modules/conta/services/documentosService'
import type { PestanaEstado } from '@/modules/conta/diseno/plantillas'
import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import { limites, ventanaParaRevisar } from '@/modules/conta/documentos/documentos'
import { numeroQueSeVe, type DocumentoSerie } from '@/modules/conta/nucleo/serie/serie'

export type SegmentoRecibidas = 'todas' | 'por-revisar' | 'contabilizadas' | 'por-pagar' | 'otra'

export const SEGMENTOS: readonly { clave: Exclude<SegmentoRecibidas, 'otra'>; texto: string }[] = [
  { clave: 'todas', texto: 'Todas' },
  { clave: 'por-revisar', texto: 'Por revisar' },
  { clave: 'contabilizadas', texto: 'Contabilizadas' },
  { clave: 'por-pagar', texto: 'Pendientes de pago' },
]

/** Las pestañas de hoy que son «Contabilizadas» (su asiento está hecho): las que caen en ellas suman su número. */
export const DE_CONTABILIZADAS = ['solas', 'por-pagar', 'pagadas'] as const

/** El número de «Contabilizadas»: la suma de sus pestañas de hoy (con los mismos filtros). */
export const contabilizadas = (pestanas: readonly PestanaEstado[]): number =>
  pestanas.filter((p) => (DE_CONTABILIZADAS as readonly string[]).includes(p.id)).reduce((s, p) => s + p.n, 0)

export type PagoFila = { pagada: true; cuando: string } | { pagada: false; pendiente: number; pagado?: number }

/**
 * El pago de una fila: solo de una factura con importe que está por revisar o contabilizada; si no, nada. `pagado`: lo
 * que suman sus pagos (supplier_invoice_payment); con algo pagado y sin llegar al total, «Parcial» y lo que falta.
 */
export function pagoDeLaFila(f: FilaDocumento, e: ExtraFactura | undefined, pagado?: number): PagoFila | null {
  if (f.tipo !== 'factura' || f.total === null) return null
  if (f.estado !== 'para_mirar' && f.estado !== 'apuntada') return null
  if (e?.pagada) return { pagada: true, cuando: e.pagada.slice(0, 10) }
  const ya = Math.round((pagado ?? 0) * 100) / 100
  if (ya > 0 && ya < Math.abs(f.total)) return { pagada: false, pendiente: Math.round((f.total - Math.sign(f.total) * ya) * 100) / 100, pagado: ya }
  return { pagada: false, pendiente: f.total }
}

/** Lo pendiente de pago del pie: la suma de los «Pend.» (y «Parcial») de la columna «Pago». */
export function pendienteDePago(filas: readonly FilaDocumento[], extras: ReadonlyMap<string, ExtraFactura>, pagados?: ReadonlyMap<string, number>): number {
  let t = 0
  for (const f of filas) { const p = pagoDeLaFila(f, extras.get(f.id), pagados?.get(f.id)); if (p && !p.pagada) t += p.pendiente }
  return Math.round(t * 100) / 100
}

/** El color del estado (el de la v0): por revisar en azul, lo hecho en turquesa, lo que pide algo en rojo, lo demás en gris. */
export function tonoDelEstado(f: FilaDocumento, tono: 'duda' | 'seguro' | 'neutro' | 'falta'): 'revisar' | 'hecho' | 'aviso' | 'gris' {
  if (f.estado === 'para_mirar') return 'revisar'
  if (f.estado === 'apuntada') return 'hecho'
  if (tono === 'falta' || tono === 'duda') return 'aviso'
  return 'gris'
}

/** Lo que dice el estado con la piel: la contabilizada dice «Contabilizada» (el pago ya va en su columna). */
export function textoDelEstado(f: FilaDocumento, hoy: { texto: string }, sola: boolean): string {
  if (f.estado === 'apuntada') return sola ? 'Contabilizada sola' : 'Contabilizada'
  return hoy.texto
}

// ── D3 · Las columnas de la maqueta: del libro de recibidas, de la serie 2 y de los pagos ───────────────────────────

export type OperacionRecibida = 'Interior' | 'ISP' | 'Intracom.'

/** El filtro «Operación» (?op=): la clave de la dirección y lo que dice. */
export const OPERACIONES_FILTRO: readonly { clave: 'interior' | 'isp' | 'intra'; texto: OperacionRecibida }[] = [
  { clave: 'interior', texto: 'Interior' }, { clave: 'isp', texto: 'ISP' }, { clave: 'intra', texto: 'Intracom.' },
]

export interface DetalleRecibida {
  /** Los tipos de IVA de la factura, de mayor a menor (21, 10, 4); los del 0 % no salen. */
  tipos: number[]
  /** El IVA lo autorrepercute la empresa (inversión del sujeto pasivo o adquisición intracomunitaria): «autorep.». */
  autorep: boolean
  /** La retención (IRPF) en euros; 0 sin retención. */
  retencion: number
  retencionTipo: number | null
  operacion: OperacionRecibida
  /** El NIF del proveedor tal como quedó en el libro. */
  nif: string | null
}

const cent = (n: number | null | undefined) => Math.round((n ?? 0) * 100)

/**
 * La operación de una anotación de recibidas: la clave 09 es la adquisición intracomunitaria (la del 303, casillas 10 y
 * 11); con inversión del sujeto pasivo y otra clave, ISP (casillas 12 y 13); lo demás, interior. Como impuestos/trimestre.
 */
export function operacionRecibida(a: Pick<AnotacionLibro, 'operationKey' | 'reverseCharge'>): OperacionRecibida {
  if (a.operationKey === '09') return 'Intracom.'
  if (a.reverseCharge) return 'ISP'
  return 'Interior'
}

/** El detalle de cada asiento (por su id) en el libro de recibidas (y de bienes de inversión). Las anuladas no cuentan. */
export function detalleDelLibroRecibidas(anot: readonly AnotacionLibro[]): Map<string, DetalleRecibida> {
  const por = new Map<string, AnotacionLibro[]>()
  for (const a of anot) {
    if ((a.book !== 'received' && a.book !== 'investment') || !a.entryId || a.voidedAt) continue
    por.set(a.entryId, [...(por.get(a.entryId) ?? []), a])
  }
  const orden: OperacionRecibida[] = ['Interior', 'ISP', 'Intracom.']
  const r = new Map<string, DetalleRecibida>()
  for (const [entryId, as] of por) {
    const tipos = [...new Set(as.filter((a) => a.taxRate !== null && a.taxRate > 0).map((a) => Number(a.taxRate)))].sort((x, y) => y - x)
    const operacion = as.map(operacionRecibida).reduce((m, o) => (orden.indexOf(o) > orden.indexOf(m) ? o : m), 'Interior' as OperacionRecibida)
    r.set(entryId, {
      tipos, autorep: as.some((a) => a.reverseCharge || a.operationKey === '09'),
      retencion: as.reduce((t, a) => t + cent(a.withholdingAmount), 0) / 100,
      retencionTipo: as.find((a) => a.withholdingRate)?.withholdingRate ?? null,
      operacion, nif: as.find((a) => a.counterpartTaxId)?.counterpartTaxId ?? null,
    })
  }
  return r
}

/** El documento («Doc.»: el de ERP10 si salió, si no el de la serie 2), el número del asiento y su fecha. Sin asiento, nada. */
export function documentoDeLaFila(f: Pick<FilaDocumento, 'asiento'>, enSerie: ReadonlyMap<string, DocumentoSerie>): { doc: string; asiento: string; fecha: string | null } {
  const d = f.asiento?.id ? enSerie.get(f.asiento.id) : undefined
  if (!d) return { doc: '', asiento: '', fecha: null }
  return { doc: numeroQueSeVe({ numero: d.numero, erp10Documento: d.erp10Documento }), asiento: String(d.numero), fecha: d.fecha || null }
}

/** La fecha de introducción: la del asiento de la serie 2 si está contabilizada; si no, el día que llegó a Sumied. */
export const fechaDeIntroduccion = (f: Pick<FilaDocumento, 'asiento' | 'llego'>, enSerie: ReadonlyMap<string, DocumentoSerie>): string =>
  documentoDeLaFila(f, enSerie).fecha ?? f.llego.slice(0, 10)

/** Lo pagado de cada factura (la suma de sus pagos). */
export function pagadoPorFactura(pagos: readonly { factura: string; importe: number }[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const p of pagos) m.set(p.factura, (m.get(p.factura) ?? 0) + cent(p.importe))
  return new Map([...m].map(([k, v]) => [k, v / 100]))
}

/** Los filtros de la piel (en la dirección): «por fecha de» (?por=factura; por defecto, introducción) y «Operación» (?op=). */
export interface FiltrosPiel { por: 'introduccion' | 'factura'; op: '' | 'interior' | 'isp' | 'intra' }

export function filtrosPielDe(query: URLSearchParams): FiltrosPiel {
  const op = query.get('op') ?? ''
  return { por: query.get('por') === 'factura' ? 'factura' : 'introduccion', op: OPERACIONES_FILTRO.some((o) => o.clave === op) ? op as FiltrosPiel['op'] : '' }
}

/**
 * La ventana que se lee con la piel. Por fecha de factura (o sin mes), la de siempre. Por introducción con un mes, el
 * mes y los 11 de antes: una factura de septiembre contabilizada en noviembre es de noviembre.
 */
export function ventanaPiel(mes: string, hoy: string, p: FiltrosPiel): { desde: string; hasta: string } {
  if (!mes) return ventanaParaRevisar(hoy)
  return p.por === 'introduccion' ? ventanaParaRevisar(`${mes}-01`) : limites(mes)
}

/** ¿El mes de la lista lo dice la fecha de introducción? Entonces el filtro de mes de hoy (por la de factura) no va. */
export const mesPorIntroduccion = (mes: string, p: FiltrosPiel) => !!mes && p.por === 'introduccion'

/**
 * Las filas que pasan los filtros de la piel: el mes por su fecha de introducción (si es «por fecha de» introducción) y la
 * operación (la de su anotación en el libro: una sin contabilizar aún no la tiene y no sale con «Operación» elegida).
 */
export function filtrarPiel(filas: readonly FilaDocumento[], mes: string, p: FiltrosPiel,
  info: { enSerie: ReadonlyMap<string, DocumentoSerie>; detalle: ReadonlyMap<string, DetalleRecibida> }): FilaDocumento[] {
  const op = OPERACIONES_FILTRO.find((o) => o.clave === p.op)?.texto ?? null
  return filas.filter((x) => {
    if (mesPorIntroduccion(mes, p) && fechaDeIntroduccion(x, info.enSerie).slice(0, 7) !== mes) return false
    if (op && (x.asiento?.id ? info.detalle.get(x.asiento.id)?.operacion : undefined) !== op) return false
    return true
  })
}

/** Los años de la serie 2 que hay que leer para una ventana (AAAA-MM-DD). */
export function aniosDe(desde: string, hasta: string): number[] {
  const a = Number(desde.slice(0, 4)), b = Number(hasta.slice(0, 4))
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return []
  return Array.from({ length: Math.min(b - a + 1, 5) }, (_, i) => a + i)
}
