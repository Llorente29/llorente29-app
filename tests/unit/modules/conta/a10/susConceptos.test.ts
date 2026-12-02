// tests/unit/modules/conta/a10/susConceptos.test.ts
//
// A10 · Julio (02/12): las facturas de la autónoma (y de toda empresa que no sea QBO) llevan SUS conceptos, como sus facturas
// de Cegid, no los nombres de QBO. El mes al final, la laboral agrupada y las cifras, igual. QBO no cambia. Una línea
// laboral «(2) NOMBRE UNO - NOMBRE DOS» sale como dos trabajadores a mitad cada uno. Un cobro de antes, con el mes de antes
// de su cargo. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { armarRevision, type EntradaRevision, type FacturaAnterior, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { conNombresPropios, tituloNormal } from '@/modules/conta/gestoria/r22/nombresPropios'
import { trabajadoresDe } from '@/modules/conta/gestoria/r22/lineas'
import { EMPRESA_AUTONOMA, TABLA_AUTONOMA } from '../../../../../supabase/functions/_shared/cegidMandar'

let n = 0
const l = (concepto: string, texto: string, base: number, total: number, o: Partial<LineaMandada> = {}): LineaMandada => ({
  gcCobroId: `SC${++n}`, cliente: 101, serie: '1', estado: 'mandada', concepto, texto, base, total, origen: null, fecha: '2026-11-04', ...o })
const comoQbo = { conceptos: TABLA_AUTONOMA.comoQbo!, nombres: TABLA_AUTONOMA.cegid }
const fra = (cliente: number, fecha: number, lineas: [string, string, number][]): FacturaAnterior => ({ serie: '1', cliente, fecha, total: 0,
  lineas: lineas.map(([codigoConcepto, tituloConcepto, importe]) => ({ codigoConcepto, tituloConcepto, importe })) })
const anteriores: FacturaAnterior[] = [
  fra(101, 20261016, [['00026', 'Asesoria Emprendimiento', 220], ['00026', 'Servicios de Facturacion Mensual', 200], ['0002', 'GESTION LABORAL ANA PRUEBA EJEMPLO', 20]]),
  fra(101, 20260916, [['00026', 'Asesoria Emprendimiento', 220], ['00026', 'Servicios de Facturacion Mensual', 200]]),
  fra(102, 20261016, [['00026', 'Asesoria Emprendimiento', 150], ['0023', 'VIGILANCIA DE NOTIFICACIONES', 10]]),
  // De 2025: no cuenta.
  fra(101, 20251216, [['00026', 'TEXTO VIEJO DE PRUEBA', 220]]),
]
const entrada = (mandado: LineaMandada[], o: Partial<EntradaRevision> = {}): EntradaRevision => ({
  mes: '2026-11', serie: '1', mandado,
  clientes: [{ codigo: 101, nombre: 'Cliente de Prueba, S.L.', nif: 'B00000000' }, { codigo: 103, nombre: 'Otro Cliente Demo', nif: 'X0000000T' }],
  conceptos: [
    { codigo: '00026', descripcion: 'Asesoria Emprendimiento', porIva: 21, conRetencion: true },
    { codigo: '0002', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: true },
    { codigo: '0023', descripcion: 'VIGILANCIA DE NOTIFICACIONES', porIva: 21, conRetencion: false },
    { codigo: '0017', descripcion: 'RENTA ANUAL AÑO 2024', porIva: 21, conRetencion: true },
  ],
  anteriores, retiene: true, comoQbo, nombresPropios: true, ...o,
})
const filas = (r: ReturnType<typeof armarRevision>, i = 0) => r.facturas[i].filas.map((a) => a.fila)

describe('A10 · la autónoma, con sus conceptos', () => {
  it('cada línea con el texto con el que ESE cliente facturó ese concepto por ese importe; el mes al final y la laboral agrupada', () => {
    const r = armarRevision(entrada([
      l('00026', 'GESTORIA MENSUAL', 220, 233.2),
      l('00026', 'GESTORIA MENSUAL', 200, 212),
      l('0002', 'GESTION LABORAL ANA PRUEBA EJEMPLO', 20, 21.2),
      l('0023', 'Vigilancia de Notificaciones', 10, 12.1),
    ]))
    expect(r.noCuadran).toEqual([])
    expect(filas(r)).toEqual([
      { tipo: 'linea', nombre: 'Asesoría Emprendimiento', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 22000, importeCent: 22000 },
      { tipo: 'linea', nombre: 'Servicios de Facturación Mensual', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 20000, importeCent: 20000 },
      { tipo: 'grupo', nombre: 'Gestión laboral', mes: 'octubre 2026', explicacion: null, trabajadores: [{ nombre: 'Ana Prueba Ejemplo', cantidad: 1, precioCent: 2000, importeCent: 2000 }] },
      { tipo: 'linea', nombre: 'Vigilancia de notificaciones', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 1000, importeCent: 1000 },
    ])
  })

  it('varios textos del cliente para ese importe: el que dice lo mismo que el cobro; si ninguno, el más usado', () => {
    const ant = [fra(104, 20261016, [['00026', 'Servicio de Facturacion', 200]]), fra(104, 20260916, [['00026', 'Servicio de Facturacion', 200]]),
      fra(104, 20260816, [['00026', 'Servicios de Facturacion Mensual', 200]])]
    const r = (texto: string) => filas(armarRevision(entrada([l('00026', texto, 200, 212, { cliente: 104 })], { anteriores: ant })))[0].nombre
    expect(r('Servicios de facturacion Mensual')).toBe('Servicios de Facturación Mensual')
    expect(r('GESTORIA MENSUAL')).toBe('Servicio de Facturación')
  })

  it('el título del concepto con un nombre detrás: el nombre, como un nombre', () => {
    const ant = [fra(105, 20261016, [['0023', 'VIGILANCIA DE NOTIFICACIONES ANA & LUIS', 10]])]
    expect(filas(armarRevision(entrada([l('0023', 'Vigilancia de Notificaciones', 10, 12.1, { cliente: 105 })], { anteriores: ant })))[0].nombre)
      .toBe('Vigilancia de notificaciones Ana & Luis')
  })

  it('sin facturas del cliente por ese importe: el texto más usado del concepto; sin ninguno, el título del concepto', () => {
    const r = armarRevision(entrada([l('00026', 'GESTORIA MENSUAL', 90, 95.4, { cliente: 103 }), l('0017', 'RENTA 2025', 100, 106, { cliente: 103 })]))
    expect(filas(r).map((f) => [f.nombre, f.mes])).toEqual([['Asesoría Emprendimiento', 'octubre 2026'], ['Renta anual año 2024', null]])
  })

  it('los totales de la factura no cambian: solo el nombre', () => {
    const m = [l('00026', 'GESTORIA MENSUAL', 220, 233.2), l('0002', 'GESTION LABORAL ANA PRUEBA EJEMPLO', 20, 21.2)]
    const a = armarRevision(entrada(m)), b = armarRevision(entrada(m, { nombresPropios: false }))
    const cifras = (x: typeof a) => x.facturas.map((f) => [f.baseCent, f.ivaCent, f.retencion, f.totalCent, f.filas.length])
    expect(cifras(a)).toEqual(cifras(b))
    expect(filas(b)[0].nombre).toBe('Gestoría mensual')
  })

  it('letra normal: lo que está en mayúsculas, con mayúscula inicial; lo mezclado, como está; con sus tildes y Contasimple', () => {
    expect(tituloNormal('VIGILANCIA DE NOTIFICACIONES')).toBe('Vigilancia de notificaciones')
    expect(tituloNormal('SOFTWARE CONTASIMPLE')).toBe('Software Contasimple')
    expect(tituloNormal('Asesoria Emprendimiento')).toBe('Asesoría Emprendimiento')
    expect(tituloNormal('GESTION LABORAL **')).toBe('Gestión laboral')
  })

  it('con los nombres de QBO, solo la empresa que factura con la tabla de QBO', () => {
    expect(conNombresPropios('00000000-0000-0000-0000-0000000000a1')).toBe(false)
    expect(conNombresPropios(EMPRESA_AUTONOMA)).toBe(true)
    expect(conNombresPropios(null)).toBe(false)
  })
})

describe('A10 · «(2) NOMBRE UNO - NOMBRE DOS»', () => {
  it('dos trabajadores en dos líneas, mitad cada uno; el total no cambia', () => {
    const r = armarRevision(entrada([l('0002', 'GESTION LABORAL (2) ANA PRUEBA - LUIS DEMO EJEMPLO', 20, 24.2, { cliente: 103 })], { retiene: false }))
    expect(r.noCuadran).toEqual([])
    expect(filas(r)).toEqual([{ tipo: 'grupo', nombre: 'Gestión laboral', mes: 'octubre 2026', explicacion: null, trabajadores: [
      { nombre: 'Ana Prueba', cantidad: 1, precioCent: 1000, importeCent: 1000 },
      { nombre: 'Luis Demo Ejemplo', cantidad: 1, precioCent: 1000, importeCent: 1000 }] }])
    expect(r.facturas[0]).toMatchObject({ baseCent: 2000, totalCent: 2420 })
    expect(r.facturas[0].avisos.filter((a) => a.tipo === 'dos_trabajadores')).toEqual([])
  })

  it('si no se parte en dos iguales al céntimo, una línea y a «Para mirar»', () => {
    expect(trabajadoresDe('(2) Ana Prueba - Luis Demo', 2001, null)).toBeNull()
    const r = armarRevision(entrada([l('0002', 'GESTION LABORAL (2) ANA PRUEBA - LUIS DEMO EJEMPLO', 20.01, 24.21, { cliente: 103 })], { retiene: false }))
    const g = filas(r)[0]
    expect(g.tipo === 'grupo' && g.trabajadores.length).toBe(1)
    expect(r.facturas[0].avisos.some((a) => a.tipo === 'dos_trabajadores')).toBe(true)
  })

  it('el número tiene que ser el de los nombres; sin número, « - » no parte', () => {
    expect(trabajadoresDe('(3) Ana Prueba - Luis Demo', 3000, null)).toBeNull()
    expect(trabajadoresDe('Ana Prueba - Luis Demo', 2000, null)).toBeNull()
    expect(trabajadoresDe('(2) Ana Prueba - Luis Demo', 2000, null)).toEqual(['Ana Prueba', 'Luis Demo'])
  })
})

describe('A10 · el mes de un cobro de antes, el de antes de su cargo (también en QBO)', () => {
  it('cargo el 27/10 pagado en una remesa de noviembre → septiembre 2026; el mes del texto sigue mandando', () => {
    const anny = armarRevision(entrada([l('00026', 'GESTORIA MENSUAL', 220, 233.2, { fecha: '2026-10-27' }), l('00026', 'GESTORIA MENSUAL', 200, 212)]))
    expect(filas(anny).map((f) => f.mes)).toEqual(['septiembre 2026', 'octubre 2026'])
    const qbo = armarRevision(entrada([l('00001', 'GESTORIA MENSUAL', 50, 60.5, { fecha: '2026-10-27' }), l('00001', 'GESTORIA MENSUAL · Cuota octubre 2026', 60, 72.6, { fecha: '2026-10-05' })],
      { retiene: false, comoQbo: null, nombresPropios: false }))
    expect(filas(qbo).map((f) => [f.nombre, f.mes])).toEqual([['Gestoría mensual', 'septiembre 2026'], ['Gestoría mensual', 'octubre 2026']])
  })
})
