import { describe, expect, it } from 'vitest'
import { aniosQueHay, hechasDelAnio, porPersona, sinCalcular, tablaConDetalle, tablaDeTrabajador } from '@/modules/conta/laboral/nominas/anio'
import { sumaFilas, type DelRecibo, type Fila, type VistaMes } from '@/modules/conta/laboral/nominas/nominas'

const fila = (n: string, persona: string, extra: Partial<Fila> = {}): Fila => ({
  recibo_id: n, employee_id: persona, contrato_id: `c${persona}`, nombre: persona, contrato: '1', cambios: [], calculado: true, provisional: true, motivos: [], avisos: [],
  dias: 30, devengado: 1500.1, ss_trabajador: 97.5, irpf: 180.2, otros: 0, liquido: 1222.4, ss_empresa: 480, pago_delegado: 0, coste: 1980.1, ...extra,
})
const mes = (filas: Fila[]) => ({ filas }) as VistaMes
const meses = Array.from({ length: 12 }, (_, i) => mes(i === 10 ? [fila('a', 'Ana'), fila('b', 'Bea')] : i === 11 ? [fila('c', 'Ana'), fila('d', 'Bea', { calculado: null, recibo_id: null })] : []))
const del = new Map<string, DelRecibo>(['a', 'b', 'c'].map((id) => [id, {
  retencion: 12, datos: { clave: '100' }, bases: { irpf: 1500.1, comunes: 1500.1, accidentes: 1500.1 },
  lineas: [{ codigo: 'salario_base', nombre: 'Salario base', clase: 'devengo', importe: 1400 }, { codigo: 'plus', nombre: 'Plus', clase: 'devengo', importe: 100.1 }],
}]))

describe('ASP6c · el año', () => {
  const hechas = hechasDelAnio(meses)
  it('las personas suman el total, y el total es el de los meses', () => {
    expect(sumaFilas(hechas).liquido).toBe(3667.2)
    expect(porPersona(hechas).map((p) => p.totales.liquido)).toEqual([2444.8, 1222.4])
  })
  it('los conceptos suman el devengado y las cuotas los descuentos, mes a mes', () => {
    const cuotas = ['a', 'c'].map((recibo_id) => ({ recibo_id, contingencia: 'comunes', importe: 97.5 }))
    const t = tablaDeTrabajador(hechas.filter((f) => f.employee_id === 'Ana'), [10, 11, 12], del, cuotas, true)
    const de = (c: string) => t.find((r) => r.clave === c)!
    expect(de('devengado').valores).toEqual([null, 1500.1, 1500.1])
    expect(de('c:salario_base').total! + de('c:plus').total!).toBeCloseTo(de('devengado').total!, 2)
    expect(de('q:comunes').total! + de('irpf').total!).toBeCloseTo(de('descuentos').total!, 2)
    expect(de('devengado').total! - de('descuentos').total!).toBeCloseTo(de('liquido').total!, 2)
  })
  it('las personas no se suman en el año', () => {
    const t = tablaConDetalle(hechas, [11, 12], del)
    expect(t.find((r) => r.clave === 'nomina')).toMatchObject({ valores: [2, 1], total: null })
    expect(t.find((r) => r.clave === 'fijo')!.valores).toEqual([2, 1])
  })
  it('dice lo que falta solo de los meses que han llegado', () => {
    expect(sinCalcular(meses, 2026, { anio: 2026, mes: 12 })).toEqual({ n: 1, meses: [12] })
    expect(sinCalcular(meses, 2026, { anio: 2026, mes: 11 })).toEqual({ n: 0, meses: [] })
    expect(aniosQueHay({ anio: 2026, mes: 12 })[0]).toBe(2027)
  })
})
