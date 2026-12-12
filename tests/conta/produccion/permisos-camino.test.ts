// Permisos (#995) · segunda revisión (05/12):
//   · La puerta de la API y lo que mira (conta_acceso, conta_acceso_recurso, las _acc_* y conta_antes_de_cada_peticion)
//     deciden, antes de CADA petición (también los pedidos de Folvy), si se deja pasar: están en el camino del pedido del
//     workflow de producción, y un cambio sobre ellas cuando ya existan pide «autorizo».
//   · «alter role … set» (la 0220, la puerta) sale AUTORIZO en el analizador, y la 0220 va en su propia tanda: el primer
//     real (0200 + 0210) no la llevaba.
//   · 08/12 (#1036): hecho el primer real, la 0220 ya está en la tanda, debajo de la 0210, sola: el contexto medido en
//     producción la lleva con su huella y da la 0200 y la 0210 por aplicadas.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { clasificar, informe } from '../../../scripts/conta/produccion/analizar.mjs'

const wf = readFileSync('.github/workflows/aplicar-produccion-conta.yml', 'utf8')
const tablas = new RegExp(/CAMINO_TABLAS: '([^']+)'/.exec(wf)![1])
const funciones = new RegExp(/CAMINO_FUNCIONES: '([^']+)'/.exec(wf)![1])

describe('Permisos · camino del pedido', () => {
  it('las tablas de la puerta están en CAMINO_TABLAS', () => {
    expect(tablas.test('public.conta_acceso')).toBe(true)
    expect(tablas.test('public.conta_acceso_recurso')).toBe(true)
    expect(tablas.test('public.conta_acceso_evento')).toBe(false)
  })
  it('las _acc_* y la puerta están en CAMINO_FUNCIONES', () => {
    for (const f of ['public._acc_estado()', 'public._acc_libre()', 'public._acc_nivel(text,text)', 'public._acc_politica_poner(text)',
      'public._acc_trabaja_en_folvy(uuid)', 'public.conta_antes_de_cada_peticion()']) expect(funciones.test(f), f).toBe(true)
    expect(funciones.test('public.conta_acceso_guardar(uuid,uuid,text,jsonb,jsonb,boolean,uuid[])')).toBe(false)
  })
  it('lo de antes sigue en el camino', () => {
    expect(tablas.test('public.sale')).toBe(true)
    expect(funciones.test('public.fiscal_for_print(text,uuid)')).toBe(true)
  })
})

describe('Permisos · «alter role» pide autorizo, y la 0220 va en su propia tanda', () => {
  it('alter role / database / system: configura', () => {
    expect(clasificar("alter role authenticator set pgrst.db_pre_request = 'public.x'")[0]).toMatchObject({ accion: 'configura', objeto: 'role authenticator' })
    expect(clasificar('alter role authenticator reset pgrst.db_pre_request')[0]).toMatchObject({ accion: 'configura' })
    expect(clasificar("alter database postgres set statement_timeout = '1s'")[0]).toMatchObject({ accion: 'configura' })
    expect(clasificar("alter system set work_mem = '1MB'")[0]).toMatchObject({ accion: 'configura', objeto: 'system' })
  })
  it('la 0220 sale AUTORIZO aunque no exista nada en producción', () => {
    const f = 'supabase/migrations/20261211T0220_a_permisos_puerta.sql'
    const r = informe([f], { tablas: [], funciones: [], camino: { tablas: [], funciones: [] } }, {}) as { ficheros: Record<string, string> }
    expect(r.ficheros[f]).toBe('autorizo')
  })
  it('la 0220 va en su segunda tanda: debajo de la 0210, con la 0200 y la 0210 ya aplicadas en producción', () => {
    const carpeta = 'supabase/produccion/tandas/sumied/conta-a-permisos-accesos'
    const lineas = readFileSync(`${carpeta}/aplicar.txt`, 'utf8')
      .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    const [a0200, a0210, a0220] = ['20261211T0200_a_permisos_anade', '20261211T0210_a_permisos_cierra', '20261211T0220_a_permisos_puerta']
      .map((m) => `supabase/migrations/${m}.sql`)
    expect(lineas.filter((l) => l.startsWith('supabase/'))).toEqual([a0200, a0210, a0220])
    const contexto = JSON.parse(readFileSync(`${carpeta}/contexto.json`, 'utf8')) as { _que: string; tanda: Record<string, string> }
    expect(Object.keys(contexto.tanda)).toEqual([a0200, a0210, a0220])
    expect(contexto._que).toMatch(/la 0200 y la 0210 ya aplicadas/)
  })
})

describe('Permisos · lo que pidió la segunda revisión, en el SQL', () => {
  const a0200 = readFileSync('supabase/migrations/20261211T0200_a_permisos_anade.sql', 'utf8')
  const a0210 = readFileSync('supabase/migrations/20261211T0210_a_permisos_cierra.sql', 'utf8')
  const d0210 = readFileSync('supabase/vuelta-atras/20261211T0210_a_permisos_cierra.down.sql', 'utf8')
  it('conta_acceso_guardar niega límites a quien trabaja en Folvy, antes de guardar nada', () => {
    const cuerpo = a0200.slice(a0200.indexOf('create or replace function public.conta_acceso_guardar('))
    const niega = cuerpo.indexOf('public._acc_trabaja_en_folvy(p_user_id)')
    expect(niega).toBeGreaterThan(0)
    expect(niega).toBeLessThan(cuerpo.indexOf('insert into public.conta_acceso '))
    expect(a0200).toMatch(/employee_id is not null/)
    expect(a0200).toMatch(/join public\.employees e on e\.account_id = up\.account_id/)
    expect(a0200).toMatch(/join public\.locations l on l\.account_id = up\.account_id/)
  })
  it('_acc_politicas_quitar se niega con alguien con límites, antes de su primer COMMIT', () => {
    const cuerpo = a0210.slice(a0210.indexOf('create or replace procedure public._acc_politicas_quitar()'))
    const niega = cuerpo.indexOf("a.perfil <> 'administrador'")
    expect(niega).toBeGreaterThan(0)
    expect(niega).toBeLessThan(cuerpo.indexOf('commit;'))
  })
  it('la vuelta atrás de la 0210 deja el disparador sin efecto antes de intentar quitarlo, con lock_timeout', () => {
    const sinEfecto = d0210.indexOf('create or replace function public._acc_perfil_guardado()')
    const quita = d0210.indexOf('drop trigger if exists acc_perfil_guardado on public.user_profiles;')
    expect(sinEfecto).toBeGreaterThan(0)
    expect(sinEfecto).toBeLessThan(quita)
    expect(d0210).toMatch(/set_config\('lock_timeout', '300ms', true\)/)
    expect(d0210).toMatch(/exception when lock_not_available/)
    // Ningún «drop trigger» suelto, fuera del bloque que lo intenta con lock_timeout.
    expect(d0210.split('\n').filter((l) => /^drop trigger/.test(l))).toEqual([])
  })
  it('la 0210 de ida pone el disparador con lock_timeout de 300 ms, reintentos, y si no puede falla limpio', () => {
    const bloque = a0210.slice(a0210.indexOf("perform set_config('lock_timeout', '300ms', true);"))
    expect(bloque.length).toBeLessThan(a0210.length)
    expect(bloque.indexOf('drop trigger if exists acc_perfil_guardado on public.user_profiles;')).toBeGreaterThan(0)
    expect(bloque.indexOf('create trigger acc_perfil_guardado before update on public.user_profiles')).toBeGreaterThan(0)
    expect(bloque).toMatch(/exception when lock_not_available/)
    expect(bloque).toMatch(/for v_intento in 1\.\.3 loop/)
    expect(bloque).toMatch(/raise exception 'user_profiles ocupada/)
    // Ningún «drop trigger» ni «create trigger» suelto, fuera del bloque con lock_timeout.
    expect(a0210.split('\n').filter((l) => /^(drop|create) trigger/.test(l))).toEqual([])
  })
})
