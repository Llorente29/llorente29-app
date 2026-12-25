// supabase/functions/conta-renta-hacienda/presentar.ts
//
// REN24 (25/12) · Presentar una renta, en este orden, y cada paso para si falla:
//   1. el fichero se lee: de quién es, qué sale y si es conjunta. Tiene que ser el cliente de esa renta;
//   2. la base reserva el envío, y solo si el cliente aprobó ESE resultado (conta_renta_envio_abrir). No hay dos a la vez;
//   3. se le pregunta a Hacienda si ya la tiene: si la tiene, no se manda otra;
//   4. se presenta. Con errores no se ha grabado nada, y se dicen. Sin respuesta, NO se sabe: queda así y la próxima vez se pregunta antes;
//   5. con su CSV, «Presentada» primero y después el PDF: si el PDF no sale, la renta ya está bien.
// Sin Deno ni base: index.ts los pone, y las pruebas, sus dobles. Nada de lo que hay en el fichero se escribe en un registro.
import type { MaterialCertificado } from '../_shared/certificados/mtls.ts'
import { LlamadaFallida } from '../_shared/certificados/mtls.ts'
import type { Firmante } from '../_shared/certificados/leerP12.ts'
import type { ErrorHacienda, Hacienda } from '../_shared/hacienda/puerta.ts'

export interface LoDelFichero { nif: string; ejercicio: number; resultadoCents: number; modalidad: 'individual' | 'conjunta' }
/** Lo que dice el propio fichero. Null si no es una renta entera. */
export function leerXml(xml: string): LoDelFichero | null {
  const uno = (re: RegExp) => { const l = [...xml.matchAll(re)]; return l.length === 1 ? l[0][1] : null }
  const nif = uno(/<DPNIF_D>([A-Z0-9]{9})<\/DPNIF_D>/g), sale = uno(/<RESINGDEV>(-?\d+\.\d{2})<\/RESINGDEV>/g), tipo = uno(/ TIPOTRIBUTACION="([12])"/g), ejercicio = uno(/ ejercicio="(\d{4})"/g)
  if (!nif || !sale || !tipo || !ejercicio || !/ modelo="100"/.test(xml) || !xml.trimEnd().endsWith('</Declaracion>') || /[\r\n\t]/.test(xml)) return null
  return { nif, ejercicio: Number(ejercicio), resultadoCents: Math.round(Number(sale) * 100), modalidad: tipo === '2' ? 'conjunta' : 'individual' }
}

export interface Envio { id: string; pendiente: boolean }
export interface Dependencias {
  hacienda: Hacienda; material: MaterialCertificado; firmante: Firmante
  abrir(f: LoDelFichero): Promise<Envio>
  cerrar(envio: string, estado: 'presentada' | 'rechazada' | 'sin_saber', csv: string | null, errores: ErrorHacienda[] | null): Promise<void>
  guardarPdf(envio: string, csv: string, pdf: Uint8Array): Promise<void>
}
export type Salida = { estado: 'presentada' | 'rechazada' | 'sin_saber' | 'no_enviada'; mensaje: string; csv?: string; errores?: ErrorHacienda[] }

const NO_SE_SABE = 'Hacienda no ha dicho si la ha recibido. No la mandes por otro lado: vuelve a pulsar en unos minutos y se comprueba antes.'

export async function presentar(xml: string, esperado: { nif: string | null; ejercicio: number }, d: Dependencias): Promise<Salida> {
  const f = leerXml(xml)
  if (!f) return { estado: 'no_enviada', mensaje: 'El fichero no es una renta completa. No se ha enviado nada.' }
  if (f.nif !== esperado.nif || f.ejercicio !== esperado.ejercicio) return { estado: 'no_enviada', mensaje: 'El fichero no es de este cliente o de este año. No se ha enviado nada.' }
  const e = await d.abrir(f)

  let ya
  try { ya = (await d.hacienda.consultar(d.material, { nif: f.nif, modelo: '100', ejercicio: f.ejercicio, periodo: '0A' })).find((x) => x.modelo === '100' && x.ejercicio === String(f.ejercicio)) } catch {
    // De uno a medias sigue sin saberse; uno nuevo no ha salido de aquí.
    if (e.pendiente) return { estado: 'sin_saber', mensaje: 'Hacienda no contesta: sigue sin saberse si está presentada. Prueba más tarde.' }
    await d.cerrar(e.id, 'rechazada', null, [{ codigo: 'SIN_COMPROBAR', texto: 'No se ha podido comprobar antes si ya estaba presentada.' }])
    return { estado: 'no_enviada', mensaje: 'Hacienda no contesta. No se ha enviado nada: prueba más tarde.' }
  }
  if (ya && !e.pendiente) {
    const errores = [{ codigo: 'YA_ESTA', texto: 'Hacienda ya tiene una renta suya de ese año.' }]
    await d.cerrar(e.id, 'rechazada', null, errores)
    return { estado: 'rechazada', mensaje: 'Hacienda ya tiene una renta suya de ese año. No se ha enviado otra.', errores }
  }
  if (!ya && e.pendiente) {
    await d.cerrar(e.id, 'rechazada', null, [{ codigo: 'NO_LLEGO', texto: 'El envío anterior no llegó a Hacienda.' }])
    return { estado: 'no_enviada', mensaje: 'El envío anterior no llegó a Hacienda. Ya puedes volver a presentarla.' }
  }

  let csv = ya?.csv ?? null, url: string | null = null
  if (!csv) {
    try {
      const r = await d.hacienda.presentar(d.material, { modelo: '100', ejercicio: f.ejercicio, periodo: '0A', fichero: xml, firmante: d.firmante })
      if (!r.ok) {
        await d.cerrar(e.id, 'rechazada', null, r.errores)
        return { estado: 'rechazada', mensaje: `Hacienda no la ha admitido: ${r.errores.map((x) => x.texto).join(' ').slice(0, 400)}`, errores: r.errores }
      }
      csv = r.csv; url = r.urlPdf
    } catch (x) {
      // Con el certificado roto no ha salido de aquí; con cualquier otra cosa no se sabe.
      if (x instanceof LlamadaFallida && x.motivo === 'certificado') {
        await d.cerrar(e.id, 'rechazada', null, [{ codigo: 'CERTIFICADO', texto: 'No se puede usar el certificado del despacho.' }])
        return { estado: 'no_enviada', mensaje: 'No se puede usar el certificado del despacho. No se ha enviado nada.' }
      }
      await d.cerrar(e.id, 'sin_saber', null, null)
      return { estado: 'sin_saber', mensaje: NO_SE_SABE }
    }
  }
  await d.cerrar(e.id, 'presentada', csv, null)
  try {
    const p = await d.hacienda.pdf(url ?? d.hacienda.urlPdfDeCsv(csv))
    if (p.ok) { await d.guardarPdf(e.id, csv, p.pdf); return { estado: 'presentada', mensaje: 'Presentada, con su justificante guardado.', csv } }
  } catch { /* la renta ya está presentada: solo falta el PDF */ }
  return { estado: 'presentada', mensaje: 'Presentada. Hacienda no ha dado ahora el PDF del justificante.', csv }
}
