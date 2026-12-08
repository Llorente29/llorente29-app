// tests/unit/modules/conta/d4a/filtrosExpedidas.test.ts
//
// D4a · La lista de expedidas con la piel, como la de recibidas: «por fecha de» (introducción o factura), «Operación»,
// ordenar por su columna y lo que baja «Exportar libro registro» (las marcadas o, sin marcar, las que se ven).

import { describe, expect, it } from 'vitest'
import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import type { FacturaVenta } from '@/modules/conta/lib/facturasVenta'
import type { DocumentoSerie } from '@/modules/conta/nucleo/serie/serie'
import { detalleDelLibro } from '@/modules/conta/nucleo/emitida/columnasExpedidas'
import {
  ORDEN_DE_COLUMNA, anotacionesParaExportar, columnaDeOrden, fechaDeIntroduccion, filtrarExpedidas, filtrosPielExpedidas, sentidoAlPulsar, ventanaExpedidas,
} from '@/modules/conta/nucleo/emitida/filtrosExpedidas'

const F = (x: Partial<FacturaVenta>): FacturaVenta => ({
  id: 'f', fuente: 'sumied', entryId: 'e1', numero: 'A-1', serie: 'A', fecha: '2026-11-05', vence: null, cliente: 'Cliente', nif: 'B1', origen: 'a_mano',
  base: 100, iva: 21, total: 121, cobrado: 0, guardado: 'emitida', enviada: true, rectificativa: false, localId: null, diez: null, estadoCobro: null, ...x,
} as FacturaVenta)
const A = (x: Partial<AnotacionLibro>): AnotacionLibro => ({ id: 'a', entryId: 'e1', book: 'issued', taxRate: 21, taxBase: 100, taxAmount: 21, exemptCause: null, qualification: 'S1', withholdingAmount: null, withholdingRate: null, surchargeAmount: null, voidedAt: null, ...x } as AnotacionLibro)
const D = (id: string, fecha: string): DocumentoSerie => ({ id, numero: 1, fecha, concepto: '', estado: 'validado', origen: '', origenId: null, documento: null, total: null, erp10Serie: null, erp10Documento: null })

describe('D4a · los filtros de la dirección', () => {
  it('por defecto, por introducción y sin operación; lo raro no vale', () => {
    expect(filtrosPielExpedidas(new URLSearchParams(''))).toEqual({ por: 'introduccion', op: '' })
    expect(filtrosPielExpedidas(new URLSearchParams('por=factura&op=intra'))).toEqual({ por: 'factura', op: 'intra' })
    expect(filtrosPielExpedidas(new URLSearchParams('por=otra&op=chino'))).toEqual({ por: 'introduccion', op: '' })
  })
  it('la ventana: por introducción con un mes, el mes y los 11 de antes; por factura, el mes; sin mes, los últimos 12', () => {
    expect(ventanaExpedidas('2026-11', '2026-12-08', { por: 'introduccion', op: '' })).toEqual({ desde: '2025-12-01', hasta: '2026-11-30' })
    expect(ventanaExpedidas('2026-11', '2026-12-08', { por: 'factura', op: '' })).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' })
    expect(ventanaExpedidas('', '2026-12-08', { por: 'introduccion', op: '' })).toEqual({ desde: '2026-01-01', hasta: '2026-12-31' })
  })
})

describe('D4a · el mes por introducción y la operación', () => {
  const enSerie = new Map([['e1', D('e1', '2026-11-02')], ['e2', D('e2', '2026-10-30')]])
  const fs = [
    F({ id: 'oct-en-nov', entryId: 'e1', fecha: '2026-10-28' }),
    F({ id: 'oct', entryId: 'e2', fecha: '2026-10-20' }),
    F({ id: 'borrador-nov', entryId: null, fecha: '2026-11-10', guardado: 'borrador', numero: null }),
  ]
  const detalle = detalleDelLibro([A({ entryId: 'e1', exemptCause: 'E5' }), A({ entryId: 'e2' })])
  const de = (x: FacturaVenta) => (x.entryId ? detalle.get(x.entryId) : undefined)
  it('la fecha de introducción: la del asiento de la serie 1; sin él, la de la factura', () => {
    expect(fechaDeIntroduccion(fs[0], enSerie)).toBe('2026-11-02')
    expect(fechaDeIntroduccion(fs[2], enSerie)).toBe('2026-11-10')
  })
  it('por introducción, una de octubre contabilizada en noviembre es de noviembre; el mes de hoy ya no filtra', () => {
    const r = filtrarExpedidas(fs, '2026-11', { por: 'introduccion', op: '' }, { enSerie, detalle: de })
    expect(r.facturas.map((x) => x.id)).toEqual(['oct-en-nov', 'borrador-nov'])
    expect(r.mesDeHoy).toBe('')
  })
  it('por factura no filtra aquí: lo hace el filtro de hoy, con su mes', () => {
    const r = filtrarExpedidas(fs, '2026-11', { por: 'factura', op: '' }, { enSerie, detalle: de })
    expect(r.facturas).toHaveLength(3)
    expect(r.mesDeHoy).toBe('2026-11')
  })
  it('«Operación»: la de su anotación; sin asiento no tiene y no sale', () => {
    expect(filtrarExpedidas(fs, '', { por: 'introduccion', op: 'intra' }, { enSerie, detalle: de }).facturas.map((x) => x.id)).toEqual(['oct-en-nov'])
    expect(filtrarExpedidas(fs, '', { por: 'introduccion', op: 'interior' }, { enSerie, detalle: de }).facturas.map((x) => x.id)).toEqual(['oct'])
  })
})

describe('D4a · ordenar y exportar', () => {
  it('cada columna ordenable con su orden de la lista de hoy, y al revés', () => {
    expect(ORDEN_DE_COLUMNA).toEqual({ ff: 'fecha', num: 'numero', cli: 'cliente', total: 'total' })
    expect(columnaDeOrden('fecha')).toBe('ff')
    expect(columnaDeOrden('vence')).toBe('vence')
    expect(sentidoAlPulsar({ columna: 'fecha', sentido: 'desc' }, 'fecha')).toBe('asc')
    expect(sentidoAlPulsar({ columna: 'fecha', sentido: 'asc' }, 'fecha')).toBe('desc')
    expect(sentidoAlPulsar({ columna: 'fecha', sentido: 'desc' }, 'total')).toBe('desc')
  })
  it('exporta las anotaciones de expedidas de las marcadas; sin marcar, de las que se ven', () => {
    const filas = [F({ id: 'a', entryId: 'e1' }), F({ id: 'b', entryId: 'e2' }), F({ id: 'c', entryId: null })]
    const anot = [A({ id: '1', entryId: 'e1' }), A({ id: '2', entryId: 'e2' }), A({ id: '3', entryId: 'e3' }), A({ id: '4', entryId: 'e1', book: 'received' })]
    expect(anotacionesParaExportar(filas, new Set(), anot).map((x) => x.id)).toEqual(['1', '2'])
    expect(anotacionesParaExportar(filas, new Set(['b', 'c']), anot).map((x) => x.id)).toEqual(['2'])
    expect(anotacionesParaExportar(filas, new Set(['c']), anot)).toEqual([])
  })
})
