// R24r · Los impagados y el recobro encima de la lista del mes (_shared/cobros/impagados.ts). Datos inventados (T11): los
// clientes son «CLIENTE A…», el IBAN es del banco 9999 y los ids no son de nadie.
import { describe, expect, it } from 'vitest'
import {
  claseImpagado, clasificar, loDeHoy, recibosEnRecobro, resumen, tramoDe, type CobroSinCuota, type CuotaDevuelta, type DatosRecobro,
} from '../../../../../supabase/functions/_shared/cobros/impagados'
import { AJUSTES_DE_SERIE, textoConfirmar } from '../../../../../supabase/functions/_shared/cobros/recobro'

const HOY = '2026-12-10'
const IBAN = 'ES00 9999 0000 0000 0000 0000'

let n = 0
const cuota = (x: Partial<CuotaDevuelta> = {}): CuotaDevuelta => ({
  gcId: `PM${++n}`, reciboId: 'R-A-11', partyId: 'A', cliente: 'CLIENTE A', mes: '2026-11', estadoGc: 'failed', fecha: '2026-11-04', devueltoEl: null,
  cent: 6050, motivo: 'Fondos insuficientes', pagadoPor: null, pagadoEl: null, correo: 'a@ejemplo.test', ...x,
})
const datos = (x: Partial<DatosRecobro> = {}): DatosRecobro => ({
  emisor: 'GESTORÍA DE EJEMPLO', ajustes: AJUSTES_DE_SERIE, reclamarSolo: false, tpv: false, iban: IBAN,
  avisosEnviados: new Map(), paradas: new Map(), estadoRecibo: new Map(), ...x,
})

describe('R24r · qué es impagado y qué no', () => {
  it('devuelta y fallida son impagado con recargo; rechazada por el cliente, impagado sin recargo; anulada y cobrada, no', () => {
    expect(claseImpagado('failed')).toBe('devuelto')
    expect(claseImpagado('charged_back')).toBe('devuelto')
    // A19c · anulada antes de cobrarse («cancelled»): no es impagado
    expect(claseImpagado('cancelled')).toBeNull()
    expect(claseImpagado('customer_approval_denied')).toBe('sin_cargo')
    expect(claseImpagado('paid_out')).toBeNull()
    expect(claseImpagado('pending_submission')).toBeNull()
  })

  it('una devuelta sin pago: impagado, debe lo devuelto y lleva 2,00 € de recargo', () => {
    const [c] = clasificar([cuota()], [], HOY)
    expect(c).toMatchObject({ situacion: 'impagado', debeCent: 6050, recargoCent: 200, clase: 'devuelto' })
  })

  it('sin cargo (rechazada por el cliente): impagado, pero sin recargo (el banco no cobró devolución)', () => {
    const [c] = clasificar([cuota({ estadoGc: 'customer_approval_denied' })], [], HOY)
    expect(c).toMatchObject({ situacion: 'impagado', debeCent: 6050, recargoCent: 0, porque: 'No se llegó a cargar.' })
  })

  it('A19c · anulada en GoCardless antes de cobrarse («cancelled»): no es deuda, no se reclama, sin recargo; «failed» sí', () => {
    const cs = clasificar([
      cuota({ gcId: 'ANU1', partyId: 'B', cliente: 'CLIENTE B', reciboId: 'R-B-12', estadoGc: 'cancelled', fecha: '2026-12-04', mes: '2026-12', cent: 5300, motivo: 'Cancelado antes de cobrarse' }),
      cuota({ gcId: 'ANU2', partyId: 'B', cliente: 'CLIENTE B', reciboId: 'R-B-12', estadoGc: 'cancelled', fecha: '2026-12-04', mes: '2026-12', cent: 1815, motivo: 'Cancelado antes de cobrarse' }),
      cuota({ gcId: 'FAL', estadoGc: 'failed', cent: 6050 }),
    ], [], HOY)
    const anu = cs.filter((c) => c.partyId === 'B')
    expect(anu.map((c) => [c.situacion, c.debeCent, c.recargoCent, c.clase])).toEqual([['anulada', 0, 0, null], ['anulada', 0, 0, null]])
    expect(anu[0].porque).toBe('Anulada en GoCardless antes de cobrarse: no es deuda y no se reclama.')
    expect(cs.find((c) => c.gcId === 'FAL')).toMatchObject({ situacion: 'impagado', debeCent: 6050, recargoCent: 200 })
    const r = resumen(cs)
    expect(r.impagados).toMatchObject({ cuotas: 1, clientes: 1, cent: 6050, recargoCent: 200 })
    expect(r.anuladas).toEqual({ cuotas: 2, clientes: 1, cent: 7115 })
    // Ni recibo en recobro ni aviso para el cliente de las anuladas
    expect(recibosEnRecobro(cs, datos()).map((x) => x.partyId)).toEqual(['A'])
    expect(loDeHoy(cs, HOY, datos({ reclamarSolo: true })).saldria.map((x) => x.partyId)).toEqual(['A'])
  })

  it('pagada por otra vía, por el banco (K14) o por GoCardless después (el mismo cargo): no se reclama', () => {
    const cs = clasificar([
      cuota({ pagadoPor: 'otra_via', pagadoEl: '2026-11-20' }),
      cuota({ pagadoPor: 'banco', pagadoEl: '2026-11-19' }),
      cuota({ estadoGc: 'paid_out' }),
    ], [], HOY)
    expect(cs.map((c) => [c.situacion, c.debeCent, c.recargoCent])).toEqual([['pagado', 0, 200], ['pagado', 0, 200], ['pagado', 0, 0]])
    expect(cs[0].porque).toBe('Pagado por otra vía (apuntado a mano) el 20/11: no se le reclama.')
    expect(cs[1].porque).toBe('Pagado por el banco el 19/11: no se le reclama.')
    expect(cs[2].porque).toBe('GoCardless lo ha cobrado después (el mismo cargo).')
  })

  it('la tarjeta asignada a su ficha cubre la cuota más antigua; no la da por pagada segura, la deja «cubierta, por revisar»', () => {
    const vieja = cuota({ gcId: 'V', fecha: '2026-11-04', cent: 6050 })
    const nueva = cuota({ gcId: 'N', fecha: '2026-12-04', mes: '2026-12', reciboId: 'R-A-12', cent: 6050 })
    const tarjeta: CobroSinCuota = { partyId: 'A', via: 'tarjeta', fecha: '2026-12-05', cent: 6050 }
    const cs = clasificar([nueva, vieja], [tarjeta], HOY)
    const v = cs.find((c) => c.gcId === 'V')!
    const nu = cs.find((c) => c.gcId === 'N')!
    expect(v).toMatchObject({ situacion: 'cubierto', debeCent: 0, cubiertoCent: 6050 })
    expect(v.porque).toContain('sin cuota asignada: no se le reclama; hay que revisar')
    expect(nu).toMatchObject({ situacion: 'impagado', debeCent: 6050 })
  })

  it('un cobro de antes de la devolución no la paga, y uno que no llega cubre una parte', () => {
    const c = cuota({ fecha: '2026-11-04', cent: 10000 })
    expect(clasificar([c], [{ partyId: 'A', via: 'transferencia', fecha: '2026-11-01', cent: 10000 }], HOY)[0]).toMatchObject({ situacion: 'impagado', debeCent: 10000 })
    const [p] = clasificar([c], [{ partyId: 'A', via: 'transferencia', fecha: '2026-11-10', cent: 4000 }], HOY)
    expect(p).toMatchObject({ situacion: 'impagado', debeCent: 6000, cubiertoCent: 4000 })
    expect(p.porque).toBe('Ha pagado 40,00 € por transferencia sin cuota asignada: debe el resto.')
  })

  it('el cobro de otro cliente no cubre nada', () => {
    expect(clasificar([cuota()], [{ partyId: 'B', via: 'tarjeta', fecha: '2026-11-10', cent: 6050 }], HOY)[0].situacion).toBe('impagado')
  })
})

describe('R24r · antigüedad y recargo', () => {
  it('los tramos: 0–30, 31–60, 61–90 y más de 90', () => {
    expect([0, 30, 31, 60, 61, 90, 91, 400].map(tramoDe)).toEqual(['0-30', '0-30', '31-60', '31-60', '61-90', '61-90', '>90', '>90'])
  })

  it('cuenta desde la devolución (A31) si la hay; si no, desde el cargo', () => {
    const [a] = clasificar([cuota({ fecha: '2026-11-04', devueltoEl: '2026-12-04' })], [], HOY)
    const [b] = clasificar([cuota({ fecha: '2026-11-04' })], [], HOY)
    expect([a.desde, a.dias, a.tramo]).toEqual(['2026-12-04', 6, '0-30'])
    expect([b.desde, b.dias, b.tramo]).toEqual(['2026-11-04', 36, '31-60'])
  })

  it('el resumen: clientes, euros y recargo de lo que se debe, por antigüedad, y lo descartado aparte', () => {
    const cs = clasificar([
      cuota({ partyId: 'A', cent: 6050 }),
      cuota({ partyId: 'A', cent: 2420, fecha: '2026-12-04', mes: '2026-12' }),
      cuota({ partyId: 'B', cliente: 'CLIENTE B', cent: 12100, estadoGc: 'cancelled', fecha: '2026-12-04', mes: '2026-12' }),
      cuota({ partyId: 'C', cliente: 'CLIENTE C', cent: 3630, pagadoPor: 'banco', pagadoEl: '2026-11-19' }),
    ], [], HOY)
    const r = resumen(cs)
    // A19c · la de B está anulada («cancelled»): no es deuda, sale aparte
    expect(r.impagados).toMatchObject({ cuotas: 2, clientes: 1, cent: 8470, recargoCent: 400 })
    expect(r.anuladas).toEqual({ cuotas: 1, clientes: 1, cent: 12100 })
    expect(r.impagados.porTramo['0-30']).toEqual({ cuotas: 1, clientes: 1, cent: 2420 })
    expect(r.impagados.porTramo['31-60']).toEqual({ cuotas: 1, clientes: 1, cent: 6050 })
    expect(r.pagados).toMatchObject({ cuotas: 1, clientes: 1, cent: 3630, porVia: { banco: { cuotas: 1, clientes: 1, cent: 3630 } } })
  })
})

describe('R24r · el calendario encima de los impagados', () => {
  it('«Reclamar solo» apagado (de serie): no sale nada; se calcula lo que saldría hoy', () => {
    const h = loDeHoy(clasificar([cuota()], [], HOY), HOY, datos())
    expect(h.listos).toEqual([])
    expect(h.saldria).toHaveLength(1)
    expect(h.bloqueo).toContain('«Reclamar solo» está apagado')
    expect(h.frase).toBe('Hoy saldría 1 aviso por 62,50 €, pero no sale ninguno: «Reclamar solo» está apagado. Van sin enlace de pago, con la cuenta para transferencia: falta el TPV.')
  })

  it('encendido: está listo, pero solo sale al confirmarlo', () => {
    const h = loDeHoy(clasificar([cuota()], [], HOY), HOY, datos({ reclamarSolo: true }))
    expect(h.listos).toHaveLength(1)
    expect(h.bloqueo).toBeNull()
    expect(h.frase).toContain('No sale ninguno hasta que lo confirméis.')
  })

  it('sin TPV: el aviso va sin enlace, con el IBAN, el recargo dentro y marcado «falta el TPV»', () => {
    const [a] = loDeHoy(clasificar([cuota()], [], HOY), HOY, datos()).saldria
    expect(a.faltaTpv).toBe(true)
    expect(a.totalCent).toBe(6250)
    expect(a.recibos[0].vistaPrevia).toContain(`transferencia a la cuenta ${IBAN}`)
    expect(a.recibos[0].vistaPrevia).toContain('El total es 62,50 €: incluye 2,00 € de gastos de devolución.')
    expect(a.recibos[0].vistaPrevia).not.toContain('[enlace]')
    expect(textoConfirmar(a.recibos)).toBe('¿Enviar el aviso a CLIENTE A? Se le pide pagar 62,50 € por transferencia (falta el TPV: va sin enlace).')
  })

  it('sin TPV ni cuenta de banco: no se prepara, y dice por qué', () => {
    const h = loDeHoy(clasificar([cuota()], [], HOY), HOY, datos({ iban: null }))
    expect(h.saldria).toEqual([])
    expect(h.sinPoder).toEqual([{ partyId: 'A', cliente: 'CLIENTE A', porque: 'Falta el TPV y la cuenta de banco de la empresa para la transferencia.' }])
  })

  it('sin correo en la ficha: no se prepara, y dice por qué', () => {
    expect(loDeHoy(clasificar([cuota({ correo: null })], [], HOY), HOY, datos()).sinPoder[0].porque).toBe('Falta el correo en su ficha.')
  })

  it('dos recibos del mismo cliente que tocan hoy: un solo aviso (nunca dos el mismo día), con los dos recargos', () => {
    const cs = clasificar([cuota({ cent: 6050 }), cuota({ reciboId: 'R-A-12', mes: '2026-12', fecha: '2026-12-04', cent: 2420 })], [], HOY)
    const h = loDeHoy(cs, HOY, datos())
    expect(h.saldria).toHaveLength(1)
    expect(h.saldria[0].recibos.map((r) => r.reciboId).sort()).toEqual(['R-A-11', 'R-A-12'])
    expect(h.saldria[0].totalCent).toBe(6050 + 200 + 2420 + 200)
  })

  it('días 0, 3 y 6: con el aviso 1 enviado hoy no toca; con 3 enviados, lo decide QBO; nunca un cuarto', () => {
    const cs = clasificar([cuota({ fecha: '2026-11-04' })], [], HOY)
    expect(loDeHoy(cs, HOY, datos({ avisosEnviados: new Map([['R-A-11', [HOY]]]) })).saldria).toEqual([])
    expect(loDeHoy(cs, '2026-12-13', datos({ avisosEnviados: new Map([['R-A-11', [HOY]]]) })).saldria[0].recibos[0].n).toBe(2)
    const tres = loDeHoy(cs, '2026-12-19', datos({ avisosEnviados: new Map([['R-A-11', ['2026-12-10', '2026-12-13', '2026-12-16']]]) }))
    expect(tres.saldria).toEqual([])
    expect(tres.decideQbo).toEqual(['R-A-11'])
  })

  it('se para con el pago, con «dice que ha pagado» y con la pausa; pagado e incobrable no se reclaman', () => {
    const cs = clasificar([cuota()], [], HOY)
    expect(loDeHoy(cs, HOY, datos({ paradas: new Map([['R-A-11', 'dice_que_ha_pagado']]) })).saldria).toEqual([])
    expect(loDeHoy(cs, HOY, datos({ paradas: new Map([['R-A-11', 'pausado']]) })).saldria).toEqual([])
    expect(loDeHoy(cs, HOY, datos({ estadoRecibo: new Map([['R-A-11', 'incobrable']]) })).saldria).toEqual([])
    expect(recibosEnRecobro(cs, datos({ estadoRecibo: new Map([['R-A-11', 'pagado']]) }))).toEqual([])
    expect(loDeHoy(clasificar([cuota({ pagadoPor: 'banco', pagadoEl: '2026-11-19' })], [], HOY), HOY, datos()).saldria).toEqual([])
  })

  it('a quien está cubierto por un cobro sin cuota no se le reclama; a quien paga una parte, por el resto', () => {
    const c = cuota({ cent: 10000 })
    expect(loDeHoy(clasificar([c], [{ partyId: 'A', via: 'tarjeta', fecha: '2026-11-20', cent: 10000 }], HOY), HOY, datos()).saldria).toEqual([])
    const [a] = loDeHoy(clasificar([c], [{ partyId: 'A', via: 'tarjeta', fecha: '2026-11-20', cent: 4000 }], HOY), HOY, datos()).saldria
    expect(a.totalCent).toBe(6000 + 200)
  })
})
