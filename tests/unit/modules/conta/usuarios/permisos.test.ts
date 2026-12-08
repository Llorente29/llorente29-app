// tests/unit/modules/conta/usuarios/permisos.test.ts
// Permisos (05/12) · Lo que no es pantalla de «Control de accesos del usuario»: los perfiles (iguales en la base y aquí),
// el perfil que es, el resumen en una línea, los niveles y a qué módulo y apartado va cada botón de la cinta.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  MODULOS_ACCESO, PERFILES, accesoDeBoton, dePerfil, nivelEn, perfilQueEs, puedeBoton, puedeModulo, resumen, sinRepetidos, type AccesoMio,
} from '../../../../../src/modules/conta/administracion/permisos'
import { MODULOS } from '../../../../../src/modules/conta/nucleo/mapa'

const SQL = readFileSync('supabase/migrations/20261211T0200_a_permisos_anade.sql', 'utf8')

describe('los perfiles', () => {
  it('son los cinco que aprobó Julio, y la base dice lo mismo (conta_acceso_perfil)', () => {
    expect(PERFILES.map((p) => p.id)).toEqual(['administrador', 'contable', 'laboral', 'consulta', 'facturacion'])
    for (const p of PERFILES) {
      const m = SQL.match(new RegExp(`when '${p.id}' then '(\\{[^']+\\})'`))
      expect(m, p.id).not.toBeNull()
      expect(JSON.parse(m![1])).toEqual({ modulos: p.modulos, apartados: p.apartados })
    }
  })
  it('Administrador entra en todo con borrar; Solo consulta, solo ver; Laboral, solo lo laboral (y ver Despacho)', () => {
    const adm = PERFILES[0]
    expect(Object.values(adm.modulos).every((n) => n === 3)).toBe(true)
    const consulta = PERFILES.find((p) => p.id === 'consulta')!
    expect(Math.max(...Object.values(consulta.modulos))).toBe(1)
    expect(consulta.modulos.administracion).toBe(0)
    const laboral = PERFILES.find((p) => p.id === 'laboral')!
    expect(laboral.modulos).toMatchObject({ personal: 3, contabilidad: 0, impuestos: 0, facturacion: 0, despacho: 1 })
  })
  it('Facturación (el P01f): factura y cobra sin borrar, y emitir solo lo ve', () => {
    const f = PERFILES.find((p) => p.id === 'facturacion')!
    expect(nivelEn(f, 'facturacion', 'ventas')).toBe(2)
    expect(nivelEn(f, 'facturacion', 'emitir')).toBe(1)
    expect(nivelEn(f, 'contabilidad', 'asientos')).toBe(0)
  })
})

describe('el perfil que es', () => {
  it('el de la lista si coincide en todo; si se toca algo, «personalizado»', () => {
    for (const p of PERFILES) expect(perfilQueEs(p.modulos, p.apartados)).toBe(p.id)
    const c = dePerfil('contable')
    expect(perfilQueEs({ ...c.modulos, personal: 1 }, c.apartados)).toBe('personalizado')
    expect(perfilQueEs(c.modulos, { 'contabilidad.asientos': 1 })).toBe('personalizado')
  })
  it('dePerfil da una copia (tocarla no cambia el perfil)', () => {
    const c = dePerfil('contable')
    c.modulos.contabilidad = 0
    expect(PERFILES.find((p) => p.id === 'contable')!.modulos.contabilidad).toBe(3)
  })
  it('sinRepetidos quita los apartados iguales a su módulo («Igual para todo el módulo»)', () => {
    expect(sinRepetidos({ contabilidad: 3 }, { 'contabilidad.asientos': 3, 'contabilidad.listados': 1 })).toEqual({ 'contabilidad.listados': 1 })
  })
})

describe('el resumen en una línea', () => {
  it('dice los módulos, las empresas y lo que no puede', () => {
    const c = dePerfil('contable')
    expect(resumen('Jenny', { perfil: 'contable', ...c, todas: false, empresas: Array.from({ length: 12 }, (_, i) => String(i)) }))
      .toBe('Jenny · Contable: Despacho, Contabilidad, Facturación y Obligaciones · 12 empresas')
    const v = dePerfil('consulta')
    expect(resumen('Ana', { perfil: 'consulta', ...v, todas: true, empresas: [] })).toMatch(/· todas las empresas · solo ver$/)
    const f = dePerfil('facturacion')
    expect(resumen('Luis', { perfil: 'facturacion', ...f, todas: true, empresas: [] })).toBe('Luis · Facturación: Despacho y Facturación · todas las empresas · sin borrar')
    expect(resumen('Nadie', { perfil: 'personalizado', modulos: {}, apartados: {}, todas: true, empresas: [] })).toMatch(/no entra en ningún módulo/)
  })
})

describe('la cinta', () => {
  it('cada botón de la cinta va a un módulo y apartado que existen', () => {
    for (const m of MODULOS) for (const p of m.pestanas) for (const g of p.grupos) for (const x of g.botones) {
      const d = accesoDeBoton(m.id, p.id, g.titulo, x.id)
      if (!d) continue
      const ma = MODULOS_ACCESO.find((y) => y.id === d[0])
      expect(ma, `${m.id}/${x.id}`).toBeDefined()
      if (d[1]) expect(ma!.apartados.map((a) => a.id), `${m.id}/${x.id}`).toContain(d[1])
    }
  })
  it('sin límites, todo se puede; con Laboral, los asientos no y lo laboral sí', () => {
    expect(puedeBoton(null, 'contabilidad', 'asientos', 'Apuntes de diario', 'asientos')).toBe(true)
    expect(puedeBoton({ libre: true }, 'contabilidad', 'asientos', 'Apuntes de diario', 'asientos')).toBe(true)
    const lab: AccesoMio = { libre: false, perfil: 'laboral', ...dePerfil('laboral'), todas: true, empresas: [] }
    expect(puedeBoton(lab, 'contabilidad', 'asientos', 'Apuntes de diario', 'asientos')).toBe(false)
    expect(puedeBoton(lab, 'personal', 'laboral-equipo', 'Equipo', 'personas')).toBe(true)
    expect(puedeModulo(lab, 'contabilidad')).toBe(false)
    expect(puedeModulo(lab, 'personal')).toBe(true)
    expect(puedeModulo(lab, 'administracion')).toBe(false)
  })
  it('lo de la gestoría está en Despacho pero es Facturación (P01f): Facturación ve Despacho, emitir no lo pulsa… sí lo ve', () => {
    const f: AccesoMio = { libre: false, perfil: 'facturacion', ...dePerfil('facturacion'), todas: true, empresas: [] }
    expect(accesoDeBoton('despacho', 'clientes', 'Gestoría', 'cuotas')).toEqual(['facturacion', 'cuotas'])
    expect(accesoDeBoton('despacho', 'clientes', 'Gestoría', 'facturarMes')).toEqual(['facturacion', 'emitir'])
    expect(puedeModulo(f, 'despacho')).toBe(true)
    expect(puedeBoton(f, 'despacho', 'clientes', 'Gestoría', 'facturarMes')).toBe(true)
    expect(puedeBoton(f, 'contabilidad', 'utilidades', 'Bancos', 'bancos')).toBe(false)
  })
})
