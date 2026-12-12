// tests/unit/modules/conta/e9b/recibosModelo.test.ts
//
// E9b · «Recibos y cobros», el modelo puro. Los recibos tienen la forma de los de producción del 10/12 (conta_recibo_control
// de la A19b: una cuota cobrada del mes con dos de noviembre arrastradas, una devuelta del mes con su arrastrada, la de un
// cliente que pagó por el banco…), con ids, nombres y NIF inventados (T11).

import { describe, expect, it } from 'vitest'
import {
  FILTROS_DE_SERIE, cifraMarcada, cifras, construirFilas, cuandoEs, filtrar, filtrosDeCifra, loQueHara, mesesDelSelector, motivoCorto, operacionesDe, textoLeido,
  type ImpagadosBd, type LineaBd, type ReciboBd, type RecibosBd,
} from '../../../../../src/modules/conta/facturacion/recibos/modelo'

const HOY = '2026-12-10'

const recibo = (n: number, x: Partial<ReciboBd> & { lineas: LineaBd[] }): ReciboBd => ({
  id: `r${n}`, numero: n, party_id: `p${n}`, nombre: `Cliente Inventado ${n}`, nif: 'B00000000', codigo: 4300000 + n, correo: `c${n}@ejemplo.test`, movil: null,
  pagador: `Pagador ${n}`, estado: 'cobrado', forma_pago: 'gocardless', previsto_cent: 0, mandado_cent: 0, cobrado_cent: 0, devuelto_cent: 0, arrastrado_cent: 0,
  recargo_cent: 0, sin_cargo: false, devuelto_el: null, cobrado_el: null, motivo: null, anulado_motivo: null, facturas: [], historial: [], ...x,
})
const cobrada = (id: string, cent: number, concepto = 'GESTORIA MENSUAL'): LineaBd =>
  ({ via: 'gocardless', id, clase: 'cobrado', cent, fecha: '2026-12-04', motivo: null, concepto, estado_gc: 'paid_out' })
const devuelta = (id: string, cent: number, causa = 'insufficient_funds', fecha = '2026-12-04'): LineaBd =>
  ({ via: 'gocardless', id, clase: 'devuelto', cent, fecha, motivo: 'Sin saldo en la cuenta', concepto: 'GESTORIA MENSUAL', estado_gc: 'failed', causa })
const arrastrada = (id: string, cent: number): LineaBd =>
  ({ via: 'gocardless', id, clase: 'devuelto', cent, fecha: '2026-11-04', motivo: 'Sin saldo en la cuenta', concepto: 'GESTORIA MENSUAL', estado_gc: null, causa: 'insufficient_funds', arrastrado: true, origen: '2026-11', recargo: 200 })

const RECIBOS: RecibosBd = {
  mes: '2026-12',
  recibos: [
    // 1 · Cobrado del mes y nada pendiente, con su factura.
    recibo(1, { cobrado_cent: 7260, cobrado_el: '2026-12-04', lineas: [cobrada('PMa', 7260)], facturas: [{ id: 'f1', numero: '2026/1/0001', fecha: '2026-12-09', estado: 'issued' }] }),
    // 2 · Cobrado el mes y dos cuotas de noviembre arrastradas, sin pagar.
    recibo(2, { estado: 'devuelto', cobrado_cent: 9680, cobrado_el: '2026-12-04', arrastrado_cent: 18150, recargo_cent: 400,
      lineas: [cobrada('PMb', 9680), arrastrada('PMb1', 14520), arrastrada('PMb2', 3630)] }),
    // 3 · Devuelto el mes (dos cuotas) y nada más.
    recibo(3, { estado: 'devuelto', devuelto_cent: 27830, devuelto_el: '2026-12-04', motivo: 'Sin saldo en la cuenta', lineas: [devuelta('PMc1', 3630), devuelta('PMc2', 24200)] }),
    // 4 · Devuelto, pero pagado por el banco (la base ha visto el dinero).
    recibo(4, { estado: 'devuelto', devuelto_cent: 7260, devuelto_el: '2026-12-04', lineas: [devuelta('PMd', 7260)] }),
    // 5 · En curso en GoCardless.
    recibo(5, { estado: 'mandado', mandado_cent: 4477, lineas: [{ ...cobrada('PMe', 4477), clase: 'mandado', estado_gc: 'submitted' }] }),
    // 6 · Lo reclamó a su banco: no se avisa solo.
    recibo(6, { estado: 'devuelto', devuelto_cent: 2420, devuelto_el: '2026-12-07', lineas: [{ ...devuelta('PMf', 2420, 'refund_requested'), estado_gc: 'charged_back' }] }),
    // 7 · Anulado: cero.
    recibo(7, { estado: 'anulado', anulado_motivo: 'Ya no tiene ninguna cuota este mes en GoCardless ni cobros del banco.', lineas: [] }),
    // 8 · El cliente dice que ha pagado.
    recibo(8, { estado: 'devuelto', devuelto_cent: 6050, devuelto_el: '2026-12-04', lineas: [devuelta('PMh', 6050)],
      historial: [{ de: 'devuelto', a: 'devuelto', texto: 'Parado: el cliente dice que ha pagado. Se espera a ver el dinero en el banco.', quien: 'Persona Inventada', cuando: '2026-12-07T10:00:00Z' }] }),
  ],
  sin_ficha: [{ gc_cliente_id: 'CU9', nombre: 'Pagador Sin Ficha', nif: null, numero: 9, cuotas: [{ id: 'PMi', estado_gc: 'failed', fecha: '2026-12-04', cent: 15730, motivo: 'Sin saldo en la cuenta', causa: 'insufficient_funds', devuelto_el: '2026-12-04', concepto: 'GESTORIA MENSUAL' }] }],
  gocardless_leido_at: '2026-12-10T02:00:00Z',
  bancos: [{ nombre: 'Banco Inventado', hasta: '2026-12-08' }],
}

const cuota = (gc: string, recibo: string, party: string, cent: number, extra: Record<string, unknown> = {}) =>
  ({ gc_id: gc, recibo_id: recibo, party_id: party, cliente: 'X', mes: '2026-12', estado_gc: 'failed', fecha: '2026-12-04', devuelto_el: '2026-12-04', cent, motivo: 'Sin saldo en la cuenta', pagado_por: null, pagado_el: null, correo: null, ...extra })

const IMPAGADOS: ImpagadosBd = {
  hoy: HOY, empresa: 'Gestoría Inventada',
  cuotas: [
    cuota('PMb1', 'rnov2', 'p2', 14520, { mes: '2026-11', fecha: '2026-11-04', devuelto_el: '2026-11-06' }),
    cuota('PMb2', 'rnov2', 'p2', 3630, { mes: '2026-11', fecha: '2026-11-04', devuelto_el: '2026-11-06' }),
    cuota('PMc1', 'r3', 'p3', 3630), cuota('PMc2', 'r3', 'p3', 24200),
    cuota('PMd', 'r4', 'p4', 7260, { pagado_por: 'banco', pagado_el: '2026-12-09' }),
    cuota('PMf', 'r6', 'p6', 2420, { estado_gc: 'charged_back', devuelto_el: '2026-12-07' }),
    cuota('PMh', 'r8', 'p8', 6050),
  ],
  cobros_sin_cuota: [],
  ajustes: { cada_dias: 3, avisos: 3, reclamar_solo: false },
  tpv: false, iban: 'ES0099990000000000000000',
  avisos: [{ recibo_id: 'r3', n: 1, el: '2026-12-04' }, { recibo_id: 'r3', n: 2, el: '2026-12-07' }],
  paradas: [{ recibo_id: 'r8', parada: 'dice_que_ha_pagado' }],
}

const filas = construirFilas(RECIBOS, IMPAGADOS)
const por = (n: number) => filas.find((f) => f.numero === `2026-12/${String(n).padStart(4, '0')}`)!

describe('E9b · las filas de «Recibos y cobros»', () => {
  it('numera cada recibo como AAAA-MM/nnnn y pone detrás a los pagadores sin ficha', () => {
    expect(filas.map((f) => f.numero)).toEqual(['2026-12/0001', '2026-12/0002', '2026-12/0003', '2026-12/0004', '2026-12/0005', '2026-12/0006', '2026-12/0007', '2026-12/0008', '2026-12/0009'])
    expect(por(9)).toMatchObject({ sinFicha: true, nombre: 'Pagador Sin Ficha', debeCent: 15730, recargoCent: 200, dondeVa: 'Sin ficha', quePasa: 'No se reclama hasta atar el pagador a su cliente' })
  })

  it('lo cobrado con su factura no debe nada', () => {
    expect(por(1)).toMatchObject({ debeCent: 0, estadoTexto: 'Cobrado 04/12', tono: 'ok', facturaTexto: '2026/1/0001', dondeVa: null })
  })

  it('lo arrastrado de noviembre se debe aunque el mes esté cobrado', () => {
    expect(por(2)).toMatchObject({ cobradoCent: 9680, debeCent: 18150, arrastradoCent: 18150, recargoCent: 400, estadoTexto: 'Debe noviembre', importeCent: 9680, totalCent: 27830 })
    expect(por(2).antiguedad).toEqual({ texto: 'Diciembre', extra: '+ 2 de noviembre' })
  })

  it('lo devuelto del mes sigue su calendario: con dos avisos enviados, el jueves toca el último', () => {
    const f = por(3)
    expect(f).toMatchObject({ debeCent: 27830, recargoCent: 400, estadoTexto: 'Devuelto 04/12', motivo: 'Sin saldo en la cuenta', fase: 'aviso', dondeVa: 'Aviso 2 de 3', facturaTexto: 'Al cobrarse' })
    expect(f.quePasa).toBe('Hoy tocaría el último aviso: «Reclamar solo» está apagado')
    expect(f.seguimiento.filter((p) => p.tipo === 'fut').map((p) => p.que)).toEqual(['Lo decide el despacho', 'Aviso 3, el último'])
  })

  it('E9b · paso 5 · el seguimiento, de lo más nuevo a lo más viejo: lo que viene arriba, después lo último que ha pasado', () => {
    const f = por(3)
    const fechas = f.seguimiento.map((p) => p.el ?? '')
    expect(fechas).toEqual([...fechas].sort().reverse())
    expect(f.seguimiento.slice(0, 2).every((p) => p.tipo === 'fut')).toBe(true)
    expect(f.seguimiento.at(-1)?.que).toBe('GoCardless lo intenta cobrar')
    // Y el del 09/12 (cobrado por el banco), arriba: no hay que desplazarse para verlo.
    expect(por(4).seguimiento[0].el).toBe('2026-12-09')
  })

  it('E9b · paso 5 · «Lo decide …» dice el nombre del despacho de la cuenta, nunca «QBO» escrito a mano', () => {
    const f = construirFilas(RECIBOS, IMPAGADOS, 'Gestoría Inventada Sur').find((y) => y.reciboId === 'r3')!
    expect(f.seguimiento[0]).toMatchObject({ que: 'Lo decide Gestoría Inventada Sur', tipo: 'fut' })
    expect(construirFilas(RECIBOS, IMPAGADOS, 'Gestoría Inventada Sur').find((y) => y.reciboId === 'r6')!.dondeVa).toBe('Lo decide Gestoría Inventada Sur')
    expect(construirFilas(RECIBOS, IMPAGADOS, '   ').find((y) => y.reciboId === 'r6')!.dondeVa).toBe('Lo decide el despacho')
    expect(JSON.stringify(construirFilas(RECIBOS, IMPAGADOS))).not.toContain('QBO')
  })

  it('el pago se reconoce solo: lo pagado por el banco no se debe', () => {
    expect(por(4)).toMatchObject({ debeCent: 0, recargoCent: 0, estadoTexto: 'Pagado 09/12', tono: 'ok', facturaTexto: 'Por facturar' })
  })

  it('E9b · paso 3 · rehecho al guardar (la línea del banco de K14): cobrado 74,60, importe 72,60, recargo pagado 2,00 y el cobro en el seguimiento', () => {
    // Como lo deja conta_recibos_control_igualar después del cruce: la cuota sigue «devuelto» y entra la línea del banco.
    const mov: LineaBd = { via: 'transferencia', id: 'mov:m4', clase: 'cobrado', cent: 7460, fecha: '2026-12-09', motivo: null, concepto: null, estado_gc: null }
    const bd: RecibosBd = {
      ...RECIBOS,
      recibos: RECIBOS.recibos.map((x) => (x.id === 'r4' ? { ...x, cobrado_cent: 7460, cobrado_el: '2026-12-09', lineas: [...x.lineas, mov] } : x)),
      cobros_banco: [{ movementId: 'm4', recargoCent: 200, cobroCent: 0 }],
    }
    const f = construirFilas(bd, IMPAGADOS).find((y) => y.reciboId === 'r4')!
    expect(f).toMatchObject({ estadoTexto: 'Pagado 09/12', cobradoCent: 7460, importeCent: 7260, totalCent: 7260, debeCent: 0, recargoCent: 0, recargoPagadoCent: 200 })
    expect(f.lineas.map((l) => [l.concepto, l.cent, l.estado])).toEqual([['GESTORIA MENSUAL', 7260, 'Pagado']])
    const cobro = f.seguimiento.filter((p) => p.el === '2026-12-09')
    expect(cobro.map((p) => [p.que, p.detalle])).toEqual([['Cobrado por transferencia', '74,60 € · paga lo devuelto y 2,00 € de gastos de devolución']])
    // Lo de arriba: cuenta en lo cobrado (con el recargo) y lo que se tenía que cobrar no cambia.
    const antes = cifras(filas)
    const despues = cifras(construirFilas(bd, IMPAGADOS))
    expect(despues.cobrado.cent - antes.cobrado.cent).toBe(7460)
    expect(despues.cobrado.recibos - antes.cobrado.recibos).toBe(1)
    expect(despues.seTenia.cent).toBe(antes.seTenia.cent)
  })

  it('E9b · paso 3 · lo que sobra de la entrada del banco es cobro del mes, y sale como tal', () => {
    const mov: LineaBd = { via: 'transferencia', id: 'mov:m5', clase: 'cobrado', cent: 12000, fecha: '2026-12-09', motivo: null, concepto: null, estado_gc: null }
    const bd: RecibosBd = {
      ...RECIBOS,
      recibos: RECIBOS.recibos.map((x) => (x.id === 'r4' ? { ...x, cobrado_cent: 12000, cobrado_el: '2026-12-09', lineas: [...x.lineas, mov] } : x)),
      cobros_banco: [{ movementId: 'm5', recargoCent: 200, cobroCent: 4540 }],
    }
    const f = construirFilas(bd, IMPAGADOS).find((y) => y.reciboId === 'r4')!
    expect(f).toMatchObject({ importeCent: 7260 + 4540, totalCent: 7260 + 4540, recargoPagadoCent: 200 })
    expect(f.lineas.at(-1)).toMatchObject({ cent: 4540, estado: 'Cobrado' })
  })

  it('lo que el cliente reclamó a su banco lo decide el despacho', () => {
    expect(por(6)).toMatchObject({ dondeVa: 'Lo decide el despacho', quePasa: 'Reclamó a su banco: no se avisa solo', motivo: 'El cliente lo reclamó a su banco' })
  })

  it('el anulado sale en la lista, sin cifras', () => {
    expect(por(7)).toMatchObject({ anulado: true, debeCent: 0, importeCent: 0, estadoTexto: 'Anulado', dondeVa: 'Anulada' })
  })

  it('«Dice que ha pagado»: Sumied busca el dinero 5 días y luego avisa a la gestoría', () => {
    expect(por(8)).toMatchObject({ fase: 'dice', dondeVa: 'Dice que ha pagado', quePasa: 'Desde el 07/12 · Sumied busca el dinero en el banco; si el 12/12 no está, aviso a la gestoría' })
  })
})

describe('E9b · las cinco cifras', () => {
  it('cuentan todo el mes, sin anulados, y «Te deben» es lo no pagado por ninguna vía', () => {
    const c = cifras(filas)
    expect(c.seTenia).toEqual({ cent: 7260 + 9680 + 27830 + 7260 + 4477 + 2420 + 6050 + 15730, recibos: 8, clientes: 8 })
    expect(c.cobrado).toEqual({ cent: 7260 + 9680, recibos: 2, conFactura: 1 })
    expect(c.enCurso).toEqual({ cent: 4477, recibos: 1 })
    expect(c.devuelto).toEqual({ cent: 18150 + 27830 + 2420 + 6050 + 15730, recibos: 5 })
  })
})

describe('E9b · los filtros', () => {
  it('de serie, todo menos lo que solo debe de meses anteriores… que también sale porque está cobrado', () => {
    expect(filtrar(filas, FILTROS_DE_SERIE).length).toBe(9)
  })
  it('«Solo devueltos» deja lo que se debe; sin «De meses anteriores», fuera lo que solo es arrastrado', () => {
    const solo = { ...FILTROS_DE_SERIE, previstos: false, cobrados: false, soloDevueltos: true, deMesesAnteriores: true }
    expect(filtrar(filas, solo).map((f) => f.numero.slice(-1))).toEqual(['2', '3', '6', '8', '9'])
    expect(filtrar(filas, { ...solo, deMesesAnteriores: false }).map((f) => f.numero.slice(-1))).toEqual(['3', '6', '8', '9'])
  })
  it('pulsar «Devuelto: te deben» pone «Solo devueltos» y la marca', () => {
    const f = filtrosDeCifra('devuelto', FILTROS_DE_SERIE)
    expect(f).toMatchObject({ soloDevueltos: true, deMesesAnteriores: true, previstos: false, cobrados: false })
    expect(cifraMarcada(f)).toBe('devuelto')
    expect(cifraMarcada(FILTROS_DE_SERIE)).toBe('seTenia')
  })
  it('busca por nombre o NIF sin tildes ni mayúsculas, y por cuenta', () => {
    expect(filtrar(filas, { ...FILTROS_DE_SERIE, nombre: 'cliente inventado 3' }).map((f) => f.numero)).toEqual(['2026-12/0003'])
    expect(filtrar(filas, { ...FILTROS_DE_SERIE, cuenta: '4300004' }).map((f) => f.numero)).toEqual(['2026-12/0004'])
  })
})

describe('E9b · textos', () => {
  it('la hora de la última lectura, en Madrid, y hasta dónde llega el banco', () => {
    expect(textoLeido('2026-12-10T02:00:00Z', [{ nombre: 'Banco Inventado', hasta: '2026-12-08' }], HOY)).toEqual({ texto: 'GoCardless leído hoy a las 03:00 · banco Banco Inventado hasta el 08/12', bien: true })
    expect(textoLeido('2026-12-09T02:00:00Z', [], HOY).texto).toBe('GoCardless leído ayer a las 03:00')
    expect(textoLeido(null, [], HOY)).toEqual({ texto: 'GoCardless aún no se ha leído', bien: false })
  })
  it('los motivos de GoCardless en palabras cortas', () => {
    expect(motivoCorto('refer_to_payer', 'El banco lo ha devuelto: el cliente tiene que hablar con su banco')).toBe('El banco lo ha devuelto')
    expect(motivoCorto('otra_causa', 'Algo nuevo (con detalle)')).toBe('Algo nuevo')
    expect(motivoCorto(null, null, 'sin_cargo')).toBe('No se llegó a cargar')
  })
  it('cuándo es, y los meses del selector desde noviembre de 2026', () => {
    expect(cuandoEs(HOY, '2026-12-10')).toBe('Hoy')
    expect(cuandoEs(HOY, '2026-12-11')).toBe('Mañana')
    expect(cuandoEs(HOY, '2026-12-13')).toBe('El domingo 13/12')
    expect(mesesDelSelector(HOY)).toEqual(['2027-01', '2026-12', '2026-11'])
  })
})

describe('E9b · A19c: la cuota anulada no es deuda', () => {
  const anulada = (id: string, cent: number): LineaBd =>
    ({ via: 'gocardless', id, clase: 'anulada', cent, fecha: '2026-12-04', motivo: null, concepto: 'GESTORIA MENSUAL', estado_gc: 'cancelled' })
  const BD: RecibosBd = {
    ...RECIBOS,
    recibos: [
      // 1 · Una cobrada y una anulada: el recibo es la cobrada; la anulada sale como «Anulada» y no suma.
      recibo(1, { cobrado_cent: 7260, cobrado_el: '2026-12-04', lineas: [cobrada('PMa', 7260), anulada('PMx', 1815)] }),
      // 2 · Solo anuladas (como lo deja el A19c): anulado, sin cifras, con su motivo.
      recibo(2, { estado: 'anulado', anulado_motivo: 'Sus cuotas de este mes están anuladas en GoCardless (canceladas antes de cobrarse): no es deuda.',
        lineas: [anulada('PMy1', 5300), anulada('PMy2', 1815)] }),
    ],
    sin_ficha: [{ gc_cliente_id: 'CU3', nombre: 'Pagador Sin Ficha', nif: null, numero: 3,
      cuotas: [{ id: 'PMz', estado_gc: 'cancelled', fecha: '2026-12-04', cent: 4000, motivo: null, causa: null, devuelto_el: null, concepto: 'GESTORIA MENSUAL' }] }],
  }
  const fs = construirFilas(BD, { ...IMPAGADOS, cuotas: [], avisos: [], paradas: [] })
  const n = (k: number) => fs.find((f) => f.numero === `2026-12/${String(k).padStart(4, '0')}`)!

  it('la línea anulada se ve como «Anulada» y no cuenta en el total ni en lo que debe', () => {
    expect(n(1).lineas.map((l) => [l.estado, l.cent])).toEqual([['Cobrado', 7260], ['Anulada', 1815]])
    expect([n(1).totalCent, n(1).debeCent, n(1).estadoTexto]).toEqual([7260, 0, 'Cobrado 04/12'])
    expect(n(1).seguimiento.some((p) => p.que === 'Anulada en GoCardless')).toBe(true)
  })
  it('el recibo con solo anuladas es «Anulado», sin cifras y con su motivo', () => {
    expect([n(2).estadoTexto, n(2).totalCent, n(2).debeCent, n(2).recargoCent, n(2).facturaTexto]).toEqual(['Anulado', 0, 0, 0, '—'])
    expect(n(2).anuladoMotivo).toMatch(/anuladas en GoCardless/)
    expect(n(2).lineas.map((l) => l.estado)).toEqual(['Anulada', 'Anulada'])
  })
  it('el pagador sin ficha con su cuota cancelada desde diciembre: anulado, no debe', () => {
    expect([n(3).estadoTexto, n(3).debeCent, n(3).recargoCent, n(3).anulado]).toEqual(['Anulado', 0, 0, true])
    expect(filtrar(fs, { ...FILTROS_DE_SERIE, soloDevueltos: true, deMesesAnteriores: true })).toEqual([])
    expect(cifras(fs).devuelto.cent).toBe(0)
  })
  it('sin el A19c aplicado (la línea llega «sin cargo»), se enseña como llega y no rompe', () => {
    const viejo = construirFilas({ ...BD, sin_ficha: [], recibos: [recibo(1, { estado: 'devuelto', devuelto_cent: 1815, devuelto_el: '2026-12-04', sin_cargo: true,
      lineas: [{ ...anulada('PMx', 1815), clase: 'sin_cargo' }] })] }, { ...IMPAGADOS, cuotas: [], avisos: [], paradas: [] })
    expect(viejo[0].lineas[0].estado).toBe('Sin cargo')
    expect(viejo[0].debeCent).toBe(1815)
  })
})

describe('E9b · paso 2 · las operaciones sin envío', () => {
  it('se ofrecen solo con lo que se debe y con ficha; nunca sobre un anulado, un sin ficha o lo ya pagado', () => {
    expect(operacionesDe(por(3))).toEqual({ dice: { puede: true, porque: null }, pausar: { puede: true, porque: null, op: 'pausar' }, incobrable: { puede: true, porque: null } })
    expect(operacionesDe(por(7)).dice).toEqual({ puede: false, porque: 'Está anulado: no es deuda' })
    expect(operacionesDe(por(9)).incobrable).toEqual({ puede: false, porque: 'Antes hay que atar el pagador a su cliente' })
    expect(operacionesDe(por(4)).pausar.puede).toBe(false)
    expect(operacionesDe(null).dice.porque).toBe('Elige un recibo de la lista')
  })

  it('con «dice que ha pagado» puesto: no se repite, y «Pausar» pasa a «Seguir con los avisos»', () => {
    const o = operacionesDe(por(8))
    expect(o.dice).toEqual({ puede: false, porque: 'Ya dice que ha pagado desde el 07/12' })
    expect(o.pausar).toMatchObject({ puede: true, op: 'seguir' })
    expect(por(8)).toMatchObject({ reciboRecobro: 'r8', parada: 'dice_que_ha_pagado', diceDesde: '2026-12-07', sinDineroA5Dias: false })
  })

  it('lo arrastrado se para en el recibo de su cuota más antigua (donde lo lee el motor), y el incobrable va a todos', () => {
    expect(por(2)).toMatchObject({ reciboRecobro: 'rnov2', recibosQueDebe: ['rnov2'], parada: null })
    expect(por(3)).toMatchObject({ reciboRecobro: 'r3', recibosQueDebe: ['r3'] })
  })

  it('a los 5 días de «dice que ha pagado» sin dinero, aviso a la gestoría (con el día de la parada)', () => {
    const imp: ImpagadosBd = { ...IMPAGADOS, hoy: '2026-12-12', paradas_detalle: [{ recibo_id: 'r8', parada: 'dice_que_ha_pagado', por: 'Persona Inventada', at: '2026-12-07T09:00:00Z' }] }
    const f = construirFilas(RECIBOS, imp).find((x) => x.reciboId === 'r8')!
    expect(f).toMatchObject({ sinDineroA5Dias: true, fase: 'dice', quePasa: 'Desde el 07/12 · a los 5 días el dinero no ha aparecido en el banco: revisarlo con el cliente' })
    const antes = construirFilas(RECIBOS, { ...imp, hoy: '2026-12-11' }).find((x) => x.reciboId === 'r8')!
    expect(antes.sinDineroA5Dias).toBe(false)
  })

  it('pausado: dice quién y cuándo, desde la parada', () => {
    const imp: ImpagadosBd = { ...IMPAGADOS, paradas: [...IMPAGADOS.paradas, { recibo_id: 'r3', parada: 'pausado' }],
      paradas_detalle: [{ recibo_id: 'r3', parada: 'pausado', por: 'Persona Inventada', at: '2026-12-09T09:00:00Z' }] }
    const f = construirFilas(RECIBOS, imp).find((x) => x.reciboId === 'r3')!
    expect(f).toMatchObject({ fase: 'pausa', dondeVa: 'Avisos en pausa', quePasa: 'Pausado por Persona Inventada el 09/12 · no sale ningún aviso hasta que se siga', parada: 'pausado' })
    expect(operacionesDe(f).pausar.op).toBe('seguir')
  })

  it('incobrable: el recibo pasa a «Incobrable», sigue debiendo y ya no ofrece operaciones', () => {
    const rec: RecibosBd = { ...RECIBOS, recibos: RECIBOS.recibos.map((r) => (r.id === 'r3' ? { ...r, estado: 'incobrable' } : r)) }
    const f = construirFilas(rec, IMPAGADOS).find((x) => x.reciboId === 'r3')!
    expect(f).toMatchObject({ estadoTexto: 'Incobrable', fase: 'incobrable', dondeVa: 'Incobrable', debeCent: 27830 })
    expect(operacionesDe(f).incobrable).toEqual({ puede: false, porque: 'Ya está dado por incobrable: no salen más avisos' })
    // Lo arrastrado: incobrable cuando lo es el recibo de noviembre (recibos_cerrados de conta_impagados).
    const f2 = construirFilas(RECIBOS, { ...IMPAGADOS, recibos_cerrados: [{ recibo_id: 'rnov2', estado: 'incobrable' }] }).find((x) => x.reciboId === 'r2')!
    expect(f2).toMatchObject({ estadoTexto: 'Incobrable', fase: 'incobrable', debeCent: 18150 })
  })

  it('el diálogo dice lo que hará, con el día del aviso a la gestoría', () => {
    expect(loQueHara('dice', por(3), HOY)[2]).toBe('Si el 15/12 el dinero no ha aparecido, te avisa aquí, arriba de «Recibos y cobros».')
    expect(loQueHara('incobrable', por(3), HOY)[1]).toBe('Lo que debe (278,30 €) sigue en «Devuelto: te deben»: no se ha pagado.')
  })
})
