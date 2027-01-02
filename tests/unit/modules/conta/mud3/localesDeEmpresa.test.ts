// MUD3 · En la cuenta de un despacho, una empresa no ve los locales, las marcas ni las plataformas de otra. Todo inventado.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const base: Record<string, Record<string, unknown>[]> = {}
vi.mock('@/modules/conta/services/bd', () => ({
  mensaje: (t: string) => t,
  tabla: (nombre: string) => {
    let filas = [...(base[nombre] ?? [])]
    const q = {
      select: () => q, order: () => q,
      eq: (c: string, v: unknown) => { filas = filas.filter((f) => f[c] === v); return q },
      limit: (n: number) => { filas = filas.slice(0, n); return q },
      maybeSingle: () => Promise.resolve({ data: filas[0] ?? null, error: null }),
      then: (r: (x: unknown) => unknown) => Promise.resolve({ data: filas, error: null }).then(r),
    }
    return q
  },
}))
const { conMarcasYPlataformas, esDeDespacho, localesVisibles } = await import('@/modules/conta/services/localesDeEmpresaService')

beforeEach(() => {
  base.accounts = [{ id: 'despacho', tax_advisor_since: '2026-01-01' }, { id: 'grupo', tax_advisor_since: null }]
  base.locations = [{ id: 'l1', account_id: 'despacho', company_id: 'norte' }, { id: 'l2', account_id: 'grupo', company_id: 'sur' }]
})

describe('los locales de cada empresa', () => {
  const filas = [{ id: 'l1', company_id: 'norte' }, { id: 'l2', company_id: 'sur' }, { id: 'l3', company_id: null }]
  it('en un despacho, los suyos y los que no tienen empresa', () => {
    expect(localesVisibles(filas, 'norte', true).map((l) => l.id)).toEqual(['l1', 'l3'])
    expect(localesVisibles(filas, 'oeste', true).map((l) => l.id)).toEqual(['l3'])
  })
  it('en las demás cuentas, todos, como siempre', () => {
    expect(localesVisibles(filas, 'norte', false)).toHaveLength(3)
  })
  it('sabe qué cuenta es de un despacho', async () => {
    expect(await esDeDespacho('despacho')).toBe(true)
    expect(await esDeDespacho('grupo')).toBe(false)
  })
  it('las marcas y las plataformas, solo donde hay un local propio', async () => {
    expect(await conMarcasYPlataformas('despacho', 'norte')).toBe(true)
    expect(await conMarcasYPlataformas('despacho', 'oeste')).toBe(false)
    expect(await conMarcasYPlataformas('despacho', null)).toBe(false)
    expect(await conMarcasYPlataformas('grupo', 'oeste')).toBe(true)
  })
})
