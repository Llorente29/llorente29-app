// supabase/functions/_shared/factura/logoLigero.ts
//
// EL LOGO, AL TAMAÑO QUE SE IMPRIME (25/12). En el servidor, jsPDF abre el PNG entero y lo vuelve a comprimir en CADA factura: con un
// logo de miles de píxeles el PDF pesa megas (los de Anny, 3,9 MB) y no cabe en los 2 segundos de procesador de una función. Aquí se reduce
// UNA vez por llamada a cuatro veces la caja en que se pinta (128 px de alto y hasta 4:1, logo.ts), unos 380 puntos por pulgada: en el papel
// se ve igual. Un logo que ya es pequeño, un JPEG o un PNG que no se entiende salen tal cual. Sin dependencias.

import { medidasDelLogo, type LogoEmpresa } from './logo.ts'

const ALTO = 512, ANCHO = 2048
const FIRMA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** Muestras por píxel de cada tipo de color de un PNG. */
const MUESTRAS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }
/** Las siete pasadas de un PNG entrelazado (columna, fila, salto de columna, salto de fila); sin entrelazar, una sola. */
const PASADAS = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]

function deBase64(s: string): Uint8Array {
  const bin = atob(s.replace(/^data:[^,]*,/, '').replace(/\s+/g, ''))
  const u = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i)
  return u
}
function aBase64(b: Uint8Array): string {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}
async function pasar(b: Uint8Array, por: { readable: ReadableStream; writable: WritableStream }): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(por as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer())
}

/** Los píxeles de un PNG, en RGBA de 8 bits. */
async function abrirPng(b: Uint8Array): Promise<{ ancho: number; alto: number; px: Uint8Array; opaco: boolean }> {
  if (FIRMA.some((x, i) => b[i] !== x)) throw new Error('no es un PNG')
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let ancho = 0, alto = 0, bits = 0, tipo = 0, entrelazado = 0, paleta: Uint8Array | null = null, trans: Uint8Array | null = null
  const datos: Uint8Array[] = []
  for (let i = 8; i + 8 <= b.length;) {
    const largo = v.getUint32(i), nombre = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]), d = b.subarray(i + 8, i + 8 + largo)
    if (nombre === 'IHDR') { ancho = v.getUint32(i + 8); alto = v.getUint32(i + 12); bits = d[8]; tipo = d[9]; entrelazado = d[12] }
    else if (nombre === 'PLTE') paleta = d
    else if (nombre === 'tRNS') trans = d
    else if (nombre === 'IDAT') datos.push(d)
    else if (nombre === 'IEND') break
    i += 12 + largo
  }
  const muestras = MUESTRAS[tipo]
  if (!muestras || !ancho || !alto || ![1, 2, 4, 8, 16].includes(bits) || (tipo === 3 && !paleta)) throw new Error('PNG que no se entiende')
  const junto = new Uint8Array(datos.reduce((t, x) => t + x.length, 0))
  let en = 0
  for (const d of datos) { junto.set(d, en); en += d.length }
  const crudo = await pasar(junto, new DecompressionStream('deflate'))
  const px = new Uint8Array(ancho * alto * 4)
  const bpp = Math.max(1, (muestras * bits) >> 3), tope = (1 << bits) - 1
  let opaco = true, p = 0
  for (const [x0, y0, dx, dy] of entrelazado ? PASADAS : [[0, 0, 1, 1]]) {
    const w = Math.ceil((ancho - x0) / dx), h = Math.ceil((alto - y0) / dy)
    if (w <= 0 || h <= 0) continue
    const fila = Math.ceil((w * muestras * bits) / 8)
    let antes: Uint8Array = new Uint8Array(fila)
    for (let y = 0; y < h; y++) {
      const filtro = crudo[p++], f = crudo.subarray(p, p + fila)
      p += fila
      if (f.length < fila) throw new Error('PNG cortado')
      // El filtro de la fila, deshecho.
      if (filtro === 1) for (let i = bpp; i < fila; i++) f[i] += f[i - bpp]
      else if (filtro === 2) for (let i = 0; i < fila; i++) f[i] += antes[i]
      else if (filtro === 3) for (let i = 0; i < fila; i++) f[i] += ((i >= bpp ? f[i - bpp] : 0) + antes[i]) >> 1
      else if (filtro === 4) {
        for (let i = 0; i < fila; i++) {
          const a = i >= bpp ? f[i - bpp] : 0, c = i >= bpp ? antes[i - bpp] : 0, up = antes[i]
          const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c)
          f[i] += pa <= pb && pa <= pc ? a : pb <= pc ? up : c
        }
      }
      antes = f
      let o = ((y0 + y * dy) * ancho + x0) * 4
      for (let x = 0; x < w; x++, o += dx * 4) {
        let r: number, g: number, z: number, a = 255
        if (bits >= 8) {
          const k = x * bpp, paso = bits >> 3
          const m = f[k]
          if (tipo === 3) { r = paleta![m * 3]; g = paleta![m * 3 + 1]; z = paleta![m * 3 + 2]; if (trans && m < trans.length) a = trans[m] }
          else if (tipo === 0 || tipo === 4) { r = g = z = m; if (tipo === 4) a = f[k + paso] }
          else { r = m; g = f[k + paso]; z = f[k + 2 * paso]; if (tipo === 6) a = f[k + 3 * paso] }
          // Un color suelto declarado transparente (tRNS sin paleta).
          if (trans && tipo !== 3 && a === 255) {
            const es = (j: number, n: number) => (paso === 2 ? f[k + j * 2] === trans![n * 2] && f[k + j * 2 + 1] === trans![n * 2 + 1] : f[k + j] === trans![n * 2 + 1])
            if (tipo === 0 ? es(0, 0) : es(0, 0) && es(1, 1) && es(2, 2)) a = 0
          }
        } else {
          const m = (f[(x * bits) >> 3] >> (8 - bits - ((x * bits) & 7))) & tope
          if (tipo === 3) { r = paleta![m * 3]; g = paleta![m * 3 + 1]; z = paleta![m * 3 + 2]; if (trans && m < trans.length) a = trans[m] }
          else { r = g = z = Math.round((m * 255) / tope); if (trans && m === ((trans[0] << 8) | trans[1])) a = 0 }
        }
        px[o] = r; px[o + 1] = g; px[o + 2] = z; px[o + 3] = a
        if (a !== 255) opaco = false
      }
    }
  }
  return { ancho, alto, px, opaco }
}

/** A la medida pedida: cada píxel nuevo es la media de los que tapa (el color, con el peso de su transparencia). */
function reducir(o: { ancho: number; alto: number; px: Uint8Array }, w: number, h: number): Uint8Array {
  const r = new Uint8Array(w * h * 4), sx = o.ancho / w, sy = o.alto / h
  for (let y = 0; y < h; y++) {
    const y1 = Math.floor(y * sy), y2 = Math.max(y1 + 1, Math.min(o.alto, Math.floor((y + 1) * sy)))
    for (let x = 0; x < w; x++) {
      const x1 = Math.floor(x * sx), x2 = Math.max(x1 + 1, Math.min(o.ancho, Math.floor((x + 1) * sx)))
      let cr = 0, cg = 0, cb = 0, ca = 0
      for (let j = y1; j < y2; j++) {
        for (let k = (j * o.ancho + x1) * 4, fin = (j * o.ancho + x2) * 4; k < fin; k += 4) {
          const a = o.px[k + 3]
          cr += o.px[k] * a; cg += o.px[k + 1] * a; cb += o.px[k + 2] * a; ca += a
        }
      }
      const i = (y * w + x) * 4
      if (ca) { r[i] = Math.round(cr / ca); r[i + 1] = Math.round(cg / ca); r[i + 2] = Math.round(cb / ca) }
      r[i + 3] = Math.round(ca / ((y2 - y1) * (x2 - x1)))
    }
  }
  return r
}

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
function trozo(nombre: string, d: Uint8Array): Uint8Array {
  const t = new Uint8Array(12 + d.length), v = new DataView(t.buffer)
  v.setUint32(0, d.length)
  for (let i = 0; i < 4; i++) t[4 + i] = nombre.charCodeAt(i)
  t.set(d, 8)
  let c = 0xffffffff
  for (let i = 4; i < 8 + d.length; i++) c = CRC[(c ^ t[i]) & 0xff] ^ (c >>> 8)
  v.setUint32(8 + d.length, (c ^ 0xffffffff) >>> 0)
  return t
}

/** Un PNG de 8 bits: con transparencia, RGBA; sin ella, RGB. */
async function hacerPng(px: Uint8Array, w: number, h: number, opaco: boolean): Promise<Uint8Array> {
  const n = opaco ? 3 : 4, fila = w * n + 1, crudo = new Uint8Array(fila * h)
  for (let y = 0; y < h; y++) {
    // Filtro «el de la izquierda»: comprime bien y es barato.
    crudo[y * fila] = 1
    for (let x = 0; x < w; x++) for (let k = 0; k < n; k++) crudo[y * fila + 1 + x * n + k] = px[(y * w + x) * 4 + k] - (x ? px[(y * w + x - 1) * 4 + k] : 0)
  }
  const cab = new Uint8Array(13), v = new DataView(cab.buffer)
  v.setUint32(0, w); v.setUint32(4, h); cab[8] = 8; cab[9] = opaco ? 2 : 6
  const partes = [new Uint8Array(FIRMA), trozo('IHDR', cab), trozo('IDAT', await pasar(crudo, new CompressionStream('deflate'))), trozo('IEND', new Uint8Array())]
  const r = new Uint8Array(partes.reduce((t, x) => t + x.length, 0))
  let en = 0
  for (const x of partes) { r.set(x, en); en += x.length }
  return r
}

/** Los ya reducidos, por su ruta (lleva la huella del fichero: la misma ruta es siempre el mismo logo). */
const hechos = new Map<string, string>()

/** El mismo logo, como mucho a 512 px de alto y 2048 de ancho. Nunca falla: si no se puede reducir, el de siempre. */
export async function logoLigero<L extends LogoEmpresa | null>(logo: L, ruta?: string | null): Promise<L> {
  if (!logo || logo.formato !== 'PNG') return logo
  const hecho = ruta ? hechos.get(ruta) : undefined
  if (hecho) return { ...logo, base64: hecho }
  const m = medidasDelLogo(logo)
  if (!m) return logo
  const s = Math.max(m.alto / ALTO, m.ancho / ANCHO)
  if (s <= 1) return logo
  try {
    const o = await abrirPng(deBase64(logo.base64))
    const w = Math.max(1, Math.round(o.ancho / s)), h = Math.max(1, Math.round(o.alto / s))
    const base64 = aBase64(await hacerPng(reducir(o, w, h), w, h, o.opaco))
    if (ruta) hechos.set(ruta, base64)
    return { ...logo, base64 }
  } catch (e) {
    console.error('logo sin reducir:', e instanceof Error ? e.message : String(e))
    return logo
  }
}
