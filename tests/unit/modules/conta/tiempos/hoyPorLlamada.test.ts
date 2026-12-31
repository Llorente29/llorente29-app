// 29/12 · «Hoy» del despacho: conta_hoy_empresas cuesta unos 110 ms por empresa y la base corta a los 8 s POR LLAMADA. Cada llamada lleva pocas empresas
// y ninguna se pierde ni se repite: las cifras son las mismas, solo en más llamadas.

import { describe, expect, it, vi } from 'vitest'

const llamadas: string[][] = []
let fallos = 0
vi.mock('@/lib/supabase', () => ({
  isSupabaseEnabled: true,
  supabase: {
    rpc: async (_n: string, a: { p_empresas: string[] }) => {
      llamadas.push(a.p_empresas)
      if (fallos > 0) { fallos--; return { data: null, error: { message: 'canceling statement due to statement timeout' } } }
      return { data: Object.fromEntries(a.p_empresas.map((id) => [id, { pendientes: {}, hecho: null }])), error: null }
    },
  },
}))
vi.mock('@/modules/conta/services/comprasService', () => ({ cargarMirar: async () => null }))

import { leerHoyEmpresas, POR_LLAMADA } from '@/modules/conta/services/hoyEmpresasService'

describe('leerHoyEmpresas', () => {
  it('reparte las empresas en llamadas de pocas, sin perder ni repetir ninguna', async () => {
    llamadas.length = 0
    const ids = Array.from({ length: 385 }, (_, i) => `e${i}`)
    const r = await leerHoyEmpresas('cuenta', ids, '2026-12-28', false)
    expect(POR_LLAMADA).toBeLessThanOrEqual(10)
    expect(Math.max(...llamadas.map((l) => l.length))).toBeLessThanOrEqual(POR_LLAMADA)
    expect(llamadas.flat().sort()).toEqual([...ids].sort())
    expect(r?.size).toBe(385)
  })
})

describe('leerHoyEmpresas: lecturas a la vez', () => {
  it('dos lecturas de las mismas empresas a la vez comparten las llamadas', async () => {
    const { olvidarHoyEmpresas } = await import('@/modules/conta/services/hoyEmpresasService')
    olvidarHoyEmpresas(); llamadas.length = 0
    const ids = Array.from({ length: 40 }, (_, i) => `f${i}`)
    const [a, b, c] = await Promise.all([
      leerHoyEmpresas('cuenta', ids, '2026-12-29', false), leerHoyEmpresas('cuenta', ids, '2026-12-29', true), leerHoyEmpresas('cuenta', [...ids].reverse(), '2026-12-29', false),
    ])
    expect(llamadas.flat().sort()).toEqual([...ids].sort())   // cada empresa se pidió UNA vez
    expect(a?.size).toBe(40); expect(b?.size).toBe(40); expect(c?.size).toBe(40)
  })
  it('otra cuenta o otro día no comparten', async () => {
    const { olvidarHoyEmpresas } = await import('@/modules/conta/services/hoyEmpresasService')
    olvidarHoyEmpresas(); llamadas.length = 0
    await leerHoyEmpresas('cuenta', ['g1'], '2026-12-29', false)
    await leerHoyEmpresas('cuenta', ['g1'], '2026-12-30', false)
    await leerHoyEmpresas('otra', ['g1'], '2026-12-29', false)
    expect(llamadas.length).toBe(3)
  })
})

describe('leerHoyEmpresas: un grupo que falla se repite una vez', () => {
  it('si la primera llamada falla y la segunda pasa, no se pierde nada', async () => {
    vi.useFakeTimers()
    const { olvidarHoyEmpresas } = await import('@/modules/conta/services/hoyEmpresasService')
    olvidarHoyEmpresas(); llamadas.length = 0; fallos = 1
    const ids = ['g1', 'g2', 'g3']
    const p = leerHoyEmpresas('cuenta', ids, '2026-12-30', false)
    await vi.runAllTimersAsync()
    expect((await p)?.size).toBe(3)
    expect(llamadas.length).toBe(2)
    vi.useRealTimers()
  })
  it('si falla las dos veces, el grupo queda sin contar (no se inventa)', async () => {
    vi.useFakeTimers()
    const { olvidarHoyEmpresas } = await import('@/modules/conta/services/hoyEmpresasService')
    olvidarHoyEmpresas(); llamadas.length = 0; fallos = 2
    const p = leerHoyEmpresas('cuenta', ['h1'], '2026-12-30', false)
    await vi.runAllTimersAsync()
    expect((await p)?.size).toBe(0)
    expect(llamadas.length).toBe(2)
    vi.useRealTimers()
  })
})
