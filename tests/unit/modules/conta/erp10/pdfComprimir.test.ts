// tests/unit/modules/conta/erp10/pdfComprimir.test.ts
// API1b · El PDF de la factura pesa 3,9 MB (el logo en bruto) y ERP10 solo admite ~4 MB de cuerpo: se comprime sin perder nada.
import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { comprimirPdf } from '../../../../../supabase/functions/_shared/pdfComprimir'
import { reintentarPdf, subirPdf, TOPE_PDF_BYTES } from '../../../../../supabase/functions/_shared/erp10LibroApi'
import { subirPdfRecibida } from '../../../../../supabase/functions/_shared/erp10RecibidaApi'

/** Un PDF como los de Sumied: jsPDF sin comprimir, con una imagen grande de píxeles en bruto. */
function pdfConImagen(lado: number): Uint8Array {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const c = new Uint8ClampedArray(lado * lado * 4)
  for (let i = 0; i < c.length; i += 4) { c[i] = 14; c[i + 1] = 34; c[i + 2] = 64; c[i + 3] = (i / 4) % lado < lado / 2 ? 255 : 0 }
  doc.addImage({ data: c, width: lado, height: lado } as never, 'RGBA' as never, 10, 10, 40, 40)
  doc.text('Factura 2026/1/633', 20, 80)
  return new Uint8Array(doc.output('arraybuffer'))
}
const texto = (b: Uint8Array) => new TextDecoder('latin1').decode(b)

describe('comprimirPdf', () => {
  it('baja un PDF con imagen en bruto a una fracción, sigue siendo un PDF válido y no cambia sus objetos', async () => {
    const a = pdfConImagen(800)
    const b = await comprimirPdf(a)
    expect(a.length).toBeGreaterThan(1_500_000)
    expect(b.length).toBeLessThan(a.length / 10)
    const t = texto(b)
    expect(t.startsWith('%PDF-')).toBe(true)
    expect(t.trimEnd().endsWith('%%EOF')).toBe(true)
    // La xref apunta a cada objeto en su sitio.
    const xref = /xref\n0 (\d+)\n([\s\S]*?)trailer/.exec(t)!
    const n = Number(xref[1])
    const filas = xref[2].trim().split('\n').slice(1)
    expect(filas).toHaveLength(n - 1)
    filas.forEach((f, k) => { expect(t.slice(Number(f.slice(0, 10)), Number(f.slice(0, 10)) + String(k + 1).length + 6)).toBe(`${k + 1} 0 obj`) })
    expect(Number(/startxref\n(\d+)/.exec(t)![1])).toBe(t.lastIndexOf('xref\n0 ') )
    expect((t.match(/\/Filter \/FlateDecode/g) ?? []).length).toBeGreaterThan(0)
  })
  it('lo que no entiende (o ya es pequeño) lo devuelve tal cual', async () => {
    const chico = new Uint8Array(new jsPDF().output('arraybuffer'))
    expect(await comprimirPdf(chico)).toBe(chico)
    const raro = new TextEncoder().encode('no soy un pdf')
    expect(await comprimirPdf(raro)).toBe(raro)
  })
})

describe('subirPdf y reintentarPdf', () => {
  const llamadas: { Numero: number; NombreArchivo: string; Archivo: string }[] = []
  const falso = (o: { tiene?: boolean; status?: number } = {}) => ({
    emitidasEstimacion: async () => [{ Numero: 668 }],
    pdfEmitidaEstimacion: async () => ({ status: o.tiene ? 200 : 500, bytes: o.tiene ? 100 : 20, motivo: null }),
    subirPdfEmitidaEstimacion: async (d: { Numero: number; NombreArchivo: string; Archivo: string }) => { llamadas.push(d); return { status: o.status ?? 200, motivo: o.status && o.status !== 200 ? 'mal' : null } },
  })
  const d = { ejercicio: 2026, empresa: 1, actividad: 2, numero: 668, nombre: '2026/1/633' }

  it('sube el PDF comprimido: el de 3,9 MB entra', async () => {
    llamadas.length = 0
    const grande = pdfConImagen(1100)
    expect(grande.length).toBeGreaterThan(TOPE_PDF_BYTES)
    const r = await subirPdf(falso(), { ...d, bytes: grande })
    expect(r).toEqual({ pdf: 'subido' })
    expect(llamadas[0].NombreArchivo).toBe('2026_1_633.pdf')
    expect(llamadas[0].Archivo.length).toBeLessThan(TOPE_PDF_BYTES)
  })
  it('si aun comprimido pasa del tope, no lo intenta y lo dice', async () => {
    llamadas.length = 0
    const r = await subirPdf(falso(), { ...d, bytes: new Uint8Array(TOPE_PDF_BYTES + 10) }, 0)
    expect(r.pdf).toBe('fallo')
    expect(r.motivo).toMatch(/no admite más de/)
    expect(llamadas).toHaveLength(0)
  })
  it('si ERP10 rechaza el PDF a ratos, lo intenta hasta 3 veces', async () => {
    llamadas.length = 0
    let n = 0
    const a_ratos = { subirPdfEmitidaEstimacion: async (c: { Numero: number; NombreArchivo: string; Archivo: string }) => { llamadas.push(c); return { status: ++n < 3 ? 500 : 200, motivo: n < 3 ? 'mal' : null } } }
    expect(await subirPdf(a_ratos, { ...d, bytes: pdfConImagen(100) }, 0)).toEqual({ pdf: 'subido' })
    expect(llamadas).toHaveLength(3)
    llamadas.length = 0
    const siempre = { subirPdfEmitidaEstimacion: async (c: { Numero: number; NombreArchivo: string; Archivo: string }) => { llamadas.push(c); return { status: 500, motivo: 'mal' } } }
    expect((await subirPdf(siempre, { ...d, bytes: pdfConImagen(100) }, 0)).pdf).toBe('fallo')
    expect(llamadas).toHaveLength(3)
  })
  it('reintentar: si ERP10 ya lo tiene no lo sube; si no, lo sube; si no está la factura, lo dice', async () => {
    llamadas.length = 0
    const o = { actividad: 2, empresa: 1, pdfs: 0, pausaMs: 0, pdf: async () => pdfConImagen(100) }
    expect(await reintentarPdf(falso({ tiene: true }), { numero: '2026/1/633', fecha: '2026-12-08' }, o)).toEqual({ numero: '2026/1/633', pdf: 'ya_estaba' })
    expect(llamadas).toHaveLength(0)
    expect(await reintentarPdf(falso(), { numero: '2026/1/633', fecha: '2026-12-08' }, o)).toEqual({ numero: '2026/1/633', pdf: 'subido' })
    expect(llamadas[0].Numero).toBe(668)
    const sinFactura = { ...falso(), emitidasEstimacion: async () => [] }
    expect((await reintentarPdf(sinFactura, { numero: 'X', fecha: '2026-12-08' }, o)).pdf).toBe('no_esta')
    const r = await reintentarPdf(falso({ status: 500 }), { numero: '2026/1/633', fecha: '2026-12-08' }, o)
    expect(r.pdf).toBe('fallo')
  })
})

describe('SUB1 · el PDF de una recibida', () => {
  it('una tira larga de cifras dentro del PDF no lo eterniza: vuelve tal cual', async () => {
    const pdf = new TextEncoder().encode(`%PDF-1.4\n1 0 obj\n<< /Filter /X >>\nstream\n${'7'.repeat(200_000)}\nendstream\nendobj\nxref\n0 2\ntrailer\n<<>>\nstartxref\n9\n%%EOF\n`)
    expect(await comprimirPdf(pdf)).toBe(pdf)
  }, 3000)
  it('el que cabe sube tal cual; el que no, comprimido', async () => {
    const subidos: string[] = []
    const erp10 = { subirPdfRecibidaEstimacion: async (d: { Archivo: string }) => { subidos.push(d.Archivo); return { status: 200, motivo: null } } }
    const sube = (bytes: Uint8Array) => subirPdfRecibida(erp10, { ejercicio: 2026, empresa: 1, actividad: 1, numero: 1, nombre: 'A/1', bytes }, 0)
    const chico = pdfConImagen(100), grande = pdfConImagen(1100)
    expect(grande.length).toBeGreaterThan(TOPE_PDF_BYTES)
    expect(await sube(chico)).toEqual({ pdf: 'subido' })
    expect(atob(subidos[0])).toHaveLength(chico.length)
    expect(await sube(grande)).toEqual({ pdf: 'subido' })
    expect(atob(subidos[1]).length).toBeLessThan(TOPE_PDF_BYTES)
  })
})
