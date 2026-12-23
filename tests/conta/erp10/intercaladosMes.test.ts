// tests/conta/erp10/intercaladosMes.test.ts
//
// R16c · «No se ha podido mirar si en ERP10 hay asientos de este mes metidos a mano: falta mes (AAAA-MM)». La pantalla
// lleva el mes como su día 1 y conta-erp10-leer lo pide AAAA-MM: el aviso de X31 no se leía nunca. Datos inventados (T11).

import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: h.invoke } } }))
vi.mock('@/modules/conta/services/bd', () => ({ hayBase: () => undefined, rpc: vi.fn(), tabla: vi.fn() }))
vi.mock('@/modules/integrations/services/connectorCredentialsService', () => ({ getConnectorCredentialsStatus: vi.fn(), saveConnectorCredentials: vi.fn() }))

import { leerIntercalados } from '@/modules/conta/services/erp10ApiService'

/** La forma del mes que admite la función, leída de su propio código: si cambia allí, falla aquí. */
const forma = (() => {
  const codigo = readFileSync('supabase/functions/conta-erp10-leer/index.ts', 'utf8')
  const trozo = codigo.slice(codigo.indexOf('if (accion === "intercalados")'))
  const m = /b\.mes === "string" && \/(.+?)\/\.test\(b\.mes\)/.exec(trozo)
  if (!m) throw new Error('no encuentro cómo comprueba el mes conta-erp10-leer')
  return new RegExp(m[1])
})()

describe('el aviso de lo metido a mano en ERP10', () => {
  beforeEach(() => { h.invoke.mockReset().mockResolvedValue({ data: { ok: true, aviso: 'En ERP10 ya hay 1 asiento' }, error: null }) })

  it.each(['2026-10-01', '2026-10'])('con el mes %s, lo pide como lo quiere la función', async (mes) => {
    expect(await leerIntercalados('e1', mes)).toBe('En ERP10 ya hay 1 asiento')
    const body = h.invoke.mock.calls[0][1].body as { accion: string; mes: string }
    expect(body).toMatchObject({ accion: 'intercalados', mes: '2026-10' })
    expect(body.mes).toMatch(forma)
  })
})
