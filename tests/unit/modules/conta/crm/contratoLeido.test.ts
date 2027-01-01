// El CRM se contrata aparte · Lo que leerContexto sabe del contrato cuando la base contesta y cuando no.
// Un despacho no tiene fila en feature_flags: lo suyo sale de conta_despacho_soy. Si esa lectura falla, «no se sabe»
// (undefined) no puede acabar en «no lo tienes contratado» (e2e 53136823628, con staging reiniciándose).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const base = vi.hoisted(() => ({ flags: [] as unknown[], soy: async (): Promise<unknown> => null }))

vi.mock('@/lib/supabase', () => ({ supabase: null }))
vi.mock('@/modules/conta/services/bd', () => {
  const consulta = (nombre: string) => {
    const r = { data: nombre === 'feature_flags' ? base.flags : null, error: null }
    const q: Record<string, unknown> = { then: (f: (x: unknown) => unknown) => Promise.resolve(r).then(f) }
    for (const m of ['select', 'eq', 'in', 'is', 'order', 'limit', 'maybeSingle']) q[m] = () => q
    return q
  }
  return { tabla: consulta, mensaje: (t: string) => t, rpc: () => base.soy() }
})

import { leerContexto } from '@/modules/conta/services/esqueletoService'

const contratado = async () => (await leerContexto('cuenta', null)).crmContratado
const fila = (enabled: boolean) => [{ feature_key: 'conta_crm', enabled, expires_at: null }]

describe('el CRM contratado, según lo que contesta la base', () => {
  beforeEach(() => { base.flags = []; base.soy = async () => ({ asesoria: false, clientes: 0 }) })

  it('sin fila: sí en un despacho, no en una empresa', async () => {
    expect(await contratado()).toBe(false)
    base.soy = async () => ({ asesoria: true, clientes: 3 })
    expect(await contratado()).toBe(true)
  })
  it('sin fila y sin poder saber si es un despacho: no se sabe', async () => {
    base.soy = async () => { throw new Error('521') }
    expect(await contratado()).toBeUndefined()
  })
  it('con fila manda la fila, aunque no se sepa si es un despacho', async () => {
    base.soy = async () => { throw new Error('521') }
    base.flags = fila(true)
    expect(await contratado()).toBe(true)
    base.flags = fila(false)
    expect(await contratado()).toBe(false)
  })
})
