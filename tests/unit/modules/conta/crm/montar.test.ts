// tests/unit/modules/conta/crm/montar.test.ts
//
// CRMORG5 · El núcleo de «Montar el organigrama» (src/modules/conta/crm/equipo/montar.ts): el área por el nombre, lo que
// se propone con y sin Bitrix24, la corona (un jefe por área), la capacidad sugerida (§4) y el plan. Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  AREAS_ASESORIA, aLaDecena, alternarArea, alternarJefe, alternarPersonaArea, areaPorNombre, capacidadDe,
  capacidadSugerida, planDe, ponerCapacidad, proponer, resumenBorrador, type DatosMontar, type PersonaMontar,
} from '@/modules/conta/crm/equipo/montar'

const per = (clave: string, extra: Partial<PersonaMontar> = {}): PersonaMontar => ({
  clave, persona_id: null, user_id: null, bitrix_id: null, nombre: `Persona ${clave}`, cargo: null, foto_ruta: null,
  con_acceso: true, ultima_conexion: null, bitrix_departamentos: [], areas: [], jefe_de: [], llevaba: {}, ...extra,
})
const datos = (extra: Partial<DatosMontar> = {}): DatosMontar => ({
  con_bitrix: false, despacho: 'Despacho Inventado', clientes_por_area: {}, clientes_total: 0, equipos: [], bitrix: [],
  personas: [], ultimo: null, ...extra,
})

describe('el área por el nombre del departamento', () => {
  it('lee los nombres de una asesoría', () => {
    expect(areaPorNombre('Contabilidad')).toBe('contable')
    expect(areaPorNombre('Dirección')).toBe('general')
    expect(areaPorNombre('Departamento Laboral')).toBe('laboral')
    expect(areaPorNombre('Nóminas')).toBe('laboral')
    expect(areaPorNombre('Impuestos')).toBe('fiscal')
    expect(areaPorNombre('Campaña de la Renta')).toBe('renta')
    expect(areaPorNombre('Mercantil y sociedades')).toBe('mercantil')
    expect(areaPorNombre('Sociedades')).toBe('mercantil')
    expect(areaPorNombre('Recepción')).toBe('general')
  })
  it('sin pista, ninguna', () => {
    expect(areaPorNombre('Equipo azul')).toBeNull()
    expect(areaPorNombre(null)).toBeNull()
  })
})

describe('lo que se propone', () => {
  it('sin Bitrix24: las seis áreas marcadas y nadie colocado', () => {
    const b = proponer(datos({ personas: [per('u:1'), per('u:2')] }))
    expect(b.areas).toEqual([...AREAS_ASESORIA])
    expect(b.gente['u:1']).toEqual({ areas: [], jefe_de: [] })
  })
  it('con Bitrix24: áreas por el nombre, su gente y su jefe', () => {
    const d = datos({
      con_bitrix: true,
      bitrix: [
        { bitrix_id: 'd1', nombre: 'Contabilidad', jefe: 'b1', corresponde_a: null, gente: 2 },
        { bitrix_id: 'd2', nombre: 'Dirección', jefe: null, corresponde_a: null, gente: 1 },
        { bitrix_id: 'd3', nombre: 'Equipo azul', jefe: null, corresponde_a: null, gente: 0 },
      ],
      personas: [
        per('b:b1', { bitrix_id: 'b1', bitrix_departamentos: ['d1'] }),
        per('b:b2', { bitrix_id: 'b2', bitrix_departamentos: ['d1', 'd2'] }),
        per('u:3'),
      ],
    })
    const b = proponer(d)
    expect(b.areas).toEqual(['general', 'contable'])
    expect(b.bitrix).toEqual({ d1: 'contable', d2: 'general', d3: null })
    expect(b.gente['b:b1']).toEqual({ areas: ['contable'], jefe_de: ['contable'] })
    expect(b.gente['b:b2'].areas).toEqual(['general', 'contable'])
    expect(b.gente['u:3'].areas).toEqual([])
  })
  it('con «Corresponde a» ya puesto, manda el área de ese equipo', () => {
    const d = datos({
      con_bitrix: true,
      equipos: [{ id: 'e1', nombre: 'Lo de Hacienda', area: 'fiscal', responsable_id: null }],
      bitrix: [{ bitrix_id: 'd1', nombre: 'Equipo azul', jefe: null, corresponde_a: 'e1', gente: 1 }],
    })
    expect(proponer(d).bitrix.d1).toBe('fiscal')
  })
  it('ya montado: lo de ahora, con su capacidad', () => {
    const d = datos({ con_bitrix: true, personas: [per('p:1', { areas: [{ area: 'renta', papel: 'miembro', capacidad: 40 }], jefe_de: ['renta'] })] })
    const b = proponer(d)
    expect(b.areas).toEqual(['renta'])
    expect(b.gente['p:1']).toEqual({ areas: ['renta'], jefe_de: ['renta'] })
    expect(capacidadDe(d, b, 'p:1', 'renta')).toBe(40)
  })
})

describe('cada clic', () => {
  const d = datos({ personas: [per('u:1'), per('u:2')] })
  it('la corona: un jefe por área, y quien la recibe entra en el área', () => {
    let b = proponer(d)
    b = alternarJefe(b, 'u:1', 'fiscal')
    expect(b.gente['u:1']).toEqual({ areas: ['fiscal'], jefe_de: ['fiscal'] })
    b = alternarJefe(b, 'u:2', 'fiscal')
    expect(b.gente['u:1'].jefe_de).toEqual([])
    expect(b.gente['u:2'].jefe_de).toEqual(['fiscal'])
  })
  it('quitar a alguien de un área le quita la corona; quitar el área la quita de todos', () => {
    let b = alternarJefe(proponer(d), 'u:1', 'fiscal')
    b = alternarPersonaArea(b, 'u:1', 'contable')
    expect(b.gente['u:1'].areas).toEqual(['fiscal', 'contable'])
    expect(alternarPersonaArea(b, 'u:1', 'fiscal').gente['u:1']).toEqual({ areas: ['contable'], jefe_de: [] })
    const sin = alternarArea(b, 'fiscal')
    expect(sin.areas).not.toContain('fiscal')
    expect(sin.gente['u:1']).toEqual({ areas: ['contable'], jefe_de: [] })
    expect(alternarArea(sin, 'fiscal').areas).toContain('fiscal')
  })
  it('el resumen cuenta quién falta y qué área no tiene jefe', () => {
    const b = alternarJefe(proponer(d), 'u:1', 'general')
    expect(resumenBorrador(d, b)).toEqual({ areas: 6, colocadas: 1, sinArea: 1, sinJefe: ['fiscal', 'contable', 'laboral', 'renta', 'mercantil'] })
  })
})

describe('la capacidad sugerida (§4)', () => {
  it('a la decena hacia arriba, sin el error de la coma', () => {
    expect(aLaDecena(96 * 1.15)).toBe(120)
    expect(aLaDecena(38 * 1.15)).toBe(50)
    expect(aLaDecena(100 * 1.15)).toBe(120)
    expect(aLaDecena(200 * 1.15)).toBe(230)
  })
  it('sin Bitrix24: clientes del área ÷ su gente × 1,15', () => {
    const d = datos({ clientes_por_area: { fiscal: 200 }, personas: [per('u:1'), per('u:2')] })
    let b = alternarPersonaArea(proponer(d), 'u:1', 'fiscal')
    b = alternarPersonaArea(b, 'u:2', 'fiscal')
    expect(capacidadSugerida(d, b, 'u:1', 'fiscal')).toEqual({ n: 120, como: '200 clientes ÷ 2 × 1,15' })
    expect(capacidadSugerida(d, b, 'u:1', 'renta').n).toBeNull()
  })
  it('con Bitrix24: lo que llevaba × 1,15; y la puesta a mano manda', () => {
    const d = datos({ con_bitrix: true, clientes_por_area: { contable: 500 }, personas: [per('b:1', { bitrix_id: '1', llevaba: { contable: 96 } })] })
    let b = alternarPersonaArea(proponer(d), 'b:1', 'contable')
    expect(capacidadSugerida(d, b, 'b:1', 'contable')).toEqual({ n: 120, como: 'Llevaba 96 × 1,15' })
    b = ponerCapacidad(b, 'b:1', 'contable', 130)
    expect(capacidadDe(d, b, 'b:1', 'contable')).toBe(130)
  })
})

describe('el plan', () => {
  it('manda las colocadas con su capacidad y jefe, las que tenían áreas (para quitárselas) y Bitrix24', () => {
    const d = datos({
      con_bitrix: true, clientes_por_area: { contable: 10 },
      bitrix: [{ bitrix_id: 'd1', nombre: 'Contabilidad', jefe: 'b1', corresponde_a: null, gente: 1 }],
      personas: [per('b:b1', { bitrix_id: 'b1', bitrix_departamentos: ['d1'] }), per('u:2'), per('u:3')],
    })
    let b = proponer(d)
    b = alternarArea(b, 'general')
    const plan = planDe(d, b)
    expect(plan.areas).toEqual(['general', 'contable'])
    expect(plan.personas).toEqual([{ clave: 'b:b1', areas: [{ area: 'contable', capacidad: 20 }], jefe_de: ['contable'] }])
    expect(plan.bitrix).toEqual([{ bitrix_id: 'd1', area: 'contable' }])
  })
})
