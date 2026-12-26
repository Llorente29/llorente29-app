// FD16 · Personalizar la ficha por despacho y tipo de cliente: el modelo (sin red ni pantalla) y los nombres entre comillas.
// Datos inventados (T11). Regla 40: tabla y función comprobadas contra supabase/migrations/20261218T2100_fd16_ficha_disposicion.sql.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  aFilas, alternarPlegado, cuantas, difiere, esFija, estaPlegada, mover, resolverDisposicion, resumenDisposicion, textoDeSerie, textoGuardado,
  textoOcultas, tipoDeDatos, type Entrada, type FilaDisposicion,
} from '@/modules/conta/crm/clientes/ficha/disposicion/modeloDisposicion'

const SECS = [
  { id: 'datos', titulo: 'Datos', modulo: 'nucleo', orden: 10 },
  { id: 'contratado', titulo: 'Contratado', modulo: 'nucleo', orden: 20 },
  { id: 'renta', titulo: 'Renta', modulo: 'renta', orden: 70 },
  { id: 'obligaciones', titulo: 'Obligaciones', modulo: 'fiscal', orden: 65 },
  { id: 'actividad', titulo: 'Actividad', modulo: 'nucleo', orden: 90 },
]
const fila = (tipo: string, seccion: string, orden: number, o: Partial<FilaDisposicion> = {}): FilaDisposicion => ({ tipo_cliente: tipo, seccion, visible: true, plegada: false, orden, ...o })
const ids = (l: { id: string }[]) => l.map((x) => x.id)

describe('FD16 · resolver la disposición', () => {
  it('sin elección del despacho: lo de serie (orden del código, todo a la vista, nada plegado)', () => {
    const r = resolverDisposicion(SECS, [], 'sociedad')
    expect(ids(r)).toEqual(['datos', 'contratado', 'obligaciones', 'renta', 'actividad'])
    expect(r.every((e) => e.visible && !e.plegada && e.deSerie)).toBe(true)
  })
  it('un tipo usa su orden; los demás tipos no se enteran', () => {
    const f = [fila('sociedad', 'renta', 5), fila('sociedad', 'datos', 6, { plegada: true })]
    expect(ids(resolverDisposicion(SECS, f, 'sociedad'))[0]).toBe('renta')
    expect(resolverDisposicion(SECS, f, 'sociedad').find((e) => e.id === 'datos')!.plegada).toBe(true)
    expect(ids(resolverDisposicion(SECS, f, 'autonomo'))).toEqual(['datos', 'contratado', 'obligaciones', 'renta', 'actividad'])
  })
  it('por sección: la fila del tipo, si no la de «todos», si no lo de serie', () => {
    const f = [fila('', 'renta', 15, { visible: false }), fila('', 'obligaciones', 16, { plegada: true }), fila('sociedad', 'renta', 17)]
    const soc = resolverDisposicion(SECS, f, 'sociedad')
    expect(soc.find((e) => e.id === 'renta')!.visible).toBe(true)          // la del tipo gana
    expect(soc.find((e) => e.id === 'obligaciones')!.plegada).toBe(true)   // la de «todos»
    const aut = resolverDisposicion(SECS, f, 'autonomo')
    expect(aut.find((e) => e.id === 'renta')!.visible).toBe(false)         // «todos» la apaga
    expect(aut.find((e) => e.id === 'contratado')!.deSerie).toBe(true)
  })
  it('«datos» y «actividad» no se apagan ni aunque la base lo diga; el tipo vacío no mira filas de tipo', () => {
    const f = [fila('sociedad', 'datos', 10, { visible: false }), fila('sociedad', 'actividad', 90, { visible: false })]
    expect(resolverDisposicion(SECS, f, 'sociedad').filter((e) => esFija(e.id)).every((e) => e.visible)).toBe(true)
    expect(esFija('renta')).toBe(false)
    expect(resolverDisposicion(SECS, [fila('sociedad', 'renta', 1)], '')[0].id).toBe('datos')
  })
  it('regla 7: una sección apagada sigue en la lista (no desaparece), solo marcada', () => {
    const r = resolverDisposicion(SECS, [fila('', 'renta', 70, { visible: false })], '')
    expect(r).toHaveLength(SECS.length)
    expect(r.filter((e) => !e.visible).map((e) => e.id)).toEqual(['renta'])
  })
})

describe('FD16 · tipo del cliente', () => {
  it('la clave, o el nombre con otras mayúsculas o acentos; lo desconocido o vacío es «todos»', () => {
    expect(tipoDeDatos('sociedad')).toBe('sociedad')
    expect(tipoDeDatos('Autónomo')).toBe('autonomo')
    expect(tipoDeDatos('Comunidad de bienes')).toBe('comunidad_bienes')
    expect(tipoDeDatos('Asociación o fundación')).toBe('asociacion')
    expect(tipoDeDatos('otra cosa')).toBe('')
    expect(tipoDeDatos(null)).toBe('')
    expect(tipoDeDatos(42)).toBe('')
  })
})

describe('FD16 · el editor', () => {
  const base = resolverDisposicion(SECS, [], '') as (typeof SECS[number] & Entrada)[]
  it('mover sube y baja un puesto; en los extremos no hace nada', () => {
    expect(ids(mover(base, 'renta', -1))).toEqual(['datos', 'contratado', 'renta', 'obligaciones', 'actividad'])
    expect(ids(mover(base, 'datos', -1))).toEqual(ids(base))
    expect(ids(mover(base, 'actividad', 1))).toEqual(ids(base))
    expect(ids(mover(base, 'no-existe', 1))).toEqual(ids(base))
  })
  it('guardar manda todas, con orden de 10 en 10 y las fijas siempre visibles', () => {
    const e = base.map((x) => (x.id === 'datos' ? { ...x, visible: false } : x))
    const f = aFilas(e)
    expect(f.map((x) => x.orden)).toEqual([10, 20, 30, 40, 50])
    expect(f[0]).toEqual({ seccion: 'datos', visible: true, plegada: false, orden: 10 })
  })
  it('lo guardado y releído da el mismo orden (ida y vuelta)', () => {
    const editado = mover(base, 'renta', -1).map((x) => (x.id === 'obligaciones' ? { ...x, plegada: true, visible: false } : x))
    const filas: FilaDisposicion[] = aFilas(editado).map((x) => ({ tipo_cliente: 'sociedad', ...x }))
    const otra = resolverDisposicion(SECS, filas, 'sociedad')
    expect(ids(otra)).toEqual(ids(editado))
    expect(otra.find((x) => x.id === 'obligaciones')).toMatchObject({ visible: false, plegada: true })
  })
  it('difiere ve el orden, lo oculto y lo plegado', () => {
    expect(difiere(base, base)).toBe(false)
    expect(difiere(base, mover(base, 'renta', -1))).toBe(true)
    expect(difiere(base, base.map((x) => (x.id === 'renta' ? { ...x, plegada: true } : x)))).toBe(true)
    expect(difiere(base, base.slice(1))).toBe(true)
  })
  it('regla 8: guardar y volver a lo de serie dicen qué quedó, con números', () => {
    const e = base.map((x) => (x.id === 'renta' ? { ...x, visible: false } : x.id === 'contratado' ? { ...x, plegada: true } : x))
    expect(cuantas(e)).toEqual({ total: 5, ocultas: 1, plegadas: 1 })
    expect(textoGuardado('sociedad', e)).toBe('Guardado para sociedad: 4 secciones a la vista, 1 oculta, 1 plegada.')
    expect(textoGuardado('', base)).toBe('Guardado para todos los clientes: 5 secciones a la vista, ninguna oculta, ninguna plegada.')
    expect(textoDeSerie('sociedad', 5)).toContain('5 secciones')
    expect(textoDeSerie('', 5)).toContain('5 secciones a la vista')
    expect(resumenDisposicion(e)).toBe('4 a la vista · 1 oculta · 1 plegada')
  })
})

describe('FD16 · lo oculto se dice (regla 7) y cada persona pliega lo suyo', () => {
  it('la franja cuenta y nombra las ocultas', () => {
    expect(textoOcultas(['Renta'], 'sociedad')).toBe('1 sección oculta por tu despacho en los clientes de tipo sociedad: Renta')
    expect(textoOcultas(['Renta', 'Obligaciones'], '')).toBe('2 secciones ocultas por tu despacho en todos los clientes: Renta, Obligaciones')
  })
  it('la elección de la persona gana a la del despacho y, si coincide con ella, se quita', () => {
    const despacho = new Set(['renta'])
    expect(estaPlegada('renta', despacho, {})).toBe(true)
    expect(estaPlegada('datos', despacho, {})).toBe(false)
    const abre = alternarPlegado('renta', despacho, {})
    expect(abre).toEqual({ renta: false })
    expect(estaPlegada('renta', despacho, abre)).toBe(false)
    expect(alternarPlegado('renta', despacho, abre)).toEqual({})
    expect(alternarPlegado('datos', despacho, {})).toEqual({ datos: true })
  })
})

describe('FD16 · regla 40: lo que va entre comillas existe', () => {
  const sql = readFileSync('supabase/migrations/20261218T2100_fd16_ficha_disposicion.sql', 'utf8')
  const api = readFileSync('src/modules/conta/crm/clientes/ficha/disposicion/apiDisposicion.ts', 'utf8')
  it('la tabla y la función de la 2100 son las que nombra el front', () => {
    expect(sql).toMatch(/create table if not exists public\.conta_crm_ficha_disposicion \(/)
    expect(sql).toMatch(/create or replace function public\.conta_crm_ficha_disposicion_guardar\(p_cuenta uuid, p_tipo text, p_filas jsonb\)/)
    expect(api).toContain("tabla('conta_crm_ficha_disposicion')")
    expect(api).toContain("'conta_crm_ficha_disposicion_guardar', { p_cuenta: cuenta, p_tipo: tipo, p_filas:")
  })
  it('lee con la cuenta (regla 9), la RLS es por cuenta y guardar comprueba cuenta y administración', () => {
    expect(api).toMatch(/\.eq\('account_id', cuenta\)/)
    expect(readFileSync('src/modules/conta/crm/clientes/campos/api.ts', 'utf8')).toContain("'conta_crm_ficha_datos'")
    expect(sql).toMatch(/enable row level security/)
    expect(sql).toMatch(/using \(account_id = any \(\(select public\.current_user_account_ids\(\)\)::uuid\[\]\)\)/)
    expect(sql).toMatch(/_conta_crm_admin_de\(p_cuenta\)/)
    expect(sql).toMatch(/current_user_account_ids\(\)::uuid\[\]/)
    expect(sql).toMatch(/revoke all on public\.conta_crm_ficha_disposicion from anon, authenticated/)
  })
  it('solo añade: nada de alter, drop de lo que exista ni update sobre tablas ajenas', () => {
    expect(sql).not.toMatch(/\balter table\b(?!.*enable row level security)/i)
    expect(sql).not.toMatch(/\bdrop (table|function|column)\b/i)
    expect(sql).not.toMatch(/\bupdate\s+public\./i)
  })
  it('«datos» y «actividad» son fijas también en la base', () => {
    expect(sql).toMatch(/seccion not in \('datos', 'actividad'\)/)
  })
  it('el cajón está en la ficha (en «···», Personalizar la ficha) y no toca el menú ni el mapa', () => {
    expect(readFileSync('src/modules/conta/crm/clientes/ficha/v4/TiraFicha.tsx', 'utf8')).toContain('alPersonalizar')
    expect(readFileSync('src/modules/conta/crm/clientes/ficha/FichaPage.tsx', 'utf8')).toContain('<PersonalizarFicha')
  })
})
