// tests/conta/f27/antesDeEmitir.test.ts — F27 · Antes de emitir, Sumied vuelve a leer ERP10 (src/modules/conta/erp10/antesDeEmitir.ts):
// qué series se leen, qué numeró la facturación de ERP10 que Sumied aún no tiene, y las frases de la pantalla.
// Con los números REALES de QBO del 10/12 (regla 31), medidos en producción en solo lectura; sin nombres ni NIF (T11):
//   ERP10 (facturación): serie 1 hasta la 2749, serie 2 hasta la 37 (la rectificativa hecha a mano el 10/12), serie 3 hasta la 134.
//   Sumied: serie 1 hasta la 2952 (emitidas aquí desde la 2750), serie 2 hasta la 36 (traídas, «20262»), serie 3 hasta la 144.

import { describe, expect, it } from 'vitest'
import { avisoSinContabilizar, fraseNoLeido, lineaErp10Leido, numeroErp10, seriesALeer, seriesDeSumied, sinContabilizar, textoSinContabilizar } from '@/modules/conta/erp10/antesDeEmitir'

const ERP10 = [{ serie: '1', ultimo: 2749 }, { serie: '2', ultimo: 37 }, { serie: '3', ultimo: 134 }]
const SUMIED = new Map<string, number | null>([['1', 2952], ['2', 36], ['3', 144]])

describe('F27 · qué se lee', () => {
  it('las series que se emiten y la 2, sin repetir y en orden', () => {
    expect(seriesALeer(['1', '3'])).toEqual(['1', '2', '3'])
    expect(seriesALeer(['3', '1', '2'])).toEqual(['1', '2', '3'])
    expect(seriesALeer(['2'])).toEqual(['2'])
  })
  it('lo de Sumied de una serie: lo emitido aquí y lo traído de ERP10', () => {
    expect(seriesDeSumied(2026, '2')).toEqual(['2', '20262'])
    expect(numeroErp10(2026, '2', 37)).toBe('2026/2/37')
  })
})

describe('F27 · lo que la facturación de ERP10 numeró y Sumied no tiene', () => {
  it('QBO el 10/12: falta la 2026/2/37, y nada de la 1 ni de la 3 (Sumied va por delante)', () => {
    const x = sinContabilizar(ERP10, SUMIED)
    expect(x).toEqual([{ serie: '2', desde: 37, hasta: 37 }])
    expect(textoSinContabilizar(2026, x)).toBe('2026/2/37')
  })
  it('después de traerla: no falta nada', () => {
    expect(sinContabilizar(ERP10, new Map([...SUMIED, ['2', 37]]))).toEqual([])
  })
  it('varias seguidas, dos o un tramo', () => {
    expect(textoSinContabilizar(2026, sinContabilizar([{ serie: '2', ultimo: 38 }], SUMIED))).toBe('2026/2/37 y 2026/2/38')
    expect(textoSinContabilizar(2026, sinContabilizar([{ serie: '2', ultimo: 40 }, { serie: '1', ultimo: 2953 }], SUMIED)))
      .toBe('de la 2026/2/37 a la 2026/2/40 · 2026/1/2953')
  })
  it('una serie sin nada en ERP10 no falta; sin nada en Sumied, solo la última de ERP10', () => {
    expect(sinContabilizar([{ serie: '5', ultimo: null }], SUMIED)).toEqual([])
    expect(sinContabilizar([{ serie: '4', ultimo: 12 }], SUMIED)).toEqual([{ serie: '4', desde: 12, hasta: 12 }])
  })
})

describe('F27 · lo que dice la pantalla', () => {
  const a = '2026-12-10T13:05:00Z'   // las 14:05 en Madrid
  it('la línea gris: hora de Madrid y lo traído', () => {
    expect(lineaErp10Leido({ leidoAt: a, traidas: ['2026/2/37'], asientos: 1 })).toBe('ERP10 leído hoy a las 14:05 · 1 factura hecha fuera traída (2026/2/37)')
    expect(lineaErp10Leido({ leidoAt: a, traidas: [], asientos: 0 })).toBe('ERP10 leído hoy a las 14:05 · nada hecho fuera')
    expect(lineaErp10Leido({ leidoAt: a, traidas: ['2026/2/37', '2026/1/2953'], asientos: 3 }))
      .toBe('ERP10 leído hoy a las 14:05 · 2 facturas hechas fuera traídas (2026/2/37, 2026/1/2953) y 1 asiento más traído')
  })
  it('el aviso ámbar y el rojo, con su motivo y lo que no se ha hecho', () => {
    expect(avisoSinContabilizar('2026/2/37')).toBe('En la facturación de ERP10 hay facturas que aún no están en la contabilidad: 2026/2/37')
    expect(fraseNoLeido('Cegid contesta 503 al leer la última factura de la serie 2.')).toBe('No he podido leer ERP10 (Cegid contesta 503 al leer la última factura de la serie 2). Las facturas no se han emitido.')
    expect(fraseNoLeido('', 'rectificativa')).toBe('No he podido leer ERP10 (no ha contestado). La rectificativa no se ha emitido.')
  })
})
