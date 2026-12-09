// tests/unit/modules/conta/e7a/seleccionVariasCuentas.test.ts
//
// Arreglo E7a y E7a2 (08/12) · «Selección de empresa» para quien está en varias cuentas: una pestaña por cuenta, de
// fábrica la abierta; la de un despacho con su lista COMPLETA (la de la base, o la de conta_seleccion_empresas_de si no es
// la abierta); las cuentas de clientes que cuelgan de la lista de un despacho tuyo, sin pestaña; con más de cinco, el
// desplegable «Cuenta». Las demás cuentas, con sus empresas (de la base sin despacho, o de mis_empresas). Con una sola
// pestaña, todo como antes. Cuentas y empresas inventadas.

import { describe, expect, it } from 'vitest'
import {
  colgadas, conDesplegable, conEstrellas, conPestanas, cuentasQueEncajan, deLaBase, filasDeCuenta, pestanas, queLista, vistaDeFabrica,
  type EmpresaLista, type EstrellasPendientes, type ListaSeleccion,
} from '@/modules/conta/seleccion/modelo'
import type { CuentaMia } from '@/modules/multitenancy/lib/misEmpresas'

const cuenta = (id: string, nombre: string, sociedades: string[], activa = false): CuentaMia => ({
  account_id: id, nombre, slug: null, logo: null, rol: 'admin', solo_sumied: false, activa,
  sociedades: sociedades.map((s) => ({ id: `${id}:${s}`, nombre: s, razon_social: `${s} SL`, color: null, logo: null })),
})

const fila = (empresa: string, cta: string, o: Partial<EmpresaLista> = {}): EmpresaLista => ({
  registro: null, codigo: null, origen: 'sumied', empresa, cuenta: cta, cuentaNombre: cta, nombre: empresa, comercial: null,
  nif: 'B00000000', poblacion: null, provincia: null, activa: true, puedeAbrir: true, contabilidadDesde: null, ejercicioAbierto: null,
  responsable: null, responsableNombre: null, fijada: false, abiertaEn: null, ultimaEn: null, ultimaQuien: null, erp10: null, faltaEnErp10: null, ...o,
})

const DESPACHO = cuenta('desp', 'Gestoría de Prueba', ['Gestoría de Prueba', 'Asesora de Prueba'])
const DESPACHO2 = cuenta('desp2', 'Despacho de Prueba Dos', ['Despacho de Prueba Dos'])
const RESTAURANTE = cuenta('rest', 'Restaurante de Prueba', ['Restaurante de Prueba'], true)
const GRUPO = cuenta('grupo', 'Grupo de Prueba', ['Uno', 'Dos', 'Tres'])
const SOLO_FOLVY = cuenta('folvy', 'Solo Folvy de Prueba', [])
const CUENTAS = [DESPACHO, GRUPO, RESTAURANTE, SOLO_FOLVY]

const CON_DESPACHO: ListaSeleccion = {
  despacho: { id: 'desp', nombre: 'Gestoría de Prueba', logo: null, empresasDe: 'sumied', administrador: true, erp10Conexion: false, erp10Lectura: null },
  empresas: [fila('desp:Gestoría de Prueba', 'desp', { codigo: '1', fijada: true }), fila('desp:Asesora de Prueba', 'desp'), fila('otra-del-cliente', 'cliente', { activa: false })],
  despachos: [{ id: 'desp', nombre: 'Gestoría de Prueba', activas: 2 }],
  cuentasEnDespacho: [],
}
// El caso de Julio: dos despachos; un cliente (el restaurante, abierto) cuelga de la lista del segundo.
const DOS_DESPACHOS: ListaSeleccion = {
  ...CON_DESPACHO,
  despachos: [{ id: 'desp', nombre: 'Gestoría de Prueba', activas: 2 }, { id: 'desp2', nombre: 'Despacho de Prueba Dos', activas: 6 }],
  cuentasEnDespacho: [{ cuenta: 'rest', despacho: 'desp2' }],
}
const CUENTAS_JULIO = [DESPACHO2, RESTAURANTE, DESPACHO, GRUPO, SOLO_FOLVY]

describe('Arreglo E7a · varias cuentas', () => {
  it('con una sola cuenta no hay pestañas y la lista es la de la base, tal cual', () => {
    const ps = pestanas([RESTAURANTE], CON_DESPACHO)
    expect(conPestanas(ps)).toBe(false)
    expect(queLista(vistaDeFabrica(ps, 'rest', CON_DESPACHO), ps, CON_DESPACHO)).toBe('base')
  })

  it('una pestaña por cuenta, con cuántas empresas tiene; la del despacho cuenta las activas de su lista', () => {
    const ps = pestanas(CUENTAS, CON_DESPACHO)
    expect(conPestanas(ps)).toBe(true)
    expect(conDesplegable(ps)).toBe(false)
    expect(ps).toEqual([
      { id: 'desp', nombre: 'Gestoría de Prueba', n: 2, abierta: false, despacho: true },
      { id: 'grupo', nombre: 'Grupo de Prueba', n: 3, abierta: false, despacho: false },
      { id: 'rest', nombre: 'Restaurante de Prueba', n: 1, abierta: true, despacho: false },
      { id: 'folvy', nombre: 'Solo Folvy de Prueba', n: 0, abierta: false, despacho: false },
    ])
  })

  it('de fábrica, la cuenta abierta; si no es de las suyas, el despacho', () => {
    const ps = pestanas(CUENTAS, CON_DESPACHO)
    expect(vistaDeFabrica(ps, 'rest', CON_DESPACHO)).toBe('rest')
    expect(vistaDeFabrica(ps, 'desp', CON_DESPACHO)).toBe('desp')
    expect(vistaDeFabrica(ps, 'ajena', CON_DESPACHO)).toBe('desp')
    expect(vistaDeFabrica(ps, null, { despacho: null, empresas: [], despachos: [], cuentasEnDespacho: [] })).toBe('desp')
  })

  it('la pestaña del despacho de la base enseña esa lista; otra cuenta, la suya', () => {
    const ps = pestanas(CUENTAS, CON_DESPACHO)
    expect(queLista('desp', ps, CON_DESPACHO)).toBe('base')
    expect(queLista('grupo', ps, CON_DESPACHO)).toBe('cuenta')
  })

  it('otra cuenta, con despacho en la base: sus empresas de mis_empresas, que se pueden abrir y abren su cuenta', () => {
    const fs = filasDeCuenta(GRUPO, CON_DESPACHO)
    expect(fs.map((f) => [f.empresa, f.cuenta, f.nombre, f.comercial, f.puedeAbrir])).toEqual([
      ['grupo:Uno', 'grupo', 'Uno SL', 'Uno', true],
      ['grupo:Dos', 'grupo', 'Dos SL', 'Dos', true],
      ['grupo:Tres', 'grupo', 'Tres SL', 'Tres', true],
    ])
  })

  it('sin despacho, la base ya trae todas: cada pestaña, las suyas de la base (con NIF y estrella) y las que falten', () => {
    const sinDespacho: ListaSeleccion = { despacho: null, empresas: [fila('grupo:Uno', 'grupo', { fijada: true }), fila('rest:Restaurante de Prueba', 'rest')], despachos: [], cuentasEnDespacho: [] }
    const fs = filasDeCuenta(GRUPO, sinDespacho)
    expect(fs.map((f) => [f.empresa, f.fijada, f.nif])).toEqual([['grupo:Uno', true, 'B00000000'], ['grupo:Dos', false, null], ['grupo:Tres', false, null]])
    expect(filasDeCuenta(RESTAURANTE, sinDespacho).map((f) => f.empresa)).toEqual(['rest:Restaurante de Prueba'])
  })

  it('una cuenta sin empresas en Sumied: ninguna fila (la ventana ofrece abrir la cuenta)', () => {
    expect(filasDeCuenta(SOLO_FOLVY, CON_DESPACHO)).toEqual([])
  })
})

describe('E7a2 · cada despacho con su lista; los clientes con cuenta propia, dentro de ella', () => {
  it('la base trae los despachos y las cuentas que cuelgan (y lo que no viene, vacío)', () => {
    const l = deLaBase({ despacho: null, empresas: [], despachos: [{ id: 'd', nombre: 'D', activas: 1000 }, { nombre: 'sin id' }],
      cuentas_en_despacho: [{ cuenta: 'c', despacho: 'd' }, { cuenta: 'c2' }] })
    expect(l.despachos).toEqual([{ id: 'd', nombre: 'D', activas: 1000 }])
    expect(l.cuentasEnDespacho).toEqual([{ cuenta: 'c', despacho: 'd' }])
  })

  it('el cliente que cuelga de un despacho tuyo no tiene pestaña; los dos despachos sí, con las activas de SU lista', () => {
    const ps = pestanas(CUENTAS_JULIO, DOS_DESPACHOS)
    expect(ps.map((p) => p.id)).toEqual(['desp2', 'desp', 'grupo', 'folvy'])
    expect(ps.find((p) => p.id === 'desp2')).toEqual({ id: 'desp2', nombre: 'Despacho de Prueba Dos', n: 6, abierta: true, despacho: true })
    expect(ps.find((p) => p.id === 'desp')?.n).toBe(2)
  })

  it('con el cliente abierto, de fábrica la pestaña de su despacho (con el punto), que pide SU lista completa', () => {
    const ps = pestanas(CUENTAS_JULIO, DOS_DESPACHOS)
    const v = vistaDeFabrica(ps, 'rest', DOS_DESPACHOS)
    expect(v).toBe('desp2')
    expect(queLista(v, ps, DOS_DESPACHOS)).toBe('despacho')
    // La del despacho de la base, la de la base.
    expect(queLista('desp', ps, DOS_DESPACHOS)).toBe('base')
  })

  it('una cuenta solo cuelga de un despacho que es tuyo', () => {
    expect(colgadas({ ...DOS_DESPACHOS, cuentasEnDespacho: [{ cuenta: 'rest', despacho: 'ajeno' }] }).size).toBe(0)
  })

  it('si cuelgan todas menos el despacho, una sola pestaña: no sale nada (como con una sola cuenta)', () => {
    const ps = pestanas([DESPACHO2, RESTAURANTE], DOS_DESPACHOS)
    expect(ps.map((p) => p.id)).toEqual(['desp2'])
    expect(conPestanas(ps)).toBe(false)
    expect(queLista(vistaDeFabrica(ps, 'rest', DOS_DESPACHOS), ps, DOS_DESPACHOS)).toBe('base')
  })

  it('más de cinco pestañas: el desplegable «Cuenta», que busca por nombre sin acentos', () => {
    const muchas = Array.from({ length: 7 }, (_, k) => cuenta(`c${k}`, k === 3 ? 'Panadería de Prueba' : `Cuenta de Prueba ${k}`, ['x']))
    const ps = pestanas(muchas, null)
    expect(conDesplegable(ps)).toBe(true)
    expect(conDesplegable(ps.slice(0, 5))).toBe(false)
    expect(cuentasQueEncajan(ps, 'panaderia').map((p) => p.id)).toEqual(['c3'])
    expect(cuentasQueEncajan(ps, '  ')).toHaveLength(7)
  })
})

// La estrella recién puesta no se pierde con una lectura que salió antes de que la base la guardara (09/12).
describe('E7a2 · la estrella recién puesta frente a lecturas viejas (conEstrellas)', () => {
  const lista = (fijada: boolean): ListaSeleccion => ({ ...deLaBase({ empresas: [] }), empresas: [fila('A', 'desp', { fijada }), fila('B', 'desp')] })

  it('sin estrellas pendientes, la lectura tal cual', () => {
    const l = lista(false)
    expect(conEstrellas(l, 1, new Map())).toBe(l)
  })

  it('mientras la base no contesta, la lectura vieja lleva la estrella encima', () => {
    const m: EstrellasPendientes = new Map([['A', { fijada: true, hasta: null }]])
    const l = conEstrellas(lista(false), 7, m)
    expect(l.empresas.find((e) => e.empresa === 'A')?.fijada).toBe(true)
    expect(l.empresas.find((e) => e.empresa === 'B')?.fijada).toBe(false)
    expect(m.size).toBe(1)
  })

  it('una lectura salida antes de que la base contestara (igual o anterior) también la lleva encima', () => {
    const m: EstrellasPendientes = new Map([['A', { fijada: true, hasta: 3 }]])
    expect(conEstrellas(lista(false), 3, m).empresas[0].fijada).toBe(true)
    expect(m.size).toBe(1)
  })

  it('una lectura salida después ya es la verdad: manda lo de la base y la estrella deja de estar pendiente', () => {
    const m: EstrellasPendientes = new Map([['A', { fijada: true, hasta: 3 }]])
    expect(conEstrellas(lista(false), 4, m).empresas[0].fijada).toBe(false)
    expect(m.size).toBe(0)
  })

  it('quitar la estrella también se conserva', () => {
    const m: EstrellasPendientes = new Map([['A', { fijada: false, hasta: null }]])
    expect(conEstrellas(lista(true), 2, m).empresas[0].fijada).toBe(false)
  })
})
