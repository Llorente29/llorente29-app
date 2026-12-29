// 29/12 · «Hoy» del despacho: conta_hoy_empresas cuesta unos 110 ms por empresa y la base corta a los 8 s POR LLAMADA. Cada llamada lleva pocas empresas
// y ninguna se pierde ni se repite: las cifras son las mismas, solo en más llamadas.

import { describe, expect, it, vi } from 'vitest'

const llamadas: string[][] = []
vi.mock('@/lib/supabase', () => ({
  isSupabaseEnabled: true,
  supabase: {
    rpc: async (_n: string, a: { p_empresas: string[] }) => {
      llamadas.push(a.p_empresas)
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
