// tests/unit/modules/conta/qf2c/sqlQf2c.test.ts
//
// QF2c · Lo que no puede faltar en la 20261220T0015 (la puerta de la vuelta sola). Ensayado además en una transacción revertida contra
// la base (20/12): sin servicio no entra; con la llave apagada no hace nada; sin quién firma, tampoco; al pedir quita el cargo
// devuelto (F15) y lo ya facturado; no envía con la llave de enviar apagada ni lo que no emitió ella.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const sql = readFileSync('supabase/migrations/20261220T0015_qf2c_qbo_solo_emitir.sql', 'utf8')
const abajo = readFileSync('supabase/vuelta-atras/20261220T0015_qf2c_qbo_solo_emitir.down.sql', 'utf8')

describe('QF2c · 20261220T0015', () => {
  it('solo añade: no reemplaza el despertar de QF2b', () => { expect(sql).not.toContain('function public.conta_qbo_solo_despertar('); expect(sql).toContain('function public.conta_qbo_solo_rematar_despertar(') })
  it('la puerta es solo del servicio', () => {
    expect(sql).toContain("coalesce(auth.role(), '') <> 'service_role'")
    expect(sql).toMatch(/revoke all on function public\.conta_qbo_solo_como\(uuid, text, jsonb\) from public, anon, authenticated/)
    expect(sql).toMatch(/grant execute on function public\.conta_qbo_solo_como\(uuid, text, jsonb\) to service_role/)
  })
  it('sin la llave de emitir (o la de enviar para enviar) y sin quién firma no hace nada', () => {
    expect(sql).toContain('not v_s.emitir')
    expect(sql).toContain("p_que = 'envio_empezar' and not v_s.enviar")
    expect(sql).toContain('v_s.actuar_como is null')
  })
  it('al pedir: nunca dos veces y nunca un cargo que no esté cobrado (F15)', () => {
    expect(sql).toContain('from public.conta_gc_cobro_factura cf')
    expect(sql).toContain("coalesce(g.estado, '') not in ('confirmed', 'paid_out')")
    expect(sql).toContain("left join public.conta_gc_cobro g")
    expect(sql).toContain("returning id into v_id")
    expect(sql).toContain("public.conta_qbo_emision_pedir(p_company, v_mes, jsonb_build_object('facturas', v_ok, 'fuera', v_fuera), false, v_quien)")
  })
  it('no toca las llaves: siguen como estén (apagadas de serie)', () => {
    expect(sql).not.toMatch(/update public\.conta_qbo_solo/i)
    expect(sql).not.toMatch(/emitir\s*=\s*true/i)
  })
  it('la vuelta atrás deja QF2b como estaba', () => {
    expect(abajo).toContain('drop function if exists public.conta_qbo_solo_como(uuid, text, jsonb)')
    expect(abajo).toContain('drop function if exists public.conta_qbo_solo_rematar_despertar(timestamptz)')
    expect(abajo).toContain("cron.unschedule('conta-qbo-emitir-solo-remate')")
  })
})
