// tests/conta/f27/paraUna.test.ts — EMI2 (30/12) · Antes de emitir UNA factura (leerErp10ParaUna): sin nada nuevo en ERP10 no se relee su
// contabilidad; si va por delante, o no se puede asegurar, sí; y si no contesta, no se emite. Datos inventados (T11).

import { beforeEach, describe, expect, it, vi } from 'vitest'

const X = vi.hoisted(() => ({
  ultimaErp10: null as number | null, mira: { seguro: true, yaEstan: [] as number[], texto: null as string | null }, falla: null as string | null,
  enSumied: [41] as number[], paginas: 0, inicio: '2026-11-01' as string | null, miradas: 0,
}))
vi.mock('@/modules/conta/services/bd', () => {
  const c: Record<string, unknown> = {}
  for (const k of ['select', 'eq', 'in', 'neq', 'not', 'order']) c[k] = () => c
  // La última que hay en Sumied: la primera lectura y, tras releer, la segunda.
  c.limit = async () => ({ data: [{ number: X.enSumied.length > 1 ? X.enSumied.shift() : X.enSumied[0] }], error: null })
  return { tabla: () => c, mensaje: (a: string) => a }
})
vi.mock('@/modules/conta/services/cegidService', () => ({ leerUltimasCegidDatos: async (_: string, series: string[]) => ({ leidas: series.map((serie) => ({ serie, ultimo: X.ultimaErp10 })), leidoAt: '2026-12-30T08:00:00Z' }) }))
vi.mock('@/modules/conta/services/erp10ApiService', () => ({
  mirarNumeroErp10: async () => { X.miradas++; if (X.falla) throw new Error(X.falla); return X.mira },
  traerPaginaErp10: async (_: string, p: { que: string; pagina: number }) => { X.paginas++; return { ...p, filas: [], total: 0, ultima: true, primera: null } },
}))
vi.mock('@/modules/conta/services/loNuevoService', () => ({ leerConocidos: async () => ({ inicio: X.inicio, deSumied: new Set(), traidos: new Set() }), meterTrozo: async () => ({ asientos: 0 }) }))

import { leerErp10ParaUna } from '@/modules/conta/services/antesDeEmitirService'
const P = { accountId: 'c', companyId: 'e', serie: '2', ejercicio: 2026, quien: null }

beforeEach(() => { X.ultimaErp10 = 37; X.mira = { seguro: true, yaEstan: [], texto: '2026/2/42' }; X.falla = null; X.enSumied = [41]; X.paginas = 0; X.inicio = '2026-11-01'; X.miradas = 0 })

describe('EMI2 · emitir una', () => {
  it('nadie ha usado su número: no se relee la contabilidad de ERP10', async () => {
    const dice: string[] = []
    const r = await leerErp10ParaUna(P, (t) => dice.push(t))
    expect(X.paginas).toBe(0)
    expect(r).toMatchObject({ leidoAt: '2026-12-30T08:00:00Z', traidas: [], sinContabilizar: '' })
    expect(dice).toEqual(['Comprobando en ERP10 el número de la serie 2…'])
  })
  it('sin día de inicio (Anny): no se le pregunta nada a la contabilidad de ERP10', async () => {
    X.inicio = null; X.falla = 'ERP10 no contesta'
    expect(await leerErp10ParaUna(P)).toMatchObject({ traidas: [], sinContabilizar: '' })
    expect([X.miradas, X.paginas]).toEqual([0, 0])
  })
  it('la facturación de ERP10 va por delante: se relee entero', async () => {
    X.ultimaErp10 = 42
    expect((await leerErp10ParaUna(P)).sinContabilizar).toBe('2026/2/42')
    expect(X.paginas).toBeGreaterThan(0)
  })
  it('no se puede asegurar: se relee entero, como antes', async () => {
    X.mira = { seguro: false, yaEstan: [], texto: null }
    await leerErp10ParaUna(P)
    expect(X.paginas).toBeGreaterThan(0)
  })
  it('su contabilidad ya tiene el número: se trae y se sigue detrás', async () => {
    X.mira = { seguro: true, yaEstan: [42], texto: '2026/2/42' }; X.enSumied = [41, 42]
    await expect(leerErp10ParaUna(P)).resolves.toBeTruthy()
    expect(X.paginas).toBeGreaterThan(0)
  })
  it('lo tiene y no entra en Sumied: no se emite, para no repetirlo', async () => {
    X.mira = { seguro: true, yaEstan: [42], texto: '2026/2/42' }
    await expect(leerErp10ParaUna(P)).rejects.toThrow('ERP10 ya tiene la 2026/2/42 y no ha entrado en Sumied')
  })
  it('no entra, pero la facturación de ERP10 ya la cuenta: la base sigue detrás y se emite', async () => {
    X.mira = { seguro: true, yaEstan: [42], texto: '2026/2/42' }; X.ultimaErp10 = 42
    await expect(leerErp10ParaUna(P)).resolves.toBeTruthy()
  })
  it('ERP10 no contesta: no se emite', async () => {
    X.falla = 'ERP10 no contesta'
    await expect(leerErp10ParaUna(P)).rejects.toThrow('ERP10 no contesta')
    expect(X.paginas).toBe(0)
  })
})
