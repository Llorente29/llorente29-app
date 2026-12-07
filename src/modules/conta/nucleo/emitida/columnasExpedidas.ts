// src/modules/conta/nucleo/emitida/columnasExpedidas.ts
//
// D2 · La lista de facturas expedidas con la piel nueva (las listas de la v0, como la de recibidas de la maqueta del
// marco aprobada por Julio el 06/12), sin React. Lo que dice cada columna sale de lo que ya se lee para la lista de hoy
// (leerFacturasVenta: Sumied y el libro de expedidas) y de la serie 1 (conta_serie_documentos, la de «Documento» y ← →
// de la ficha) y la cola de por revisar (colaEmitidas): nada nuevo en la base.
//
//   · detalleDelLibro: de las anotaciones del libro de expedidas de un asiento, sus tipos de IVA, su retención y la
//     operación (interior, intracomunitaria, exportación, inversión del sujeto pasivo, exenta, no sujeta).
//   · cobroDe: la columna «Cobro», con su barra (lo cobrado sobre el total) y su texto.
//   · estadoContable: «Por revisar» (en la cola), «Contabilizada» (con su número en la serie 1), borrador, anulada.
//   · totalesDe: el pie (base, IVA, retención, total y lo que queda por cobrar), en céntimos exactos.

import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import { estadoDe, quedaPorCobrar, type FacturaVenta } from '@/modules/conta/lib/facturasVenta'
import { numeroQueSeVe, type DocumentoSerie } from '../serie/serie'

export type OperacionLista = 'Interior' | 'Intracom.' | 'Exportación' | 'ISP' | 'Exenta' | 'No sujeta'

export interface DetalleLibro {
  /** Los tipos de IVA de la factura, de mayor a menor (21, 10, 4…); los exentos no salen. */
  tipos: number[]
  /** Lleva recargo de equivalencia. */
  recargo: boolean
  /** La retención (IRPF) de la factura, en euros; 0 sin retención. */
  retencion: number
  /** El tipo de la retención, si lo dice el libro. */
  retencionTipo: number | null
  operacion: OperacionLista
}

const c = (n: number | null | undefined) => Math.round((n ?? 0) * 100)

/** La operación de una anotación de expedidas, por su causa de exención o su calificación (las del libro de la AEAT). */
export function operacionDe(a: Pick<AnotacionLibro, 'exemptCause' | 'qualification'>): OperacionLista {
  const e = (a.exemptCause ?? '').toUpperCase()
  if (e === 'E5') return 'Intracom.'
  if (e === 'E2' || e === 'E3') return 'Exportación'
  if (e) return 'Exenta'
  const q = (a.qualification ?? '').toUpperCase()
  if (q === 'S2') return 'ISP'
  if (q === 'N1' || q === 'N2') return 'No sujeta'
  return 'Interior'
}

/** El detalle de cada asiento (por su id) en el libro de expedidas. La operación «más rara» manda (una intracomunitaria con una línea interior es intracomunitaria). */
export function detalleDelLibro(anot: readonly AnotacionLibro[]): Map<string, DetalleLibro> {
  const por = new Map<string, AnotacionLibro[]>()
  for (const a of anot) {
    if (a.book !== 'issued' || !a.entryId) continue
    por.set(a.entryId, [...(por.get(a.entryId) ?? []), a])
  }
  const orden: OperacionLista[] = ['Interior', 'No sujeta', 'Exenta', 'ISP', 'Exportación', 'Intracom.']
  const r = new Map<string, DetalleLibro>()
  for (const [entryId, as] of por) {
    const tipos = [...new Set(as.filter((a) => a.taxRate !== null && a.taxRate > 0).map((a) => Number(a.taxRate)))].sort((x, y) => y - x)
    const retencion = as.reduce((t, a) => t + c(a.withholdingAmount), 0) / 100
    const retencionTipo = as.find((a) => a.withholdingRate)?.withholdingRate ?? null
    const operacion = as.map(operacionDe).reduce((m, o) => (orden.indexOf(o) > orden.indexOf(m) ? o : m), 'Interior' as OperacionLista)
    r.set(entryId, { tipos, recargo: as.some((a) => !!a.surchargeAmount), retencion, retencionTipo, operacion })
  }
  return r
}

export interface CobroLista {
  /** Lo que dice la columna: «Cobrada», «Parcial · 343,12», «Pend. 40,00», «Vencida 40,00»; null: no se cobra aquí (—). */
  texto: string | null
  /** La parte de la barra (0–1). */
  parte: number
  tono: 'bien' | 'parte' | 'pendiente' | 'vencida' | 'gris'
  /** Lo que queda por cobrar, si queda. */
  queda: number
  titulo: string
}

/**
 * La columna «Cobro», de lo mismo que la lista de hoy (estadoDe y quedaPorCobrar, el estado de cobro de la base): las del
 * libro, los borradores, las anuladas y las rectificativas en negativo no se cobran aquí.
 */
export function cobroDe(f: FacturaVenta, hoy: string, euros: (n: number) => string): CobroLista {
  const nada = (titulo: string): CobroLista => ({ texto: null, parte: 0, tono: 'gris', queda: 0, titulo })
  if (f.fuente === 'libro') return nada('Del libro: su cobro no se sigue en esta lista')
  if (f.guardado === 'borrador') return nada('Sin emitir: aún no se cobra')
  if (f.guardado === 'anulada') return nada('Anulada: no se cobra')
  if (f.total <= 0) return nada('En negativo: no se cobra')
  const e = estadoDe(f, hoy)
  const queda = quedaPorCobrar(f)
  const parte = Math.max(0, Math.min(1, (f.total - queda) / f.total))
  if (e === 'cobrada' || queda === 0) return { texto: 'Cobrada', parte: 1, tono: 'bien', queda: 0, titulo: `Cobrada: ${euros(f.total)}` }
  if (e === 'vencida') return { texto: euros(queda), parte, tono: 'vencida', queda, titulo: `Vencida${f.vence ? ` desde el ${f.vence.split('-').reverse().join('/')}` : ''}: quedan ${euros(queda)}` }
  if (e === 'esperando_liquidacion' || e === 'falta_liquidacion') return { texto: euros(queda), parte, tono: 'pendiente', queda, titulo: e === 'falta_liquidacion' ? 'Falta su liquidación' : 'Esperando su liquidación' }
  if (queda < f.total) return { texto: euros(f.total - queda), parte, tono: 'parte', queda, titulo: `Cobrados ${euros(f.total - queda)} de ${euros(f.total)}: quedan ${euros(queda)}` }
  return { texto: euros(queda), parte: 0, tono: 'pendiente', queda, titulo: `Pendiente de cobrar: ${euros(queda)}${f.vence ? `, vence el ${f.vence.split('-').reverse().join('/')}` : ''}` }
}

export type EstadoContable = { texto: string; tono: 'revisar' | 'hecho' | 'gris' | 'aviso' }

/** El estado en contabilidad: el de su asiento (la cola de por revisar y la serie 1), como la columna «Estado» de la v0. */
export function estadoContable(f: FacturaVenta, porRevisar: ReadonlySet<string>, enSerie: ReadonlyMap<string, DocumentoSerie>): EstadoContable {
  if (f.guardado === 'borrador') return { texto: 'Borrador', tono: 'gris' }
  if (f.guardado === 'anulada') return { texto: 'Anulada', tono: 'gris' }
  if (!f.entryId) return { texto: 'Sin asiento', tono: 'aviso' }
  if (porRevisar.has(f.entryId)) return { texto: 'Por revisar', tono: 'revisar' }
  if (enSerie.has(f.entryId)) return { texto: 'Contabilizada', tono: 'hecho' }
  return { texto: 'En el diario', tono: 'gris' }
}

/** El documento (Doc.) y el asiento de la serie 1: el de ERP10 si salió; si no, el de Sumied. */
export function documentoYAsiento(f: FacturaVenta, enSerie: ReadonlyMap<string, DocumentoSerie>): { doc: string; asiento: string; fechaIntro: string | null } {
  const d = f.entryId ? enSerie.get(f.entryId) : undefined
  if (!d) return { doc: '', asiento: '', fechaIntro: null }
  return { doc: numeroQueSeVe({ numero: d.numero, erp10Documento: d.erp10Documento }), asiento: String(d.numero), fechaIntro: d.fecha || null }
}

/** Los años de la serie que hay que leer para una ventana de fechas (AAAA-MM-DD). */
export function aniosDeLaVentana(desde: string, hasta: string): number[] {
  const a = Number(desde.slice(0, 4)), b = Number(hasta.slice(0, 4))
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return []
  return Array.from({ length: Math.min(b - a + 1, 5) }, (_, i) => a + i)
}

export interface TotalesLista { base: number; iva: number; retencion: number; total: number; pendiente: number; anuladas: number }

/** El pie: lo de las filas que se ven, sin las anuladas ni las filas del TPV que van dentro de su día (no suman otra vez). */
export function totalesDe(filas: readonly FacturaVenta[], detalle: (f: FacturaVenta) => DetalleLibro | undefined, hoy: string): TotalesLista {
  let base = 0, iva = 0, ret = 0, total = 0, pend = 0, anuladas = 0
  for (const f of filas) {
    if (f.guardado === 'anulada') { anuladas++; continue }
    if (f.tpv?.dentro) continue
    base += c(f.base); iva += c(f.iva); total += c(f.total); ret += c(detalle(f)?.retencion)
    if (f.fuente === 'sumied' && f.guardado === 'emitida' && f.total > 0 && estadoDe(f, hoy) !== 'cobrada') pend += c(quedaPorCobrar(f))
  }
  return { base: base / 100, iva: iva / 100, retencion: ret / 100, total: total / 100, pendiente: pend / 100, anuladas }
}
