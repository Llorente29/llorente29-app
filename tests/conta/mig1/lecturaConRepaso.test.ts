// tests/conta/mig1/lecturaConRepaso.test.ts · MIG1d · Las facturas, con el modelo barato y repaso solo de lo que no pasa. Todo inventado.
import { describe, expect, it } from 'vitest'
import { leerConRepaso, type Leida } from '../../../supabase/functions/_shared/lecturaConRepaso'
import type { ParsedDoc } from '../../../supabase/functions/_shared/ocrAlbaranNucleo'

const doc = (total = 121): ParsedDoc => ({
  document: { supplier_name: 'Proveedor inventado', supplier_tax_id: 'B12345674', doc_number: 'F-1', doc_date: '2026-11-30', doc_type: 'factura', handwritten: false, tax_base_total: 100, tax_total: 21, grand_total: total },
  lines: [{ raw_text: 'Tomate', line_amount: 100 }], confidence: 0.95, factura: { tax_breakdown: [{ vat_pct: 21, base: 100, vat_amount: 21 }] },
}) as unknown as ParsedDoc
const leida = (parsed: ParsedDoc | null, stop = 'end_turn'): Leida => ({ parsed, raw: { stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5 } } })

async function pasar(respuestas: Record<string, Leida | Error>, repaso: string | null = 'bueno') {
  const llamadas: string[] = []
  const l = await leerConRepaso({
    primero: 'barato', repaso, hoy: '2026-12-23',
    leer: async (m) => { llamadas.push(m); const r = respuestas[m]; if (r instanceof Error) throw r; return r },
  })
  return { ...l, llamadas }
}

describe('leer con el barato y repasar', () => {
  it('la que cuadra se queda con el barato: una sola llamada', async () => {
    const l = await pasar({ barato: leida(doc()) })
    expect(l).toMatchObject({ modelo: 'barato', primera: null, llamadas: ['barato'] })
  })
  it('la que no cuadra vale la del repaso, y se apunta lo que gastó la primera', async () => {
    const buena = leida(doc())
    const l = await pasar({ barato: leida(doc(125)), bueno: buena })
    expect(l.r).toBe(buena)
    expect(l.modelo).toBe('bueno')
    expect(l.primera).toMatchObject({ modelo: 'barato', usage: { input_tokens: 10, output_tokens: 5 } })
    expect(l.primera?.motivos).toContain('duda')
  })
  it.each([
    ['cortada', leida(doc(), 'max_tokens'), 'cortada'],
    ['sin documento', leida(null), 'sin_lectura'],
    ['el servicio contesta mal', { error: 'saturado', status: 529 } as Leida, 'fallo'],
    ['la llamada se cae', new Error('red'), 'fallo'],
  ])('%s: sube al repaso', async (_, primera, motivo) => {
    const l = await pasar({ barato: primera, bueno: leida(doc()) })
    expect(l.modelo).toBe('bueno')
    expect(l.primera?.motivos).toEqual([motivo])
  })
  it('si el repaso falla, vale la primera entera (con su duda); y si no la había, el fallo', async () => {
    const dudosa = leida(doc(125))
    expect((await pasar({ barato: dudosa, bueno: new Error('red') })).r).toBe(dudosa)
    expect((await pasar({ barato: dudosa, bueno: { error: 'x', status: 500 } })).r).toBe(dudosa)
    expect((await pasar({ barato: leida(null), bueno: { error: 'x', status: 500 } })).r).toMatchObject({ status: 500 })
    await expect(pasar({ barato: leida(null), bueno: new Error('red') })).rejects.toThrow('red')
  })
  it('sin repaso, una sola lectura, como siempre', async () => {
    expect(await pasar({ barato: leida(doc(125)) }, null)).toMatchObject({ modelo: 'barato', llamadas: ['barato'] })
  })
})
