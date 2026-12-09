// tests/conta/h55/lecturaEscalado.test.ts
//
// H55 · Leer con un modelo barato y repasar solo lo que no cuadra:
//   · cuándo sube al repaso (y cuándo no: lo «probable» no sube);
//   · el coste de cada intento, con la caché;
//   · los modelos de lectura (el de repaso nunca es el mismo que el primero);
//   · la comparación campo a campo con la referencia (validada o guardada).

import { describe, expect, it } from 'vitest'
import { costeDe, modelosDeLectura, motivosDeRepaso } from '../../../supabase/functions/_shared/lecturaEscalado'
import { comparar, mismaDescripcion, referenciaDeFactura, referenciaDeLectura } from '../../../supabase/functions/_shared/lecturaComparar'
import { leerFactura, type LecturaModelo } from '../../../supabase/functions/_shared/lecturaFactura'
import { validate, type ParsedDoc } from '../../../supabase/functions/_shared/ocrAlbaranNucleo'

const HOY = '2026-12-09'
const doc = (d: Partial<ParsedDoc['document']>, lineas: Partial<ParsedDoc['lines'][number]>[] = [], confidence = 0.95, factura: Record<string, unknown> = {}) =>
  ({
    document: { supplier_name: 'Proveedor inventado', supplier_tax_id: 'B12345674', doc_number: 'F-1', doc_date: '2026-11-30', doc_type: 'factura', handwritten: false, tax_base_total: 100, tax_total: 21, grand_total: 121, ...d },
    lines: lineas,
    confidence,
    factura: { tax_breakdown: [{ vat_pct: 21, base: 100, vat_amount: 21 }], ...factura },
  }) as unknown as ParsedDoc
const motivos = (p: ParsedDoc | null) => {
  const l = p?.document ? leerFactura(p as unknown as LecturaModelo, { hoy: HOY }) : null
  return motivosDeRepaso(p, p?.document ? validate(p) : null, l?.confianza ?? null)
}

describe('cuándo sube al repaso', () => {
  it('una lectura que cuadra no sube', () => {
    expect(motivos(doc({}, [{ raw_text: 'Tomate', line_amount: 100 }]))).toEqual([])
  })
  it('base + IVA ≠ total: sube por «duda»', () => {
    expect(motivos(doc({ grand_total: 125 }, [{ raw_text: 'Tomate', line_amount: 100 }]))).toContain('duda')
  })
  it('sin NIF del proveedor: sube por «duda»', () => {
    expect(motivos(doc({ supplier_tax_id: null }, [{ raw_text: 'Tomate', line_amount: 100 }]))).toContain('duda')
  })
  it('las líneas no suman la base: sube', () => {
    expect(motivos(doc({}, [{ raw_text: 'Tomate', line_amount: 80 }]))).toEqual(['lineas_no_cuadran'])
  })
  it('confianza baja del modelo (< 0,6): sube', () => {
    expect(motivos(doc({}, [{ raw_text: 'Tomate', line_amount: 100 }], 0.4))).toEqual(['confianza_baja'])
  })
  it('sin JSON: sube', () => {
    expect(motivos(null)).toEqual(['sin_lectura'])
  })
  it('lo «probable» (manuscrita, que cuadra) no sube: lo mira la persona como hoy', () => {
    const p = doc({ handwritten: true }, [{ raw_text: 'Tomate', line_amount: 100 }])
    expect(leerFactura(p as unknown as LecturaModelo, { hoy: HOY }).confianza).toBe('probable')
    expect(motivos(p)).toEqual([])
  })
  it('sin modo factura (albarán de Folvy): solo líneas y confianza', () => {
    const p = doc({ supplier_tax_id: null }, [{ raw_text: 'Tomate', line_amount: 100 }])
    expect(motivosDeRepaso(p, validate(p), null)).toEqual([])
  })
})

describe('el coste de un intento', () => {
  it('Haiku 5.5: 8.063 de entrada y 1.495 de salida', () => {
    expect(costeDe('claude-haiku-5-5', { input_tokens: 8063, output_tokens: 1495 })).toBeCloseTo(0.0015538, 6)
  })
  it('Opus 4.8, lo medido de media: unos 0,077 $', () => {
    expect(costeDe('claude-opus-4-8', { input_tokens: 8063, output_tokens: 1495 })).toBeCloseTo(0.07769, 4)
  })
  it('la caché: escribir 1,25× y leer 0,1× la entrada', () => {
    expect(costeDe('claude-sonnet-5-5', { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1000, cache_read_input_tokens: 1000 })).toBeCloseTo((1250 + 100) * 2 / 1e6, 9)
  })
  it('un modelo sin precio: null, no un cero', () => {
    expect(costeDe('otro-modelo', { input_tokens: 10, output_tokens: 10 })).toBeNull()
  })
})

describe('los modelos de lectura', () => {
  it('sin nada: el de siempre y sin repaso', () => {
    expect(modelosDeLectura({}, 'claude-opus-4-8')).toEqual({ primero: 'claude-opus-4-8', repaso: null })
  })
  it('Haiku primero y Sonnet de repaso', () => {
    expect(modelosDeLectura({ primero: 'claude-haiku-5-5', repaso: 'claude-sonnet-5-5' }, 'x')).toEqual({ primero: 'claude-haiku-5-5', repaso: 'claude-sonnet-5-5' })
  })
  it('el repaso igual que el primero no es repaso', () => {
    expect(modelosDeLectura({ primero: 'claude-haiku-5-5', repaso: ' claude-haiku-5-5 ' }, 'x').repaso).toBeNull()
  })
})

describe('comparar con la referencia', () => {
  const validada = referenciaDeFactura(
    { issuer_tax_id: 'B12345674', invoice_number: 'F-1', invoice_date: '2026-11-30', tax_base_total: '100', tax_total: '21', grand_total: '121', surcharge_total: null },
    [{ vat_pct: 21, base: 100, vat_amount: 21 }],
    [{ raw_text: 'Tomate pera', qty: 10, unit_price: 6, line_amount: 60 }, { raw_text: 'Cebolla', qty: 20, unit_price: 2, line_amount: 40 }],
  )
  const leida = (d: Partial<ParsedDoc['document']> = {}, lineas = [{ raw_text: 'Cebolla', quantity: 20, unit_price_net: 2, line_amount: 40 }, { raw_text: 'TOMATE PERA', quantity: 10, unit_price_net: 6, line_amount: 60 }]) => {
    const p = doc(d, lineas)
    return referenciaDeLectura(p, leerFactura(p as unknown as LecturaModelo, { hoy: HOY }))
  }
  it('todo igual (las líneas en otro orden y en mayúsculas): todo acierta', () => {
    expect(comparar(leida(), validada)).toEqual({
      nif: 1, numero: 1, fecha: 1, base: 1, cuota: 1, recargo: 1, total: 1, tipos: 1,
      lineas_ref: 2, lineas_leidas: 2, lineas_emparejadas: 2, lineas_descripcion: 2, lineas_cantidad: 2, lineas_precio: 2,
    })
  })
  it('el número con otra puntuación es el mismo (su clave); otro total, no', () => {
    const r = comparar(leida({ doc_number: 'F 1', grand_total: 122 }), validada)
    expect(r.numero).toBe(1)
    expect(r.total).toBe(0)
  })
  it('una línea con otra cantidad: se empareja por importe y falla la cantidad', () => {
    const r = comparar(leida({}, [{ raw_text: 'Tomate pera', quantity: 12, unit_price_net: 5, line_amount: 60 }, { raw_text: 'Cebolla', quantity: 20, unit_price_net: 2, line_amount: 40 }]), validada)
    expect([r.lineas_emparejadas, r.lineas_cantidad, r.lineas_precio, r.lineas_descripcion]).toEqual([2, 1, 1, 2])
  })
  it('el abono: la aprobada en negativo y lo leído en positivo es lo mismo', () => {
    const neg = { ...validada, base: -100, cuota: -21, total: -121 }
    const r = comparar(leida(), neg)
    expect([r.base, r.cuota, r.total]).toEqual([1, 1, 1])
  })
  it('sin tipos en la referencia: no se miden (null)', () => {
    expect(comparar(leida(), { ...validada, tipos: null }).tipos).toBeNull()
  })
  it('descripciones parecidas', () => {
    expect(mismaDescripcion('Tomate pera 5 kg', 'TOMATE PERA 5KG')).toBe(false)
    expect(mismaDescripcion('Tomate pera caja 5 kg', 'Tomate pera, caja 5 kg')).toBe(true)
    expect(mismaDescripcion('Açúcar', 'ACUCAR')).toBe(true)
  })
})
