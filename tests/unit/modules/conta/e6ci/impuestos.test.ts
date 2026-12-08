// tests/unit/modules/conta/e6ci/impuestos.test.ts
//
// E6ci · «Impuestos» de «Análisis» (maqueta E6, estado 13). Los datos imitan los de Llorente29 Food a 08/12/2026
// (tax_return y conta_impuesto_303_desde_libro medidos en producción solo lectura): el 303 del 3.er trimestre salió a
// compensar 3.723,44 y el libro del 4.º da 2.992,97; el 202 de abril, 563,05; los de octubre y diciembre, no hacía falta.

import { describe, expect, it } from 'vitest'
import { finDeMes, hoyDelCalendario, importeLista, impuestosDelAnalisis, queHayQueLeer } from '@/modules/conta/lib/analisisImpuestos'
import { calendarioFoodint, ivaFoodint, presentadosFoodint, retencionesFoodint } from './datosImpuestos'

const ok = <T,>(datos: T) => ({ ok: true as const, datos })
const entrada = () => ({
  mes: '2026-11', calendario: calendarioFoodint(), presentados: presentadosFoodint(), iva: ok(ivaFoodint()),
  retenciones: { '2026|4T': ok(retencionesFoodint()) }, resultadoAntesDeImpuestos: -39158.17,
})
const cifra = (r: ReturnType<typeof impuestosDelAnalisis>, id: string) => r.cifras.find((c) => c.id === id)!

describe('E6ci · impuestos del análisis', () => {
  it('el calendario se lee con el día después del mes, o con hoy si aún no ha llegado', () => {
    expect(finDeMes('2026-02')).toBe('2026-02-28')
    expect(hoyDelCalendario('2026-10', '2026-12-08')).toBe('2026-11-01')
    expect(hoyDelCalendario('2026-12', '2026-12-08')).toBe('2026-12-08')
  })
  it('qué se lee aparte: el libro de IVA y el diario de retenciones del 4.º trimestre (no están presentados)', () => {
    expect(queHayQueLeer(calendarioFoodint(), '2026-11')).toEqual({ iva: { ejercicio: 2026, periodo: '4T' }, retenciones: [{ ejercicio: 2026, periodo: '4T' }] })
  })
  it('IVA estimado: el libro (2.992,97) menos lo que quedó a compensar del 3.er trimestre (3.723,44)', () => {
    const r = impuestosDelAnalisis(entrada())
    const iva = cifra(r, 'iva')
    expect(iva.titulo).toBe('IVA del trimestre (estimado)')
    expect(iva.valor).toBe(-730.47)
    expect(iva.nota).toBe('303 · hasta el 01/02 · a compensar')
    expect(iva.detalle).toContain('3.723,44 a compensar del 3.er trimestre de 2026')
  })
  it('retenciones: lo retenido en el diario del 111 (nóminas y profesionales) y del 115', () => {
    const r = impuestosDelAnalisis(entrada())
    expect(cifra(r, 'retenciones')).toMatchObject({ titulo: 'Retenciones (estimado)', valor: 1647.03, nota: '111 y 115 · hasta el 20/01' })
  })
  it('sociedades: con pérdidas, cero y se dice; con beneficio, el 25 %', () => {
    expect(cifra(impuestosDelAnalisis(entrada()), 'sociedades')).toMatchObject({ valor: 0, nota: 'va en pérdidas: −39.158,17 de enero a noviembre' })
    expect(cifra(impuestosDelAnalisis({ ...entrada(), resultadoAntesDeImpuestos: 50042 }), 'sociedades')).toMatchObject({ valor: 12510.5 })
  })
  it('pagos a cuenta: los 202 del año presentados hasta el mes', () => {
    expect(cifra(impuestosDelAnalisis(entrada()), 'pagos')).toMatchObject({ valor: 563.05, nota: '202 de abril' })
    expect(cifra(impuestosDelAnalisis({ ...entrada(), mes: '2026-03' }), 'pagos')).toMatchObject({ valor: 0, nota: 'ningún 202 presentado en 2026' })
  })
  it('la lista: lo presentado el 20/10 con su PDF, y lo que toca, con lo estimado', () => {
    const r = impuestosDelAnalisis(entrada())
    expect(r.filas.map((f) => [f.modelo, f.periodo, f.estado, importeLista(f), f.cuando, !!f.justificante])).toEqual([
      ['303', '3.er trimestre', 'presentado', '−3.723,44', '20/10/2026', true],
      ['111', '3.er trimestre', 'presentado', '578,01', '13/10/2026', true],
      ['115', '3.er trimestre', 'presentado', '1.069,02', '13/10/2026', true],
      ['202', '3.er pago', 'no_hace_falta', '', 'vence 21/12', false],
      ['111', '4.º trimestre', 'por_presentar', '578,01 (est.)', 'vence 20/01', false],
      ['115', '4.º trimestre', 'por_presentar', '1.069,02 (est.)', 'vence 20/01', false],
      ['303', '4.º trimestre', 'por_presentar', '−730,47 (est.)', 'vence 01/02', false],
      ['390', '2026', 'por_presentar', '', 'vence 01/02', false],
    ])
  })
  it('si el libro de IVA no se puede leer, el IVA sale «—» y se dice por qué', () => {
    const r = impuestosDelAnalisis({ ...entrada(), iva: { ok: false, error: 'Solo un administrador…' } })
    expect(cifra(r, 'iva').valor).toBeNull()
    expect(r.avisos[0]).toContain('Solo un administrador')
  })
  it('un mes de un trimestre ya presentado: lo presentado, sin estimar', () => {
    const cal = calendarioFoodint()
    const f = cal.filas.find((x) => x.modelo === '303')!
    f.declaracion = { ...f.declaracion!, estado: 'offset', resultado: 'to_offset', importe: 500, presentada: '2027-01-30T10:00:00Z' }
    const r = impuestosDelAnalisis({ ...entrada(), calendario: cal })
    expect(cifra(r, 'iva')).toMatchObject({ titulo: 'IVA del trimestre', valor: -500, nota: '303 · presentado el 30/01' })
  })
})
