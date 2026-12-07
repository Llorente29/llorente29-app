// tests/unit/modules/conta/d2expedidas/columnasExpedidas.test.ts
//
// D2 · Lo que dice cada columna de la lista de expedidas con la piel nueva (columnasExpedidas.ts): la operación y los
// tipos del libro, el cobro con su barra, el estado contable, el documento de la serie 1 y los totales del pie.

import { describe, expect, it } from 'vitest'
import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import type { FacturaVenta } from '@/modules/conta/lib/facturasVenta'
import type { DocumentoSerie } from '@/modules/conta/nucleo/serie/serie'
import { aniosDeLaVentana, cobroDe, detalleDelLibro, documentoYAsiento, estadoContable, operacionDe, totalesDe } from '@/modules/conta/nucleo/emitida/columnasExpedidas'

const HOY = '2026-12-06'
const euros = (n: number) => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const F = (x: Partial<FacturaVenta>): FacturaVenta => ({
  id: 'f', fuente: 'sumied', entryId: 'e1', numero: 'A-1', serie: 'A', fecha: '2026-11-05', vence: null, cliente: 'Cliente', nif: 'B1', origen: 'a_mano',
  base: 100, iva: 21, total: 121, cobrado: 0, guardado: 'emitida', enviada: true, rectificativa: false, localId: null, diez: null, estadoCobro: null, ...x,
})
const A = (x: Partial<AnotacionLibro>): AnotacionLibro => ({ id: 'a', entryId: 'e1', book: 'issued', taxRate: 21, taxBase: 100, taxAmount: 21, exemptCause: null, qualification: 'S1', withholdingAmount: null, withholdingRate: null, surchargeAmount: null, ...x } as AnotacionLibro)
const D = (id: string, numero: number, x: Partial<DocumentoSerie> = {}): DocumentoSerie => ({ id, numero, fecha: '2026-11-06', concepto: '', estado: 'validado', origen: '', origenId: null, documento: null, total: null, erp10Serie: null, erp10Documento: null, ...x })

describe('D2 · la operación y los tipos, del libro de expedidas', () => {
  it('por la causa de exención o la calificación', () => {
    expect(operacionDe({ exemptCause: 'E5', qualification: null })).toBe('Intracom.')
    expect(operacionDe({ exemptCause: 'E2', qualification: null })).toBe('Exportación')
    expect(operacionDe({ exemptCause: 'E1', qualification: null })).toBe('Exenta')
    expect(operacionDe({ exemptCause: null, qualification: 'S2' })).toBe('ISP')
    expect(operacionDe({ exemptCause: null, qualification: 'N2' })).toBe('No sujeta')
    expect(operacionDe({ exemptCause: null, qualification: 'S1' })).toBe('Interior')
  })
  it('junta las anotaciones de un asiento: sus tipos de mayor a menor, la retención y la operación que más dice', () => {
    const d = detalleDelLibro([
      A({ entryId: 'e1', taxRate: 10 }), A({ entryId: 'e1', taxRate: 21, withholdingAmount: 15, withholdingRate: 15 }),
      A({ entryId: 'e2', taxRate: 0, exemptCause: 'E5' }), A({ entryId: 'e2', taxRate: 21 }),
      A({ entryId: 'e3', book: 'received' }),
    ])
    expect(d.get('e1')).toEqual({ tipos: [21, 10], recargo: false, retencion: 15, retencionTipo: 15, operacion: 'Interior' })
    expect(d.get('e2')?.operacion).toBe('Intracom.')
    expect(d.has('e3')).toBe(false)
  })
})

describe('D2 · el cobro, con su barra', () => {
  it('cobrada, en parte, pendiente y vencida (lo de la lista de hoy: estadoDe y quedaPorCobrar)', () => {
    expect(cobroDe(F({ cobrado: 121, estadoCobro: 'cobrada' }), HOY, euros)).toMatchObject({ texto: 'Cobrada', parte: 1, tono: 'bien' })
    expect(cobroDe(F({ cobrado: 60.5, estadoCobro: 'cobrada_parte' }), HOY, euros)).toMatchObject({ texto: '60,50', parte: 0.5, tono: 'parte', queda: 60.5 })
    expect(cobroDe(F({ vence: '2026-12-20' }), HOY, euros)).toMatchObject({ texto: '121,00', parte: 0, tono: 'pendiente', queda: 121 })
    expect(cobroDe(F({ vence: '2026-11-20', estadoCobro: 'vencida' }), HOY, euros)).toMatchObject({ tono: 'vencida', queda: 121 })
  })
  it('las del libro, los borradores, las anuladas y las de cero o negativo no se cobran aquí', () => {
    for (const f of [F({ fuente: 'libro' }), F({ guardado: 'borrador' }), F({ guardado: 'anulada' }), F({ total: -121 })]) expect(cobroDe(f, HOY, euros).texto).toBeNull()
  })
})

describe('D2 · el estado contable y el documento de la serie 1', () => {
  const serie = new Map([['e1', D('e1', 103)], ['e2', D('e2', 98, { erp10Serie: '1', erp10Documento: 2098 })]])
  it('por revisar (en la cola), contabilizada (con número en la serie), borrador, anulada, sin asiento', () => {
    const cola = new Set(['e9'])
    expect(estadoContable(F({ entryId: 'e9' }), cola, serie).texto).toBe('Por revisar')
    expect(estadoContable(F({ entryId: 'e1' }), cola, serie).texto).toBe('Contabilizada')
    expect(estadoContable(F({ guardado: 'borrador', entryId: null }), cola, serie).texto).toBe('Borrador')
    expect(estadoContable(F({ guardado: 'anulada' }), cola, serie).texto).toBe('Anulada')
    expect(estadoContable(F({ entryId: null }), cola, serie).texto).toBe('Sin asiento')
  })
  it('el documento es el de ERP10 si salió (como «Documento» en la ficha); el asiento, el de Sumied', () => {
    expect(documentoYAsiento(F({ entryId: 'e1' }), serie)).toEqual({ doc: '103', asiento: '103', fechaIntro: '2026-11-06' })
    expect(documentoYAsiento(F({ entryId: 'e2' }), serie)).toMatchObject({ doc: '2098', asiento: '98' })
    expect(documentoYAsiento(F({ entryId: 'e7' }), serie)).toEqual({ doc: '', asiento: '', fechaIntro: null })
  })
  it('los años de la serie de una ventana', () => {
    expect(aniosDeLaVentana('2025-12-01', '2026-11-30')).toEqual([2025, 2026])
    expect(aniosDeLaVentana('2026-11-01', '2026-11-30')).toEqual([2026])
  })
})

describe('D2 · el pie', () => {
  it('suma como la lista de hoy (sin anuladas ni lo que va dentro de su día del TPV) y dice lo que queda por cobrar', () => {
    const filas = [F({ id: '1', base: 100, iva: 21, total: 121, cobrado: 21 }), F({ id: '2', guardado: 'anulada' }), F({ id: '3', fuente: 'libro', base: 10, iva: 1, total: 11 }),
      F({ id: '4', base: 5, iva: 0.5, total: 5.5, tpv: { clase: 'nif', diaId: 'd', dia: '2026-11-01', programa: null, pdf: null, primero: null, ultimo: null, dentro: true } })]
    const t = totalesDe(filas, (f) => (f.id === '1' ? { tipos: [21], recargo: false, retencion: 15, retencionTipo: 15, operacion: 'Interior' } : undefined), HOY)
    expect(t).toEqual({ base: 110, iva: 22, retencion: 15, total: 132, pendiente: 100, anuladas: 1 })
  })
})
