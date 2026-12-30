// supabase/functions/_shared/ficheroReal.ts
//
// DRV4 (30/12) · LO QUE ES UN FICHERO POR DENTRO, diga lo que diga su nombre o el correo que lo trajo. La IA rechaza un JPEG que dice ser PNG y un PDF
// con algo delante de «%PDF»; y un correo mal hecho manda un PDF como texto. Sin red ni base (tests/conta/drv4/).

import { Buffer } from 'node:buffer'

export type Real = { tipo: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp'; bytes: Uint8Array }

const PDF = [0x25, 0x50, 0x44, 0x46] // %PDF
/** Un PDF puede llevar algo delante (saltos de línea, cabeceras del correo): la norma deja buscarlo en los primeros 1.024 bytes. */
const HASTA = 1024

const empieza = (b: Uint8Array, x: readonly number[], en = 0) => x.every((v, i) => b[en + i] === v)
const letras = (b: Uint8Array, desde: number, hasta: number) => String.fromCharCode(...b.subarray(desde, hasta))

/** El tipo de verdad y los bytes que se pueden leer, o null si no es ni un PDF ni una foto de las que se leen. */
export function ficheroReal(b: Uint8Array): Real | null {
  if (empieza(b, [0xff, 0xd8, 0xff])) return { tipo: 'image/jpeg', bytes: b }
  if (empieza(b, [0x89, 0x50, 0x4e, 0x47])) return { tipo: 'image/png', bytes: b }
  if (letras(b, 0, 4) === 'RIFF' && letras(b, 8, 12) === 'WEBP') return { tipo: 'image/webp', bytes: b }
  for (let i = 0; i < Math.min(HASTA, b.length - 3); i++) if (empieza(b, PDF, i)) return { tipo: 'application/pdf', bytes: i ? b.subarray(i) : b }
  // El PDF sin descodificar, tal como viaja en un correo.
  if (letras(b, 0, 16).trimStart().startsWith('JVBERi0')) {
    const d = new Uint8Array(Buffer.from(Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('latin1'), 'base64'))
    if (empieza(d, PDF)) return { tipo: 'application/pdf', bytes: d }
  }
  return null
}

/** En base64, de una vez. Letra a letra, la cadena de un PDF de 7 MB agotaba la memoria de la función («Memory limit exceeded») y no se leía nunca. */
export const enBase64 = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('base64')
