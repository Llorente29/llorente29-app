// tests/conta/erp10/cobrosAlDia.test.ts · ESP7 · Lo que se dice de «Los cobros salen a ERP10 cada día». Datos inventados.
import { describe, expect, it } from 'vitest'
import { aCobrosAlDia, comoVanLosCobros } from '@/modules/conta/erp10/cobrosAlDia'

const ahora = new Date('2026-12-22T18:00:00Z')
const fila = { encendida: true, cobros_al_dia: true, cobros_al_dia_desde: '2026-12-01', cobros_al_dia_visto_en: '2026-12-22T16:52:00Z', cobros_al_dia_resultado: { esperan: 3, importe_esperan: 114.5, fallos: [] } }

describe('cobros al día', () => {
  it('sin la salida encendida, no hay nada que decir', () => {
    expect(aCobrosAlDia(null)).toBeNull()
    expect(aCobrosAlDia({ ...fila, encendida: false })).toBeNull()
  })
  it('apagado no dice cómo va; encendido sin pasar, que pasa cada hora', () => {
    expect(comoVanLosCobros(aCobrosAlDia({ encendida: true, cobros_al_dia: false })!, ahora)).toBeNull()
    expect(comoVanLosCobros(aCobrosAlDia({ ...fila, cobros_al_dia_visto_en: null, cobros_al_dia_resultado: null })!, ahora)).toBe('Todavía no ha pasado: lo hace cada hora, de 6 a 22. Salen los del 01/12/2026 en adelante.')
  })
  it('dice cuántos esperan y cuánto suman', () => {
    expect(comoVanLosCobros(aCobrosAlDia(fila)!, ahora)).toBe('Última pasada, hoy a las 17:52: esperan 3, 114,50 €. Salen los del 01/12/2026 en adelante.')
    expect(comoVanLosCobros(aCobrosAlDia({ ...fila, cobros_al_dia_resultado: { esperan: 0, importe_esperan: 0, fallos: [] } })!, ahora)).toContain('no espera ninguno.')
  })
  it('un fallo, con su porqué', () => {
    const c = aCobrosAlDia({ ...fila, cobros_al_dia_resultado: { esperan: 1, importe_esperan: 10, fallos: [{ concepto: 'x', porque: 'No hay ejercicio para el 04/01/2027.' }] } })!
    expect(comoVanLosCobros(c, ahora)).toContain('espera 1, 10,00 €. Uno no se ha podido pasar: No hay ejercicio para el 04/01/2027. Se vuelve a intentar cada hora.')
  })
})
