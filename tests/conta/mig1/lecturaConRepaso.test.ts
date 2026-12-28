// tests/conta/mig1/lecturaConRepaso.test.ts · MIG1d · Las facturas, leídas dos veces con el modelo barato y repaso de lo que no pasa. Todo inventado.
import { describe, expect, it } from 'vitest'
import { conLoNoConfirmado, leerConRepaso, type Leida } from '../../../supabase/functions/_shared/lecturaConRepaso'
import { leerFactura, type LecturaModelo } from '../../../supabase/functions/_shared/lecturaFactura'
import type { ParsedDoc } from '../../../supabase/functions/_shared/ocrAlbaranNucleo'

const HOY = '2026-12-23'
const doc = (o: { numero?: string; total?: number; fecha?: string; nif?: string; clase?: string; moneda?: string } = {}): ParsedDoc => ({
  document: { supplier_name: 'Proveedor inventado', supplier_tax_id: o.nif ?? 'B12345674', doc_number: o.numero ?? 'F-1', doc_date: o.fecha ?? '2026-11-30', doc_type: 'factura', handwritten: false, tax_base_total: 100, tax_total: 21, grand_total: o.total ?? 121 },
  lines: [{ raw_text: 'Tomate', line_amount: 100 }], confidence: 0.95, factura: { tax_breakdown: [{ vat_pct: 21, base: 100, vat_amount: 21 }], document_kind: o.clase ?? 'factura', currency: o.moneda ?? null },
}) as unknown as ParsedDoc
const ok = (o = {}): Leida => ({ parsed: doc(o), raw: { stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } } })
const cortada: Leida = { parsed: null, raw: { stop_reason: 'max_tokens', usage: { input_tokens: 10, output_tokens: 8192 } } }
const ilegible: Leida = { parsed: null, raw: { stop_reason: 'end_turn' } }
const saturado: Leida = { error: 'saturado', status: 529 }

/** Respuestas por «modelo.qué», en orden; la última se repite. */
async function pasar(respuestas: Record<string, (Leida | Error)[]>) {
  const llamadas: string[] = []
  const l = await leerConRepaso({
    primero: 'barato', repaso: 'bueno', hoy: HOY,
    leer: async (m, que) => {
      const k = `${m}.${que}`
      const n = llamadas.filter((x) => x === k).length
      llamadas.push(k)
      const r = respuestas[k][Math.min(n, respuestas[k].length - 1)]
      if (r instanceof Error) throw r
      return r
    },
  })
  return { ...l, hechas: llamadas }
}

describe('leer dos veces con el barato y repasar', () => {
  it('si las dos coinciden y todo cuadra, vale la barata y no se llama a la cara', async () => {
    const l = await pasar({ 'barato.entera': [ok()], 'barato.cabecera': [ok({ numero: 'F 1', moneda: 'EUR' })] })
    expect(l).toMatchObject({ modelo: 'barato', motivos: [], distintos: [], sinConfirmar: false, hechas: ['barato.entera', 'barato.cabecera'] })
    expect(l.llamadas).toHaveLength(2)
  })
  it.each([
    ['número', { numero: 'F-7' }], ['fecha', { fecha: '2026-11-03' }], ['NIF', { nif: 'B12345679' }], ['total', { total: 127 }], ['la moneda (MON1)', { moneda: 'USD' }],
  ])('si no coinciden en %s, la lee el de repaso, y vale lo que dicen dos', async (_, mal) => {
    const l = await pasar({ 'barato.entera': [ok()], 'barato.cabecera': [ok(mal)], 'bueno.entera': [ok()] })
    expect(l).toMatchObject({ modelo: 'bueno', motivos: ['no_coincide'], distintos: [] })
  })
  it('NOC1 · que no es una factura lo tienen que decir dos lecturas', async () => {
    const clase = (l: { r: Leida }) => leerFactura((l.r as { parsed: unknown }).parsed as LecturaModelo, { hoy: HOY }).factura.queEs
    const nomina = ok({ clase: 'nomina' })
    expect(clase(await pasar({ 'barato.entera': [nomina], 'barato.cabecera': [nomina] }))).toBe('nomina')
    expect(clase(await pasar({ 'barato.entera': [nomina], 'barato.cabecera': [ok()] }))).toBeNull()
    expect(clase(await pasar({ 'barato.entera': [ok()], 'barato.cabecera': [nomina] }))).toBe('factura')
    // Con el de repaso, basta con que una de las baratas diga lo mismo.
    expect(clase(await pasar({ 'barato.entera': [nomina], 'barato.cabecera': [ok({ numero: 'F-7' })], 'bueno.entera': [nomina] }))).toBe('nomina')
    expect(clase(await pasar({ 'barato.entera': [ok()], 'barato.cabecera': [ok({ numero: 'F-7' })], 'bueno.entera': [nomina] }))).toBeNull()
  })
  it('tres lecturas y tres números: no se decide sola', async () => {
    const l = await pasar({ 'barato.entera': [ok({ numero: 'F-7' })], 'barato.cabecera': [ok({ numero: 'F-9' })], 'bueno.entera': [ok()] })
    expect(l.distintos).toEqual(['numero'])
  })
  it('la que no cuadra sube, y se apunta lo que gastó cada una', async () => {
    const l = await pasar({ 'barato.entera': [ok({ total: 125 })], 'barato.cabecera': [ok({ total: 125 })], 'bueno.entera': [ok()] })
    expect(l.motivos).toContain('duda')
    expect(l.distintos).toEqual(['total'])
    expect(l.llamadas.map((x) => x.modelo)).toEqual(['barato', 'barato', 'bueno'])
  })
  it('la cortada se queda en su cabecera, leída dos veces, sin pagarla entera con el de repaso', async () => {
    const l = await pasar({ 'barato.entera': [cortada], 'barato.cabecera': [ok()] })
    expect(l).toMatchObject({ modelo: 'barato', motivos: [], hechas: ['barato.entera', 'barato.cabecera', 'barato.cabecera'] })
    expect(l.cortada).toBeTruthy()
    const m = await pasar({ 'barato.entera': [cortada], 'barato.cabecera': [ok(), ok({ numero: 'F-7' })], 'bueno.cabecera': [ok()] })
    expect(m).toMatchObject({ modelo: 'bueno', distintos: [] })
    expect(m.hechas).not.toContain('bueno.entera')
  })
  it('si el barato no la lee, vale la del repaso pero sin confirmar', async () => {
    for (const mala of [ilegible, saturado, new Error('red')]) {
      const l = await pasar({ 'barato.entera': [mala], 'barato.cabecera': [mala], 'bueno.entera': [ok()] })
      expect(l).toMatchObject({ modelo: 'bueno', sinConfirmar: true })
    }
  })
  it('si el repaso falla, vale la barata con lo que no coincidía a la vista', async () => {
    const l = await pasar({ 'barato.entera': [ok()], 'barato.cabecera': [ok({ numero: 'F-7' })], 'bueno.entera': [new Error('red')] })
    expect(l).toMatchObject({ modelo: 'barato', distintos: ['numero'] })
    const m = await pasar({ 'barato.entera': [ok()], 'barato.cabecera': [saturado], 'bueno.entera': [saturado] })
    expect(m).toMatchObject({ modelo: 'barato', sinConfirmar: true })
  })
  it('si nada la lee, sale el fallo', async () => {
    expect((await pasar({ 'barato.entera': [ilegible], 'barato.cabecera': [ilegible], 'bueno.entera': [saturado] })).r).toMatchObject({ status: 529 })
    await expect(pasar({ 'barato.entera': [new Error('red')], 'barato.cabecera': [new Error('red')], 'bueno.entera': [new Error('red')] })).rejects.toThrow('red')
  })
})

describe('lo que no se confirma no se guarda solo', () => {
  const l = leerFactura(doc() as unknown as LecturaModelo, { hoy: HOY })
  it('la confirmada sigue segura; la distinta es duda, y la leída una vez, probable', () => {
    expect(l.confianza).toBe('seguro')
    expect(conLoNoConfirmado(l, { distintos: [], sinConfirmar: false })).toBe(l)
    const d = conLoNoConfirmado(l, { distintos: ['numero', 'fecha'], sinConfirmar: false })
    expect(d.confianza).toBe('duda')
    expect(d.porque[0]).toContain('en el número y la fecha')
    expect(conLoNoConfirmado(l, { distintos: [], sinConfirmar: true }).confianza).toBe('probable')
  })
})
