// tests/unit/modules/conta/e9c/situacion.test.ts
//
// E9c · «Situación de cobros» (PDF), lo que se calcula. Con la población real de QBO del 11/12 sin nombres (qbo1112.ts),
// el informe da las cifras de la maqueta aprobada (e9_pdf_v2, build2.py) MÁS las 2 cuotas de pagadores sin ficha (opción A
// de Julio, 11/12: 161,00 €, medidas en producción en conta_recibos_cobros y en el resumen de conta_impagados): 6.973,70 €
// (6.812,70 + 161,00) · 40 · impago de noviembre 16,8 % (4.041,40 de 24.094,14) · diciembre 11,9 % (3.150,10 de
// 26.530,89) · recuperado de noviembre 5,4 % · los 5 primeros, 35,4 % · grupos 14/3/11/12. Sin las sin ficha, las de la
// maqueta tal cual (6.812,70 · 39 · 11,3 % · 36,2 % · 14/3/11/11). Y los cuatro grupos suman siempre «Te deben».

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { clasificar } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { calcularSituacion, cargadoPorMes, comprobar, etiquetas, fraseSinFicha, motivoInforme, nombreLimpio, porcentaje, euros, type Situacion } from '../../../../../src/modules/conta/facturacion/recibos/situacion'
import { situacionCobrosPdf } from '../../../../../src/modules/conta/facturacion/recibos/situacionPdf'
import { CARGADO_QBO_1112, CUOTAS_QBO_1112, SIN_CUOTA_QBO_1112, SIN_FICHA_QBO_1112, partyDe } from './qbo1112'

const HOY = '2026-12-11'
const qbo = (conSinFicha = true): Situacion => calcularSituacion({
  hoy: HOY, empresa: 'Gestoría Inventada', cuotas: clasificar(CUOTAS_QBO_1112, SIN_CUOTA_QBO_1112, HOY), cargado: CARGADO_QBO_1112,
  bancoHasta: '2026-12-08', gocardlessLeido: '2026-12-11', sinFicha: conSinFicha ? SIN_FICHA_QBO_1112 : [],
})

describe('E9c · sin las sin ficha, las cifras de la maqueta tal cual', () => {
  const s = qbo(false)
  it('6.812,70 € · 39 · 11,3 % · 36,2 % · 14/3/11/11', () => {
    expect([euros(s.teDeben.cent), s.teDeben.clientes, porcentaje(s.impago[1].devueltoCent, s.impago[1].cargadoCent), porcentaje(s.concentracion.cent, s.teDeben.cent)]).toEqual(['6.812,70 €', 39, '11,3 %', '36,2 %'])
    expect(s.grupos.map((g) => [g.clientes, euros(g.cent)])).toEqual([[14, '3.097,60 €'], [3, '556,60 €'], [11, '1.827,10 €'], [11, '1.331,40 €']])
    expect([s.sinFicha, fraseSinFicha(s)]).toEqual([null, null])
  })
})

describe('E9c · las cifras con los datos de QBO del 11/12 (con las sin ficha, opción A)', () => {
  const s = qbo()
  it('Te deben hoy: 6.973,70 € (6.812,70 + 161,00 sin ficha) de 40 (39 clientes y un pagador sin ficha)', () => {
    expect(euros(s.teDeben.cent)).toBe('6.973,70 €')
    expect(s.teDeben.clientes).toBe(40)
    expect(s.sinFicha).toEqual({ cuotas: 2, cent: 16100 })
  })
  it('impago de noviembre 16,8 % (4.041,40 de 24.094,14) y de diciembre 11,9 % (3.150,10 de 26.530,89), con diciembre abierto', () => {
    const [nov, dic] = s.impago
    expect([nov.mes, euros(nov.devueltoCent), euros(nov.cargadoCent), porcentaje(nov.devueltoCent, nov.cargadoCent), nov.abierto]).toEqual(['2026-11', '4.041,40 €', '24.094,14 €', '16,8 %', false])
    expect([dic.mes, euros(dic.devueltoCent), euros(dic.cargadoCent), porcentaje(dic.devueltoCent, dic.cargadoCent), dic.abierto]).toEqual(['2026-12', '3.150,10 €', '26.530,89 €', '11,9 %', true])
  })
  it('recuperado de noviembre: 217,80 de 4.041,40 (5,4 %)', () => {
    expect([s.recuperado.mes, euros(s.recuperado.pagadoCent), porcentaje(s.recuperado.pagadoCent, s.recuperado.devueltoCent)]).toEqual(['2026-11', '217,80 €', '5,4 %'])
  })
  it('antigüedad: más de 30 días 3.823,60 (noviembre) y menos de 30 días 3.150,10 (diciembre)', () => {
    expect(s.antiguedad.map((a) => [a.texto, a.meses, euros(a.cent)])).toEqual([['Más de 30 días', ['2026-11'], '3.823,60 €'], ['Menos de 30 días', ['2026-12'], '3.150,10 €']])
  })
  it('concentración: los 5 primeros, 35,4 % (2.468,40 €)', () => {
    expect([porcentaje(s.concentracion.cent, s.teDeben.cent), euros(s.concentracion.cent)]).toEqual(['35,4 %', '2.468,40 €'])
  })
  it('qué hacer: 14 / 3 / 11 / 12 (el pagador sin ficha, nuevo de diciembre), y suman «Te deben»', () => {
    expect(s.grupos.map((g) => [g.clientes, euros(g.cent)])).toEqual([[14, '3.097,60 €'], [3, '556,60 €'], [11, '1.827,10 €'], [12, '1.492,40 €']])
    expect(fraseSinFicha(s)).toBe('Incluye 2 cuotas sin ficha (161,00 €): asígnalas a su cliente en Recibos y cobros.')
    const sf = s.deben.find((c) => c.sinFicha)!
    expect([sf.nombre, sf.pagador, sf.grupo, sf.porMes, sf.motivos]).toEqual(['SIN FICHA (HAY QUE ASIGNARLAS)', 'PAGADOR SIN FICHA INVENTADO', 'nuevos', { '2026-12': 16100 }, ['Sin saldo en la cuenta']])
    expect(s.grupos.map((g) => g.titulo)).toEqual(['1 · Llamar hoy: repiten impago', '2 · No volver a cargarles por GoCardless', '3 · Reclamar noviembre (más de 30 días)', '4 · Aviso a los nuevos de diciembre'])
    expect(s.grupos[0].que).toMatch(/^Han devuelto noviembre y diciembre\./)
    expect(comprobar(s)).toEqual([])
  })
  it('los 10 primeros, con sus etiquetas: el primero «+30 días» con 726,00 € (10,4 %)', () => {
    const [p] = s.deben
    expect([euros(p.debeCent), porcentaje(p.debeCent, s.teDeben.cent), etiquetas(p)]).toEqual(['726,00 €', '10,4 %', ['+30 días']])
    expect(s.deben.slice(0, 10).map((c) => euros(c.debeCent))).toEqual(['726,00 €', '677,60 €', '411,40 €', '363,00 €', '290,40 €', '278,30 €', '242,00 €', '242,00 €', '242,00 €', '218,20 €'])
    expect(etiquetas(s.deben[2])).toEqual(['Reclamó a su banco', '+30 días'])
  })
  it('pagado después de devolverse: 3 clientes, 217,80 €; el cobro sin cuota anterior a la devolución no cubre nada', () => {
    expect([s.pagados.length, euros(s.pagadoCent)]).toEqual([3, '217,80 €'])
    expect(s.deben.find((c) => c.partyId === partyDe(27))?.debeCent).toBe(21820)
  })
  it('el anexo, por mes: noviembre y diciembre', () => expect(s.mesesAnexo).toEqual(['2026-11', '2026-12']))
  it('la lectura del pie', () => expect(s.lectura).toBe('Banco cruzado hasta el 08/12; GoCardless leído el 11/12.'))
})

describe('E9c · reglas de Julio', () => {
  const base = { gcId: 'g', reciboId: 'r', partyId: 'p1', cliente: 'Empresa Inventada SL', mes: '2026-12', estadoGc: 'failed', fecha: '2026-12-04', devueltoEl: '2026-12-08', cent: 1000, motivo: 'Sin saldo en la cuenta', pagadoPor: null, pagadoEl: null, correo: null } as const
  it('lo cubierto por un cobro sin cuota (por revisar) cuenta como debe: o está pagado o no', () => {
    const cs = clasificar([base], [{ partyId: 'p1', via: 'transferencia', fecha: '2026-12-09', cent: 1000 }], HOY)
    expect(cs[0].situacion).toBe('cubierto')
    const s = calcularSituacion({ hoy: HOY, empresa: 'X', cuotas: cs, cargado: {} })
    expect(s.teDeben).toEqual({ cent: 1000, clientes: 1 })
  })
  it('solo desde noviembre de 2026; anuladas fuera', () => {
    const cs = clasificar([{ ...base, gcId: 'a', mes: '2026-10', fecha: '2026-10-04' }, { ...base, gcId: 'b', estadoGc: 'cancelled' }, { ...base, gcId: 'c' }], [], HOY)
    expect(calcularSituacion({ hoy: HOY, empresa: 'X', cuotas: cs, cargado: {} }).teDeben.cent).toBe(1000)
  })
  it('con deuda de más de 60 días, tres tramos', () => {
    const cs = clasificar([{ ...base, gcId: 'a', mes: '2026-11', fecha: '2026-11-04' }, { ...base, gcId: 'b' }], [], '2027-01-20')
    const s = calcularSituacion({ hoy: '2027-01-20', empresa: 'X', cuotas: cs, cargado: {} })
    expect(s.antiguedad.map((a) => [a.texto, a.cent])).toEqual([['Más de 60 días', 1000], ['De 31 a 60 días', 1000], ['Menos de 30 días', 0]])
  })
  it('los grupos suman siempre «Te deben», con cualquier mezcla (aserción)', () => {
    const mezcla = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [
      { ...base, gcId: `x${i}`, partyId: `p${i % 5}`, mes: i % 2 ? '2026-11' : '2026-12', fecha: i % 2 ? '2026-11-04' : '2026-12-04', estadoGc: i === 3 ? 'charged_back' : 'failed', cent: 100 * (i + 1) },
    ])
    const s = calcularSituacion({ hoy: HOY, empresa: 'X', cuotas: clasificar(mezcla, [], HOY), cargado: {} })
    expect(comprobar(s)).toEqual([])
    expect(s.grupos.reduce((t, g) => t + g.cent, 0)).toBe(s.teDeben.cent)
  })
  it('si los grupos no suman, comprobar lo dice', () => {
    const s = qbo()
    expect(comprobar({ ...s, grupos: s.grupos.map((g, i) => (i ? g : { ...g, cent: g.cent + 1 })) })[0]).toMatch(/los cuatro grupos suman 6\.973,71 € y «Te deben» es 6\.973,70 €/)
  })
  it('sin ficha: cada pagador es uno, con las reglas de todos (repite / reclamó / +30 días / nuevo); una cuota, en singular', () => {
    const sf = (id: string, pagadorId: string, mes: string, estadoGc = 'failed', cent = 1000) => ({ id, pagadorId, pagador: null, mes, fecha: `${mes}-04`, cent, estadoGc, motivo: 'Sin saldo en la cuenta' })
    const s = calcularSituacion({ hoy: HOY, empresa: 'X', cuotas: [], cargado: {}, sinFicha: [sf('a', 'P1', '2026-11'), sf('b', 'P1', '2026-12'), sf('c', 'P2', '2026-12', 'charged_back'), sf('d', 'P3', '2026-11'), sf('e', 'P4', '2026-12'), sf('f', 'P4', '2026-12', 'paid_out'), sf('a', 'P1', '2026-11')] })
    expect(s.grupos.map((g) => g.clientes)).toEqual([1, 1, 1, 1])
    expect([s.teDeben.cent, s.sinFicha]).toEqual([5000, { cuotas: 5, cent: 5000 }])
    expect(s.deben.every((c) => c.nombre === 'SIN FICHA (HAY QUE ASIGNARLAS)')).toBe(true)
    expect(fraseSinFicha({ sinFicha: { cuotas: 1, cent: 4000 } })).toBe('Incluye 1 cuota sin ficha (40,00 €): asígnala a su cliente en Recibos y cobros.')
  })
  it('nombres sin notas entre paréntesis ni «SOLO LABORAL»', () => {
    expect(nombreLimpio('EMPRESA INVENTADA SL (PERSONA DE PRUEBA)')).toBe('EMPRESA INVENTADA SL')
    expect(nombreLimpio('LOGISTICA INVENTADA SL (PERSONA) SOLO LABORAL')).toBe('LOGISTICA INVENTADA SL')
    expect(nombreLimpio('Persona  de Prueba (MODULO)')).toBe('PERSONA DE PRUEBA')
    expect(nombreLimpio('CAMBIOS  INVENTADOS SL')).toBe('CAMBIOS INVENTADOS SL')
  })
  it('motivos cortos, como en la maqueta', () => {
    expect(motivoInforme({ estadoGc: 'charged_back', motivo: 'El cliente lo reclamó a su banco (en las 8 semanas que tiene para hacerlo)', clase: 'devuelto' })).toBe('Lo reclamó a su banco')
    expect(motivoInforme({ estadoGc: 'failed', motivo: 'El banco lo ha devuelto: el cliente tiene que hablar con su banco', clase: 'devuelto' })).toBe('El banco lo ha devuelto')
  })
  it('lo cargado por mes, de conta_gc_cobro (las sumas por estado de QBO del 11/12), sin anuladas', () => {
    const f = (fecha: string, importe: string, estado: string) => ({ fecha, importe, estado })
    const c = cargadoPorMes([
      f('2026-11-04', '471.90', 'charged_back'), f('2026-11-04', '3569.50', 'failed'), f('2026-11-04', '20052.74', 'paid_out'),
      f('2026-12-04', '24.20', 'charged_back'), f('2026-12-04', '278.30', 'confirmed'), f('2026-12-04', '3125.90', 'failed'), f('2026-12-04', '22739.49', 'paid_out'),
      f('2026-12-10', '157.30', 'pending_submission'), f('2026-12-10', '205.70', 'submitted'), f('2026-12-10', '50.00', 'cancelled'),
    ])
    expect(c).toEqual(CARGADO_QBO_1112)
  })
})

describe('E9c · el PDF', () => {
  it('se dibuja con las cifras de la página 1, el anexo y el pie «Hecho con Sumied · n / N»', async () => {
    const bytes = situacionCobrosPdf(jsPDF, qbo(), null)
    expect(bytes.length).toBeGreaterThan(10_000)
    const texto = new TextDecoder('latin1').decode(bytes)
    expect(texto.startsWith('%PDF')).toBe(true)
    const paginas = (texto.match(/\/Type \/Page\b/g) ?? []).length
    expect(paginas).toBeGreaterThanOrEqual(2)
  })
  it('si no cuadra, no hay PDF', () => {
    const s = qbo()
    expect(() => situacionCobrosPdf(jsPDF, { ...s, teDeben: { ...s.teDeben, cent: 1 } }, null)).toThrow(/no cuadra/)
  })
})
