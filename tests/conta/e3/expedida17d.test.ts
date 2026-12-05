// tests/conta/e3/expedida17d.test.ts
//
// E3 · La ventana «Introducción de facturas expedidas» (maqueta 18e3): lo que dice cada casilla, puro.

import { describe, expect, it } from 'vitest'
import { SERIE_EXPEDIDAS, conceptoDeLaExpedida, conceptoDelCobro, documentoQueSeVe, otrosDatosExpedida, serieDelCobro } from '@/modules/conta/nucleo/emitida/expedida17d'

const envio = (o: Partial<{ estado: 'enviando' | 'en_erp10' | 'no_pudo' | 'duda'; serie: string | null; documento: number | null }>) =>
  ({ estado: 'en_erp10' as const, serie: '1', documento: 2827, motivo: null, intentos: 1, como: 'sola' as const, ...o })

describe('E3 · el documento que se ve', () => {
  it('con salida a ERP10 y ya en ERP10, el número de ERP10 (Julio, 05/12)', () => {
    expect(documentoQueSeVe({ asiento: 141, envio: envio({}), conElExcel: null })).toEqual({ valor: '2827', titulo: 'En ERP10 · serie 1, documento 2827' })
  })
  it('salida con el Excel, con su número de ERP10', () => {
    expect(documentoQueSeVe({ asiento: 141, envio: null, conElExcel: { documento: 2830 } }).valor).toBe('2830')
  })
  it('todavía saliendo: el asiento de Sumied', () => {
    expect(documentoQueSeVe({ asiento: 141, envio: envio({ estado: 'enviando', documento: null }), conElExcel: null })).toEqual({ valor: '141', titulo: 'Serie 1 · asiento 141 de Sumied' })
  })
  it('sin asiento, vacío: lo pone el programa al guardarla', () => {
    expect(documentoQueSeVe({ asiento: null, envio: null, conElExcel: null })).toEqual({ valor: '', titulo: 'Lo pone el programa al guardarla' })
  })
  it('la serie de las expedidas es la 1', () => { expect(SERIE_EXPEDIDAS).toBe(1) })
})

describe('E3 · el cobro', () => {
  it('por un banco, la serie de tesorería (3); por otra cuenta, la general (4); pendiente, ninguna', () => {
    expect(serieDelCobro('banco')).toEqual({ serie: 3, nombre: 'TESORERÍA' })
    expect(serieDelCobro('otra')).toEqual({ serie: 4, nombre: 'GENERAL' })
    expect(serieDelCobro('pendiente')).toEqual({ serie: null, nombre: '' })
  })
  it('el concepto del cobro y el del asiento, como ERP10', () => {
    expect(conceptoDelCobro('2026/1/2827', 'CLIENTE DE EJEMPLO, S.L.')).toBe('Cobro 2026/1/2827-CLIENTE DE EJEMPLO, S.L.')
    expect(conceptoDeLaExpedida('2026/1/2827', 'CLIENTE DE EJEMPLO, S.L.')).toBe('2026/1/2827-CLIENTE DE EJEMPLO, S.L.')
    expect(conceptoDeLaExpedida('', null)).toBe('')
    expect(conceptoDelCobro('', null)).toBe('')
  })
})

describe('E3 · «Otros datos» de la expedida, de lo que se sabe', () => {
  it('una interior con NIF: F1, 01, S1; la fecha contable, la del asiento', () => {
    expect(otrosDatosExpedida({ fecha: '2026-11-04', fechaAsiento: '2026-11-05', nifCliente: 'B00000827', operacion: 'domestic', recargo: false })).toEqual({
      fechaContable: '2026-11-05', fechaFiscal: '2026-11-04',
      tipoFactura: { codigo: 'F1', texto: 'Factura' }, clave: { codigo: '01', texto: 'Operación de régimen general' },
      desglose: { codigo: 'S1', texto: 'No exenta, sin inversión del sujeto pasivo' },
    })
  })
  it('sin NIF del cliente, simplificada (F2); sin asiento, la fecha contable es la de la factura', () => {
    const o = otrosDatosExpedida({ fecha: '2026-11-04', fechaAsiento: null, nifCliente: null, operacion: null, recargo: false })
    expect(o.tipoFactura.codigo).toBe('F2')
    expect(o.fechaContable).toBe('2026-11-04')
  })
  it('intracomunitaria (E5) y exportación (02, E2)', () => {
    expect(otrosDatosExpedida({ fecha: '2026-11-04', fechaAsiento: null, nifCliente: 'FR123', operacion: 'eu', recargo: false }).desglose.codigo).toBe('E5')
    const x = otrosDatosExpedida({ fecha: '2026-11-04', fechaAsiento: null, nifCliente: 'US1', operacion: 'export', recargo: false })
    expect([x.clave.codigo, x.desglose.codigo]).toEqual(['02', 'E2'])
  })
})
