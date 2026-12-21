// PREV3 · «Lo previsto del mes» frente a GoCardless: los trabajadores que el cobro junta en una línea arrastran sus suscripciones (una
// por trabajador en GoCardless), los cargos sueltos del mes suman en lo previsto, el mes en que abre y la vara del mes anterior.
// Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { cuotasDelMes, mesDelProximoCobro, resumirCuotas, resumirMesGc, type Pantalla, type SuscripcionGc } from '@/modules/conta/gestoria/cuotas/cuotasDelMes'

const E = 'e0000000-0000-4000-8000-000000000001'
const L = 'l0000000-0000-4000-8000-000000000001'
const MES = '2027-01'
const trabajador = (n: string, nombre: string, gc: string | null) => ({
  id: `linea:${n}`, empresa_id: E, cliente_id: 'p1', tipo: 'cuota', servicio_id: L, nivel_id: null, paquete_id: null, detalle: null, empleado_nombre: nombre,
  importe_propio: null, periodo: 'mes', desde: '2026-01-01', hasta: null, alta_el: null, baja_el: null, origen: 'gocardless', suscripcion_gc_id: gc,
})
const pantalla = (asignaciones: Record<string, unknown>[]): Pantalla => ({
  clientes: [{ empresa_id: E, cliente_id: 'p1', cliente: 'Empresa Inventada SL', nif: 'B00000001', ficha_en_el_crm: 'C-1', cliente_en_gocardless: 'CU1' }],
  asignaciones, niveles: [], paquetes: [], lineasDePaquete: [], ajustes: [],
  servicios: [{ id: L, company_id: E, clave: 'lab', nombre: 'Laboral inventada', forma: 'por_empleado', activo: true }],
  precios: [{ id: 'pr', empresa_id: E, servicio_id: L, nivel_id: null, paquete_id: null, cliente_id: null, forma: 'por_trabajador', periodo: 'mes', importe: 20, desde: '2026-01-01', hasta: null, tramos: [] }],
  fiscal: { empresas: [{ company_id: E, precios_con_iva: false, iva_pct: 21, retiene_por_cliente: true }], retienen: [], servicios_sin_retencion: [] },
})
const gc = (id: string, importe: number, fecha = '2027-01-04', estado = 'active'): SuscripcionGc => ({ gcId: id, gcClienteId: 'CU1', nombre: `Laboral ${id}`, importe, fecha, estado })

describe('trabajadores juntos en una línea', () => {
  const p = pantalla([trabajador('1', 'Uno Inventado', 'SB1'), trabajador('2', 'Dos Inventado', 'SB2'), trabajador('3', 'Tres Inventado', 'SB3')])

  it('la línea suma lo que GoCardless cobra por todos sus trabajadores y cuadra; nada sale «solo en GoCardless»', () => {
    const f = cuotasDelMes(p, [gc('SB1', 24.2), gc('SB2', 24.2), gc('SB3', 24.2)], [], E, MES)
    expect(f).toHaveLength(1)
    expect(f[0]!.sumiedCent).toBe(7260)
    expect(f[0]!.gcCent).toBe(7260)
    expect(f[0]!.estado).toBe('cuadra')
  })

  it('si GoCardless cobra menos trabajadores, no cuadra y dice cuántos cobra cada uno', () => {
    const f = cuotasDelMes(p, [gc('SB1', 24.2), gc('SB2', 24.2), gc('SB3', 24.2, null as unknown as string, 'cancelled')], [], E, MES)
    expect(f).toHaveLength(1)
    expect(f[0]!.estado).toBe('no_cuadra')
    expect(f[0]!.difCent).toBe(-2420)
    expect(f[0]!.igualar.puede).toBe(false)
    expect(f[0]!.igualar.porque).toMatch(/2 suscripciones de trabajadores/)
  })
})

describe('cargos sueltos del mes', () => {
  const p = pantalla([trabajador('1', 'Uno Inventado', 'SB1')])
  const sueltos = [
    { gcId: 'PM1', gcClienteId: 'CU1', fecha: '2027-01-04', importe: 60.5, descripcion: 'Cuota atrasada inventada', estado: 'pending_submission' },
    { gcId: 'PM2', gcClienteId: 'CU1', fecha: '2027-01-04', importe: 10, descripcion: 'Cancelado', estado: 'cancelled' },
    { gcId: 'PM3', gcClienteId: 'CU9', fecha: '2027-02-04', importe: 10, descripcion: 'Otro mes', estado: 'pending_submission' },
  ]
  const f = cuotasDelMes(p, [gc('SB1', 24.2)], [], E, MES, sueltos)

  it('suman en lo previsto de GoCardless pero no cuentan como diferencia', () => {
    const s = f.filter((x) => x.estado === 'suelto')
    expect(s.map((x) => x.gcId)).toEqual(['PM1'])
    expect(s[0]!.cliente).toBe('Empresa Inventada SL')
    const r = resumirCuotas(f)
    expect(r.gcCent).toBe(2420 + 6050)
    expect(r.sueltos).toBe(1)
    expect(r.sueltosCent).toBe(6050)
    expect(r.distintas).toBe(0)
    expect(r.difCent).toBe(0)
  })
})

describe('mesDelProximoCobro', () => {
  it('abre en el mes con más cobros pendientes, no en el de hoy', () => {
    const s = [gc('A', 1, '2026-12-24'), gc('B', 1, '2027-01-04'), gc('C', 1, '2027-01-05'), gc('D', 1, '2027-03-01'), gc('E', 1, '2027-01-04', 'cancelled')]
    expect(mesDelProximoCobro(s, '2026-12-21')).toBe('2027-01')
    expect(mesDelProximoCobro([], '2026-12-21')).toBeNull()
  })
})

describe('resumirMesGc', () => {
  it('cuenta lo que GoCardless intentó cobrar, sin los cancelados', () => {
    const r = resumirMesGc([
      { importe: 24.2, estado: 'paid_out', deSuscripcion: true }, { importe: 24.2, estado: 'failed', deSuscripcion: true },
      { importe: 60.5, estado: 'confirmed', deSuscripcion: false }, { importe: 53, estado: 'cancelled', deSuscripcion: true },
    ])
    expect(r).toEqual({ cargos: 3, cent: 10890, deCuotas: 2, deCuotasCent: 4840 })
  })
})

describe('cuántos cobros', () => {
  it('una línea de tres trabajadores son tres cobros de GoCardless, como en su panel', () => {
    const p = pantalla([trabajador('1', 'Uno Inventado', 'SB1'), trabajador('2', 'Dos Inventado', 'SB2'), trabajador('3', 'Tres Inventado', 'SB3')])
    const f = cuotasDelMes(p, [gc('SB1', 24.2), gc('SB2', 24.2), gc('SB3', 24.2)], [], E, MES,
      [{ gcId: 'PM1', gcClienteId: 'CU1', fecha: '2027-01-04', importe: 10, descripcion: 'Suelto inventado', estado: 'pending_submission' }])
    expect(resumirCuotas(f).cobros).toBe(4)
  })
})

describe('una mensual cuyo próximo cobro es de este mes', () => {
  it('también cobra el mes siguiente, el mismo día y con su importe', () => {
    const p = pantalla([trabajador('1', 'Uno Inventado', 'SB1'), trabajador('2', 'Dos Inventado', 'SB2')])
    const tarde: SuscripcionGc = { ...gc('SB2', 24.2, '2026-12-24'), intervalo: 'monthly', cada: 1, importeBase: 24.2 }
    const f = cuotasDelMes(p, [gc('SB1', 24.2), tarde], [], E, MES)
    expect(f).toHaveLength(1)
    expect(f[0]!.estado).toBe('cuadra')
    expect(f[0]!.gcCent).toBe(4840)
  })
  it('una anual no', () => {
    const p = pantalla([trabajador('1', 'Uno Inventado', 'SB1')])
    const anual: SuscripcionGc = { ...gc('SB1', 24.2, '2026-12-24'), intervalo: 'yearly', cada: 1, importeBase: 24.2 }
    expect(cuotasDelMes(p, [anual], [], E, MES)[0]!.estado).toBe('solo_sumied')
  })
})

describe('el primer trabajador del grupo ya está de baja', () => {
  it('la fila la lleva el primero que sigue de alta, con todo el grupo', () => {
    const baja = { ...trabajador('0', 'Cero Inventado', 'SB0'), hasta: '2026-11-30' }
    const p = pantalla([baja, trabajador('1', 'Uno Inventado', 'SB1'), trabajador('2', 'Dos Inventado', 'SB2')])
    const f = cuotasDelMes(p, [gc('SB1', 24.2), gc('SB2', 24.2)], [], E, MES)
    expect(f).toHaveLength(1)
    expect(f[0]!.clave).toBe('linea:1')
    expect(f[0]!.sumiedCent).toBe(4840)
    expect(f[0]!.estado).toBe('cuadra')
  })
})
