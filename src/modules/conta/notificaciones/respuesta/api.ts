// src/modules/conta/notificaciones/respuesta/api.ts
//
// REQ1 · Lo que la contestación pide a la base (20261230T2230_4ujgub_req1_requerimiento) y bajar su expediente. Nada de aquí envía ni presenta.
import { excelHojas } from '@/modules/conta/libros/exportar'
import { crearZip, nombresUnicos, type FicheroZip } from '@/modules/conta/lib/zip'
import { rpc } from '@/modules/conta/services/bd'
import { documentosDeFacturas } from '@/modules/conta/services/librosService'
import { getReceiptFileUrl } from '@/modules/supply/services/goodsReceiptService'
import { filasExcel, paraBajar, type Expediente, type Respuesta } from './modelo'

export const leerRespuesta = (id: string) => rpc<Respuesta>('conta_cyn_respuesta_ver', { p_notificacion: id })
export const pedirRespuesta = (id: string, rehacer: boolean) => rpc<string>('conta_cyn_respuesta_pedir', { p_notificacion: id, p_rehacer: rehacer })
export const guardarBorrador = (id: string, texto: string) => rpc<string>('conta_cyn_respuesta_escribir', { p_notificacion: id, p_texto: texto })

const nombreDe = (e: Expediente) => `${e.empresa?.nombre ?? 'cliente'} ${e.ejercicio ?? ''}`.replace(/[^\p{L}\p{N} .-]+/gu, ' ').trim()

export function bajarExcel(e: Expediente): string {
  const nombre = `Facturas ${nombreDe(e)}.xlsx`
  if (!excelHojas(nombre, [{ nombre: 'RECIBIDAS', filas: filasExcel(e, 'recibida') }, { nombre: 'EMITIDAS', filas: filasExcel(e, 'emitida') }])) throw new Error('No se ha podido hacer el Excel.')
  return `Bajado: ${nombre}, con ${e.facturas?.length ?? 0} facturas.`
}

const MAX_ZIP = 500
export async function bajarDocumentos(e: Expediente): Promise<string> {
  const ids = paraBajar(e)
  if (!e.empresa || !ids.length) throw new Error('No hay ningún documento que bajar.')
  const docs = await documentosDeFacturas(e.empresa.account_id, ids.slice(0, MAX_ZIP))
  const nombres = nombresUnicos(docs.map((d) => `${(d.numero ?? d.id).replace(/[\\/:*?"<>|]+/g, '-')}${(/\.[a-z0-9]{2,5}(?=$|\?)/i.exec(d.url) ?? ['.pdf'])[0]}`))
  const ficheros: FicheroZip[] = [], fallidos: string[] = []
  for (const [i, d] of docs.entries()) {
    try {
      const url = await getReceiptFileUrl(d.url), r = url ? await fetch(url) : null
      if (!r?.ok) throw new Error()
      ficheros.push({ nombre: nombres[i], datos: new Uint8Array(await r.arrayBuffer()) })
    } catch { fallidos.push(nombres[i]) }
  }
  if (!ficheros.length) throw new Error('No se ha podido bajar ningún documento.')
  const zip = crearZip(fallidos.length ? [{ nombre: 'no se han podido bajar.txt', datos: new TextEncoder().encode(fallidos.join('\r\n')) }, ...ficheros] : ficheros)
  const url = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: 'application/zip' })), enlace = document.createElement('a')
  enlace.href = url; enlace.download = `Documentos ${nombreDe(e)}.zip`; enlace.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return `Bajados ${ficheros.length} de ${ids.length} documentos en un zip.${fallidos.length ? ` ${fallidos.length} no se han podido bajar: van en una lista dentro.` : ''}${ids.length > MAX_ZIP ? ` Son los primeros ${MAX_ZIP}: baja el resto desde Libros.` : ''}`
}
