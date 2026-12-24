// tests/conta/a22/clasificar.test.ts
//
// A22 · «Banco sin justificante»: lo que decide cada movimiento (_shared/justificantes/clasificar.ts), contra los pagos
// reales de noviembre (noviembre.ts, con nombres inventados) y contra casos de cada camino (casado, contabilizado,
// factura, documento, reglas, a mano, traspasos). Regla 31: los casos de verdad primero.

import { describe, expect, it } from 'vitest'
import {
  claveDe, clasificar, diasHabiles, documentosDelLibro, esPendiente, euros, fijosPrevistos, ivaDentro, mismoTercero, ordenar, palabras, plazo303, porCuentas,
  reglasVivas, resumir, tipoDelHistorial, type Casado, type DatosJustificantes, type FacturaCandidata, type FilaJustificante, type LineaLibro, type Revision,
} from '../../../supabase/functions/_shared/justificantes/clasificar.ts'
import { MOVIMIENTOS, PROVEEDORES, RECIBIDAS } from './noviembre'

const HOY = '2026-12-04'
const porConcepto = (filas: FilaJustificante[], c: string, imp?: number) => filas.filter((f) => f.concepto.includes(c) && (imp === undefined || f.importe === imp))

describe('1 · Los pagos de noviembre (lo medido en producción el 04/12)', () => {
  const filas = clasificar({ movimientos: MOVIMIENTOS, recibidas: RECIBIDAS, proveedores: PROVEEDORES }, HOY)
  const pagos = filas.filter((f) => f.importe < 0)
  const cuenta = (e: string) => pagos.filter((f) => f.estado === e).length

  it('92 pagos: 11 no llevan factura, 2 tienen factura sin casar y 79 sin justificante (con la nómina, la Seguridad Social y el préstamo)', () => {
    expect(pagos).toHaveLength(92)
    expect({ no_lleva: cuenta('no_lleva'), falta_casar: cuenta('falta_casar'), sin_justificante: cuenta('sin_justificante') })
      .toEqual({ no_lleva: 11, falta_casar: 2, sin_justificante: 79 })
  })
  it('la línea de arriba, con el importe y el IVA en riesgo de lo que falta', () => {
    const r = resumir(pagos, [], HOY)
    expect(r.linea).toBe('Faltan 79 justificantes · 21.767,85 € · 2.382,44 € de IVA en riesgo')
    expect(r.alDia).toBe(false)
    expect(r.plazo).toEqual({ trimestre: '4T 2026', hasta: '2027-02-01' })
  })
  it('nómina, Seguridad Social y préstamo: no llevan factura, pero falta su papel; sin IVA en riesgo ni factura que pedir (Julio, 24/12)', () => {
    expect(porConcepto(pagos, 'Pago nomina')[0]).toMatchObject({ estado: 'sin_justificante', porque: 'Falta la nómina.', otroPapel: true, iva: null })
    expect(porConcepto(pagos, 'TGSS').map((f) => f.porque)).toEqual(['Falta el recibo de la Seguridad Social.', 'Falta el recibo de la Seguridad Social.'])
    expect(porConcepto(pagos, 'V.NEGOCIOS CRED.')[0]).toMatchObject({ estado: 'sin_justificante', porque: 'Falta el contrato o el cuadro del préstamo.' })
  })
  it('la comisión del TPV y la devolución a un cliente: no llevan factura', () => {
    expect(porConcepto(pagos, 'T.PlanaMyCommerce')[0]).toMatchObject({ estado: 'no_lleva', motivo: 'Comisión o bonificación del banco' })
    expect(porConcepto(pagos, 'COBRO INDEBIDO')[0]).toMatchObject({ estado: 'no_lleva', motivo: 'Devolución a un cliente' })
  })
  it('la preautorización de Uber solo no lleva factura cuando tiene su devolución del mismo importe en 15 días (7 de 18)', () => {
    const uber = porConcepto(pagos, 'UBER PENDING')
    expect(uber).toHaveLength(18)
    expect(uber.filter((f) => f.estado === 'no_lleva').map((f) => f.importe).sort()).toEqual([-11.98, -19.97, -19.98, -22.98, -25.98, -26.99, -28.99].sort())
    // −20,99 del 02/11 no tiene devolución: es un cobro de verdad y pide su factura.
    expect(porConcepto(pagos, 'UBER PENDING', -20.99)[0].estado).toBe('sin_justificante')
  })
  it('TeamViewer y Anthropic: su factura está en Sumied sin pagar, del mismo importe y proveedor → falta casarla', () => {
    expect(porConcepto(pagos, 'TeamViewer')[0]).toMatchObject({ estado: 'falta_casar', factura: { nombre: 'TEAM VIEWER GERMANY GMBH', fecha: '2026-10-19' } })
    expect(porConcepto(pagos, 'ANTHROPIC')[0]).toMatchObject({ estado: 'falta_casar', factura: { id: 'fact-r7' } })
  })
  it('una factura ya pagada no justifica otro pago del mismo importe (el alquiler de despacho de junio a octubre)', () => {
    expect(porConcepto(pagos, 'TALL.DE INNOV.DES', -76.28)[0].estado).toBe('sin_justificante')
    expect(porConcepto(pagos, 'CAIXARENTING')[0].estado).toBe('sin_justificante')
  })
  it('cargo devuelto (Julio, 04/12): la DEH devuelta el mismo día y Decathlon a los 3 días no llevan factura, ni su devolución', () => {
    expect(porConcepto(filas, 'DEH NOTIFICACION.').map((f) => [f.importe, f.motivo])).toEqual([[-734.6, 'Cargo devuelto'], [734.6, 'Cargo devuelto']])
    expect(porConcepto(filas, 'DECATHLON').map((f) => [f.importe, f.estado])).toEqual([[-38.98, 'sin_justificante'], [-34.99, 'no_lleva'], [34.99, 'no_lleva']])
  })
  it('con las reglas de QBO (los anticipos no llevan factura): 13, 2 y 77', () => {
    const reglas = ['ANTICIPO DE CLIEN', 'ANTICIPO DE PROVE'].map((contiene, i) => ({ id: String(i), contiene, motivo: 'Anticipo (no lleva factura)', activa: true }))
    const p = clasificar({ movimientos: MOVIMIENTOS, recibidas: RECIBIDAS, proveedores: PROVEEDORES, reglas }, HOY).filter((f) => f.importe < 0)
    expect(['no_lleva', 'falta_casar', 'sin_justificante'].map((e) => p.filter((f) => f.estado === e).length)).toEqual([13, 2, 77])
    expect(resumir(p, [], HOY).linea).toBe('Faltan 77 justificantes · 18.167,85 € · 2.382,44 € de IVA en riesgo')
  })
  it('el IVA en riesgo sale del historial del proveedor: Shine al 21 %, Uber al 10 %, sin historial no se inventa', () => {
    expect(porConcepto(pagos, 'SHINE SPAIN SMB')[0]).toMatchObject({ tipoIva: 21, iva: 162.75 })
    expect(porConcepto(pagos, 'UBER TRIP', -30.09)[0]).toMatchObject({ tipoIva: 10, iva: 2.74 })
    expect(porConcepto(pagos, 'XAMACH')[0]).toMatchObject({ tipoIva: null, iva: null })
  })
  it('primero lo que más IVA pone en riesgo', () => {
    const o = ordenar(pagos)
    expect(o[0].concepto).toContain('fra 2026120 asesor')
    expect(o.slice(0, 75).every((f) => esPendiente(f.estado))).toBe(true)
  })
})

describe('2 · Cada camino', () => {
  const m = (id: string, fecha: string, importe: number, concepto: string, banco = 'b1') => ({ id, banco, fecha, importe, concepto })
  it('casado en Bancos con su factura o su liquidación: tiene su factura', () => {
    const d: DatosJustificantes = { movimientos: [m('a', '2026-11-03', -10, 'X'), m('b', '2026-11-03', 50, 'Y')],
      casados: [{ mov: 'a', tipo: 'factura_recibida', asiento: 'e1', recibida: true, emitida: false, liquidacion: false, otro_mov: false, impuesto: false, cuentas: ['40000001'] },
        { mov: 'b', tipo: 'liquidacion', asiento: 'e2', recibida: false, emitida: false, liquidacion: true, otro_mov: false, impuesto: false, cuentas: [] }] }
    expect(clasificar(d, HOY).map((f) => f.estado)).toEqual(['justificado', 'justificado'])
  })
  it('casado a una cuenta de gasto o a nóminas, sin su documento: falta', () => {
    const d: DatosJustificantes = { movimientos: [m('a', '2026-11-03', -10, 'CAFETERIA'), m('b', '2026-11-03', -900, 'TRANSFERENCIA')],
      casados: [{ mov: 'a', tipo: 'cuenta', asiento: 'e1', recibida: false, emitida: false, liquidacion: false, otro_mov: false, impuesto: false, cuentas: ['62900016'] },
        { mov: 'b', tipo: 'cuenta', asiento: 'e2', recibida: false, emitida: false, liquidacion: false, otro_mov: false, impuesto: false, cuentas: ['46500000'] }] }
    expect(clasificar(d, HOY).map((f) => [f.estado, f.motivo ?? null])).toEqual([['sin_factura', null], ['sin_factura', null]])
  })
  it('contabilizado en ERP10 (apunte del banco): contra el proveedor, a gasto, a partidas pendientes o anticipo', () => {
    const d: DatosJustificantes = {
      movimientos: [m('a', '2026-10-02', -107.9, 'AMAZON'), m('b', '2026-10-02', -25.65, 'CAFETERIA VIPS'), m('c', '2026-10-22', -200, 'REG.MERC.DE MADRI'), m('d', '2026-10-24', -95.35, 'REPSOL WAYLET')],
      apuntes: [
        { asiento: 'e1', fecha: '2026-10-02', importe: -107.9, concepto: 'AEUD107,90-AMAZON EU SARL', cuentas: ['40000050'], factura: false },
        { asiento: 'e2', fecha: '2026-10-02', importe: -25.65, concepto: 'CAFETERIA VIPS AZ', cuentas: ['62900016'], factura: false },
        { asiento: 'e3', fecha: '2026-10-22', importe: -200, concepto: 'REG.MERC.DE MADRI', cuentas: ['55500000'], factura: false },
        { asiento: 'e4', fecha: '2026-10-24', importe: -95.35, concepto: 'REPSOL WAYLET', cuentas: ['40700000'], factura: false },
      ] }
    expect(clasificar(d, HOY).map((f) => f.estado)).toEqual(['sin_factura', 'sin_factura', 'sin_justificante', 'sin_justificante'])
  })
  it('con varios apuntes del mismo importe y día, el del mismo tercero; si ninguno lo es, ninguno (con uno solo, ése)', () => {
    const apuntes = [
      { asiento: 'x', fecha: '2026-11-04', importe: 84.7, concepto: '2026/1/2805-CLIENTE ALFA', cuentas: ['43000393'], factura: false },
      { asiento: 'y', fecha: '2026-11-04', importe: 84.7, concepto: '2026/1/2902-CLIENTE BETA PEREZ', cuentas: ['43000820'], factura: true },
      { asiento: 'z', fecha: '2026-11-04', importe: 84.7, concepto: '2026/1/2903-CLIENTE GAMMA', cuentas: ['43000821'], factura: false },
    ]
    const f = clasificar({ movimientos: [m('a', '2026-11-04', 84.7, 'TRANSFER INMEDIATA, CLIENTE BETA PEREZ'), m('b', '2026-11-04', 84.7, 'TRANSFER INMEDIATA, OTRA PERSONA')], apuntes }, HOY)
    expect(f.map((x) => x.estado)).toEqual(['justificado', 'sin_justificante'])
  })
  it('una factura recibida sin contabilizar del mismo importe y proveedor: factura sin contabilizar', () => {
    const f = clasificar({ movimientos: [m('a', '2026-11-20', -60.5, 'RECIBO PAPELERIA LUNA')],
      recibidas: [{ id: 'f1', fecha: '2026-11-15', total: 60.5, retencion: 0, nombre: 'PAPELERIA LUNA SL', contabilizada: false, pagada: false }] }, HOY)
    expect(f[0]).toMatchObject({ estado: 'documento', factura: { id: 'f1' } })
  })
  it('el pago de una factura con retención casa por el total menos la retención', () => {
    const f = clasificar({ movimientos: [m('a', '2026-11-30', -850, 'TRANSFERENCIA ASESORIA NORTE')],
      recibidas: [{ id: 'f1', fecha: '2026-11-28', total: 1000, retencion: 150, nombre: 'ASESORIA NORTE SL', contabilizada: true, pagada: false }] }, HOY)
    expect(f[0].estado).toBe('falta_casar')
  })
  it('un cobro casa con su factura emitida por importe y cliente', () => {
    const f = clasificar({ movimientos: [m('a', '2026-11-12', 284, 'TRANSFER INMEDIATA, CONSORCIO K SL')],
      emitidas: [{ id: 'e1', fecha: '2026-11-01', total: 284, retencion: 0, nombre: 'CONSORCIO K SL', contabilizada: true }] }, HOY)
    expect(f[0].estado).toBe('falta_casar')
  })
  it('traspaso entre dos bancos de la empresa (el mismo importe, al revés, en dos días): no lleva factura', () => {
    const f = clasificar({ movimientos: [m('a', '2026-10-06', -1500, 'TRASPASO A CUENTA SUR', 'b1'), m('b', '2026-10-06', 1500, 'TRASPASO DE CUENTA NORTE', 'b2')] }, HOY)
    expect(f.map((x) => x.motivo)).toEqual(['Traspaso entre cuentas propias', 'Traspaso entre cuentas propias'])
  })
  it('GoCardless y el TPV de Comercia son cobros de clientes: no llevan factura (solo los abonos)', () => {
    const f = clasificar({ movimientos: [m('a', '2026-11-06', 18860.75, 'TRANSFER INMEDIATA, GOCARDLESS SAS'), m('b', '2026-11-04', 120, 'WEB000000000 0311, Comercia Global Payments'),
      m('c', '2026-11-04', -3.5, 'GOCARDLESS FEE')] }, HOY)
    expect(f.map((x) => x.estado)).toEqual(['no_lleva', 'no_lleva', 'sin_justificante'])
  })
  it('lo dicho a mano manda, y una regla de la empresa vale para lo que diga su texto', () => {
    const f = clasificar({ movimientos: [m('a', '2026-11-03', -60, 'XAMACH'), m('b', '2026-11-12', -300, 'PIANTAO CHAMBERI')],
      decisiones: [{ mov: 'a', motivo: 'Otro: donativo', quien: 'Prueba', el: '2026-12-04T09:00:00Z' }],
      reglas: [{ id: 'r1', contiene: 'PIANTAO', motivo: 'Cuenta con socios o administradores', activa: true }] }, HOY)
    expect(f.map((x) => [x.estado, x.motivo, !!x.aMano])).toEqual([['no_lleva', 'Otro: donativo', true], ['no_lleva', 'Cuenta con socios o administradores', false]])
  })
  it('una regla de serie apagada por la empresa deja de valer', () => {
    const movimientos = [m('a', '2026-11-30', 608.54, 'GOCARDLESS SAS')]
    expect(clasificar({ movimientos }, HOY)[0].estado).toBe('no_lleva')
    expect(clasificar({ movimientos, reglas: [{ id: 'r', contiene: 'gocardless', motivo: 'Cobro de clientes', activa: false }] }, HOY)[0].estado).toBe('sin_justificante')
    expect(reglasVivas([{ id: 'r', contiene: 'GOCARDLESS', motivo: 'x', activa: false }]).some((r) => r.texto === 'GOCARDLESS')).toBe(false)
  })
  it('cargo devuelto: solo con el mismo importe exacto, 7 días o menos y el mismo concepto o tercero; si uno tiene factura, manda la factura', () => {
    const c = (dias: number, concepto = 'TIENDA LUNA') => clasificar({ movimientos: [m('a', '2026-11-01', -50, 'TIENDA LUNA'), m('b', `2026-11-${String(1 + dias).padStart(2, '0')}`, 50, concepto)] }, HOY).map((x) => x.motivo ?? x.estado)
    expect(c(7)).toEqual(['Cargo devuelto', 'Cargo devuelto'])
    expect(c(8)).toEqual(['sin_justificante', 'sin_justificante'])
    expect(c(2, 'OTRA COSA')).toEqual(['sin_justificante', 'sin_justificante'])
    const conFactura = clasificar({ movimientos: [m('a', '2026-11-01', -50, 'TIENDA LUNA'), m('b', '2026-11-03', 50, 'TIENDA LUNA')],
      recibidas: [{ id: 'f', fecha: '2026-10-30', total: 50, retencion: 0, nombre: 'TIENDA LUNA SL', contabilizada: true, pagada: false }] }, HOY)
    expect(conFactura.map((x) => x.estado)).toEqual(['falta_casar', 'sin_justificante'])
  })
  it('ignorado en Bancos: no lleva, con el motivo que se dio allí', () => {
    const f = clasificar({ movimientos: [{ ...m('a', '2026-11-03', -1, 'X'), estado: 'ignorado', ignorado: 'Repetido' }] }, HOY)
    expect(f[0]).toMatchObject({ estado: 'no_lleva', motivo: 'Repetido' })
  })
})

describe('3 · Las piezas', () => {
  it('el texto: palabras que dicen de quién es, el mismo tercero y la clave', () => {
    expect(palabras('TRANSFER INMEDIATA, GOCARDLESS SAS, GOCARDLESS S')).toEqual(['GOCARDLESS'])
    expect(mismoTercero('TeamViewer GmbH', 'TEAM VIEWER GERMANY GMBH')).toBe(true)
    expect(mismoTercero('TALL.DE INNOV.DES', 'CENTRO DE INNOVACIÓN DESPACHOS Y PYMES S')).toBe(true)
    expect(mismoTercero('REG.MERC.DE MADRI', 'HUB DESPACHOS Y PYMES S.L.')).toBe(false)
    expect(claveDe('CAIXARENTING ARV.')).toBe('CAIXARENTING ARV')
    expect(claveDe('TGSS.COTIZACION 0 · Q0000000A001')).toBe('TGSS COTIZACION')
  })
  it('por cuentas', () => {
    expect(porCuentas(['47500000']).porque).toBe('Falta el modelo presentado o la carta de pago.')
    expect(porCuentas(['47500000'], false, { modelo: { modelo: '111', periodo: '3T 2026', importe: 578.01 } })).toMatchObject({ estado: 'justificado', porque: 'Con su modelo 111 presentado (3T 2026).' })
    expect(porCuentas(['52010001']).porque).toBe('Falta el contrato o el cuadro del préstamo.')
    expect(porCuentas(['52010001'], false, { contrato: true }).estado).toBe('justificado')
    expect(porCuentas(['52100080']).estado).toBe('sin_factura')
    expect(porCuentas(['55100001']).estado).toBe('sin_factura')
    expect(porCuentas([], false, { caja: true }).porque).toBe('Efectivo retirado: falta en qué se gastó.')
    expect(porCuentas(['40000001'], true, { sinPapel: true }).estado).toBe('sin_papel')
    expect(porCuentas(['66900000']).motivo).toBe('Comisión o bonificación del banco')
    expect(porCuentas([]).motivo).toBe('Traspaso entre cuentas propias')
    expect(porCuentas(['62900000', '47200000']).estado).toBe('sin_papel')
    expect(porCuentas(['21800000']).estado).toBe('sin_factura')
  })
  it('el IVA: el tipo del historial y lo que va dentro del importe', () => {
    expect(tipoDelHistorial({ nombre: 'x', base: 1184.5, iva: 118.52 })).toBe(10)
    expect(tipoDelHistorial({ nombre: 'x', base: 0, iva: 0 })).toBeNull()
    expect(ivaDentro(-121, 21)).toBe(21)
    expect(ivaDentro(110, 10)).toBe(10)
  })
  it('el plazo del 303 (si cae en fin de semana, el lunes) y los días hábiles', () => {
    expect(plazo303('2026-11-13')).toEqual({ trimestre: '4T 2026', hasta: '2027-02-01' })
    expect(plazo303('2027-02-10')).toEqual({ trimestre: '1T 2027', hasta: '2027-04-20' })
    expect(plazo303('2026-08-01')).toEqual({ trimestre: '3T 2026', hasta: '2026-10-20' })
    expect(diasHabiles('2026-12-04T10:00:00Z', '2026-12-07')).toBe(1)
    expect(diasHabiles('2026-12-01', '2026-12-04')).toBe(3)
  })
  it('euros, con el punto de los miles', () => {
    expect(euros(5120.3)).toBe('5.120,30 €')
    expect(euros(-152.79)).toBe('−152,79 €')
  })
  it('«Todo al día»: sin nada de más de 7 días ni documentos viejos; lo de esta semana se dice', () => {
    const fila = (dias: number): FilaJustificante => ({ id: String(dias), fecha: '2026-12-01', concepto: 'X', importe: -10, banco: null, estado: 'sin_justificante', porque: '', iva: null, tipoIva: null, proveedor: null, correo: null, dias, clave: 'X' })
    expect(resumir([], [], HOY).linea).toBe('Todo al día')
    expect(resumir([fila(3)], [], HOY)).toMatchObject({ alDia: true, linea: 'Todo al día · 1 movimiento de esta semana aún sin justificante' })
    expect(resumir([fila(8)], [], HOY)).toMatchObject({ alDia: false, linea: 'Faltan 1 justificante · 10,00 €' })
    const doc = { id: 'd', tipo: 'factura' as const, llego: '2026-11-30T09:00:00Z', fecha: null, importe: 5, nombre: 'Y', estado: 'en_revision' }
    expect(resumir([], [doc], HOY)).toMatchObject({ alDia: false, documentosViejos: 1 })
  })
})

describe('4 · Los fijos de cada mes', () => {
  const historial = ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-02'].map((f) => ({ f, i: -327.99, c: 'CAIXARENTING ARV.' }))
    .concat(['2026-08-30', '2026-09-30', '2026-10-30', '2026-11-30'].map((f) => ({ f, i: -608.54, c: 'TGSS.COTIZACION 0' })))
    .concat([{ f: '2026-10-05', i: -40, c: 'HUB DESPACHOS' }])
  it('el renting de cada mes es un fijo; la Seguridad Social no (no lleva factura); lo de un mes, tampoco', () => {
    const f = fijosPrevistos({ movimientos: [], historial }, [], '2026-12-04')
    expect(f.map((x) => x.clave)).toEqual(['CAIXARENTING ARV'])
    expect(f[0]).toMatchObject({ importe: 327.99, dia: 1, tieneFactura: false, aviso: false })
  })
  it('desde el día 5 sin factura del mes, aviso; con la factura (por el importe aunque el nombre sea otro), no', () => {
    expect(fijosPrevistos({ movimientos: [], historial }, [], '2026-12-05')[0].aviso).toBe(true)
    const recientes = [{ n: 'CAIXABANK EQUIPMENT FINANCE SA', m: '2026-12', t: 327.99 }]
    expect(fijosPrevistos({ movimientos: [], historial, recientes }, [], '2026-12-05')[0]).toMatchObject({ tieneFactura: true, aviso: false })
  })
})

describe('5 · Estar contabilizado no basta: hace falta su documento (Julio, 24/12)', () => {
  const m = (id: string, fecha: string, importe: number, concepto: string, banco = 'b1') => ({ id, banco, fecha, importe, concepto })
  const casado = (mov: string, asiento: string, cuentas: string[], mas = {}) =>
    ({ mov, tipo: 'asiento', asiento, recibida: false, emitida: false, liquidacion: false, otro_mov: false, impuesto: false, cuentas, ...mas })
  const pago = (a: string, f: string, i: number, t = '', c = '40000001'): LineaLibro => ({ a, c, f, i, q: 'banco', t })
  const fra = (f: string, i: number, n: string, q: 'papel' | 'apuntado' = 'papel', c = '40000001'): LineaLibro => ({ c, f, i, q, n })
  const uno = (libro: LineaLibro[], a: string, c = '40000001') => documentosDelLibro(libro).get(`${a}|${c}`) ?? null

  it('contra un proveedor: con su factura, la tiene; con ella en los libros sin el papel, aparte; sin factura, falta', () => {
    const movimientos = [m('a', '2026-11-05', -121, 'RECIBO UNO'), m('b', '2026-11-06', -242, 'RECIBO DOS'), m('c', '2026-11-07', -60, 'RECIBO TRES')]
    const casados = [casado('a', 'e1', ['40000001']), casado('b', 'e2', ['40000002']), casado('c', 'e3', ['40000003'])]
    const libro = [fra('2026-11-01', -121, 'A-1'), pago('e1', '2026-11-05', 121), fra('2026-11-01', -242, 'B-1', 'apuntado', '40000002'), pago('e2', '2026-11-06', 242, '', '40000002'), pago('e3', '2026-11-07', 60, '', '40000003')]
    const f = clasificar({ movimientos, casados, libro }, HOY)
    expect(f.map((x) => x.estado)).toEqual(['justificado', 'sin_papel', 'sin_factura'])
    expect(f[2].porque).toBe('Contabilizado contra el proveedor, pero falta la factura.')
    // Lo apuntado sin el papel no cuenta como falta, pero se dice; y todo suma los movimientos.
    const r = resumir(f, [], HOY)
    expect(r.pendientes).toBe(1)
    expect(Object.values(r.porEstado).reduce((s, n) => s + n, 0)).toBe(3)
  })
  it('una cuota de cada mes: si falta la factura de un mes, la de otro mes no la tapa', () => {
    const libro = [fra('2026-09-01', -50, 'S-9'), pago('e9', '2026-09-05', 50), fra('2026-10-01', -50, 'S-10'), pago('e10', '2026-10-05', 50), pago('e11', '2026-11-05', 50)]
    expect(uno(libro, 'e9')).toMatchObject({ numero: 'S-9' })
    expect(uno(libro, 'e10')).toMatchObject({ numero: 'S-10' })
    expect(uno(libro, 'e11')).toBeNull()
  })
  it('el número de la factura en el apunte manda, aunque pague solo una parte', () => {
    const libro = [fra('2026-10-02', -611.38, '2026/1/2516'), pago('x', '2026-11-06', 211.38, 'Pago 2026/1/2516')]
    expect(uno(libro, 'x')).toMatchObject({ q: 'papel', numero: '2026/1/2516' })
  })
  it('un recibo de dos facturas; una parte de la única que cabe; y si caben varias, no se adivina', () => {
    expect(uno([fra('2026-10-02', -471.28, 'H-1'), fra('2026-10-09', -402.93, 'H-2'), pago('x', '2026-11-06', 874.21)], 'x')).toMatchObject({ q: 'papel' })
    expect(uno([fra('2026-10-02', -500, 'H-1'), pago('x', '2026-11-06', 100)], 'x')).toMatchObject({ numero: 'H-1' })
    expect(uno([fra('2026-10-02', -500, 'H-1'), fra('2026-10-09', -300, 'H-2'), pago('x', '2026-11-06', 100)], 'x')).toBeNull()
  })
  it('cobrar dos veces la misma factura: el segundo cobro se ve', () => {
    const c = '43000001'
    const libro = [fra('2026-10-07', 60, '2026/1/2524', 'papel', c), pago('x', '2026-10-20', -60, '2026/1/2524', c), pago('y', '2026-11-10', -60, '2026/1/2524', c)]
    expect(uno(libro, 'x', c)).not.toBeNull()
    expect(uno(libro, 'y', c)).toBeNull()
  })
  it('un cargo y su devolución no necesitan documento, y no gastan la factura del cobro bueno', () => {
    const libro = [fra('2026-10-29', -734.6, 'FV-1'), pago('x', '2026-11-09', 734.6), pago('y', '2026-11-09', -734.6), pago('z', '2026-11-20', 734.6)]
    expect(['x', 'y', 'z'].map((k) => uno(libro, k)?.q)).toEqual(['devuelto', 'devuelto', 'papel'])
  })
  it('una factura y su rectificativa se anulan: no cubren otro pago', () => {
    expect(uno([fra('2026-10-02', -500, 'H-1'), fra('2026-10-03', 500, 'H-1R'), pago('x', '2026-11-06', 100)], 'x')).toBeNull()
  })
  it('el resumen de ventas de los libros no explica un ingreso de un cliente, salvo que sea el mismo importe', () => {
    const c = '43000098'
    expect(uno([fra('2026-10-02', 5000, '', 'apuntado', c), pago('x', '2026-10-04', -2134.57, '', c)], 'x', c)).toBeNull()
    expect(uno([fra('2026-10-02', 719.5, '', 'apuntado', c), pago('x', '2026-10-03', -719.5, '', c)], 'x', c)).toMatchObject({ q: 'apuntado' })
  })
  it('las nóminas de varios trabajadores salen de un solo asiento; la del mes que no está, falta', () => {
    const c = '46500000'
    const libro = [fra('2026-10-31', -3000, '', 'apuntado', c), pago('x', '2026-11-04', 1550.4, '', c), pago('y', '2026-11-04', 1449.6, '', c), pago('z', '2026-12-03', 1550.4, '', c)]
    expect(['x', 'y', 'z'].map((k) => uno(libro, k, c)?.q ?? null)).toEqual(['apuntado', 'apuntado', null])
  })
  it('un traspaso apuntado contra un cliente o los socios, con su otra mitad en el otro banco, no necesita documento', () => {
    const movimientos = [m('a', '2026-11-05', -4100, 'TRASPASO', 'b1'), m('b', '2026-11-05', 4100, 'Abono transferencia', 'b2'), m('c', '2026-11-12', -60, 'RECIBO X', 'b1'), m('d', '2026-11-12', 60, 'CLIENTE Y', 'b2')]
    const casados = [casado('a', 'e1', ['55100000']), casado('b', 'e2', ['43000000']), casado('c', 'e3', ['40000001']), casado('d', 'e4', ['43000001'])]
    expect(clasificar({ movimientos, casados, libro: [] }, HOY).map((f) => f.estado)).toEqual(['no_lleva', 'no_lleva', 'sin_factura', 'sin_factura'])
  })
  it('enlazado con su factura por el cobro o el pago: tiene su documento; una regla de la empresa vale también para lo contabilizado', () => {
    const movimientos = [m('a', '2026-11-05', 84.7, 'TRANSFER CLIENTE'), m('b', '2026-11-05', -600, 'RECIBO CUOTA PRESTAMO NORTE')]
    const casados = [casado('a', 'e1', ['43000001'], { enlazada: true }), casado('b', 'e2', ['52000001'])]
    expect(clasificar({ movimientos, casados }, HOY).map((f) => f.estado)).toEqual(['justificado', 'sin_factura'])
    const reglas = [{ id: 'r', contiene: 'PRESTAMO NORTE', motivo: 'Préstamo o crédito', activa: true }]
    expect(clasificar({ movimientos, casados, reglas }, HOY)[1]).toMatchObject({ estado: 'no_lleva', porque: 'Regla de la empresa: «PRESTAMO NORTE».' })
  })
  it('un impuesto con su modelo presentado lo tiene; un modelo justifica un solo pago', () => {
    const movimientos = [m('a', '2026-10-20', -578.01, 'IMPUESTOS'), m('b', '2026-10-21', -578.01, 'IMPUESTOS')]
    const casados = [casado('a', 'e1', ['47510000']), casado('b', 'e2', ['47510000'])]
    expect(clasificar({ movimientos, casados, impuestos: [{ modelo: '111', periodo: '3T 2026', importe: 578.01 }] }, HOY).map((f) => f.estado)).toEqual(['justificado', 'sin_factura'])
  })
})

describe('Lo revisado uno a uno (Julio, 24/12: que la pantalla diga lo mismo que la revisión)', () => {
  const EL = '2026-12-24T00:20:00+00:00'
  const LUEGO = '2026-12-28T09:00:00+00:00'
  const mov = (id: string, importe: number, concepto = 'RECIBO DE PRUEBA', fecha = '2026-03-10') => ({ id, banco: 'b1', fecha, importe, concepto })
  const casado = (id: string, cuentas: string[], x: Partial<Casado> = {}): Casado =>
    ({ mov: id, tipo: 'asiento', asiento: `a-${id}`, recibida: false, emitida: false, liquidacion: false, otro_mov: false, impuesto: false, cuentas, ...x })
  const rev = (id: string, estado: Revision['estado'], documento: string, x: Partial<Revision> = {}): Revision => ({ mov: id, estado, documento, asiento: `a-${id}`, el: EL, ...x })
  const uno = (d: DatosJustificantes) => clasificar(d, '2026-12-30')[0]

  it('manda sobre la regla: con documento, apuntado, no lo necesita y falta', () => {
    const f = clasificar({
      movimientos: [mov('1', 353.96), mov('2', -100), mov('3', -2.19), mov('4', -60)],
      casados: [casado('1', ['43000000']), casado('2', ['40000001']), casado('3', ['40000002']), casado('4', ['40000003'], { enlazada: true })],
      revisiones: [
        rev('1', 'con_documento', 'Cierre de caja del 09/03: tarjeta 353,96 €'), rev('2', 'apuntado', 'Factura A-1 (ERP10 2/7)'),
        rev('3', 'no_lleva', 'Comisión del banco: basta el extracto', { motivo: 'Comisión o bonificación del banco' }),
        rev('4', 'falta', 'Falta la factura', { pide_factura: true, lista: 38 }),
      ],
      proveedores: [{ nombre: 'Prueba', base: 100, iva: 21 }],
    }, '2026-12-30')
    expect(f.map((x) => [x.estado, x.porque])).toEqual([
      ['justificado', 'Cierre de caja del 09/03: tarjeta 353,96 €.'], ['sin_papel', 'Factura A-1 (ERP10 2/7).'],
      ['no_lleva', 'Comisión del banco: basta el extracto.'], ['sin_factura', 'Falta la factura. Nº 38 de la lista del cliente.'],
    ])
    expect(f[2].motivo).toBe('Comisión o bonificación del banco')
    expect(f[3]).toMatchObject({ tipoIva: 21, iva: 10.41 })
    expect(resumir(f, [], '2026-12-30')).toMatchObject({ pendientes: 1, importe: 60 })
  })
  it('si falta otro documento, ni se pide la factura ni pone IVA en riesgo', () => {
    expect(uno({ movimientos: [mov('1', -60)], casados: [casado('1', ['17000000'])], revisiones: [rev('1', 'falta', 'Falta el contrato')], proveedores: [{ nombre: 'Prueba', base: 100, iva: 21 }] }))
      .toMatchObject({ estado: 'sin_factura', otroPapel: true, iva: null })
  })
  it('lo dicho a mano manda sobre la revisión, y al deshacerlo vuelve ella', () => {
    const d: DatosJustificantes = { movimientos: [mov('1', -60)], casados: [casado('1', ['40000001'])], revisiones: [rev('1', 'falta', 'Falta la factura')] }
    expect(uno({ ...d, decisiones: [{ mov: '1', motivo: 'Nómina', quien: 'Ana', el: LUEGO }] })).toMatchObject({ estado: 'no_lleva', motivo: 'Nómina' })
    expect(uno(d).estado).toBe('sin_factura')
  })
  it('casado después con otro asiento, vuelve a decidir la regla', () => {
    const d = { movimientos: [mov('1', -60)], revisiones: [rev('1', 'con_documento', 'Cierre de caja')] }
    expect(uno({ ...d, casados: [casado('1', ['40000001'], { asiento: 'otro' })] })).toMatchObject({ estado: 'sin_factura', porque: 'Contabilizado contra el proveedor, pero falta la factura.' })
  })
  it('llega la factura que faltaba: por su número, por su importe y tercero, o enlazada; la que ya estaba al revisar no cuenta', () => {
    const d: DatosJustificantes = { movimientos: [mov('1', -60, 'RECIBO FRUTAS LOPEZ')], casados: [casado('1', ['40000001'])], revisiones: [rev('1', 'falta', 'Falta la factura 2713990365', { pide_factura: true })] }
    const fac = (x: Partial<FacturaCandidata>): FacturaCandidata => ({ id: 'f', fecha: '2026-03-08', total: 60, retencion: 0, nombre: 'Frutas López', numero: 'X-1', contabilizada: true, llego: LUEGO, pdf: true, ...x })
    expect(uno({ ...d, recibidas: [fac({ numero: '2713990365', total: 25, nombre: 'Otro nombre' })] })).toMatchObject({ estado: 'justificado', factura: { numero: '2713990365' } })
    expect(uno({ ...d, recibidas: [fac({ numero: '3990365', total: 25, nombre: 'Otro nombre' })] }).estado).toBe('sin_factura')
    expect(uno({ ...d, recibidas: [fac({ pagada: true })] }).estado).toBe('justificado')
    expect(uno({ ...d, recibidas: [fac({ contabilizada: false })] }).estado).toBe('documento')
    expect(uno({ ...d, recibidas: [fac({ llego: '2026-12-20T00:00:00+00:00' })] }).estado).toBe('sin_factura')
    expect(uno({ ...d, recibidas: [fac({ pdf: false })] }).estado).toBe('sin_factura')
    expect(uno({ ...d, casados: [casado('1', ['40000001'], { enlazada: true, enlazada_el: LUEGO })] }).estado).toBe('justificado')
    expect(uno({ ...d, casados: [casado('1', ['40000001'], { enlazada: true, enlazada_el: '2026-12-01T00:00:00+00:00' })] }).estado).toBe('sin_factura')
  })
  it('un pago repetido no se arregla con la factura que ya se pagó', () => {
    expect(uno({ movimientos: [mov('1', -60, 'RECIBO FRUTAS LOPEZ')], casados: [casado('1', ['40000001'])], revisiones: [rev('1', 'falta', 'Pago repetido: la factura 1099 ya se cobró')],
      recibidas: [{ id: 'f', fecha: '2026-03-08', total: 60, retencion: 0, nombre: 'Frutas López', numero: '1099', contabilizada: true, llego: LUEGO, pdf: true }] }).estado).toBe('sin_factura')
  })
  it('apuntado sin su PDF: cuando llegan todas las facturas que nombra, está; con una de dos, no', () => {
    const d: DatosJustificantes = { movimientos: [mov('1', -90)], casados: [casado('1', ['40000001'])], revisiones: [rev('1', 'apuntado', 'Factura FV26-0001 (ERP10 2026 2/7) + FV26-0002 (ERP10 2026 2/8)')] }
    const fac = (n: string): FacturaCandidata => ({ id: n, fecha: '2026-03-08', total: 45, retencion: 0, nombre: 'Otro', numero: n, contabilizada: false, llego: LUEGO, pdf: true })
    expect(uno({ ...d, recibidas: [fac('FV26-0001')] }).estado).toBe('sin_papel')
    expect(uno({ ...d, recibidas: [fac('FV26-0001'), fac('FV26-0002')] }).estado).toBe('justificado')
  })
  it('el plazo del IVA es el que aún corre, no el de un trimestre ya presentado', () => {
    const f = clasificar({ movimientos: [mov('1', -60), mov('2', -70, 'OTRO', '2026-11-10')] }, '2026-12-30')
    expect(resumir(f, [], '2026-12-30').plazo).toEqual({ trimestre: '4T 2026', hasta: '2027-02-01' })
    expect(resumir(f.slice(0, 1), [], '2026-12-30').plazo.trimestre).toBe('4T 2026')
  })
  it('llega después el contrato del préstamo o el modelo presentado', () => {
    const d: DatosJustificantes = { movimientos: [mov('1', -578.01)], revisiones: [rev('1', 'falta', 'Falta')] }
    expect(uno({ ...d, casados: [casado('1', ['17000000'])], contratos: ['17000000'], contratos_llego: { 17000000: LUEGO } })).toMatchObject({ estado: 'justificado', porque: 'Con el contrato de su préstamo.' })
    expect(uno({ ...d, casados: [casado('1', ['17000000'])], contratos: ['17000000'], contratos_llego: { 17000000: '2026-01-01T00:00:00Z' } }).estado).toBe('sin_factura')
    expect(uno({ ...d, casados: [casado('1', ['47510000'])], impuestos: [{ modelo: '111', periodo: '1T 2026', importe: 578.01, llego: LUEGO }] })).toMatchObject({ estado: 'justificado', porque: 'Con su modelo 111 presentado (1T 2026).' })
  })
})
