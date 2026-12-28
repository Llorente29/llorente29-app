// supabase/functions/_shared/drive/adjunto.ts
//
// GDR1e · Traer un adjunto de Gmail sin agotar la memoria de la función (546 «Memory limit exceeded», 27 y 28/12). Gmail lo
// manda como JSON con el fichero en base64url dentro de «data». Antes se pasaba a texto, se copiaba tres veces y
// `Uint8Array.from` hacía además una lista con cada carácter: cientos de MB para un PDF de 9 MB. Aquí se descodifica sobre
// los mismos bytes de la respuesta (lo descodificado ocupa menos que lo escrito, así que nunca se pisa lo que falta por leer).

import type { Fetch } from './lector.ts'

/** Lo que se baja como mucho en una pasada; lo que no quepa sigue en la siguiente (cada 5 min). */
export const MAX_BYTES_PASADA = 30 * 1024 * 1024

/** ¿Cabe este adjunto en lo que queda de pasada? El primero cabe siempre: si no, un correo no avanzaría nunca. */
export const cabeEnLaPasada = (bajados: number, tamano: number) => bajados === 0 || bajados + tamano <= MAX_BYTES_PASADA

const VALOR = new Int8Array(256).fill(-1)
'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'.split('').forEach((c, i) => { VALOR[c.charCodeAt(0)] = i })
VALOR['-'.charCodeAt(0)] = 62; VALOR['+'.charCodeAt(0)] = 62
VALOR['_'.charCodeAt(0)] = 63; VALOR['/'.charCodeAt(0)] = 63

const COMILLAS = 34

/** Dónde empieza y acaba el texto de «data» dentro del JSON, o null si no viene. */
function tramoDeData(b: Uint8Array): [number, number] | null {
  const clave = [COMILLAS, 100, 97, 116, 97, COMILLAS] // "data"
  for (let i = 0; i + clave.length <= b.length; i++) {
    if (!clave.every((c, j) => b[i + j] === c)) continue
    let k = i + clave.length
    while (k < b.length && b[k] <= 32) k++
    if (b[k] !== 58) continue // «:»; si no, es un valor que dice "data", no la clave
    k++
    while (k < b.length && b[k] <= 32) k++
    if (b[k] !== COMILLAS) return null
    const fin = b.indexOf(COMILLAS, k + 1)
    return fin < 0 ? null : [k + 1, fin]
  }
  return null
}

/** Los bytes del fichero, escritos al principio de `json` (se reutiliza su memoria). null = la respuesta no trae fichero. */
export function descodificarData(json: Uint8Array): Uint8Array | null {
  const tramo = tramoDeData(json)
  if (!tramo) return null
  let n = 0, acumulado = 0, bits = 0
  for (let i = tramo[0]; i < tramo[1]; i++) {
    const v = VALOR[json[i]]
    if (v < 0) continue // «=», «\n» o espacios
    acumulado = ((acumulado << 6) | v) & 0xffffff
    bits += 6
    if (bits >= 8) { bits -= 8; json[n++] = (acumulado >> bits) & 255 }
  }
  return n ? json.subarray(0, n) : null
}

/** Un `fetch` cuya respuesta buena ya viene descodificada en `json()`: así `gmail()` sigue tipificando los fallos igual. */
export const fetchDeAdjunto = (f: Fetch): Fetch => async (url, init) => {
  const res = await f(url, init)
  if (!res.ok) return res
  const bytes = descodificarData(new Uint8Array(await res.arrayBuffer()))
  return { ok: true, status: res.status, json: () => Promise.resolve({ bytes }) } as unknown as Response
}
