// C5b · El cuadre del cobro (src/modules/conta/gestoria/g05/cuadreCobro.ts): de la nota al banco, con clientes, cargos,
// abonos y movimientos inventados. Las fechas son de enero de 2027 (el 1/01 es festivo en SEPA; el 2 y el 3, fin de semana).
import { describe, expect, it } from 'vitest'
import { cuadreCobro, esHabilSepa, habilesEntre, sumarHabiles, type CargoC, type DatosCuadre, type NotaC, type PayoutC } from '@/modules/conta/gestoria/g05/cuadreCobro'

const nota = (x: Partial<NotaC> & { id: string }): NotaC => ({ numero: `NC-2027-${x.id.padStart(5, '0')}`, cliente: `Cliente Inventado ${x.id}`, clienteId: `P${x.id}`, cobrarCent: 5300,
  estado: 'enviado', gcCobroId: `PM${x.id}`, cargoEl: '2027-01-04', enviadoAt: '2026-12-29T09:00:00Z', anuladaMotivo: null, factura: null, ...x })
const cargo = (x: Partial<CargoC> & { id: string }): CargoC => ({ fecha: '2027-01-04', importeCent: 5300, estado: 'paid_out', suscripcion: null, payout: 'PO1', devueltoEl: null, motivo: null,
  cliente: 'Cliente Inventado', clienteId: null, ...x })
const payout = (x: Partial<PayoutC> & { id: string }): PayoutC => ({ llegada: '2027-01-08', netoCent: 5220, comisionCent: 80, estado: 'paid', referencia: 'INVENTADA-1',
  cobros: [{ id: 'PM1', fecha: '2027-01-04', importeCent: 5300, estado: 'paid_out' }], partidas: null, casado: null, revisado: null,
  movimientos: [{ id: 'B1', fecha: '2027-01-08', importeCent: 5220, concepto: 'INVENTADA-1 · GOCARDLESS SAS' }], ...x })
const datos = (x: Partial<DatosCuadre>): DatosCuadre => ({ mes: '2027-01', hoy: '2027-01-20', banco: 'Banco Inventado', bancoHasta: '2027-01-19', cobroReal: true,
  notas: [], cargos: [], payouts: [], ingresosGc: [], ...x })
// La historia: un abono de diciembre, 9 días hábiles después del cargo (como los de Anny).
const historia = payout({ id: 'PO0', llegada: '2026-12-17', netoCent: 5220, referencia: 'INVENTADA-0', cobros: [{ id: 'PM0', fecha: '2026-12-04', importeCent: 5300, estado: 'paid_out' }],
  movimientos: [{ id: 'B0', fecha: '2026-12-17', importeCent: 5220, concepto: 'INVENTADA-0 · GOCARDLESS SAS' }] })

describe('C5b · días hábiles de SEPA', () => {
  it('sin fines de semana ni festivos de TARGET2', () => {
    expect(esHabilSepa('2027-01-01')).toBe(false)
    expect(esHabilSepa('2027-03-26')).toBe(false) // Viernes Santo
    expect(esHabilSepa('2027-03-29')).toBe(false) // Lunes de Pascua
    expect(esHabilSepa('2026-12-24')).toBe(true)
    expect(habilesEntre('2026-12-31', '2027-01-04')).toBe(1)
    expect(habilesEntre('2026-12-04', '2026-12-17')).toBe(9)
    expect(sumarHabiles('2026-12-24', 1)).toBe('2026-12-28')
  })
})

describe('C5b · cuadre del cobro', () => {
  it('una nota cobrada, abonada y en el banco cuadra, con su desglose', () => {
    const c = cuadreCobro(datos({ notas: [nota({ id: '1' })], cargos: [cargo({ id: 'PM1' })], payouts: [payout({ id: 'PO1' }), historia] }))
    expect(c.filas).toHaveLength(1)
    expect(c.filas[0]).toMatchObject({ paso: 'banco', estado: 'cuadra' })
    expect(c.filas[0].texto).toContain('el 08/01')
    expect(c.abonos).toHaveLength(1)
    expect(c.abonos[0]).toMatchObject({ estado: 'cuadra', cobradoCent: 5300, comisionCent: 80, descontadoCent: 0, banco: { movimiento: 'B1', como: 'solo' } })
    expect(c.problemas).toBe(0)
    expect(c.totales).toMatchObject({ notasCent: 5300, cargadoCent: 5300, cobradoCent: 5300, abonadoCent: 5300, enBancoCent: 5300 })
    expect(c.plazo).toMatchObject({ normal: 9, sepa: 2, medido: true })
    expect(c.plazo.meses[0]).toMatchObject({ mes: '2026-12', cobros: 1, media: 9, max: 9, alBanco: 0 })
  })

  it('la nota y el cargo con importes distintos no cuadran', () => {
    const c = cuadreCobro(datos({ notas: [nota({ id: '1', cobrarCent: 4500 })], cargos: [cargo({ id: 'PM1' })], payouts: [payout({ id: 'PO1' })] }))
    expect(c.filas[0].estado).toBe('no_cuadra')
    expect(c.filas[0].texto).toMatch(/^La nota es de 45,00 € y el cargo de GoCardless, de 53,00 €/)
  })

  it('un cargo de GoCardless sin nota, en un mes con notas, es riesgo de cobrar dos veces', () => {
    const c = cuadreCobro(datos({ hoy: '2027-01-05', notas: [nota({ id: '1', gcCobroId: null })], cargos: [cargo({ id: 'PMS', suscripcion: 'SB1', estado: 'submitted', payout: null })] }))
    const sin = c.filas.find((f) => f.cargoId === 'PMS')!
    expect(sin.estado).toBe('no_cuadra')
    expect(sin.texto).toMatch(/sin nota de Sumied \(de una suscripción sin pausar\): riesgo de cobrar dos veces/)
    // Y la nota sin cargo con el día del cargo ya pasado: parada.
    expect(c.filas.find((f) => f.numero === 'NC-2027-00001')).toMatchObject({ paso: 'nota', estado: 'parada' })
  })

  it('sin notas en el mes, un cargo de suscripción no es un descuadre (diciembre, antes de pasar a Sumied)', () => {
    const c = cuadreCobro(datos({ mes: '2026-12', hoy: '2026-12-17', cargos: [cargo({ id: 'PMS', fecha: '2026-12-04', suscripcion: 'SB1', estado: 'confirmed', payout: null })],
      payouts: [{ ...historia, id: 'PON', llegada: '2026-11-17', cobros: [{ id: 'PMN', fecha: '2026-11-04', importeCent: 5300, estado: 'paid_out' }], movimientos: [] }] }))
    expect(c.filas[0]).toMatchObject({ estado: 'en_curso', paso: 'cobrado' })
    expect(c.filas[0].texto).toMatch(/^Suscripción de GoCardless\. Cobrado; GoCardless lo abona hacia el/)
  })

  it('cobrado y sin abonar más de lo normal de la cuenta (+2 días hábiles): parada, con el plazo dicho', () => {
    const c = cuadreCobro(datos({ hoy: '2027-01-21', notas: [nota({ id: '1' })], cargos: [cargo({ id: 'PM1', estado: 'confirmed', payout: null })], payouts: [historia] }))
    expect(c.filas[0]).toMatchObject({ paso: 'cobrado', estado: 'parada' })
    expect(c.filas[0].texto).toBe('Cobrado y sin abonar: 13 días hábiles desde el cargo del 04/01 (lo normal en esta cuenta, 9 días hábiles; en SEPA, 2).')
  })

  it('un abono que no llega al banco, con el banco ya leído: no cuadra; sin leer: en curso', () => {
    const sin = payout({ id: 'PO1', movimientos: [] })
    const leido = cuadreCobro(datos({ notas: [nota({ id: '1' })], cargos: [cargo({ id: 'PM1' })], payouts: [sin] }))
    expect(leido.filas[0]).toMatchObject({ paso: 'abonado', estado: 'no_cuadra' })
    expect(leido.abonos[0].estado).toBe('no_cuadra')
    const sinLeer = cuadreCobro(datos({ bancoHasta: '2027-01-07', notas: [nota({ id: '1' })], cargos: [cargo({ id: 'PM1' })], payouts: [sin] }))
    expect(sinLeer.filas[0]).toMatchObject({ estado: 'en_curso' })
    expect(sinLeer.filas[0].texto).toContain('el banco está leído hasta el 07/01')
  })

  it('el banco que no nombra a GoCardless no casa solo: parada y por qué', () => {
    const p = payout({ id: 'PO1', movimientos: [{ id: 'B1', fecha: '2027-01-08', importeCent: 5220, concepto: 'TRANSFERENCIA' }] })
    const c = cuadreCobro(datos({ notas: [nota({ id: '1' })], cargos: [cargo({ id: 'PM1' })], payouts: [p] }))
    expect(c.filas[0].estado).toBe('parada')
    expect(c.abonos[0].estado).toBe('parada')
  })

  it('con partidas: el contracargo descontado se dice con su nota; sin partidas, la diferencia sin desglose no cuadra', () => {
    const notas = [nota({ id: '1' }), nota({ id: '2', gcCobroId: 'PM2', cliente: 'Cliente Inventado Dos' })]
    const cargos = [cargo({ id: 'PM1' }), cargo({ id: 'PM2', estado: 'charged_back', payout: null, devueltoEl: '2027-01-07', motivo: 'El cliente lo reclamó al banco' })]
    const conPartidas = payout({ id: 'PO1', netoCent: 4220, movimientos: [{ id: 'B1', fecha: '2027-01-08', importeCent: 4220, concepto: 'GOCARDLESS SAS' }],
      partidas: [{ tipo: 'payment_paid_out', pago: 'PM1', cent: 5300 }, { tipo: 'gocardless_fee', pago: 'PM1', cent: -80 }, { tipo: 'payment_charged_back', pago: 'PM2', cent: -1000 }] })
    const c = cuadreCobro(datos({ notas, cargos, payouts: [conPartidas] }))
    expect(c.abonos[0]).toMatchObject({ estado: 'cuadra', descontadoCent: 1000 })
    expect(c.abonos[0].descuentos).toEqual(['Contracargo de NC-2027-00002 · Cliente Inventado Dos: 10,00 €'])
    expect(c.filas.find((f) => f.numero === 'NC-2027-00002')).toMatchObject({ estado: 'devuelto' })
    const sinPartidas = cuadreCobro(datos({ notas, cargos, payouts: [{ ...conPartidas, partidas: null }] }))
    expect(sinPartidas.abonos[0].estado).toBe('no_cuadra')
    expect(sinPartidas.abonos[0].texto).toMatch(/descontó 10,00 € que no son comisiones/)
  })

  it('las partidas que no suman el neto no cuadran', () => {
    const p = payout({ id: 'PO1', partidas: [{ tipo: 'payment_paid_out', pago: 'PM1', cent: 5300 }, { tipo: 'gocardless_fee', pago: 'PM1', cent: -70 }] })
    const c = cuadreCobro(datos({ notas: [nota({ id: '1' })], cargos: [cargo({ id: 'PM1' })], payouts: [p] }))
    expect(c.abonos[0]).toMatchObject({ estado: 'no_cuadra', texto: 'Sus partidas suman 52,30 € y GoCardless abonó 52,20 €.' })
  })

  it('un ingreso de GoCardless en el banco que no es de ningún abono se dice', () => {
    const c = cuadreCobro(datos({ notas: [nota({ id: '1' })], cargos: [cargo({ id: 'PM1' })], payouts: [payout({ id: 'PO1' })],
      ingresosGc: [{ id: 'B1', fecha: '2027-01-08', importeCent: 5220, concepto: 'GOCARDLESS' }, { id: 'B9', fecha: '2027-01-12', importeCent: 999, concepto: 'GOCARDLESS SAS' }] }))
    expect(c.sueltos.map((m) => m.id)).toEqual(['B9'])
    expect(c.problemas).toBe(1)
  })

  it('el casado de Bancos manda aunque el criterio no lo vea', () => {
    const p = payout({ id: 'PO1', casado: 'BX', movimientos: [] })
    const c = cuadreCobro(datos({ notas: [nota({ id: '1' })], cargos: [cargo({ id: 'PM1' })], payouts: [p] }))
    expect(c.abonos[0].banco).toMatchObject({ movimiento: 'BX', como: 'bancos' })
    expect(c.filas[0].estado).toBe('cuadra')
  })

  it('una nota anulada sin cargo queda fuera; una sin cargo con días por delante, en curso', () => {
    const c = cuadreCobro(datos({ hoy: '2026-12-29', notas: [nota({ id: '1', gcCobroId: null, anuladaMotivo: 'Este mes no' }), nota({ id: '2', gcCobroId: null, cargoEl: '2027-01-11' })] }))
    expect(c.filas.map((f) => [f.numero, f.estado])).toEqual([['NC-2027-00002', 'en_curso'], ['NC-2027-00001', 'fuera']])
    expect(c.problemas).toBe(0)
  })

  it('sin historia, lo normal es lo de SEPA', () => {
    const c = cuadreCobro(datos({ notas: [], cargos: [] }))
    expect(c.plazo).toMatchObject({ normal: 2, medido: false, meses: [] })
  })
})
