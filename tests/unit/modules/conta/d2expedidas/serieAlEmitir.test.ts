// tests/unit/modules/conta/d2expedidas/serieAlEmitir.test.ts
//
// ha8in7 · La serie de una factura nueva: cuáles se ofrecen, cuál sale elegida y la fecha en el orden de la serie.
import { describe, expect, it } from 'vitest'
import { deLaBase, fechaFueraDeOrden, serieInicial, seriesElegibles, type SerieParaEmitir } from '@/modules/conta/nucleo/emitida/serieAlEmitir'

const s = (serie: string, o: Partial<SerieParaEmitir> = {}): SerieParaEmitir => ({
  serie, nombre: `Serie ${serie}`, tipo: 'invoice', porDefecto: false, rectificativas: false, leerErp10: true, siguiente: 1,
  siguienteTexto: `2026/${serie}/1`, ultima: null, ultimaFecha: null, ...o,
})

describe('ha8in7 · la serie al emitir', () => {
  it('una factura nueva no va en la serie de las rectificativas', () => {
    expect(seriesElegibles([s('1'), s('2', { rectificativas: true }), s('3'), s('S', { tipo: 'simplified' })]).map((x) => x.serie)).toEqual(['1', '3', 'S'])
  })
  it('sale la que traía (copiada o borrador); si no, la por defecto; si no, la primera', () => {
    const xs = [s('1'), s('3', { porDefecto: true })]
    expect(serieInicial(xs, '1')).toBe('1')
    expect(serieInicial(xs, '2')).toBe('3')
    expect(serieInicial([s('1'), s('3')], null)).toBe('1')
    expect(serieInicial([], '1')).toBeNull()
  })
  it('la fecha no va antes que la de la última de la serie (DRX: la 145 no puede ser del 20/10 si la 144 es del 30/11)', () => {
    const tres = s('3', { ultima: '2026/3/144', ultimaFecha: '2026-11-30' })
    expect(fechaFueraDeOrden('2026-10-20', tres)).toBe('La 2026/3/144 es del 30/11/2026: en una serie los números van en el orden de sus fechas. Pon el 30/11/2026 o una fecha posterior.')
    expect(fechaFueraDeOrden('2026-11-30', tres)).toBeNull()
    expect(fechaFueraDeOrden('2026-12-17', tres)).toBeNull()
    expect(fechaFueraDeOrden('2026-10-20', s('4'))).toBeNull()
    expect(fechaFueraDeOrden('', tres)).toBeNull()
  })
  it('lee la fila de la base', () => {
    expect(deLaBase({ serie: '3', nombre: 'Serie 3', tipo: 'invoice', por_defecto: false, rectificativas: false, leer_erp10: true, siguiente: 145,
      siguiente_texto: '2026/3/145', ultima: '2026/3/144', ultima_fecha: '2026-11-30' }))
      .toEqual(s('3', { siguiente: 145, siguienteTexto: '2026/3/145', ultima: '2026/3/144', ultimaFecha: '2026-11-30' }))
  })
})
