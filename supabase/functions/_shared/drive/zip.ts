// supabase/functions/_shared/drive/zip.ts
//
// CTL1 · Abrir un ZIP que manda un cliente. Puro, sin librerías (tests/conta/ctl1/). Se lee el índice del final y cada fichero se
// descomprime cuando se pide, uno a uno: la memoria de la función es poca. Un ZIP con clave, partido o roto no se adivina: se dice.

export interface EntradaZip { nombre: string; metodo: number; cifrado: boolean; comprimido: number; tamano: number; crc: number; sitio: number }
export class FalloZip extends Error { constructor(public tipo: 'clave' | 'roto' | 'grande', mensaje: string) { super(mensaje) } }

// Los nombres sin la marca de UTF-8 vienen en la tabla del MS-DOS (437): aquí, lo que se usa en español.
const ALTAS = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»'
function texto(b: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { return [...b].map((c) => (c < 128 ? String.fromCharCode(c) : ALTAS[c - 128] ?? '_')).join('') }
}

/** Lo que trae el ZIP, sin descomprimir nada. */
export function leerZip(z: Uint8Array): EntradaZip[] {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength)
  let fin = -1
  for (let i = z.length - 22; i >= 0 && i >= z.length - 22 - 65535; i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break }
  if (fin < 0) throw new FalloZip('roto', 'El ZIP está cortado o no es un ZIP.')
  const cuantas = v.getUint16(fin + 10, true)
  let p = v.getUint32(fin + 16, true)
  if (cuantas === 0xffff || p === 0xffffffff || v.getUint16(fin + 4, true) !== 0) throw new FalloZip('grande', 'El ZIP es demasiado grande o va partido en trozos.')
  const r: EntradaZip[] = []
  for (let n = 0; n < cuantas; n++) {
    if (p + 46 > z.length || v.getUint32(p, true) !== 0x02014b50) throw new FalloZip('roto', 'El índice del ZIP está roto.')
    const largo = v.getUint16(p + 28, true)
    if (p + 46 + largo > z.length) throw new FalloZip('roto', 'El índice del ZIP está roto.')
    r.push({
      nombre: texto(z.subarray(p + 46, p + 46 + largo)).replace(/\\/g, '/'), metodo: v.getUint16(p + 10, true), cifrado: (v.getUint16(p + 8, true) & 1) === 1,
      crc: v.getUint32(p + 16, true), comprimido: v.getUint32(p + 20, true), tamano: v.getUint32(p + 24, true), sitio: v.getUint32(p + 42, true),
    })
    p += 46 + largo + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
  }
  return r
}

/** Las carpetas y lo que mete el ordenador de quien lo hizo (Mac, Windows, Office) no son documentos. */
export const esRelleno = (nombre: string) => nombre.endsWith('/') || /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$|\._|~\$)/i.test(nombre)

const TABLA = new Uint32Array(256).map((_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c })
function crc32(b: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Un fichero del ZIP. Se para en cuanto pasa de `max`, diga lo que diga el índice. */
export async function sacarDelZip(z: Uint8Array, e: EntradaZip, max: number): Promise<Uint8Array> {
  if (e.cifrado) throw new FalloZip('clave', 'El ZIP tiene contraseña.')
  if (e.tamano > max) throw new FalloZip('grande', 'Es demasiado grande.')
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength)
  if (e.sitio + 30 > z.length || v.getUint32(e.sitio, true) !== 0x04034b50) throw new FalloZip('roto', 'El ZIP está roto.')
  const desde = e.sitio + 30 + v.getUint16(e.sitio + 26, true) + v.getUint16(e.sitio + 28, true)
  if (desde + e.comprimido > z.length) throw new FalloZip('roto', 'El ZIP está cortado.')
  const datos = z.subarray(desde, desde + e.comprimido)
  let fuera: Uint8Array
  if (e.metodo === 0) fuera = datos.slice()
  else if (e.metodo === 8) {
    fuera = new Uint8Array(e.tamano)
    let n = 0
    try {
      const lector = new Blob([datos as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
      for (;;) {
        const { done, value } = await lector.read()
        if (done) break
        if (n + value.length > fuera.length) { await lector.cancel().catch(() => {}); throw new FalloZip('roto', 'El ZIP no dice la verdad sobre lo que trae.') }
        fuera.set(value, n); n += value.length
      }
    } catch (x) { throw x instanceof FalloZip ? x : new FalloZip('roto', 'El ZIP está roto.') }
    if (n !== e.tamano) throw new FalloZip('roto', 'El ZIP está cortado.')
  } else throw new FalloZip('roto', 'El ZIP usa una compresión que Sumied no sabe abrir.')
  if (crc32(fuera) !== e.crc) throw new FalloZip('roto', 'El contenido del ZIP está dañado.')
  return fuera
}
