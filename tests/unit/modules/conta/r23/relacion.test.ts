// tests/unit/modules/conta/r23/relacion.test.ts
//
// R23f · «Cobros y facturas del mes» (r23/relacion.ts): lo que devuelve la base (conta_qbo_relacion_del_mes) en palabras de
// un administrativo, la línea del cuadre, los filtros y las filas del Excel y del PDF (una por cobro, con fecha, vía,
// cliente, importe y número de factura o motivo; y las facturas del mes con su número y su fecha). Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { dondeEnPalabras, filasCobros, filasFacturas, filasPagosACuenta, filtrarCobros, lineaCuadre, relacionDe, resumenFacturas } from '@/modules/conta/gestoria/r23/relacion'
import { filasExcelConNumero } from '@/modules/conta/gestoria/r22/borradores'
import type { Borrador } from '@/modules/conta/gestoria/r22/borradores'

const base = {
  mes: '2031-11', total_cobros: 36250, total_facturas: 16940, cobrado_cent: 36250, con_factura_nueva_cent: 12100, con_factura_existente_cent: 10840, pendiente_cent: 13310,
  diferencia_cent: 0, cuadra: true, leido_at: '2031-11-30T10:00:00Z', frase: 'Cobrado 362,50 € · …',
  cobros: [
    { clave: 'G1', fecha: '2031-11-04', via: 'GoCardless', cliente: 921, nombre: 'Cliente Inventado Uno', importe_cent: 12100, nueva_cent: 12100, existente_cent: 0, pendiente_cent: 0, diferencia_cent: 0,
      donde: 'nueva', partes: [{ que: 'nueva', cent: 12100, factura: null, porque: 'En su factura del mes, por emitir.' }] },
    { clave: 'mov:1', fecha: '2031-11-10', via: 'Banco', cliente: 922, nombre: null, importe_cent: 6000, nueva_cent: 0, existente_cent: 6000, pendiente_cent: 0, diferencia_cent: 0,
      donde: 'existente', partes: [{ que: 'existente', cent: 6000, factura: '2031/1/2790', porque: 'QBO dijo qué factura paga.' }] },
    { clave: 'tpv:1', fecha: '2031-11-12', via: 'Tarjeta', cliente: null, nombre: null, importe_cent: 9680, nueva_cent: 0, existente_cent: 0, pendiente_cent: 9680, diferencia_cent: 0,
      donde: 'pendiente', partes: [{ que: 'pendiente', cent: 9680, factura: null, porque: 'Falta saber de quién es o qué paga.', propuesta: '2031/1/2795' }] },
    { clave: 'mov:2', fecha: '2031-11-13', via: 'Banco', cliente: 159, nombre: 'Cliente Inventado Dos', importe_cent: 6250, nueva_cent: 6050, existente_cent: 0, pendiente_cent: 200, diferencia_cent: 0,
      donde: 'varias', partes: [{ que: 'nueva', cent: 6050, factura: '2031/1/2800', porque: '' }, { que: 'pendiente', cent: 200, factura: null, porque: 'Sin decidir.' }] },
  ],
  fuera: [{ clave: 'mov:3', fecha: '2031-11-11', via: 'Banco', importe_cent: 5000, porque: 'QBO dijo que no es un cobro de un cliente.' }],
  facturas: [
    { numero: null, fecha: null, cliente: 921, nombre: 'Cliente Inventado Uno', total_cent: 12100, origen: 'sumied', estado: 'por_emitir', serie: '1' },
    { numero: '2031/1/2800', fecha: '2031-12-01', cliente: 159, nombre: null, total_cent: 6050, origen: 'sumied', estado: 'emitida', serie: '1' },
    { numero: '2031/1/2791', fecha: '2031-11-15', cliente: 923, nombre: null, total_cent: 4840, origen: 'cegid', estado: 'emitida', serie: '1' },
  ],
}

describe('R23f · la relación de cobros y facturas', () => {
  it('lee la forma acordada con el X36 y para si no la tiene', () => {
    const r = relacionDe(base)
    expect(r.cobradoCent).toBe(36250)
    expect(r.facturas[2]).toEqual({ numero: '2031/1/2791', fecha: '2031-11-15', cliente: 923, nombre: null, totalCent: 4840, origen: 'cegid', estado: 'emitida', serie: '1', simplificada: false, cobro: null, nota: null })
    expect(() => relacionDe({ cobros: [] })).toThrow(/forma de siempre/)
  })

  it('arriba, la línea del cuadre: cobrado · con factura · pendiente de aplicar · diferencia', () => {
    expect(lineaCuadre(relacionDe(base))).toBe('Cobrado 362,50 € · con factura 229,40 € · pendiente de aplicar 133,10 € · diferencia 0,00 €')
  })

  it('dice dónde está cada cobro, con palabras sencillas', () => {
    const [nueva, existente, pendiente, varias] = relacionDe(base).cobros
    expect(dondeEnPalabras(nueva)).toBe('En su factura de este mes (aún sin número: se pone al emitir)')
    expect(dondeEnPalabras(existente)).toBe('Paga la 2031/1/2790, que ya existía')
    expect(dondeEnPalabras(pendiente)).toBe('Falta saber de quién es o qué paga: Falta saber de quién es o qué paga. Puede ser la 2031/1/2795.')
    expect(dondeEnPalabras(varias)).toBe('60,50 €: En la factura 2031/1/2800 · 2,00 €: Falta saber de quién es o qué paga: Sin decidir.')
  })

  it('filtra por dónde está y busca por cliente o por factura', () => {
    const cs = relacionDe(base).cobros
    expect(filtrarCobros(cs, 'nueva').map((c) => c.clave)).toEqual(['G1', 'mov:2'])
    expect(filtrarCobros(cs, 'existente').map((c) => c.clave)).toEqual(['mov:1'])
    expect(filtrarCobros(cs, 'pendiente').map((c) => c.clave)).toEqual(['tpv:1', 'mov:2'])
    expect(filtrarCobros(cs, 'todos', '2790').map((c) => c.clave)).toEqual(['mov:1'])
    expect(filtrarCobros(cs, 'todos', 'inventado dos').map((c) => c.clave)).toEqual(['mov:2'])
  })

  it('el Excel y el PDF: una línea por cobro, y las facturas con su número y su fecha', () => {
    const r = relacionDe(base)
    expect(filasCobros(r)[1]).toEqual(['10/11/2031', 'Transferencia al banco', 'Cliente 922', 60, 'Paga una factura que ya existía', 'Paga la 2031/1/2790, que ya existía'])
    expect(filasCobros(r)).toHaveLength(4)
    expect(filasFacturas(r)).toEqual([
      ['Por emitir', '—', 'Cliente Inventado Uno (921)', 121, 'Sumied', '', ''],
      ['2031/1/2800', '01/12/2031', 'Cliente 159', 60.5, 'Sumied', '', ''],
      ['2031/1/2791', '15/11/2031', 'Cliente 923', 48.4, 'Cegid', '', ''],
    ])
    expect(resumenFacturas(r)).toEqual({ sumied: 1, sumiedCent: 6050, porEmitir: 1, porEmitirCent: 12100, cegid: 1, cegidCent: 4840 })
  })

  it('la lista de «Revisar las facturas» lleva el número y la fecha de cada factura emitida', () => {
    const f = { cliente: { codigo: 159, nombre: 'Cliente Inventado Dos', nif: 'B00000000' }, lineas: [{ concepto: { codigo: '0039', nombre: 'Gestión' }, texto: 'GESTION', baseCent: 5000, totalCent: 6050, ivaPct: 21, suplido: null }] } as unknown as Borrador
    const g = { ...f, cliente: { ...f.cliente, codigo: 921 } } as Borrador
    const filas = filasExcelConNumero([f, g], new Map([[159, { numero: '2031/1/2800', fecha: '2031-12-01' }]]))
    expect(filas[0].slice(0, 3)).toEqual(['2031/1/2800', '01/12/2031', 'Cliente Inventado Dos'])
    expect(filas[1].slice(0, 2)).toEqual(['Por emitir', '—'])
  })
})

describe('R23m · el suplido recibido y los pagos a cuenta en la relación', () => {
  const conSuplido = {
    ...base, cobrado_cent: 136250, total_cobros: 136250, suplido_recibido_cent: 100000,
    cobros: [...base.cobros, { clave: 'tpv:9', fecha: '2031-11-05', via: 'Tarjeta', cliente: 930, nombre: 'Sociedad Inventada SL', importe_cent: 100000, nueva_cent: 0, existente_cent: 0,
      pendiente_cent: 0, suplido_recibido_cent: 100000, diferencia_cent: 0, donde: 'suplido_recibido',
      partes: [{ que: 'suplido_recibido', cent: 100000, factura: null, cuenta: '55500099', titular: 'Sociedad Inventada SL', porque: '' }] }],
    pagos_a_cuenta: [{ factura: '2031/1/2275', cliente: 931, nombre: null, total_cent: 12100, pagado_mes_cent: 10000, pagado_antes_cent: 0, queda_cent: 2100 }],
  }
  it('la línea del cuadre dice los suplidos recibidos; el cobro, a qué 555 va; y se puede filtrar', () => {
    const r = relacionDe(conSuplido)
    expect(lineaCuadre(r)).toBe('Cobrado 1.362,50 € · con factura 229,40 € · suplidos recibidos 1.000,00 € · pendiente de aplicar 133,10 € · diferencia 0,00 €')
    expect(dondeEnPalabras(r.cobros[4])).toBe('Suplido recibido: a la 55500099 de Sociedad Inventada SL (no se factura hasta que acabe el trámite)')
    expect(filtrarCobros(r.cobros, 'suplido_recibido').map((c) => c.clave)).toEqual(['tpv:9'])
  })
  it('un pago a cuenta sale en la lista de facturas para QBO: la factura, lo pagado este mes y lo que le queda', () => {
    expect(filasPagosACuenta(relacionDe(conSuplido))).toEqual([['2031/1/2275', '—', 'Cliente 931', 121, 'Pago a cuenta: este mes 100,00 € · le quedan 21,00 €', '', '']])
  })
  it('R23n · una simplificada sale en la lista de facturas con su cobro y su nota; un pago a cuenta de antes sin comprobar no dice lo que le queda', () => {
    const r = relacionDe({ ...base, facturas: [{ numero: null, fecha: null, cliente: null, nombre: 'Factura simplificada (sin destinatario)', total_cent: 9680, origen: 'sumied', estado: 'por_emitir',
      serie: 'S', simplificada: true, cobro: { fecha: '2031-11-16', via: 'Tarjeta', cent: 9680 }, nota: 'Pagó con tarjeta; no da su NIF.' }],
      pagos_a_cuenta: [{ factura: '2031/1/2600', cliente: 931, total_cent: 20000, pagado_mes_cent: 5000, pagado_antes_cent: 0, queda_cent: null, antes_conocido: false,
        antes_nota: 'Pagos anteriores al 01/11/2031: no están en Sumied.' }] })
    expect(filasFacturas(r)).toEqual([['Por emitir (serie S)', '—', 'Factura simplificada (sin destinatario)', 96.8, 'Sumied', 'Tarjeta · 16/11/2031 · 96,80 €', 'Pagó con tarjeta; no da su NIF.']])
    expect(filasPagosACuenta(r)[0][4]).toBe('Pago a cuenta: este mes 50,00 € · Pagos anteriores al 01/11/2031: no están en Sumied.')
  })
})

describe('R23x · el pago de una cuota devuelta, en palabras de oficina', () => {
  const conDevuelta = {
    ...base,
    cobros: [
      { clave: 'mov:9', fecha: '2031-11-19', via: 'Banco', cliente: 924, nombre: 'Cliente Inventado Tres', importe_cent: 7460, nueva_cent: 0, existente_cent: 0, pendiente_cent: 7460, diferencia_cent: 0,
        donde: 'pendiente', partes: [{ que: 'pendiente', cent: 7460, factura: null, devuelta: true, propuesta: null,
          porque: 'Pago de una cuota devuelta: se factura en el mes en que se cobra. Aún no está en la factura del mes.' }] },
      { clave: 'mov:10', fecha: '2031-11-04', via: 'Banco', cliente: 820, nombre: null, importe_cent: 8470, nueva_cent: 8470, existente_cent: 0, pendiente_cent: 0, diferencia_cent: 0,
        donde: 'nueva', partes: [{ que: 'nueva', cent: 8470, factura: null, devuelta: true, porque: 'Pago de una cuota devuelta: se factura en el mes en que se cobra.' }] },
      { clave: 'mov:11', fecha: '2031-11-05', via: 'Banco', cliente: 820, nombre: null, importe_cent: 8470, nueva_cent: 8470, existente_cent: 0, pendiente_cent: 0, diferencia_cent: 0,
        donde: 'nueva', partes: [{ que: 'nueva', cent: 8470, factura: '2031/1/2801', devuelta: true, porque: 'Pago de una cuota devuelta: se factura en el mes en que se cobra.' }] },
    ],
  }
  it('dice por qué lleva factura nueva, y no «falta saber de quién es» ni «paga una factura que ya existía»', () => {
    const [pendiente, nueva, emitida] = relacionDe(conDevuelta).cobros
    expect(pendiente.partes[0].devuelta).toBe(true)
    expect(dondeEnPalabras(pendiente)).toBe('Pago de una cuota devuelta: se factura en el mes en que se cobra. Aún no está en la factura del mes: se añade en «Facturar el mes».')
    expect(dondeEnPalabras(nueva)).toBe('En su factura de este mes (aún sin número: se pone al emitir). Pago de una cuota devuelta: se factura en el mes en que se cobra.')
    expect(dondeEnPalabras(emitida)).toBe('En la factura 2031/1/2801. Pago de una cuota devuelta: se factura en el mes en que se cobra.')
  })
})
