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
  enviar: ((invoiceId: string) => Promise<{ enviado: boolean; texto: string; limite?: boolean }>) | null
  /** Cuántos PDF y cuántos envíos como mucho en una llamada (el tiempo de una función es limitado); lo demás, en el despertar siguiente. */
  tope?: number
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export async function rematar(p: PiezasRemate, trabajo: { estado: string | null; texto: string | null }): Promise<Rematado> {
  const r: Rematado = { trabajo: trabajo.estado, trabajoTexto: trabajo.texto, emitidas: 0, emitidasCent: 0, pdfHechos: 0, pdfFallos: [], enviadas: 0, sinEnviar: [], envioApagado: p.enviar === null, quedan: 0 }
  const tope = p.tope ?? 40
  // La base aún emite: los PDF y los envíos, en la vuelta siguiente (o a las 10:00).
  if (trabajo.estado === 'pedido') return { ...r, trabajo: 'emitiendo' }
  const todas = (await p.emitidas()).filter((e) => p.deLaVuelta.has(e.invoiceId))
  r.emitidas = todas.length
  r.emitidasCent = todas.reduce((t, e) => t + e.totalCent, 0)
  const conPdf = new Set(todas.filter((e) => e.conPdf).map((e) => e.invoiceId))
  const sinPdf = todas.filter((x) => !x.conPdf)
  r.quedan += Math.max(0, sinPdf.length - tope)
  for (const e of sinPdf.slice(0, tope)) {
    try {
      await p.guardarPdf(e.invoiceId, p.pintar(datosDeEmitida(e, p.emisor)))
      conPdf.add(e.invoiceId)
      r.pdfHechos++
    } catch (err) { r.pdfFallos.push(`${e.numero}: ${msg(err)}`) }
  }
  if (!p.enviar) return r
  const ya = await p.yaEnviadas()
  const porEnviar = todas.filter((e) => !ya.has(e.invoiceId) && conPdf.has(e.invoiceId))
  for (const e of todas) if (!ya.has(e.invoiceId) && !conPdf.has(e.invoiceId)) r.sinEnviar.push(`${e.numero}: sin PDF`)
  let intentos = 0
  for (const e of porEnviar) {
    if (intentos >= tope) { r.quedan += porEnviar.length - intentos; break }
    intentos++
    let x: { enviado: boolean; texto: string; limite?: boolean }
    try { x = await p.enviar(e.invoiceId) } catch (err) { x = { enviado: false, texto: msg(err) } }
    if (x.enviado) { r.enviadas++; continue }
    r.sinEnviar.push(`${e.numero}: ${x.texto}`)
    if (x.limite) { r.sinEnviar.push('Límite del correo: lo demás, en el despertar siguiente o mañana.'); r.quedan += porEnviar.length - intentos; break }
  }
  return r
}
