// AUT2 · Lo normal del despacho: a cada empresa el de su tipo, y qué cambia se dice antes de confirmar.
import { describe, expect, it } from 'vitest'
import { enFrases, leToca, queCambia, repartir, type ComoEsta } from '@/modules/conta/automatizacion/loNormal'

const LISTA = [{ id: '1', nombre: 'Uno' }, { id: '2', nombre: 'Dos' }, { id: '3', nombre: 'Tres' }, { id: '4', nombre: 'Cuatro' }]
const COMO = new Map<string, ComoEsta>([
  ['1', { solas: true, sigue: false, autonoma: false }],
  ['2', { solas: false, sigue: false, autonoma: true }],
  ['3', { solas: false, sigue: true, autonoma: false }],
  ['de-otra', { solas: true, sigue: true, autonoma: true }],
])

describe('AUT2 · lo normal del despacho', () => {
  it('autónomos y sociedades van por separado', () => {
    expect(leToca({ autonomos: true, sociedades: false }, true)).toBe(true)
    expect(leToca({ autonomos: true, sociedades: false }, false)).toBe(false)
  })
  it('cada empresa en una lista y solo en una; sin ajuste guardado, lo suyo es solo preparar', () => {
    const r = repartir(LISTA, COMO)
    expect(r.siguen.map((x) => x.id)).toEqual(['3'])
    expect(r.suyas.map((x) => x.id)).toEqual(['1', '2', '4'])
    expect(r.suyas[2].como.solas).toBe(false)
  })
  it('dice cuáles empiezan y cuáles dejan, y nada más', () => {
    const c = queCambia(repartir(LISTA, COMO).suyas, { autonomos: true, sociedades: false })
    expect(enFrases(c)).toEqual([
      '1 empresa empieza a contabilizar lo seguro, también lo que ya está por revisar: Dos.',
      '1 empresa pasa a solo preparar: Uno.',
    ])
    expect(enFrases({ empiezan: [], dejan: [{ nombre: 'Inventada, S.L.' }] })).toEqual(['1 empresa pasa a solo preparar: Inventada, S.L.'])
    expect(enFrases({ empiezan: [], dejan: [] })).toEqual(['No cambia lo que hace ninguna empresa.'])
  })
  it('una lista larga se corta diciendo cuántas quedan', () => {
    const muchas = Array.from({ length: 8 }, (_, i) => ({ nombre: `E${i}` }))
    expect(enFrases({ empiezan: muchas, dejan: [] })[0]).toBe('8 empresas empiezan a contabilizar lo seguro, también lo que ya está por revisar: E0, E1, E2, E3, E4 y 3 más.')
  })
})
