// tests/unit/demo/noEscribir.test.ts
//
// NOE1 (29/12/2026) · Quien ha pedido no recibir nada de Sumied no recibe nada: la pregunta de _shared/puerta.ts y los envíos que la hacen.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { contactoPuedeRecibir } from '../../../supabase/functions/_shared/noEscribir'

const bd = (data: unknown, error: { message: string; code?: string } | null = null) => ({ rpc: async () => ({ data, error }) })

describe('contactoPuedeRecibir', () => {
  it('sin contacto, sí (quien llama decide)', async () => { expect(await contactoPuedeRecibir(bd(false), 'a', null)).toBe(true) })
  it('la base dice que no: no', async () => { expect(await contactoPuedeRecibir(bd(false), 'a', 'x@y.org')).toBe(false) })
  it('la base dice que sí: sí', async () => { expect(await contactoPuedeRecibir(bd(true), 'a', 'x@y.org')).toBe(true) })
  it('la función aún no está en la base: sí, como hasta ahora', async () => { expect(await contactoPuedeRecibir(bd(null, { message: 'x', code: 'PGRST202' }), 'a', 'x@y.org')).toBe(true) })
  it('cualquier otro error: lanza, el envío falla y se reintenta', async () => { await expect(contactoPuedeRecibir(bd(null, { message: 'caída' }), 'a', 'x@y.org')).rejects.toThrow('caída') })
  it('pregunta con la cuenta y el contacto', async () => {
    const vistos: unknown[] = []
    await contactoPuedeRecibir({ rpc: async (f, a) => { vistos.push([f, a]); return { data: true, error: null } } }, 'cuenta-1', 'x@y.org')
    expect(vistos).toEqual([['conta_puede_escribir', { p_cuenta: 'cuenta-1', p_contacto: 'x@y.org' }]])
  })
})

describe('los envíos a clientes que no pasan por el CRM preguntan antes de salir', () => {
  const quienes = [
    'supabase/functions/_shared/facturaVentaEnviar.ts', 'supabase/functions/_shared/facturaEnvioPiezas.ts', 'supabase/functions/conta-recordatorios/index.ts',
    'supabase/functions/conta-mandato-enviar/index.ts', 'supabase/functions/_shared/portal/enviar.ts',
  ]
  for (const f of quienes) it(f, () => { expect(readFileSync(f, 'utf8')).toMatch(/contactoPuedeRecibir/) })
  it('el freno de la base está en la migración, para todo mensaje del CRM que sale', () => {
    const sql = readFileSync('supabase/migrations/20261229T1500_37rd5o_no_escribir_a_nadie.sql', 'utf8')
    expect(sql).toMatch(/create or replace trigger conta_crm_canal_mensaje_noe1 before insert or update of estado on public\.conta_crm_canal_mensaje/)
  })
})
