// supabase/functions/_shared/factura/solo/rematar.ts
//
// QF2c · Lo que pasa DESPUÉS de que la base emita lo que pidió la vuelta sola: el PDF de cada factura (el MISMO modelo y los MISMOS datos
// que «Facturar el mes»: facturaQboPdf con datosDeEmitida, de lo guardado al emitir) y, con la llave de enviar encendida, su envío por el
// camino de siempre (enviarFacturaQbo: la puerta de la base, el freno de las demos, Gmail o Resend). Solo las facturas que emitió la vuelta.
// Sin red ni base propias: todo llega en `PiezasRemate` (la edge da las de verdad; las unitarias, simuladas).

import type { DatosFacturaQbo } from '../../facturaQboPdf.ts'
import { datosDeEmitida, type EmitidaGuardada } from '../loteQbo/lote.ts'
import type { Rematado } from './vuelta.ts'

export interface PiezasRemate {
  /** Lo emitido del mes con lo que pinta su PDF (conta_qbo_pdf_de_emitidas). */
  emitidas: () => Promise<EmitidaGuardada[]>
  /** Las facturas que emitió la vuelta (trabajos marcados «solo»). */
  deLaVuelta: ReadonlySet<string>
  /** Las que ya tienen un envío hecho (no se vuelven a mandar). */
  yaEnviadas: () => Promise<ReadonlySet<string>>
  emisor: DatosFacturaQbo['emisor']
  /** facturaQboPdf con jsPDF. */
  pintar: (d: DatosFacturaQbo) => Uint8Array
  /** Sube el PDF y lo guarda con la factura (conta_venta_pdf_guardar). */
  guardarPdf: (invoiceId: string, pdf: Uint8Array) => Promise<void>
  /** null: la llave de enviar está apagada. */
  enviar: ((invoiceId: string) => Promise<{ enviado: boolean; texto: string; parar?: boolean; pasajero?: boolean; yaEsta?: boolean }>) | null
  /** Cuántas facturas como mucho en una llamada (el procesador de una función es limitado); las demás, en la llamada siguiente, seguida. */
  tope?: number
  /** Las que ya han fallado o no han salido en esta misma tanda: no se vuelven a intentar hasta el despertar siguiente. */
  saltar?: ReadonlySet<string>
  /** Hora (ms) a la que se deja de empezar otra. */
  hasta?: number
  /** En esta tanda ya se ha visto que ahora no sale ninguna (y por qué): solo se hacen los PDF que falten. */
  corte?: string | null
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export async function rematar(p: PiezasRemate, trabajo: { estado: string | null; texto: string | null }): Promise<Rematado> {
  const r: Rematado = { trabajo: trabajo.estado, trabajoTexto: trabajo.texto, emitidas: 0, emitidasCent: 0, pdfHechos: 0, pdfFallos: [], enviadas: 0, sinEnviar: [], envioApagado: p.enviar === null, quedan: 0, apartadas: [], corte: p.corte ?? null, esperan: 0 }
  const tope = p.tope ?? 3
  // La base aún emite: los PDF y los envíos, en la vuelta siguiente (o a las 10:00).
  if (trabajo.estado === 'pedido') return { ...r, trabajo: 'emitiendo' }
  const todas = (await p.emitidas()).filter((e) => p.deLaVuelta.has(e.invoiceId))
  r.emitidas = todas.length
  r.emitidasCent = todas.reduce((t, e) => t + e.totalCent, 0)
  const ya = p.enviar ? await p.yaEnviadas() : null
  // Lo que falta de cada una: su PDF, su envío o las dos cosas, una factura detrás de otra.
  const conPdf = new Set(todas.filter((e) => e.conPdf).map((e) => e.invoiceId)), salidas = new Set<string>()
  const apartada = (e: EmitidaGuardada) => !!p.saltar?.has(e.invoiceId) || r.apartadas.includes(e.invoiceId)
  const porEnviar = (e: EmitidaGuardada) => ya !== null && !ya.has(e.invoiceId) && !salidas.has(e.invoiceId) && !apartada(e)
  const falta = (e: EmitidaGuardada) => !apartada(e) && (!conPdf.has(e.invoiceId) || (r.corte === null && porEnviar(e)))
  let hechas = 0, seguidos = 0
  for (const e of todas) {
    if (!falta(e)) continue
    if (hechas >= tope || (p.hasta !== undefined && hechas > 0 && Date.now() >= p.hasta)) break
    hechas++
    if (!conPdf.has(e.invoiceId)) {
      try {
        await p.guardarPdf(e.invoiceId, p.pintar(datosDeEmitida(e, p.emisor)))
        r.pdfHechos++
        conPdf.add(e.invoiceId)
      } catch (err) { r.pdfFallos.push(`${e.numero}: ${msg(err)}`); if (p.enviar) r.sinEnviar.push(`${e.numero}: sin PDF`); r.apartadas.push(e.invoiceId); continue }
    }
    if (!p.enviar || r.corte !== null || !porEnviar(e)) continue
    let x: { enviado: boolean; texto: string; parar?: boolean; pasajero?: boolean; yaEsta?: boolean }
    try { x = await p.enviar(e.invoiceId) } catch (err) { x = { enviado: false, texto: msg(err) } }
    if (x.enviado) { r.enviadas++; salidas.add(e.invoiceId); seguidos = 0; continue }
    // No es cosa de esta factura: ninguna saldría ahora. Se dice una vez y se siguen haciendo los PDF.
    if (x.parar) { r.corte = x.texto; continue }
    // Si otra pasada la está mandando o ya la ha mandado, no hay nada que decir.
    if (!x.yaEsta) r.sinEnviar.push(`${e.numero}: ${x.texto}`)
    r.apartadas.push(e.invoiceId)
    // Gmail no contesta: esta se deja para el despertar siguiente; a la tercera seguida, se para.
    seguidos = x.pasajero ? seguidos + 1 : 0
    if (seguidos === 3) r.corte = x.texto
  }
  r.quedan = todas.filter(falta).length
  if (r.corte !== null) r.esperan = todas.filter(porEnviar).length
  return r
}

/** Lo que se pasa de una llamada a la siguiente de la misma tanda. */
export interface TandaQbo { n: number; apartadas: string[]; pdfHechos: number; pdfFallos: string[]; enviadas: number; sinEnviar: string[]; corte: string | null }
/** Llamadas seguidas como mucho en una tanda (1.200 facturas): si se llega, algo va mal, se para y se dice. */
export const LLAMADAS_POR_TANDA = 400

const lista = (x: unknown): string[] => (Array.isArray(x) ? x.map(String) : [])
const num = (x: unknown): number => (Number.isInteger(x) && (x as number) > 0 ? (x as number) : 0)
/** La tanda que llega en la llamada; null: no es una llamada encadenada. */
export function leerTandaQbo(x: unknown): TandaQbo | null {
  if (!x || typeof x !== 'object') return null
  const t = x as Record<string, unknown>
  return { n: num(t.n), apartadas: lista(t.apartadas), pdfHechos: num(t.pdfHechos), pdfFallos: lista(t.pdfFallos), enviadas: num(t.enviadas), sinEnviar: lista(t.sinEnviar), corte: typeof t.corte === 'string' && t.corte ? t.corte : null }
}

/** Lo de esta llamada sumado a lo que traía la tanda: las cifras del parte son las de la tanda entera. `sigue`: hay que pedir otra. */
export function sumarTanda(antes: TandaQbo | null, r: Rematado): { rematado: Rematado; tanda: TandaQbo; sigue: boolean } {
  const a = antes ?? { n: 0, apartadas: [], pdfHechos: 0, pdfFallos: [], enviadas: 0, sinEnviar: [], corte: null }
  const rematado: Rematado = { ...r, pdfHechos: a.pdfHechos + r.pdfHechos, pdfFallos: [...a.pdfFallos, ...r.pdfFallos], enviadas: a.enviadas + r.enviadas, sinEnviar: [...a.sinEnviar, ...r.sinEnviar], apartadas: [...a.apartadas, ...r.apartadas] }
  const n = a.n + 1
  return { rematado, sigue: r.quedan > 0 && n < LLAMADAS_POR_TANDA,
    tanda: { n, apartadas: rematado.apartadas, pdfHechos: rematado.pdfHechos, pdfFallos: rematado.pdfFallos, enviadas: rematado.enviadas, sinEnviar: rematado.sinEnviar, corte: r.corte } }
}
