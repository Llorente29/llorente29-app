// tests/unit/modules/conta/e7a/seleccionVariasCuentas.test.ts
//
// Arreglo E7a (08/12) · «Selección de empresa» para quien está en varias cuentas: una pestaña por cuenta, de fábrica la
// abierta; la del despacho con la lista de la base; las demás con sus empresas (de la base sin despacho, o de
// mis_empresas). Con una sola cuenta, todo como antes. Cuentas y empresas inventadas.

import { describe, expect, it } from 'vitest'
import {
  conPestanas, esLaDeLaBase, filasDeLaVista, pestanas, vistaDeFabrica, type EmpresaLista, type ListaSeleccion,
} from '@/modules/conta/seleccion/modelo'
import type { CuentaMia } from '@/modules/multitenancy/lib/misEmpresas'

const cuenta = (id: string, nombre: string, sociedades: string[], activa = false): CuentaMia => ({
  account_id: id, nombre, slug: null, logo: null, rol: 'admin', solo_sumied: false, activa,
  sociedades: sociedades.map((s) => ({ id: `${id}:${s}`, nombre: s, razon_social: `${s} SL`, color: null, logo: null })),
})

const fila = (empresa: string, cta: string, o: Partial<EmpresaLista> = {}): EmpresaLista => ({
  registro: null, codigo: null, origen: 'sumied', empresa, cuenta: cta, cuentaNombre: cta, nombre: empresa, comercial: null,
  nif: 'B00000000', poblacion: null, provincia: null, activa: true, puedeAbrir: true, contabilidadDesde: null, ejercicioAbierto: null,
  responsable: null, responsableNombre: null, fijada: false, abiertaEn: null, ultimaEn: null, ultimaQuien: null, ...o,
})

const DESPACHO = cuenta('desp', 'Gestoría de Prueba', ['Gestoría de Prueba', 'Asesora de Prueba'])
const RESTAURANTE = cuenta('rest', 'Restaurante de Prueba', ['Restaurante de Prueba'], true)
const GRUPO = cuenta('grupo', 'Grupo de Prueba', ['Uno', 'Dos', 'Tres'])
const SOLO_FOLVY = cuenta('folvy', 'Solo Folvy de Prueba', [])
const CUENTAS = [DESPACHO, GRUPO, RESTAURANTE, SOLO_FOLVY]

const CON_DESPACHO: ListaSeleccion = {
  despacho: { id: 'desp', nombre: 'Gestoría de Prueba', logo: null, empresasDe: 'sumied', administrador: true },
  empresas: [fila('desp:Gestoría de Prueba', 'desp', { codigo: '1', fijada: true }), fila('desp:Asesora de Prueba', 'desp'), fila('otra-del-cliente', 'cliente', { activa: false })],
}

describe('Arreglo E7a · varias cuentas', () => {
  it('con una sola cuenta no hay pestañas y la lista es la de la base, tal cual', () => {
    expect(conPestanas([RESTAURANTE])).toBe(false)
    expect(esLaDeLaBase('rest', [RESTAURANTE], CON_DESPACHO)).toBe(true)
    expect(filasDeLaVista('rest', [RESTAURANTE], CON_DESPACHO)).toBe(CON_DESPACHO.empresas)
  })

  it('una pestaña por cuenta, con cuántas empresas tiene; la del despacho cuenta las activas de su lista', () => {
    expect(conPestanas(CUENTAS)).toBe(true)
    expect(pestanas(CUENTAS, CON_DESPACHO)).toEqual([
      { id: 'desp', nombre: 'Gestoría de Prueba', n: 2, abierta: false },
      { id: 'grupo', nombre: 'Grupo de Prueba', n: 3, abierta: false },
      { id: 'rest', nombre: 'Restaurante de Prueba', n: 1, abierta: true },
      { id: 'folvy', nombre: 'Solo Folvy de Prueba', n: 0, abierta: false },
    ])
  })

  it('de fábrica, la cuenta abierta (aunque la base dé otro despacho); si no es de las suyas, el despacho', () => {
    expect(vistaDeFabrica(CUENTAS, 'rest', CON_DESPACHO)).toBe('rest')
    expect(vistaDeFabrica(CUENTAS, 'desp', CON_DESPACHO)).toBe('desp')
    expect(vistaDeFabrica(CUENTAS, 'ajena', CON_DESPACHO)).toBe('desp')
    expect(vistaDeFabrica(CUENTAS, null, { despacho: null, empresas: [] })).toBe('desp')
  })

  it('la pestaña del despacho enseña la lista de la base (con sus fijadas y las de sus clientes)', () => {
    expect(esLaDeLaBase('desp', CUENTAS, CON_DESPACHO)).toBe(true)
    expect(filasDeLaVista('desp', CUENTAS, CON_DESPACHO)).toBe(CON_DESPACHO.empresas)
  })

  it('otra cuenta, con despacho en la base: sus empresas de mis_empresas, que se pueden abrir y abren su cuenta', () => {
    expect(esLaDeLaBase('grupo', CUENTAS, CON_DESPACHO)).toBe(false)
    const fs = filasDeLaVista('grupo', CUENTAS, CON_DESPACHO)
    expect(fs.map((f) => [f.empresa, f.cuenta, f.nombre, f.comercial, f.puedeAbrir])).toEqual([
      ['grupo:Uno', 'grupo', 'Uno SL', 'Uno', true],
      ['grupo:Dos', 'grupo', 'Dos SL', 'Dos', true],
      ['grupo:Tres', 'grupo', 'Tres SL', 'Tres', true],
    ])
  })

  it('sin despacho, la base ya trae todas: cada pestaña, las suyas de la base (con NIF y estrella) y las que falten', () => {
    const sinDespacho: ListaSeleccion = { despacho: null, empresas: [fila('grupo:Uno', 'grupo', { fijada: true }), fila('rest:Restaurante de Prueba', 'rest')] }
    const fs = filasDeLaVista('grupo', CUENTAS, sinDespacho)
    expect(fs.map((f) => [f.empresa, f.fijada, f.nif])).toEqual([['grupo:Uno', true, 'B00000000'], ['grupo:Dos', false, null], ['grupo:Tres', false, null]])
    expect(filasDeLaVista('rest', CUENTAS, sinDespacho).map((f) => f.empresa)).toEqual(['rest:Restaurante de Prueba'])
  })

  it('una cuenta sin empresas en Sumied: ninguna fila (la ventana ofrece abrir la cuenta)', () => {
    expect(filasDeLaVista('folvy', CUENTAS, CON_DESPACHO)).toEqual([])
  })
})
