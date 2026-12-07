// src/modules/conta/nucleo/listado/documentos.ts
//
// E4c (06/12) · La «Descarga de documentos» del libro de requerimientos de ERP10 (E-Facturas expedidas, R-Facturas
// recibidas): un ZIP con los documentos que Sumied tiene guardados de las facturas que salen en el listado (el periodo y
// los filtros puestos), y un índice.txt con las que no tienen documento o no se han podido bajar. Lo mismo que el zip del
// Formato AEAT (RegistroIva.tsx), para cualquier periodo y para los dos libros. «Ruta de descarga de documentos» no: el
// navegador lo deja en su carpeta de descargas.

import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import { crearZip, nombresUnicos, type FicheroZip } from '@/modules/conta/lib/zip'
import { urlDeDocumento, type DocumentoGuardado } from './servicio'

const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
const extension = (ruta: string) => { const m = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(ruta); return m ? `.${m[1].toLowerCase()}` : '.pdf' }

/** El nombre de cada documento dentro del ZIP: «2026-03-05 F-2900 Cliente Uno.pdf» (únicos). Puro. */
export function nombresEnElZip(facturas: readonly AnotacionLibro[], docs: ReadonlyMap<string, DocumentoGuardado>): string[] {
  return nombresUnicos(facturas.map((a) => {
    const numero = [a.series, a.number].filter(Boolean).join('-') || 'sin número'
    const quien = (a.counterpartName ?? '').trim().slice(0, 40)
    return `${a.issueDate} ${numero}${quien ? ` ${quien}` : ''}${extension(docs.get(a.entryId)?.ruta ?? '')}`
  }))
}

/** El índice del ZIP: cuántas hay, cuántas van dentro y cuáles faltan (sin documento o sin poder bajarse). Puro. */
export function indiceDelZip(titulo: string, desde: string, hasta: string, facturas: readonly AnotacionLibro[], conDoc: number, dentro: number, faltan: readonly AnotacionLibro[], fallidos: readonly string[]): string {
  const linea = (a: AnotacionLibro) => `${ddmmaaaa(a.issueDate)}\t${[a.series, a.number].filter(Boolean).join('-') || 'sin número'}\t${a.counterpartTaxId ?? ''}\t${a.counterpartName ?? ''}`
  return [
    `${titulo}: documentos de las facturas del ${ddmmaaaa(desde)} al ${ddmmaaaa(hasta)}.`,
    `Facturas en el listado: ${facturas.length}. Con documento guardado en Sumied: ${conDoc}. Dentro del ZIP: ${dentro}.`,
    ...(faltan.length ? ['', 'Sin documento guardado en Sumied (fecha, número, NIF, nombre):', ...faltan.map(linea)] : []),
    ...(fallidos.length ? ['', 'Con documento, pero no se han podido bajar:', ...fallidos] : []),
  ].join('\r\n')
}

/**
 * Baja los documentos de las facturas y los mete en un ZIP (lo descarga el navegador). `avance` dice por dónde va.
 * Devuelve la frase de lo que ha pasado.
 */
export async function bajarDocumentos(o: {
  titulo: string; desde: string; hasta: string; facturas: readonly AnotacionLibro[]; docs: ReadonlyMap<string, DocumentoGuardado>; avance: (t: string) => void
}): Promise<string> {
  const vivas = o.facturas.filter((a) => !a.voidedAt)
  if (!vivas.length) return 'No hay facturas en el listado: no hay documentos que bajar.'
  const con = vivas.filter((a) => o.docs.has(a.entryId))
  const faltan = vivas.filter((a) => !o.docs.has(a.entryId))
  const nombres = nombresEnElZip(con, o.docs)
  const ficheros: FicheroZip[] = []
  const fallidos: string[] = []
  for (const [i, a] of con.entries()) {
    o.avance(`Bajando ${i + 1} de ${con.length}…`)
    try {
      const url = await urlDeDocumento(o.docs.get(a.entryId)!)
      if (!url) throw new Error('sin enlace')
      const r = await fetch(url)
      if (!r.ok) throw new Error(String(r.status))
      ficheros.push({ nombre: nombres[i], datos: new Uint8Array(await r.arrayBuffer()) })
    } catch { fallidos.push(nombres[i]) }
  }
  const indice = indiceDelZip(o.titulo, o.desde, o.hasta, vivas, con.length, ficheros.length, faltan, fallidos)
  const zip = crearZip([{ nombre: 'indice.txt', datos: new TextEncoder().encode(indice) }, ...ficheros])
  const nombre = `${o.titulo} ${o.desde.split('-').reverse().join('-')} a ${o.hasta.split('-').reverse().join('-')} · documentos.zip`.replace(/[\\/:*?"<>|]+/g, '_')
  const url = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: 'application/zip' }))
  const enlace = document.createElement('a')
  enlace.href = url; enlace.download = nombre; enlace.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return `Bajado: ${nombre}, con ${ficheros.length} de ${vivas.length} ${vivas.length === 1 ? 'factura' : 'facturas'}${faltan.length ? `; ${faltan.length} sin documento guardado en Sumied` : ''}${fallidos.length ? `; ${fallidos.length} no se han podido bajar` : ''} (la lista, en indice.txt).`
}
