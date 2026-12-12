// R23f · La dirección de Bitrix24, campo a campo (respuesta 5 al R23, Julio 29/11). Lo que se lee de cada fuente: con
// todas sus partes (los campos sueltos de «Dirección»), sin población (solo el texto con su código postal, también
// pegado: «CP28770») y sin código postal. Y la ciudad de otra dirección de la misma ficha con el mismo código postal,
// que solo sirve para PROPONERLA (no se mezclan dos direcciones). Partir el texto lo hace la base
// (conta_direccion_partir, probada en supabase/staging/sql/20261130_r23f_direccion_prueba.sql). Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { camposQueSePiden, cpDelTexto, leerEmpresa, type MapaBitrix } from '../../../../../supabase/functions/conta-bitrix-leer/mapa'

const MAPA: MapaBitrix = {
  nombre: 'Gestoría de prueba',
  campos: [{ codigo: 'TITLE', campo: 'nombre' }],
  formaPagoAEmisor: {},
  direcciones: [
    { etiqueta: 'Dirección Fiscal', calle: 'UF_CRM_FISCAL' },
    { etiqueta: 'Dirección', calle: 'ADDRESS', cp: 'ADDRESS_POSTAL_CODE', poblacion: 'ADDRESS_CITY', provincia: 'ADDRESS_PROVINCE' },
  ],
  confirmado: { quien: 'persona-de-prueba', cuando: '2026-11-30T05:00:00Z' },
}

describe('R23f · la dirección de Bitrix24, campo a campo', () => {
  it('se pide también el país de la dirección estándar', () => {
    expect(camposQueSePiden(MAPA)).toEqual(expect.arrayContaining(['UF_CRM_FISCAL', 'ADDRESS', 'ADDRESS_POSTAL_CODE', 'ADDRESS_CITY', 'ADDRESS_PROVINCE', 'ADDRESS_COUNTRY']))
  })

  it('con todas sus partes: cada una en su campo', () => {
    const f = leerEmpresa({ ID: '1', TITLE: 'C', ADDRESS: 'Calle Inventada 1|;|9', ADDRESS_POSTAL_CODE: '28000', ADDRESS_CITY: 'Ciudad Inventada', ADDRESS_PROVINCE: 'Provincia Inventada', ADDRESS_COUNTRY: 'País Inventado' }, MAPA)
    expect(f).toMatchObject({ calle: 'Calle Inventada 1', cp: '28000', poblacion: 'Ciudad Inventada', provincia: 'Provincia Inventada', pais: 'País Inventado', direccionDe: 'Dirección' })
    expect(f.ciudadDeOtra).toBeUndefined()
  })

  it('sin población: el texto entero en la calle y el código postal sacado de él, también pegado a «CP»', () => {
    expect(leerEmpresa({ ID: '2', TITLE: 'C', UF_CRM_FISCAL: 'CL INVENTADA 24, CP28770|;|5' }, MAPA))
      .toMatchObject({ calle: 'CL INVENTADA 24, CP28770', cp: '28770', poblacion: null, provincia: null, direccionDe: 'Dirección Fiscal' })
    expect(cpDelTexto('CL INVENTADA 24, CP28770')).toBe('28770')
    expect(cpDelTexto('Calle Inventada 3, 280001')).toBeNull()
    expect(cpDelTexto('Calle Inventada 3, 28000 Madrid')).toBe('28000')
  })

  it('sin código postal: ni código postal ni ciudad', () => {
    expect(leerEmpresa({ ID: '3', TITLE: 'C', UF_CRM_FISCAL: 'Calle Inventada 3, piso 1|;|7' }, MAPA))
      .toMatchObject({ calle: 'Calle Inventada 3, piso 1', cp: null, poblacion: null, provincia: null })
  })

  it('la ciudad de otra dirección con el mismo código postal, solo para proponerla; con otro código postal, no', () => {
    const fila = { ID: '4', TITLE: 'C', UF_CRM_FISCAL: 'Calle Inventada 4, CP 28000|;|1', ADDRESS: 'Calle Inventada 4', ADDRESS_POSTAL_CODE: '28000', ADDRESS_CITY: 'Ciudad Inventada' }
    const f = leerEmpresa(fila, MAPA)
    expect(f).toMatchObject({ calle: 'Calle Inventada 4, CP 28000', cp: '28000', poblacion: null, direccionDe: 'Dirección Fiscal' })
    expect(f.ciudadDeOtra).toEqual({ ciudad: 'Ciudad Inventada', provincia: null, cp: '28000', de: 'Dirección' })
    expect(leerEmpresa({ ...fila, ADDRESS_POSTAL_CODE: '28999' }, MAPA).ciudadDeOtra).toBeUndefined()
  })
})
