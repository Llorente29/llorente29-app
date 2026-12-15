// tests/unit/modules/conta/crm/relaciones.test.ts
//
// CRM25 · Relaciones y bandeja de duplicados: el núcleo puro (src/modules/conta/crm/clientes/relaciones/modelo.ts). Las
// formas son las de conta_crm_relacion y conta_crm_bandeja (2135). Los papeles de Bitrix24 salen de sus campos reales
// («Nombre y Apellido Administrador 1», «DNI/NIE Socio 1», «¿Porcentaje de participación en la sociedad? Socio 1»).
// Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  contarBandeja, llevaPorcentaje, loQuePasa, papelEnPalabras, papelPorDefecto, relacionesDeFicha,
  type Bandeja, type FilaRelacion, type ResultadoUnir,
} from '@/modules/conta/crm/clientes/relaciones/modelo'

const rel = (x: Partial<FilaRelacion>): FilaRelacion => ({
  id: 'r1', party_id: 'sl', con_party: null, con_nombre: null, papel: 'administrador', porcentaje: null, detalle: null,
  estado: 'confirmada', origen: 'a_mano', duplicado_id: null, ...x,
})

describe('el papel en palabras', () => {
  it('desde la sociedad dice qué es la persona, con su % si es socia', () => {
    expect(papelEnPalabras('admin_socio', '60.00', false)).toBe('Administrador y socio · 60 %')
    expect(papelEnPalabras('socio', 33.33, false)).toBe('Socio · 33,33 %')
    expect(papelEnPalabras('administrador', 50, false)).toBe('Administrador')
  })
  it('desde la persona dice qué es ella de la sociedad', () => {
    expect(papelEnPalabras('admin_socio', 60, true)).toBe('Administra y es socio de · 60 %')
    expect(papelEnPalabras('titular', null, true)).toBe('Su sociedad')
    expect(papelEnPalabras('conyuge', null, true)).toBe('Cónyuge')
  })
  it('el % solo es de los socios', () => {
    expect(llevaPorcentaje('socio')).toBe(true)
    expect(llevaPorcentaje('admin_socio')).toBe(true)
    expect(llevaPorcentaje('conyuge')).toBe(false)
  })
})

describe('las relaciones de una ficha', () => {
  const nombres = new Map([['sl', 'Sociedad Inventada SL'], ['ana', 'Ana Inventada']])
  const filas = [
    rel({ id: 'a', con_party: 'ana', papel: 'admin_socio', porcentaje: '60.00' }),
    rel({ id: 'b', con_nombre: 'Persona Sin Ficha', papel: 'socio', porcentaje: 40, estado: 'propuesta', origen: 'bitrix' }),
    rel({ id: 'c', con_nombre: 'Descartada', estado: 'descartada', origen: 'bitrix' }),
  ]
  it('en la sociedad: las confirmadas primero, las propuestas después y nunca las descartadas', () => {
    const r = relacionesDeFicha('sl', filas, nombres)
    expect(r.map((x) => x.id)).toEqual(['a', 'b'])
    expect(r[0]).toMatchObject({ nombre: 'Ana Inventada', otraFicha: 'ana', papel: 'Administrador y socio · 60 %', propuesta: false, desdeLaOtra: false })
    expect(r[1]).toMatchObject({ nombre: 'Persona Sin Ficha', otraFicha: null, propuesta: true, origen: 'bitrix', porcentaje: 40 })
  })
  it('en la persona: la misma relación vista desde el otro lado', () => {
    const r = relacionesDeFicha('ana', filas, nombres)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ nombre: 'Sociedad Inventada SL', otraFicha: 'sl', papel: 'Administra y es socio de · 60 %', desdeLaOtra: true })
  })
})

describe('la bandeja', () => {
  const lado = { party: 'p', nombre: 'X', nif: null, archivada: false, correo: null, telefono: null, url: null, creado: null, externo: '1', estado: null,
    revisar: null, cobroAlMes: null, soloRenta: null, fuentes: null, codigo: null, contabilidad: false }
  const b: Bandeja = {
    duplicados: [
      { id: '1', clase: 'confirmar', motivo: 'Mismo nombre', papel: null, detectado: '', a: lado, b: lado },
      { id: '2', clase: 'confirmar', motivo: 'Mismo nombre', papel: null, detectado: '', a: lado, b: lado },
      { id: '3', clase: 'revisar', motivo: 'NIF distinto', papel: null, detectado: '', a: lado, b: lado },
      { id: '4', clase: 'relacion', motivo: 'Comparten teléfono', papel: 'administrador', detectado: '', a: lado, b: lado },
    ],
    relaciones: [{ id: 'r', papel: 'administrador', porcentaje: null, detalle: null, origen: 'bitrix', party: 's', nombre: 'S', nif: null, conParty: null, conNombre: 'P', conNif: null }],
    uniones: [{ id: 'u1', resumen: '', quien: 'Julio', at: '', queda: 'p', deshecha: false }, { id: 'u2', resumen: '', quien: 'Julio', at: '', queda: 'p', deshecha: true }],
    decididas: { unidas: 1, descartadas: 0, relaciones: 0 },
  }
  it('cuenta cada pestaña sin esconder ninguna (las relaciones suman las del motor y las de Bitrix24)', () => {
    expect(contarBandeja(b)).toEqual({ confirmar: 2, revisar: 1, relaciones: 2, hechas: 1 })
    expect(contarBandeja(undefined)).toEqual({ confirmar: 0, revisar: 0, relaciones: 0, hechas: 0 })
  })
  it('propone el papel según lo que vio el motor', () => {
    expect(papelPorDefecto('administrador')).toBe('admin_socio')
    expect(papelPorDefecto('familia')).toBe('familiar')
  })
  it('dice lo que pasa a la ficha que queda: lo de facturar y lo del CRM', () => {
    const r = {
      movidos: [{ que: 'el código de cliente y la forma de cobro', tabla: 'conta_cobro_cliente', n: 1 }, { que: 'líneas de cuota', tabla: 'conta_linea', n: 3 }],
      crm: { fuentes: 2, registros: 0, tareas: 1, notas: 0 },
    } as unknown as ResultadoUnir
    expect(loQuePasa(r)).toEqual(['el código de cliente y la forma de cobro', 'líneas de cuota (3)', '2 fichas de Bitrix24', '1 tarea'])
  })
})
