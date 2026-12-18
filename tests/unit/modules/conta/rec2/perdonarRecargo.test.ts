// REC2 · Perdonar el recargo por devolución: lo perdonado no suma en recobro, enlace, carta ni cuadre. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { clasificar, type CuotaDevuelta } from '../../../../../supabase/functions/_shared/cobros/impagados'
import { cuotasDeLaBase, desgloseDelCliente, SIN_EXTRAS } from '../../../../../supabase/functions/_shared/cobros/desgloseCarta'
import { aplicar, casarExtracto } from '../../../../../supabase/functions/_shared/cobro/porBanco'
import { aDatos } from '../../../../../supabase/functions/_shared/cobro/porBancoBd'

const cuota = (x: Partial<CuotaDevuelta> = {}): CuotaDevuelta => ({
  gcId: 'PM1', reciboId: 'R-A-11', partyId: 'A', cliente: 'CLIENTE A', mes: '2026-11', estadoGc: 'failed', fecha: '2026-11-04', devueltoEl: null,
  cent: 6050, motivo: 'Fondos insuficientes', pagadoPor: null, pagadoEl: null, correo: 'a@ejemplo.test', ...x,
})
const fila = (x: Record<string, unknown> = {}) => ({
  gc_id: 'PM1', recibo_id: 'R-A-11', party_id: 'A', cliente: 'CLIENTE A', mes: '2026-11', estado_gc: 'failed', fecha: '2026-11-04', devuelto_el: null,
  cent: 6050, motivo: 'Fondos insuficientes', pagado_por: null, pagado_el: null, correo: 'a@ejemplo.test', ...x,
})

import { readFileSync } from 'node:fs'
describe('REC2 · la migración', () => {
  it('ningún comentario «-- …» se come lo que va detrás en la misma línea (el cruce perdía v_ids y v_cias)', () => {
    const sql = readFileSync('supabase/migrations/20261218T0830_s9tuo4_rec2_perdonar_recargo.sql', 'utf8')
    const malas = sql.split('\n').filter((l) => /--[^\n]*(v_ids\s*:=|v_cias\s*:=)/.test(l))
    expect(malas).toEqual([])
    expect(sql).toMatch(/v_ids := v_ids \|\| d\.gc_id; v_cias := v_cias \|\| d\.company_id;/)
  })
})

describe('REC2 · el motor de impagados', () => {
  it('una cuota con el recargo perdonado no lo lleva; la de al lado, sí', () => {
    const cs = clasificar([cuota({ recargoPerdonado: true }), cuota({ gcId: 'PM2', fecha: '2026-12-04', mes: '2026-12' })], [], '2026-12-10')
    expect(cs.map((c) => [c.gcId, c.recargoCent, c.debeCent])).toEqual([['PM1', 0, 6050], ['PM2', 200, 6050]])
  })
  it('perdonar no cambia lo que se debe de la cuota, solo el recargo, sea cual sea el de la empresa', () => {
    const c = clasificar([cuota({ recargoPerdonado: true })], [], '2026-12-10', 350)[0]
    expect([c.recargoCent, c.debeCent, c.situacion]).toEqual([0, 6050, 'impagado'])
  })
})

describe('REC2 · la lectura de la base (conta_impagados)', () => {
  it('recargo_perdonado y su quién, cuándo y motivo llegan a la cuota; sin ellos, nada', () => {
    const { cuotas } = cuotasDeLaBase([
      fila({ recargo_perdonado: true, recargo_perdonado_alcance: 'cliente', recargo_perdonado_por: 'Ana Ejemplo', recargo_perdonado_motivo: 'Error del banco', recargo_perdonado_el: '2026-12-18T08:00:00Z' }),
      fila({ gc_id: 'PM2', recargo_perdonado: false }),
    ], [])
    expect(cuotas[0].recargoPerdonado).toBe(true)
    expect(cuotas[0].perdonado).toEqual({ alcance: 'cliente', por: 'Ana Ejemplo', motivo: 'Error del banco', el: '2026-12-18T08:00:00Z' })
    expect(cuotas[1].recargoPerdonado).toBe(false)
    expect(cuotas[1].perdonado).toBeNull()
  })
})

describe('REC2 · la carta y el aviso (desglose) y el enlace', () => {
  const imp = (perdonado: boolean) => ({
    hoy: '2026-12-10', cuotas: [fila({ recargo_perdonado: perdonado }), fila({ gc_id: 'PM2', fecha: '2026-12-04', mes: '2026-12' })], cobros_sin_cuota: [],
    ajustes: { recargo_cent: 200 },
  })
  it('con una cuota perdonada, el total de la carta lleva un solo recargo', () => {
    const base = cuotasDeLaBase(imp(true).cuotas, [])
    const cs = clasificar(base.cuotas, [], '2026-12-10', 200)
    const d = desgloseDelCliente(cs, 'A', SIN_EXTRAS)
    expect([d.recargoCent, d.devueltosConRecargo, d.pendienteCent, d.totalCent]).toEqual([200, 1, 12100, 12300])
  })
  it('sin perdón, dos recargos', () => {
    const cs = clasificar(cuotasDeLaBase(imp(false).cuotas, []).cuotas, [], '2026-12-10', 200)
    const d = desgloseDelCliente(cs, 'A', SIN_EXTRAS)
    expect([d.recargoCent, d.devueltosConRecargo, d.totalCent]).toEqual([400, 2, 12500])
  })
  it('con las dos perdonadas no hay línea de recargo y el total es lo devuelto', () => {
    const cs = clasificar(cuotasDeLaBase([fila({ recargo_perdonado: true }), fila({ gc_id: 'PM2', recargo_perdonado: true })], []).cuotas, [], '2026-12-10', 200)
    const d = desgloseDelCliente(cs, 'A', SIN_EXTRAS)
    expect([d.recargoCent, d.devueltosConRecargo, d.totalCent]).toEqual([0, 0, 12100])
  })
})

describe('REC2 · el cuadre del banco', () => {
  const r = (gcId: string, fecha: string, sinRecargo = false) => ({ gcId, partyId: 'A', fecha, importeCent: 6050, ...(sinRecargo ? { sinRecargo: true } : {}) })
  it('pagar un recibo perdonado: lo que sobra de las cuotas no es recargo, es cobro del mes', () => {
    expect(aplicar(6250, '2026-12-10', [r('PM1', '2026-11-04')])).toMatchObject({ recargoCent: 200, cobroCent: 0 })
    expect(aplicar(6250, '2026-12-10', [r('PM1', '2026-11-04', true)])).toMatchObject({ recargoCent: 0, cobroCent: 200 })
  })
  it('con dos recibos y solo uno perdonado, solo uno lleva recargo', () => {
    const a = aplicar(12300, '2026-12-10', [r('PM1', '2026-11-04', true), r('PM2', '2026-12-04')])
    expect([a.recibos.length, a.recargoCent, a.cobroCent]).toEqual([2, 200, 0])
  })
  it('la lectura de la base trae sin_recargo y el motor lo respeta de punta a punta', () => {
    const datos = aDatos({
      entradas: [{ id: 'M1', fecha: '2026-12-10', importe: 60.5, concepto: 'TRANSFERENCIA B12345674' }],
      clientes: [{ party_id: 'A', nombre: 'CLIENTE EJEMPLO UNO', nif: 'B12345674', nombres_gc: ['CLIENTE EJEMPLO UNO'] }],
      recibos: [{ gc_id: 'PM1', party_id: 'A', fecha: '2026-11-04', importe: 60.5, sin_recargo: true }],
    })
    expect(datos.recibos[0].sinRecargo).toBe(true)
    const c = casarExtracto(datos.entradas, datos.clientes, datos.recibos, datos.decisiones, datos.facturas, datos.pagan)
    expect(c[0].recibos.map((x) => x.gcId)).toEqual(['PM1'])
    expect(c[0].recargoCent).toBe(0)
    expect(c[0].cobroCent).toBe(0)
  })
})
