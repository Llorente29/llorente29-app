// tests/unit/modules/conta/qf2c/sqlEspera.test.ts
//
// 28/12 · Lo que no puede faltar en la 20261228T1000 (la emisión sola de QBO espera a las devoluciones). Su prueba con datos, en ROLLBACK:
// supabase/staging/sql/20261228_3qywnx_qbo_espera_devoluciones_prueba.sql.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const sql = readFileSync('supabase/migrations/20261228T1000_3qywnx_qbo_espera_devoluciones.sql', 'utf8')
const antes = readFileSync('supabase/migrations/20261221T2000_p2f9ka_prev2_dejar_fuera.sql', 'utf8')
const abajo = readFileSync('supabase/vuelta-atras/20261228T1000_3qywnx_qbo_espera_devoluciones.down.sql', 'utf8')
const lineas = (s: string) => new Set(s.split('\n').map((l) => l.trim()).filter(Boolean))

describe('Espera de QBO · 20261228T1000', () => {
  it('no enciende ninguna llave ni toca importes', () => {
    expect(sql).not.toMatch(/update public\.conta_qbo_solo\b/i)
    expect([...sql.matchAll(/^update public\.(\w+)/gim)].map((m) => m[1])).toEqual(['conta_gestoria_ajustes'])
  })
  it('la puerta conserva todo lo que ya paraba (F15, dos veces, dejado fuera) y suma la espera', () => {
    const cuerpo = antes.slice(antes.indexOf('function public.conta_qbo_solo_como(')); const de = lineas(cuerpo.slice(cuerpo.indexOf('declare'), cuerpo.indexOf('\nend $$')))
    const ahora = lineas(sql); expect(de.size).toBeGreaterThan(80); expect([...de].filter((l) => !ahora.has(l))).toEqual([])
    expect(sql).toContain('from public._conta_qbo_solo_salida(p_company,')
  })
  it('la función nueva es solo del servidor', () => {
    expect(sql).toContain('revoke all on function public._conta_qbo_solo_salida(uuid, text[]) from public, anon, authenticated')
  })
  it('lo que espera solo se da por bueno con la llave de emitir encendida', () => { expect(sql).toContain('from public.conta_qbo_solo q where q.company_id = p_company and q.emitir') })
  it('la vuelta atrás repone las tres funciones', () => { expect(abajo.match(/_restaurar_funcion\(/g)).toHaveLength(3) })
})
