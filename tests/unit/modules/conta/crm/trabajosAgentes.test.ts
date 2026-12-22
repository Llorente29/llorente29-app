// tests/unit/modules/conta/crm/trabajosAgentes.test.ts
//
// CFG1 · Qué hace cada agente solo y qué pregunta. La base y la pantalla tienen que decir lo mismo.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TRABAJOS, modoDe, tareaPara, trabajosDe, type Trabajo } from '../../../../../src/modules/conta/crm/agentes/trabajos'

const D = 'src/modules/conta/crm/agentes/'
describe('el trabajo de los agentes (CFG1)', () => {
  it('nacen preguntando, y lo que escribe a clientes no va solo aunque lo diga la fila', () => {
    expect(modoDe({}, 'tramites.repartir')).toBe('pregunta'); expect(modoDe({ 'tramites.repartir': 'solo' }, 'tramites.repartir')).toBe('solo')
    expect(modoDe({ 'cobros.avisos': 'solo' }, 'cobros.avisos')).toBe('pregunta'); expect(modoDe({ 'cobros.avisos': 'no' }, 'cobros.avisos')).toBe('no')
  })
  it('la base deja ir solos justo a los mismos', () => {
    const sql = readFileSync('supabase/migrations/20261222T1900_cfg1_trabajos_de_agentes.sql', 'utf8'), lista = /modo <> 'solo' or trabajo in \(([^)]*)\)/.exec(sql)![1]
    expect([...lista.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort()).toEqual(TRABAJOS.filter((t: Trabajo) => !t.siempre).map((t) => t.id).sort())
  })
  it('cada trabajo tiene su lote en la pantalla', () => {
    const codigo = ['Cobros', 'Clientes', 'Tramites', 'Fiscal'].map((x) => readFileSync(`${D}ParaHoy${x}.tsx`, 'utf8')).join('\n')
    expect(TRABAJOS.filter((t) => !codigo.includes(`trabajo="${t.id}"`) && !codigo.includes(`lote('${t.id}'`)).map((t) => t.id)).toEqual([]); expect(trabajosDe('despacho')).toEqual([])
  })
  it('la tarea que se hace sola y no lleva nadie se queda sin responsable', () => {
    expect([tareaPara('u', 'Ana', null), tareaPara(null, null, 'yo'), tareaPara(null, null, null)]).toEqual(['Tarea creada para Ana.', 'Tarea creada para ti.', 'Tarea creada sin responsable: no lo lleva nadie.'])
  })
})
