// tests/unit/modules/conta/r23n/logoDePrueba.ts
//
// A11 · Un logo de prueba inventado: un PNG de verdad (se puede abrir y dibujar), de un color liso con una franja, del ancho y
// el alto que se pidan. Sin librerías: la cabecera, el IHDR, los datos comprimidos con zlib y el IEND, cada uno con su CRC.

import { deflateSync } from 'node:zlib'

const TABLA = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = TABLA[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

function trozo(tipo: string, datos: Uint8Array): Uint8Array {
  const t = new TextEncoder().encode(tipo)
  const out = new Uint8Array(12 + datos.length)
  const v = new DataView(out.buffer)
  v.setUint32(0, datos.length); out.set(t, 4); out.set(datos, 8)
  v.setUint32(8 + datos.length, crc(out.subarray(4, 8 + datos.length)))
  return out
}

/** Un PNG RGB de `ancho` × `alto`, en base64 (sin «data:…,»): fondo azul oscuro con una franja verde en la mitad de abajo. */
export function pngDePrueba(ancho: number, alto: number): string {
  const ihdr = new Uint8Array(13)
  const v = new DataView(ihdr.buffer)
  v.setUint32(0, ancho); v.setUint32(4, alto); ihdr[8] = 8; ihdr[9] = 2 // 8 bits, RGB
  const crudo = new Uint8Array(alto * (1 + ancho * 3))
  for (let y = 0; y < alto; y++) {
    const fila = y * (1 + ancho * 3)
    for (let x = 0; x < ancho; x++) {
      const abajo = y > alto * 0.55 && y < alto * 0.8 && x > ancho * 0.08 && x < ancho * 0.92
      const [r, g, b] = abajo ? [0x0e, 0x6f, 0x6b] : [0x0e, 0x22, 0x40]
      crudo.set([r, g, b], fila + 1 + x * 3)
    }
  }
  const firma = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const partes = [firma, trozo('IHDR', ihdr), trozo('IDAT', new Uint8Array(deflateSync(crudo))), trozo('IEND', new Uint8Array())]
  return Buffer.concat(partes.map((p) => Buffer.from(p))).toString('base64')
}

/** Solo la cabecera de un JPEG (SOI, un APP0 y el SOF0 con su alto y su ancho): basta para leer sus medidas. */
export function cabeceraJpeg(ancho: number, alto: number): string {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, alto >> 8, alto & 0xff, ancho >> 8, ancho & 0xff, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]
  return Buffer.from([0xff, 0xd8, ...app0, ...sof0, 0xff, 0xd9]).toString('base64')
}
