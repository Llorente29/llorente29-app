// tests/conta/erp10/cobrosAlDia.test.ts · ESP7 · Lo que se dice de «Los cobros salen a ERP10 cada día». Datos inventados.
import { describe, expect, it } from 'vitest'
import { aCobrosAlDia, comoVanLosCobros, salenCobrosDelMes } from '@/modules/conta/erp10/cobrosAlDia'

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
  it('una pasada a medias o que no se pudo hacer no dice que no espera ninguno', () => {
    expect(comoVanLosCobros(aCobrosAlDia({ ...fila, cobros_al_dia_resultado: { hecho: true, sigue: true, esperan: 0, importe_esperan: 0, fallos: [] } })!, ahora)).toContain('todavía quedan por mirar; de lo mirado, no espera ninguno.')
    expect(comoVanLosCobros(aCobrosAlDia({ ...fila, cobros_al_dia_resultado: { hecho: false, motivo: 'Quien lo encendió ya no es administrador.', esperan: 0 } })!, ahora))
      .toBe('La última pasada, hoy a las 17:52, no se ha podido hacer: Quien lo encendió ya no es administrador. Se vuelve a intentar cada hora.')
  })
  it('un mes de antes de encenderlo sigue esperando a cuadrar', () => {
    expect(salenCobrosDelMes('2026-12-01', '2026-11')).toBe(false)
    expect(salenCobrosDelMes('2026-12-01', '2026-12-01')).toBe(true)
    expect(salenCobrosDelMes(null, '2026-12')).toBe(false)
  })
  it('un fallo, con su porqué', () => {
    const c = aCobrosAlDia({ ...fila, cobros_al_dia_resultado: { esperan: 1, importe_esperan: 10, fallos: [{ concepto: 'x', porque: 'No hay ejercicio para el 04/01/2027.' }] } })!
    expect(comoVanLosCobros(c, ahora)).toContain('espera 1, 10,00 €. Uno no se ha podido pasar: No hay ejercicio para el 04/01/2027. Se vuelve a intentar cada hora.')
  })
})
