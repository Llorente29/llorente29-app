// tests/unit/modules/conta/d5inicio/marcoYDespacho.test.ts
//
// D5 · El sistema del Inicio, el mismo para todos los módulos (marco/configInicio.ts), y el Inicio de Despacho
// (modulos/despacho/vista.ts): las tarjetas de despacho no salen a quien no lo es; lo de serie sin huecos; las cifras,
// las de sus pantallas (nada inventado: «Te deben» sin cruzar con el banco no sale).

import { describe, expect, it } from 'vitest'
import { COLUMNAS, anadir, leerConfig, llenarFilas, paraElContexto, quePuedesAnadir, tarjetaVisible, type Catalogo } from '@/modules/conta/inicio/marco/configInicio'
import { CATALOGO } from '@/modules/conta/inicio/piel/inicioPiel'
import { CATALOGO_DESPACHO, impuestosDeAsesoria, revisarDeAsesoria, vistaGestoria } from '@/modules/conta/inicio/modulos/despacho/vista'
import type { Contexto } from '@/modules/conta/esqueleto/productos'
import type { MesDeUnVistazo } from '@/modules/conta/gestoria/x35/modelo'
import type { ResumenDespacho } from '@/modules/conta/impuestos/despacho/despacho'

const ctx = (x: Partial<Contexto>): Contexto => ({ hosteleria: false, diez: false, interruptores: new Set(), ...x })
const filas = (c: Catalogo) => {
  const out: number[] = []; let s = 0
  for (const t of c.estandar.tarjetas) { const n = COLUMNAS[t.tamano]; if (s + n > 12) { out.push(s); s = 0 } s += n }
  return [...out, s]
}

describe('D5 · el marco común', () => {
  it('Contabilidad, con el sistema común, queda igual que en el D4b', () => {
    expect(paraElContexto(CATALOGO, null)).toEqual(CATALOGO)
  })
  it('una tarjeta de despacho no sale sin contexto ni a quien no es despacho', () => {
    expect(tarjetaVisible({ solo: 'gestoria' }, null)).toBe(false)
    expect(tarjetaVisible({ solo: 'gestoria' }, ctx({}))).toBe(false)
    expect(tarjetaVisible({ solo: 'gestoria' }, ctx({ gestoria: true }))).toBe(true)
    expect(tarjetaVisible({ soloAlguna: ['gestoria', 'asesoria'] }, ctx({ asesoria: true }))).toBe(true)
    expect(tarjetaVisible({}, null)).toBe(true)
  })
  it('lo de serie sin huecos: la fila a medias estira su última tarjeta', () => {
    expect(llenarFilas([{ id: 'a', tamano: 'medio' }, { id: 'b', tamano: 'medio' }, { id: 'c', tamano: 'medio' }]).map((t) => t.tamano)).toEqual(['medio', 'medio', 'entero'])
    expect(llenarFilas([{ id: 'a', tamano: 'estrecho' }]).map((t) => t.tamano)).toEqual(['entero'])
    expect(llenarFilas([{ id: 'a', tamano: 'ancho' }, { id: 'b', tamano: 'estrecho' }]).map((t) => t.tamano)).toEqual(['ancho', 'estrecho'])
  })
  it('lo guardado de otra empresa (una tarjeta que aquí no sale) se ignora', () => {
    const solo = paraElContexto(CATALOGO_DESPACHO, ctx({ asesoria: true }))
    expect(leerConfig(solo, JSON.stringify({ tarjetas: [{ id: 'teDeben', tamano: 'medio' }, { id: 'impuestos', tamano: 'ancho' }] })).tarjetas).toEqual([{ id: 'impuestos', tamano: 'ancho' }])
    expect(quePuedesAnadir(solo, { version: 1, tarjetas: [] }).map((t) => t.id)).toEqual(['revisar', 'impuestos'])
    expect(anadir(solo, { version: 1, tarjetas: [] }, 'revisar').tarjetas).toEqual([{ id: 'revisar', tamano: 'medio' }])
  })
})

describe('D5 · Despacho: lo de serie', () => {
  it('una gestoría: el mes, cobros y te deben, y clientes por revisar; cada fila llena', () => {
    const c = paraElContexto(CATALOGO_DESPACHO, ctx({ gestoria: true }))
    expect(c.estandar.tarjetas.map((t) => t.id)).toEqual(['mes', 'cobros', 'teDeben', 'revisar'])
    expect(filas(c)).toEqual([12, 12, 12])
  })
  it('una asesoría: clientes por revisar e impuestos de sus clientes (sin las de cobros)', () => {
    const c = paraElContexto(CATALOGO_DESPACHO, ctx({ asesoria: true }))
    expect(c.estandar.tarjetas.map((t) => t.id)).toEqual(['revisar', 'impuestos'])
    expect(filas(c)).toEqual([12])
  })
  it('las dos: las cinco', () => {
    const c = paraElContexto(CATALOGO_DESPACHO, ctx({ asesoria: true, gestoria: true }))
    expect(c.estandar.tarjetas.map((t) => t.id)).toEqual(['mes', 'cobros', 'teDeben', 'revisar', 'impuestos'])
    expect(filas(c)).toEqual([12, 12, 12])
  })
  it('un cliente sin despacho: ninguna', () => {
    expect(paraElContexto(CATALOGO_DESPACHO, ctx({})).tarjetas).toEqual([])
  })
  it('cada tarjeta dice de dónde sale', () => { for (const t of CATALOGO_DESPACHO.tarjetas) expect(t.fuente.length).toBeGreaterThan(10) })
})

const fila = (id: string, texto: string, cent: number, extra: Record<string, unknown> = {}) => ({ id, texto, detalle: '', importeCent: cent, fichaId: null, ...extra })
const MES: MesDeUnVistazo = {
  mes: '2026-12', cual: 'actual', titulo: 'Diciembre de 2026', frase: 'Cobrado. Falta facturar y reclamar', pct: 20,
  pasos: [{ nombre: 'Cobrar', estado: 'hecho' }, { nombre: 'Facturar', estado: 'falta' }, { nombre: 'Reclamar', estado: 'falta' }, { nombre: 'Comprobar', estado: 'luego' }, { nombre: 'Contabilizar', estado: 'luego' }],
  cifras: [
    { id: 'cobrado', titulo: 'Cobrado', valor: '', fuente: 'Por GoCardless y el banco', tono: 'bien', lista: { titulo: '', filas: [fila('GoCardless', 'GoCardless', 1000000), fila('Banco', 'Banco', 23456)], totalCent: 1023456 } },
    { id: 'porFacturar', titulo: 'Por facturar', valor: '', fuente: '', tono: 'normal', lista: { titulo: '', filas: [fila('a', 'Ana', 5000), fila('b', 'Bea', 7000)], totalCent: 12000 } },
    { id: 'teDeben', titulo: 'Te deben de diciembre', valor: '', fuente: '', tono: 'aviso', lista: { titulo: '', filas: [fila('r1', 'Ana', 3000, { fichaId: 'A' }), fila('r2', 'Ana', 2000, { fichaId: 'A' }), fila('r3', 'Bea', 4000, { fichaId: 'B' })], totalCent: 9000 } },
  ],
  asuntos: [
    { id: 'viejos', etiqueta: 'Urgente', titulo: '', texto: '', cent: 15000, importe: '', lista: { titulo: '', filas: [fila('v1', 'Ana', 10000, { fichaId: 'A' }), fila('v2', 'Carlos', 5000, { fichaId: 'C' })], totalCent: 15000 }, ir: 'clientes', alcance: 'antes' },
    { id: 'decidir', etiqueta: 'Revisar', titulo: 'Cobros del banco por decidir', texto: '1 cobro', cent: 100, importe: '1,00 €', lista: { titulo: '', filas: [], totalCent: 100 }, ir: 'facturasDelMes' },
  ],
  faltan: [],
}

describe('D5 · Despacho: las cifras de la gestoría, las de «El mes de un vistazo»', () => {
  const v = vistaGestoria(MES, [])
  it('Cobrado es la suma de sus vías', () => { expect(v.cobrado?.totalCent).toBe(1023456); expect(v.cobrado?.filas).toHaveLength(2) })
  it('Por facturar: cuántas y cuánto', () => expect(v.porFacturar).toEqual({ n: 2, totalCent: 12000 }))
  it('Te deben del mes: recibos y clientes distintos, y el mes', () => expect(v.teDeben).toMatchObject({ totalCent: 9000, recibos: 3, clientes: 2, mesTexto: 'diciembre' }))
  it('los de más de 90 días, aparte (no se suman al mes)', () => expect(v.viejos).toEqual({ clientes: 2, totalCent: 15000 }))
  it('lo demás del mes que hay que resolver, con su ventana', () => expect(v.asuntos.map((a) => [a.id, a.n, a.ir])).toEqual([['decidir', 0, 'facturasDelMes']]))
  it('sin cruzar con el banco, «Te deben» no sale y se dice por qué', () => {
    const sin = vistaGestoria({ ...MES, cifras: MES.cifras.filter((c) => c.id !== 'teDeben'), asuntos: [], faltan: ['Te deben: falta cruzar con el banco QBO; hasta entonces, lo que GoCardless no cobró no es aún deuda.'] }, [])
    expect(sin.teDeben).toBeNull()
    expect(sin.viejos).toBeNull()
    expect(sin.faltan[0]).toMatch(/^Te deben: falta cruzar/)
  })
})

describe('D5 · Despacho: la asesoría, con «Clientes del despacho»', () => {
  const r: ResumenDespacho = { clientes: 12, modelos: 30, presentados: 20, listos: 4, para_revisar: 3, vencen: 2, atrasados: 1, filtros: { con_avisos: 2, listos: 4, sin_certificado: 0, domiciliados: 5 } }
  it('por revisar: solo lo que pide algo (sin ceros)', () => expect(revisarDeAsesoria(r).map((l) => [l.id, l.n])).toEqual([['avisos', 2], ['revisar', 3]]))
  it('el trimestre, con las palabras de su pantalla', () => {
    const l = impuestosDeAsesoria(r)
    expect(l.map((x) => x.n)).toEqual([20, 4, 2, 1])
    expect(l[0].apoyo).toBe('De 30 modelos de 12 clientes')
    expect(l[2].titulo).toBe('2 modelos vencen en 2 días')
    expect(l[3].titulo).toBe('1 modelo ya venció')
  })
})
