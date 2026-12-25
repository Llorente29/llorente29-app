// NOC1 · Qué es de verdad un documento que llega como factura recibida: lo dice la lectura (document_kind) y la base decide
// con ello (_conta_no_es_compra). Todo inventado: el repositorio es público.
import { describe, expect, it } from 'vitest'
import { leerFactura, PROMPT_FACTURA, queEsLeido, type FacturaModelo } from '../../../supabase/functions/_shared/lecturaFactura'

const HOY = '2026-12-24'
const leer = (factura: FacturaModelo) => leerFactura({
  document: { supplier_name: 'Banco Inventado, S.A.', supplier_tax_id: null, doc_number: null, doc_date: '2026-12-20', grand_total: 121 }, factura, confidence: 0.95,
}, { hoy: HOY }).factura

describe('NOC1 · qué es el documento', () => {
  it('un justificante de pago, con la factura que paga', () => {
    expect(leer({ document_kind: 'justificante_pago', paid_invoice_number: ' 2026/7 ' })).toMatchObject({ queEs: 'justificante_pago', pagaLa: '2026/7' })
  })
  it('un justificante que no cita ninguna factura', () => {
    expect(leer({ document_kind: 'justificante_pago', paid_invoice_number: null })).toMatchObject({ queEs: 'justificante_pago', pagaLa: null })
  })
  it('lo que paga solo cuenta en un justificante: una factura no paga a otra', () => {
    expect(leer({ document_kind: 'factura', paid_invoice_number: '2026/7' })).toMatchObject({ queEs: 'factura', pagaLa: null })
  })
  it('una clave que no es de las cinco, o que no viene, es «no lo dice»', () => {
    expect(queEsLeido('extracto')).toBeNull()
    expect(queEsLeido(undefined)).toBeNull()
    expect(queEsLeido(' NOMINA ')).toBe('nomina')
    expect(leer({}).queEs).toBeNull()
  })
  it('el prompt pide las dos claves, y ante la duda es una factura', () => {
    expect(PROMPT_FACTURA).toContain('"document_kind": "<factura|justificante_pago|nomina|pedido|presupuesto>"')
    expect(PROMPT_FACTURA).toContain('"paid_invoice_number"')
    expect(PROMPT_FACTURA).toContain('Ante la duda, "factura"')
  })
})
