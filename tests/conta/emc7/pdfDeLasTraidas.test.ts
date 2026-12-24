// tests/conta/emc7/pdfDeLasTraidas.test.ts
// EMC7 · El PDF de las facturas que el despacho emitió desde Cegid. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { noEsElSuyo, pasadaPdfFacturas, type FacturaSinPdf, type PuertoPdfFacturas } from '../../../supabase/functions/_shared/erp10PdfFacturas'
import type { BajadaPdf } from '../../../supabase/functions/_shared/erp10PdfCola'

const PDF = new TextEncoder().encode('%PDF-1.4 inventado')
const f = (n: number): FacturaSinPdf => ({ id: `f${n}`, accountId: 'a', companyId: 'e', ejercicio: '2026', serie: '1', documento: 9000 + n, numero: `2026/1/${2700 + n}`, nif: 'B00000001' })
const texto = (x: FacturaSinPdf) => `FACTURA Nº ${x.numero} Cliente Inventado SL N.I.F. B-00.000.001 Total 72,60`

describe('EMC7 · ¿es el PDF de esa factura?', () => {
  it('sí, si dice su número y el N.I.F. del cliente, escritos como sea', () => {
    expect(noEsElSuyo(texto(f(1)), f(1))).toBeNull()
    expect(noEsElSuyo('Factura 2026 / 1 / 002701   Cliente Inventado  ES B00000001', f(1))).toBeNull()
    expect(noEsElSuyo('Factura 2026-1-2701   Cliente Inventado  b00000001', f(1))).toBeNull()
  })
  it('no, si es de otro número, de otro cliente o no tiene texto', () => {
    expect(noEsElSuyo(texto(f(2)), f(1))).toMatch(/número/)
    expect(noEsElSuyo('Factura 2026/1/27010 Cliente Inventado B00000001', f(1))).toMatch(/número/)
    expect(noEsElSuyo('Factura 12026/1/2701 Cliente Inventado B00000001', f(1))).toMatch(/número/)
    expect(noEsElSuyo('Factura 2026/1/2701 Otro Inventado B00000002', f(1))).toMatch(/N\.I\.F\./)
    expect(noEsElSuyo(texto(f(1)), { ...f(1), nif: null })).toMatch(/no tiene el N\.I\.F\./)
    expect(noEsElSuyo('  ', f(1))).toMatch(/no tiene texto/)
  })
})

function puerto(lote: FacturaSinPdf[], bajar: (x: FacturaSinPdf) => BajadaPdf | null, o: { texto?: (i: number) => string; paso?: number } = {}) {
  const apuntado: [string, string, string | undefined][] = []
  const subidos: string[] = []
  let t = 0, i = -1
  const p: PuertoPdfFacturas = {
    reclamar: async () => lote,
    bajar: async (x) => { i = lote.indexOf(x); return bajar(x) },
    texto: async () => (o.texto ?? ((k) => texto(lote[k])))(i),
    subir: async (ruta) => { subidos.push(ruta) },
    sha256: async () => 'a'.repeat(64),
    apuntar: async (x, e, y) => { apuntado.push([x.id, e, y.motivo ?? y.ruta]) },
    ahora: () => (t += o.paso ?? 0),
  }
  return { p, apuntado, subidos }
}

describe('EMC7 · la pasada', () => {
  it('guarda el suyo con la factura; sin PDF, otro PDF y un fallo no se guardan', async () => {
    const lote = [f(1), f(2), f(3), f(4), f(5)]
    const { p, apuntado, subidos } = puerto(lote, (x) =>
      x.id === 'f2' ? { resultado: 'sin_pdf', status: 404, motivo: 'no lo tiene' } : x.id === 'f4' ? { resultado: 'reintentar', status: 500 } : x.id === 'f5' ? null : { resultado: 'pdf', status: 200, pdf: PDF },
    { texto: (k) => texto(k === 2 ? f(9) : lote[k]) })
    const r = await pasadaPdfFacturas(p)
    expect(apuntado.map((x) => x[1])).toEqual(['guardado', 'sin_pdf', 'no_es', 'fallo', 'fallo'])
    expect(subidos).toEqual([`a/ventas/f1/${'a'.repeat(16)}.pdf`])
    expect(r).toEqual({ reclamadas: 5, porEstado: { guardado: 1, sin_pdf: 1, no_es: 1, fallo: 2 }, cortado: false })
  })
  it('si la base no deja guardarlo, queda en fallo con su motivo y sigue con la siguiente', async () => {
    const { p, apuntado } = puerto([f(1), f(2)], () => ({ resultado: 'pdf', status: 200, pdf: PDF }))
    const de = p.apuntar
    p.apuntar = async (x, e, y) => { if (x.id === 'f1' && e === 'guardado') throw new Error('ya tiene su PDF'); await de(x, e, y) }
    await pasadaPdfFacturas(p)
    expect(apuntado.map((x) => [x[0], x[1]])).toEqual([['f1', 'fallo'], ['f2', 'guardado']])
  })
  it('al acercarse el tope, para: lo que queda lo coge la siguiente', async () => {
    const { p, apuntado } = puerto([f(1), f(2), f(3)], () => ({ resultado: 'pdf', status: 200, pdf: PDF }), { paso: 25_000 })
    expect((await pasadaPdfFacturas(p)).cortado).toBe(true)
    expect(apuntado).toHaveLength(1)
  })
})
