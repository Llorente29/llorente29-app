// NOM2d · Las cuentas de Laboral › Nóminas (datos inventados).
import { describe, expect, it } from 'vitest'
import {
  contraElAnterior, cuadraElBruto, grupos, porConcepto, situaciones, sumaFilas, cuentaDeDatos, deDondeLaRetencion, leerMesDe, leerNumero, loQueSeManda, sinDudas, sueldoAlMes, sumaMeses,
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

  it('la retención la calcula Sumied: no se pide ni se manda, salvo si se pone a mano', () => {
    const mando = { employee_id: 'e1', contrato_id: 'k1', sueldo: [{ id: 'c1', desde: '2026-12-01', importe: '1480' }] }
    expect(sinDudas(persona())).toBe(true)
    expect(sinDudas(persona({ conceptos: [concepto({ toca: false })] }))).toBe(false)
    expect(loQueSeManda(persona(), {})).toEqual(mando)
    expect(loQueSeManda(persona(), { retencion: 0 })).toEqual({ ...mando, retencion: '0' })
    expect(loQueSeManda(persona(), { retencion: 'calcular' })).toEqual({ ...mando, retencion: 'calcular' })
    expect(loQueSeManda(persona(), { importes: { 'c1|2026-12-01': 1500 }, retencion: 15 })).toMatchObject({ sueldo: [{ importe: '1500' }], retencion: '15' })
  })

  it('dice de dónde sale la retención', () => {
    const r = { cegid: '2.5', pedida: null, confirmada: null, minimo: null, maximo: null }
    expect(deDondeLaRetencion(r)).toBe('Al calcular la nómina. Cegid llevaba el 2,5 %.')
    expect(deDondeLaRetencion({ ...r, cegid: null, pedida: '14' })).toBe('Al calcular la nómina. Ha pedido el 14 %.')
    expect(deDondeLaRetencion({ ...r, confirmada: '12' })).toBe('Puesta a mano. Cegid llevaba el 2,5 %.')
    expect(deDondeLaRetencion({ ...r, confirmada: '12', ha_cambiado: true })).toContain('mírala')
  })

  it('con dos sueldos base a la vez, o sin sueldo base, hay que mirarlo', () => {
    expect(sinDudas(persona({ conceptos: [concepto(), concepto({ id: 'c2', codigo: 'SALARIO_BASE' })] }))).toBe(false)
    expect(sinDudas(persona({ falta_base: true }))).toBe(false)
    expect(sueldoAlMes(persona({ conceptos: [concepto({ hasta: '2026-12-15' }), concepto({ desde: '2026-12-16', importe: 1500 }), concepto({ id: 'p', codigo: 'paga', periodicidad: 'paga' })] }))).toBe(1500)
  })

  it('cuenta los datos: una actividad por cuenta y un sueldo por contrato', () => {
    const v: VistaConfirmar = { puede_modificar: true, personas: [persona(), persona({ employee_id: 'e2', contrato_id: 'k2', conceptos: [concepto({ toca: false })] })], actividades: [] }
    expect(cuentaDeDatos(v, 2026)).toMatchObject({ actividad: 1, sueldos: 1, pendientes: 2, total: 3 })
    expect(cuentaDeDatos({ ...v, actividades: [{ version: '2025', codigo: '5611', cuenta: '28000000000', desde: '2026-01-01' }] }, 2026).pendientes).toBe(1)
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

// ── ASP6b · Cómo va el mes y Resumen: las mismas filas, las mismas cifras ──
describe('ASP6b · situaciones, sumas y conceptos', () => {
  const fila = (n: number, extra: Partial<Fila> = {}): Fila => ({
    recibo_id: `r${n}`, employee_id: `e${n}`, contrato_id: `k${n}`, nombre: `Persona ${n}`, contrato: '1', cambios: [], calculado: true, provisional: false, motivos: [], avisos: [],
    dias: 30, devengado: 1500.1, ss_trabajador: 97.51, irpf: 180.02, otros: 0, liquido: 1222.57, ss_empresa: 480.33, pago_delegado: 0, coste: 1980.43, ...extra,
  })
  const sin = fila(3, { recibo_id: null, calculado: null, motivos: ['Falta su retención.'], devengado: null, ss_trabajador: null, irpf: null, otros: null, liquido: null, ss_empresa: null, pago_delegado: null, coste: null })
  const filas = [fila(1), fila(2, { cambios: ['Ha cambiado su salario.'] }), sin]
  const vista = { filas } as unknown as VistaMes
  const linea = (importe: number, clase = 'salarial', codigo = 'salario_base') => ({ codigo, nombre: codigo, clase, importe })
  const del = new Map<string, DelRecibo>([
    ['r1', { retencion: 12, lineas: [linea(1400), linea(100.1, 'no_salarial', 'transporte'), linea(50, 'deduccion', 'anticipo')], datos: { grupo: '8' } }],
    ['r2', { retencion: 12, lineas: [linea(1500.1)] }],
  ])

  it('cada nómina en una sola situación, y suman el total', () => {
    const s = situaciones([{ id: 'c1', nombre: 'Bar Ejemplo', vista }])
    expect(s.map((x) => [x.fila.nombre, x.situacion, x.falta])).toEqual([
      ['Persona 3', 'sin', 'Falta su retención.'],
      ['Persona 1', 'calculada', ''],
      ['Persona 2', 'calculada', 'Volver a calcular. Ha cambiado su salario.'],
    ])
  })
  it('las filas suman al céntimo y lo que no está calculado no suma', () => {
    expect(sumaFilas(filas)).toMatchObject({ devengado: 3000.2, liquido: 2445.14, ss_empresa: 960.66, coste: 3960.86 })
  })
  it('los conceptos suman el devengado, sin los descuentos', () => {
    const c = porConcepto(filas, del)
    expect(c.map((x) => [x.codigo, x.personas, x.total])).toEqual([['salario_base', 2, 2900.1], ['transporte', 1, 100.1]])
    expect(c.reduce((s, x) => s + Math.round(x.total * 100), 0)).toBe(300020)
  })
  it('agrupar reparte cada nómina en un grupo y solo en uno', () => {
    const g = grupos(filas.slice(0, 2), del, 'grupo')
    expect(g.map((x) => [x.nombre, x.filas.length])).toEqual([['8', 1], ['Sin dato', 1]])
    expect(grupos(filas.slice(0, 2), del, null)).toHaveLength(1)
  })
})
