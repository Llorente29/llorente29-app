// tests/unit/modules/conta/f03/ventasPorCanal.test.ts
//
// F03 · «Las ventas de cada canal»: el nombre del canal, la cabecera del mes y qué cuentas de canal se guardan.

import { describe, expect, it } from 'vitest'
import { canalesCambiados, etiquetaCanalVentas, mesSinIva } from '@/modules/conta/lib/subirTpv'

describe('F03 · ventas por canal', () => {
  it('el canal, como lo escribe el TPV; lo del local, «En el local»', () => {
    expect(etiquetaCanalVentas('local')).toBe('En el local')
    expect(etiquetaCanalVentas('--')).toBe('En el local')
    expect(etiquetaCanalVentas('UberEats')).toBe('UberEats')
  })

  it('la cabecera del mes, sin IVA', () => {
    expect(mesSinIva('2026-10-01')).toBe('Octubre, sin IVA')
  })

  it('solo se guardan las cuentas de canal que cambian (también volver a la de siempre)', () => {
    const guardadas = [{ canal: 'local', cuenta_id: 'a' }, { canal: 'Glovo', cuenta_id: null }, { canal: 'JustEat', cuenta_id: 'c' }]
    expect(canalesCambiados(guardadas, { local: 'a', Glovo: 'b', JustEat: null })).toEqual([{ canal: 'Glovo', cuenta_id: 'b' }, { canal: 'JustEat', cuenta_id: null }])
    expect(canalesCambiados(guardadas, { local: 'a', Glovo: null, JustEat: 'c' })).toEqual([])
  })
})
