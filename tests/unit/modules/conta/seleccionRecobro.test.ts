import { describe, expect, it } from 'vitest'
import { aCent, filtrarRecobro, FILTROS_RECOBRO_VACIOS, losMarcados, marcarGrupo, noSeMarca, resumenMarca, totalMarcado } from '@/modules/conta/facturacion/recibos/seleccionRecobro'
import type { FilaRecibo } from '@/modules/conta/facturacion/recibos/modelo'
import type { PreparadoHoy } from '@/modules/conta/facturacion/recibos/reclamar'

const fila = (o: Partial<FilaRecibo> & { clave: string }) => ({ nombre: o.clave, anulado: false, sinFicha: false, fase: 'aviso', debeCent: 5000, recargoCent: 200, reciboRecobro: 'r', parada: null, correo: 'a@b.c', movil: null, promesaCrm: null, camino: 'despiste', devueltoEl: '2026-12-01', tocaHoy: { tipo: 'aviso', n: 1 }, ...o }) as unknown as FilaRecibo
const hoy = '2026-12-19'

describe('SEL3 · filtros del recobro', () => {
  const fs = [
    fila({ clave: 'a', debeCent: 3000 }),
    fila({ clave: 'b', debeCent: 12000, camino: 'reclamado', tocaHoy: null }),
    fila({ clave: 'c', debeCent: 8000, tocaHoy: { tipo: 'aviso', n: 2 }, devueltoEl: '2026-12-15', promesaCrm: '2026-12-30' }),
    fila({ clave: 'd', debeCent: 8000, tocaHoy: { tipo: 'suspension' }, camino: 'cuenta' }),
  ]
  const claves = (f: Partial<typeof FILTROS_RECOBRO_VACIOS>) => filtrarRecobro(fs, { ...FILTROS_RECOBRO_VACIOS, ...f }, hoy).map((x) => x.clave)
  it('sin filtros enseña todo (un umbral ordena, no esconde)', () => expect(claves({})).toEqual(['a', 'b', 'c', 'd']))
  it('por camino', () => { expect(claves({ camino: 'reclamado' })).toEqual(['b']); expect(claves({ camino: 'cuenta' })).toEqual(['d']) })
  it('por nº de aviso, 0 es la suspensión', () => { expect(claves({ aviso: '2' })).toEqual(['c']); expect(claves({ aviso: '0' })).toEqual(['d']) })
  it('deuda desde/hasta, al céntimo', () => { expect(claves({ deudaDesde: '80' })).toEqual(['b', 'c', 'd']); expect(claves({ deudaDesde: '30,00', deudaHasta: '30' })).toEqual(['a']) })
  it('antigüedad', () => expect(claves({ diasDesde: '10' })).toEqual(['a', 'b', 'd']))
  it('con y sin promesa', () => { expect(claves({ promesa: 'con' })).toEqual(['c']); expect(claves({ promesa: 'sin' })).toEqual(['a', 'b', 'd']) })
  it('importe ilegible no filtra', () => { expect(aCent('abc')).toBeNull(); expect(aCent('1.234,56')).toBe(123456); expect(claves({ deudaDesde: 'x' })).toHaveLength(4) })
})

describe('SEL3 · la marca de hoy', () => {
  const a = fila({ clave: 'a' }); const b = fila({ clave: 'b', debeCent: 10000 })
  const listos: PreparadoHoy[] = [{ f: a, tipo: 'aviso', n: 1 }, { f: b, tipo: 'aviso', n: 1 }]
  it('por defecto sale todo', () => expect(losMarcados(listos, new Set()).length).toBe(2))
  it('lo desmarcado no sale y el total cuadra', () => {
    const des = marcarGrupo(['a'], false, new Set())
    expect(losMarcados(listos, des).map((p) => p.f.clave)).toEqual(['b'])
    expect(totalMarcado(losMarcados(listos, des))).toBe(10200)
    expect(resumenMarca(listos, des)).toMatch(/^1 de 2 marcados/)
    expect(marcarGrupo(['a'], true, des).size).toBe(0)
  })
  it('reclamado y con promesa no se marcan', () => {
    const prep = new Set(['a'])
    expect(noSeMarca(a, prep)).toBeNull()
    expect(noSeMarca(fila({ clave: 'p', promesaCrm: '2026-12-30' }), prep)).toMatch(/Promete pagar/)
    expect(noSeMarca(fila({ clave: 'r', camino: 'reclamado', tocaHoy: null }), prep)).toMatch(/reclamado/)
    expect(noSeMarca(fila({ clave: 'n', tocaHoy: null }), prep)).toMatch(/no sale ningún aviso/i)
  })
})

describe('SEL3 · reclamados', () => {
  it('un reclamado no se marca con RS1 encendido, aunque esté preparado', () => {
    const r = fila({ clave: 'r', camino: 'reclamado' })
    expect(noSeMarca(r, new Set(['r']), true)).toMatch(/reclamado/)
    expect(noSeMarca(r, new Set(['r']), false)).toBeNull()
  })
})
