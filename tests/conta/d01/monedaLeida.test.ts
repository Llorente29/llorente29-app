// MON1 · La moneda de una factura recibida: 20 dólares nunca son 20 euros. Todo inventado: el repositorio es público.
import { describe, expect, it } from 'vitest'
import { leerFactura, monedaLeida, PROMPT_FACTURA, type FacturaModelo } from '../../../supabase/functions/_shared/lecturaFactura'

const leer = (factura: FacturaModelo, total = 20) => leerFactura({
  document: { supplier_name: 'Inventada Software, Inc.', supplier_tax_id: 'EU999999999', doc_number: 'INV-0001', doc_date: '2026-12-20', grand_total: total },
  factura: { tax_breakdown: [{ vat_pct: 0, base: 20, vat_amount: 0 }], ...factura }, confidence: 0.95,
}, { hoy: '2026-12-28' })

describe('MON1 · la moneda leída', () => {
  it('en dólares no es segura, y lo dice', () => {
    const l = leer({ currency: 'USD' })
    expect(l.factura.moneda).toBe('USD')
    expect(l.confianza).toBe('probable')
    expect(l.porque).toEqual(['Está en dólares (USD), no en euros: hay que poner lo que se cargó en el banco o en la tarjeta.'])
  })
  it('en euros, o si el papel no lo dice, todo sigue como antes', () => {
    for (const currency of ['EUR', '€', ' eur ', null, undefined]) {
      const l = leer({ currency })
      expect(l.factura.moneda).toBeNull()
      expect(l.confianza).toBe('seguro')
    }
  })
  it('los signos cuentan y lo que no se entiende no se adivina', () => {
    expect(monedaLeida('$')).toBe('USD')
    expect(monedaLeida('US$')).toBe('USD')
    expect(monedaLeida('£')).toBe('GBP')
    expect(monedaLeida('chf')).toBe('CHF')
    expect(monedaLeida('dólares')).toBeNull()
  })
  it('las frases de los importes no ponen euros a lo que no lo es', () => {
    const l = leer({ currency: 'USD' }, 25)
    expect(l.comprobaciones.find((c) => c.id === 'suma')?.texto).toBe('No cuadra: bases + IVA dan 20,00 USD y el total es 25,00 USD (faltan 5,00 USD).')
  })
  it('el prompt la pide, y no deja convertir', () => {
    expect(PROMPT_FACTURA).toContain('"currency"')
    expect(PROMPT_FACTURA).toContain('No conviertas nada tú')
  })
})
