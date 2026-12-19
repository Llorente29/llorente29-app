// CB3 · Los arreglos de un clic: qué botones salen de cada comprobación fallida y con qué argumentos. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { argumentosDe, arreglosDe, motivoValido } from '@/modules/conta/crm/clientes/ficha/modeloArreglos'
import type { FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'

const pag = (x: Partial<NonNullable<FichaCobro['pagador']>> = {}): NonNullable<FichaCobro['pagador']> =>
  ({ gc_cliente_id: 'CU1', nombre: 'Pagador Inventado', nif: null, party_id: 'p2', correo: null, mandato: 'active', cuenta_final: '12', banco: null, ...x })
const falla = (accion: string | null) => ({ ok: false, accion, clave: 'x' })

describe('arreglosDe', () => {
  it('lo que está bien o no tiene arreglo no ofrece botones', () => {
    expect(arreglosDe({ pagador: pag(), tipo: null }, { ok: true, accion: 'pasar_al_pagador', clave: 'x' })).toEqual([])
    expect(arreglosDe({ pagador: pag(), tipo: null }, falla(null))).toEqual([])
    expect(arreglosDe({ pagador: pag(), tipo: null }, falla('algo_que_no_existe'))).toEqual([])
  })
  it('facturar a quien no paga: pasar las cuotas (con el nombre de la ficha) o facturar aquí con motivo', () => {
    const l = arreglosDe({ pagador: pag({ ficha_nombre: 'Sociedad Inventada SL' }), tipo: null }, falla('pasar_al_pagador'))
    expect(l.map((a) => a.id)).toEqual(['pasar', 'facturar_aqui'])
    expect(l[0].texto).toBe('Pasar las cuotas a Sociedad Inventada SL')
    expect(l[1].pideMotivo).toBe(true)
    expect(arreglosDe({ pagador: pag(), tipo: null }, falla('pasar_al_pagador'))[0].texto).toBe('Pasar las cuotas a la ficha del pagador')
  })
  it('aceptar el pagador solo si hay una propuesta única', () => {
    expect(arreglosDe({ pagador: pag({ propuesta_party: null }), tipo: null }, falla('aceptar_pagador'))).toEqual([])
    expect(arreglosDe({ pagador: null, tipo: null }, falla('aceptar_pagador'))).toEqual([])
    const l = arreglosDe({ pagador: pag({ propuesta_party: 'p9', propuesta_nombre: 'Alfa Inventada SL' }), tipo: null }, falla('aceptar_pagador'))
    expect(l).toHaveLength(1)
    expect(l[0].texto).toBe('Aceptar a Alfa Inventada SL como pagador')
  })
  it('el correo de GoCardless, un solo botón', () => {
    expect(arreglosDe({ pagador: pag(), tipo: null }, falla('usar_correo_gc')).map((a) => a.id)).toEqual(['correo_gc'])
  })
  it('el tipo: sociedad si el NIF lo dice; si no, autónomo o particular', () => {
    expect(arreglosDe({ pagador: null, tipo: 'company' }, falla('tipo_cliente')).map((a) => a.id)).toEqual(['tipo_sociedad'])
    expect(arreglosDe({ pagador: null, tipo: null }, falla('tipo_cliente')).map((a) => a.id)).toEqual(['tipo_autonomo', 'tipo_particular'])
    expect(arreglosDe({ pagador: null, tipo: 'self_employed' }, falla('tipo_cliente')).map((a) => a.id)).toEqual(['tipo_autonomo', 'tipo_particular'])
  })
})

describe('argumentosDe', () => {
  const lista = arreglosDe({ pagador: pag({ ficha_nombre: 'X' }), tipo: null }, falla('pasar_al_pagador'))
  it('pasar lleva empresa, ficha y mes', () => {
    expect(argumentosDe(lista[0], 'e1', 'f1', '2027-01')).toEqual({ p_company: 'e1', p_party: 'f1', p_mes: '2027-01' })
  })
  it('facturar aquí lleva el motivo sin espacios sobrantes', () => {
    expect(argumentosDe(lista[1], 'e1', 'f1', '2027-01', '  La sociedad paga  ')).toEqual({ p_company: 'e1', p_party: 'f1', p_mes: '2027-01', p_motivo: 'La sociedad paga' })
  })
  it('el tipo no lleva mes, y el de NIF no lleva tipo', () => {
    const t = arreglosDe({ pagador: null, tipo: null }, falla('tipo_cliente'))
    expect(argumentosDe(t[0], 'e1', 'f1', '2027-01')).toEqual({ p_company: 'e1', p_party: 'f1', p_tipo: 'self_employed' })
    expect(argumentosDe(t[1], 'e1', 'f1', '2027-01')).toEqual({ p_company: 'e1', p_party: 'f1', p_tipo: 'person' })
    const s = arreglosDe({ pagador: null, tipo: 'company' }, falla('tipo_cliente'))
    expect(argumentosDe(s[0], 'e1', 'f1', '2027-01')).toEqual({ p_company: 'e1', p_party: 'f1' })
  })
})

describe('motivoValido', () => {
  it('3 letras como mínimo, sin contar espacios', () => {
    expect(motivoValido('  ab ')).toBe(false)
    expect(motivoValido(' abc ')).toBe(true)
  })
})
