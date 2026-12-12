// tests/conta/erp10/pdfLigero.test.ts
//
// A20v · La copia del PDF que sube a ERP10: más ligera y la misma. Una factura de QBO con un logo grande (jsPDF lo
// guarda sin comprimir) pasa de varios MB a mucho menos; el texto es el mismo y la imagen, descomprimida, son los mismos
// bytes. Lo que no entiende, lo devuelve tal cual.

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { unzlibSync, zlibSync } from 'fflate'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { pdfLigero } from '../../../supabase/functions/_shared/pdfLigero'

// Un PNG RGB de verdad (IHDR, IDAT, IEND), con zonas de color como un logo.
function png(ancho: number, alto: number): Uint8Array {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const trozo = (tipo: string, datos: Uint8Array) => {
    const t = new Uint8Array(8 + datos.length + 4); const v = new DataView(t.buffer)
    v.setUint32(0, datos.length); t.set([...tipo].map((c) => c.charCodeAt(0)), 4); t.set(datos, 8)
    v.setUint32(8 + datos.length, crc(t.subarray(4, 8 + datos.length))); return t
  }
  const crudo = new Uint8Array(alto * (1 + ancho * 3))
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const i = y * (1 + ancho * 3) + 1 + x * 3
    const zona = ((x >> 5) + (y >> 5)) % 3
    crudo[i] = zona === 0 ? 20 : 240; crudo[i + 1] = zona === 1 ? 90 : 200; crudo[i + 2] = (x >> 3) & 1 ? 255 : 0
  }
  const ihdr = new Uint8Array(13); const v = new DataView(ihdr.buffer)
  v.setUint32(0, ancho); v.setUint32(4, alto); ihdr.set([8, 2, 0, 0, 0], 8)
  const partes = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr), trozo('IDAT', zlibSync(crudo)), trozo('IEND', new Uint8Array())]
  const r = new Uint8Array(partes.reduce((a, p) => a + p.length, 0)); let o = 0
  for (const p of partes) { r.set(p, o); o += p.length }
  return r
}
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64')
const texto = async (pdf: Uint8Array) => {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: false }).promise
  return ((await (await doc.getPage(1)).getTextContent()).items as { str?: string }[]).map((x) => x.str ?? '').join(' ')
}
const lat = (b: Uint8Array) => new TextDecoder('latin1').decode(b)
/** Los bytes de la imagen (XObject /Image), sin comprimir. */
function imagen(pdf: Uint8Array): Uint8Array {
  const t = lat(pdf)
  const m = /\/Subtype \/Image[\s\S]*?\/Length (\d+)[\s\S]*?>>\s*stream\r?\n/.exec(t)!
  const ini = m.index + m[0].length
  const datos = pdf.subarray(ini, ini + Number(m[1]))
  return /\/Subtype \/Image[^]*?\/Filter \/FlateDecode/.test(t.slice(m.index, ini)) ? unzlibSync(datos) : datos
}

describe('A20v · el PDF que sube a ERP10, comprimido sin perder nada', () => {
  it('una factura con un logo grande: mucho más ligera, el mismo texto y la misma imagen', async () => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    doc.text('Factura 2026/1/2750 · 84,70 €', 20, 20)
    doc.addImage(b64(png(1000, 400)), 'PNG', 20, 30, 80, 30)
    const pdf = new Uint8Array(doc.output('arraybuffer') as ArrayBuffer)
    const ligero = await pdfLigero(pdf)
    expect(pdf.length).toBeGreaterThan(1_000_000)
    expect(ligero.length).toBeLessThan(pdf.length / 5)
    expect(await texto(ligero)).toBe(await texto(pdf))
    expect(imagen(ligero)).toEqual(imagen(pdf))
    expect(lat(ligero).startsWith('%PDF-')).toBe(true)
  }, 30_000)
  it('lo que no es un PDF de jsPDF vuelve tal cual', async () => {
    const raro = new TextEncoder().encode('esto no es un PDF')
    expect(await pdfLigero(raro)).toBe(raro)
  })
})
