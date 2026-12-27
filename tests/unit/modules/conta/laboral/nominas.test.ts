// NOM2d · Las cuentas de Laboral › Nóminas (datos inventados).
import { describe, expect, it } from 'vitest'
import {
  contraElAnterior, cuadraElBruto, cuentaDeDatos, leerMesDe, leerNumero, loQueSeManda, retencionPropuesta, sinDudas, sueldoAlMes, sumaMeses,
  type Concepto, type DelRecibo, type Fila, type PorConfirmar, type VistaConfirmar, type VistaMes,
} from '@/modules/conta/laboral/nominas/nominas'

const concepto = (extra: Partial<Concepto> = {}): Concepto => ({ id: 'c1', codigo: 'salario_base', nombre: 'Salario base', importe: 1480, periodicidad: 'mes', origen: 'cegid', copiado: true, toca: true, desde: '2026-12-01', hasta: '2026-12-31', ...extra })
const persona = (extra: Partial<PorConfirmar> = {}): PorConfirmar => ({
  employee_id: 'e1', contrato_id: 'k1', nombre: 'Paula Inventada', contrato: '1', desde: '2026-12-01', hasta: '2026-12-31',
  condicion: { puesto: 'Camarera', jornada: 'completa', coef_parcial: null, cuenta_cotizacion: '28000000000' },
  retencion: { cegid: '12', pedida: '14', confirmada: null, minimo: null, maximo: null }, falta_base: false, conceptos: [concepto()], ...extra,
})

describe('NOM2d · cuentas de la pantalla', () => {
  it('el mes de la dirección queda dentro de lo que se calcula', () => {
    const hoy = new Date('2026-12-27T12:00:00')
    expect(leerMesDe('2026-11', hoy)).toEqual({ anio: 2026, mes: 11 })
    expect(leerMesDe('2027-01', hoy)).toEqual({ anio: 2027, mes: 1 })
    expect(leerMesDe('2027-02', hoy)).toEqual({ anio: 2026, mes: 12 })
    expect(leerMesDe('2023-11', hoy)).toEqual({ anio: 2026, mes: 12 })
    expect(sumaMeses({ anio: 2027, mes: 1 }, -1)).toEqual({ anio: 2026, mes: 12 })
  })

  it('las cuatro partes suman el bruto al céntimo', () => {
    const t = { devengado: 1480.3, liquido: 1200.1, ss_trabajador: 95.85, irpf: 184.35, otros: 0, ss_empresa: 0, pago_delegado: 0, coste: 0 }
    expect(cuadraElBruto(t)).toBe(true)
    expect(cuadraElBruto({ ...t, irpf: 184.34 })).toBe(false)
  })

  it('propone la mayor retención y solo manda la que falta', () => {
    expect(retencionPropuesta(persona().retencion)).toBe('14')
    expect(retencionPropuesta({ cegid: null, pedida: null, confirmada: null, minimo: null, maximo: null })).toBeNull()
    expect(sinDudas(persona())).toBe(true)
    expect(loQueSeManda(persona(), {})).toEqual({ employee_id: 'e1', contrato_id: 'k1', sueldo: [{ id: 'c1', desde: '2026-12-01', importe: '1480' }], retencion: '14' })
    const hecha = persona({ retencion: { cegid: '12', pedida: null, confirmada: '12', minimo: null, maximo: null } })
    expect(loQueSeManda(hecha, {})).not.toHaveProperty('retencion')
    expect(loQueSeManda(hecha, { importes: { 'c1|2026-12-01': 1500 }, retencion: 15 })).toMatchObject({ sueldo: [{ importe: '1500' }], retencion: '15' })
  })

  it('con dos sueldos base a la vez, o sin sueldo base, hay que mirarlo', () => {
    expect(sinDudas(persona({ conceptos: [concepto(), concepto({ id: 'c2', codigo: 'SALARIO_BASE' })] }))).toBe(false)
    expect(sinDudas(persona({ falta_base: true }))).toBe(false)
    expect(sueldoAlMes(persona({ conceptos: [concepto({ hasta: '2026-12-15' }), concepto({ desde: '2026-12-16', importe: 1500 }), concepto({ id: 'p', codigo: 'paga', periodicidad: 'paga' })] }))).toBe(1500)
  })

  it('cuenta los datos: una actividad por cuenta, y sueldo y retención por contrato', () => {
    const v: VistaConfirmar = { puede_modificar: true, personas: [persona(), persona({ employee_id: 'e2', contrato_id: 'k2', conceptos: [concepto({ toca: false })] })], actividades: [] }
    expect(cuentaDeDatos(v, 2026)).toMatchObject({ actividad: 1, sueldos: 1, retenciones: 2, pendientes: 4, total: 5 })
    expect(cuentaDeDatos({ ...v, actividades: [{ version: '2025', codigo: '5611', cuenta: '28000000000', desde: '2026-01-01' }] }, 2026).pendientes).toBe(3)
  })

  it('entiende los importes como se escriben', () => {
    expect(leerNumero('1.480,00')).toBe(1480)
    expect(leerNumero('1480')).toBe(1480)
    expect(leerNumero('14,5 %')).toBe(14.5)
    expect(leerNumero('1.4.8')).toBeNull()
    expect(leerNumero('')).toBeNull()
  })

  it('dice qué ha cambiado contra el mes anterior', () => {
    const fila: Fila = { recibo_id: 'r1', employee_id: 'e1', contrato_id: 'k1', nombre: 'Paula Inventada', contrato: '1', cambios: [], calculado: true, provisional: true, motivos: [], avisos: [], dias: 30, devengado: 1500, ss_trabajador: 97, irpf: 210, otros: 0, liquido: 1193, ss_empresa: 470, pago_delegado: 0, coste: 1970 }
    const anterior = { anio: 2026, mes: 11, personas: [{ employee_id: 'e1', devengado: 1500, ss_trabajador: 97, irpf: 180, otros: 0, liquido: 1223, retencion: 12, lineas: [] }] }
    const v = { filas: [fila], anterior } as unknown as VistaMes
    const del = new Map<string, DelRecibo>([['r1', { retencion: 14, lineas: [] }]])
    expect(contraElAnterior(v, del, 'e1')).toMatch(/Cobra 30,00.€ menos: la retención sube del 12 % al 14 %\./)
    expect(contraElAnterior({ ...v, anterior: null }, del, 'e1')).toContain('primer mes')
    expect(contraElAnterior({ ...v, filas: [{ ...fila, liquido: 1223 }] }, del, 'e1')).toBe('Cobra lo mismo.')
    expect(contraElAnterior({ ...v, filas: [{ ...fila, cambios: ['Ha cambiado su salario.'] }] }, del, 'e1')).toContain('Ha cambiado su salario.')
  })
})
