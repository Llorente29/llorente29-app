// tests/unit/modules/conta/crm/roles.test.ts
//
// CRM17 · Los roles del CRM: lo que decide la pantalla sin base (src/modules/conta/crm/equipo/roles.ts). Los de serie
// tienen que ser los mismos que _conta_crm_rol_serie de la migración 20261213T1035 (se lee el fichero).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  cambiosDeRol, destinosAlQuitar, estaCambiado, nombreDeRolEn, ordenarRoles, problemaDeRol, resumenRol, ROLES_DE_SERIE, type RolDef,
} from '@/modules/conta/crm/equipo/roles'
import { nombreDeRol, ROLES_CRM } from '@/modules/conta/crm/equipo/modelo'

const serie = (clave: string): RolDef => ({ ...ROLES_DE_SERIE.find((r) => r.clave === clave)! })

describe('CRM17 · roles de serie', () => {
  it('son los mismos que los de la base (_conta_crm_rol_serie)', () => {
    const sql = readFileSync('supabase/migrations/20261213T1035_crm17_roles.sql', 'utf8')
    const cuerpo = sql.slice(sql.indexOf('function public._conta_crm_rol_serie'), sql.indexOf('$$;', sql.indexOf('function public._conta_crm_rol_serie')))
    const filas = [...cuerpo.matchAll(/\('([a-z]+)', '([^']+)', '([^']+)', '(\w+)', '(\w+)', '(\w+)', '(\w+)', (true|false), (true|false), (true|false), (true|false), (\d+)\)/g)]
    expect(filas).toHaveLength(5)
    for (const f of filas) {
      const r = serie(f[1])
      expect([r.nombre, r.que, r.fichas, r.tareas, r.conversaciones, r.cambiar, String(r.borrar), String(r.exportar), String(r.importes), String(r.ajustes), String(r.orden)])
        .toEqual(f.slice(2))
    }
  })

  it('el desplegable de siempre (ROLES_CRM) sale de ellos, con los nombres nuevos', () => {
    expect(ROLES_CRM.map((r) => r.nombre)).toEqual(['Administrador', 'Responsable de departamento', 'Comercial', 'Técnico', 'Solo lectura'])
    expect(nombreDeRol('encargado')).toBe('Responsable de departamento')
    expect(nombreDeRol(null)).toBe('Sin rol')
  })
})

describe('CRM17 · nombres y resumen', () => {
  it('el nombre sale del despacho, si no de serie, si no la clave', () => {
    const propios = [{ ...serie('comercial'), nombre: 'Ventas' }, { ...serie('empleado'), clave: 'p_asesor', nombre: 'Asesor', de_serie: false }]
    expect(nombreDeRolEn(propios, 'comercial')).toBe('Ventas')
    expect(nombreDeRolEn(propios, 'p_asesor')).toBe('Asesor')
    expect(nombreDeRolEn(propios, 'lectura')).toBe('Solo lectura')
    expect(nombreDeRolEn(propios, 'p_otro')).toBe('p_otro')
  })

  it('resume cada rol de serie en una línea que se entiende', () => {
    expect(resumenRol(serie('administrador'))).toBe('Ve y cambia todo, y monta el CRM.')
    expect(resumenRol(serie('encargado'))).toBe('Ve y cambia lo de su departamento.')
    expect(resumenRol(serie('empleado'))).toBe('Ve y cambia lo suyo.')
    expect(resumenRol(serie('lectura'))).toBe('Ve todo y no cambia nada.')
    expect(resumenRol({ ...serie('empleado'), fichas: 'todo' })).toBe('Ve todo en fichas, lo suyo en tareas y cambia lo suyo.')
    expect(resumenRol({ ...serie('encargado'), cambiar: 'suyo' })).toBe('Ve lo de su departamento y cambia lo suyo.')
  })
})

describe('CRM17 · cambiar un rol', () => {
  it('solo manda lo que ha cambiado', () => {
    const antes = serie('comercial')
    expect(cambiosDeRol(antes, { ...antes })).toEqual({})
    expect(cambiosDeRol(antes, { ...antes, nombre: ' Ventas ', fichas: 'departamento', importes: false })).toEqual({ nombre: 'Ventas', fichas: 'departamento', importes: false })
  })

  it('sabe si uno de serie está cambiado (y un propio nunca lo está)', () => {
    expect(estaCambiado(serie('comercial'))).toBe(false)
    expect(estaCambiado({ ...serie('comercial'), importes: false })).toBe(true)
    expect(estaCambiado({ ...serie('comercial'), clave: 'p_x', de_serie: false, importes: false })).toBe(false)
  })

  it('no deja un nombre vacío, largo o repetido (sin mirar mayúsculas)', () => {
    const roles = [...ROLES_DE_SERIE]
    expect(problemaDeRol({ clave: 'comercial', nombre: '  ' }, roles)).toBe('Escribe el nombre del rol.')
    expect(problemaDeRol({ clave: 'comercial', nombre: 'x'.repeat(41) }, roles)).toMatch(/40 letras/)
    expect(problemaDeRol({ clave: 'comercial', nombre: 'técnico' }, roles)).toBe('Ya hay un rol que se llama «técnico».')
    expect(problemaDeRol({ clave: 'comercial', nombre: 'Comercial' }, roles)).toBeNull()
    expect(problemaDeRol({ clave: '', nombre: 'Asesor  sénior' }, roles)).toBeNull()
  })

  it('al quitar un rol, su gente puede pasar a cualquiera menos a él', () => {
    const roles = [...ROLES_DE_SERIE, { ...serie('empleado'), clave: 'p_asesor', nombre: 'Asesor', de_serie: false, orden: 100 }]
    expect(destinosAlQuitar(roles, 'p_asesor').map((r) => r.clave)).toEqual(['administrador', 'encargado', 'comercial', 'empleado', 'lectura'])
  })

  it('ordena: los de serie primero y los propios por orden y nombre', () => {
    const roles = [{ ...serie('empleado'), clave: 'p_b', nombre: 'Becario', de_serie: false, orden: 100 }, { ...serie('empleado'), clave: 'p_a', nombre: 'Asesor', de_serie: false, orden: 100 }, ...ROLES_DE_SERIE]
    expect(ordenarRoles(roles).map((r) => r.clave)).toEqual(['administrador', 'encargado', 'comercial', 'empleado', 'lectura', 'p_a', 'p_b'])
  })
})
