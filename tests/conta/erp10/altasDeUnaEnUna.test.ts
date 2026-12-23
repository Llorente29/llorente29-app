// tests/conta/erp10/altasDeUnaEnUna.test.ts
//
// R16c · Al abrir «Salida a ERP10» y cambiar de mes enseguida, los dos meses daban de alta al mismo cliente del TPV a la vez y
// una lectura caía por repetida (e2e 51344598242). Las altas van de una en una por empresa. Datos inventados (T11).

import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/modules/conta/services/bd', async (original) => ({ ...await original<object>(), hayBase: () => undefined, rpc: h.rpc, tabla: vi.fn() }))

import { leerDiasTpvPorSalir } from '@/modules/conta/services/erp10Service'

describe('las altas de clientes del TPV', () => {
  let dentro: Record<string, number>, max: Record<string, number>
  beforeEach(() => {
    dentro = {}; max = {}
    h.rpc.mockReset().mockImplementation(async (fn: string, a: { p_company: string; p_mes: string }) => {
      if (fn !== 'conta_erp10_clientes_tpv') return {}
      dentro[a.p_company] = (dentro[a.p_company] ?? 0) + 1
      max[a.p_company] = Math.max(max[a.p_company] ?? 0, dentro[a.p_company])
      await new Promise((r) => setTimeout(r, 5))
      dentro[a.p_company]--
      if (a.p_mes === 'falla') throw new Error('no ha contestado')
      return []
    })
  })

  it('dos meses de la misma empresa no se dan de alta a la vez', async () => {
    await Promise.all([leerDiasTpvPorSalir('e1', '2026-12-01'), leerDiasTpvPorSalir('e1', '2026-10-01')])
    expect(max.e1).toBe(1)
  })
  it('la que dio de alta la lectura de otro mes también se dice, y la de otro mes que no es de este, no', async () => {
    const dadas = new Set<string>()
    h.rpc.mockImplementation(async (fn: string, a: { p_mes: string }) => fn !== 'conta_erp10_clientes_tpv' ? {}
      : (a.p_mes === '2026-12-01' ? ['43000005', '43000006'] : ['43000005']).map((codigo) => {
          const nuevo = !dadas.has(codigo); dadas.add(codigo)
          return { nif: 'B00000000', nombre: `Cliente ${codigo}`, codigo, nuevo }
        }))
    const [, oct] = await Promise.all([leerDiasTpvPorSalir('e3', '2026-12-01'), leerDiasTpvPorSalir('e3', '2026-10-01')])
    expect(oct.altas).toEqual([{ nif: 'B00000000', nombre: 'Cliente 43000005', codigo: '43000005' }])
  })
  it('si una falla, lo dice, y la siguiente sigue', async () => {
    const [a, b] = await Promise.allSettled([leerDiasTpvPorSalir('e2', 'falla'), leerDiasTpvPorSalir('e2', '2026-10-01')])
    expect([a.status, b.status]).toEqual(['rejected', 'fulfilled'])
  })
})
