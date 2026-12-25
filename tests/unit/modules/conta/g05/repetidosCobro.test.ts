// EP1 · Los clientes parados porque un cargo suelto de GoCardless repite su cuota, antes de numerar y avisar. La forma es la de enero de 2027
// (los cuatro sueltos que hay entre las dos empresas); clientes inventados (T11).
import { describe, expect, it } from 'vitest'
import { repetidosDelCobro } from '../../../../../src/modules/conta/gestoria/g05/repetidosCobro'
import { filasDelCobro, sePuedeMarcar } from '../../../../../src/modules/conta/gestoria/g05/filtroCobro'
import { enRevision, type FilaRecibo } from '../../../../../src/modules/conta/gestoria/g05/modeloCobro'
import type { CargoC, NotaC } from '../../../../../src/modules/conta/gestoria/g05/cuadreCobro'

const r = (id: string, cent: number, texto: string, x: Partial<FilaRecibo> = {}): FilaRecibo => ({
  id, cliente_id: id, cliente: `Cliente ${id}`, clave: `k-${id}`, lineas: [{ asignacionId: id, servicioId: null, texto, importeCent: cent, cuenta: '', trabajadores: null }], total_cent: cent, cobrar_cent: cent,
  anterior_cent: cent, cambios: [], pide_clic: null, parado: [], decision: 'aprobado', estado: 'preparado', cargo_el: null, confirmado_el: null, factura: null, factura_id: null, ...x })
const c = (id: string, clienteId: string, importeCent: number, concepto: string, x: Partial<CargoC> = {}): CargoC => ({
  id, fecha: '2027-01-04', importeCent, estado: 'pending_submission', suscripcion: null, payout: null, devueltoEl: null, motivo: null, cliente: null, clienteId, concepto, ...x })

const recibos = [r('doble', 5300, 'Autónomos'), r('certificado', 8480, 'Sociedades'), r('atrasada', 12100, 'Gestoría mensual'), r('normal', 5300, 'Autónomos')]
const cargos = [c('PM1', 'doble', 5300, 'SERVICIOS MENSUALES'), c('PM2', 'certificado', 4840, 'RENOVACION CERTIFICADO DIGITAL'),
  c('PM3', 'atrasada', 6050, 'GESTORIA NOVIEMBRE ACUERDO A COBRAR EN ENERO'), c('PM4', 'sin-nota', 7240, 'GESTORIA MENSUAL PRIMER MES')]

describe('EP1 · repetidosDelCobro', () => {
  it('con la forma de enero, para solo al que repite la cuota', () => {
    const x = repetidosDelCobro('2027-01', recibos, { cargos, notas: [] })
    expect(x.map((y) => y.clienteId)).toEqual(['doble'])
    const filas = filasDelCobro(recibos.map((y) => enRevision(y, 'e', '2027-01')), null, undefined, new Set(x.map((y) => y.clave)))
    expect(filas.filter((f) => !sePuedeMarcar(f)).map((f) => f.partyId)).toEqual(['doble'])
  })
  it('no cuentan el cargo de una nota de Sumied, el cancelado, el de otro mes ni el de quien ya está fuera', () => {
    const notas = [{ id: 'n', numero: 'NC-2027-00001', gcCobroId: 'PM1' } as NotaC]
    expect(repetidosDelCobro('2027-01', recibos, { cargos, notas })).toEqual([])
    expect(repetidosDelCobro('2027-01', recibos, { cargos: [c('PM1', 'doble', 5300, 'Cuota', { estado: 'cancelled' }), c('PM5', 'normal', 5300, 'Cuota', { fecha: '2027-02-04' })], notas: [] })).toEqual([])
    expect(repetidosDelCobro('2027-01', [r('doble', 5300, 'Autónomos', { decision: 'este_mes_no' })], { cargos, notas: [] })).toEqual([])
  })
})
