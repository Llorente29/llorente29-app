// tests/unit/modules/conta/estimacion/dificilJustificacion.test.ts
//
// DJ1 · La tabla por ejercicio de la difícil justificación, la que leen el 130 y la Renta.
import { describe, expect, it } from 'vitest'
import { dificilJustificacion130, dificilJustificacionDe } from '@/modules/conta/estimacion/dificilJustificacion'
import { PARAMETROS_2025 } from '@/modules/conta/renta/motor/parametros2025'
import { RDL_43_2026_CONVALIDADO } from '@/modules/conta/estimacion/pagoFraccionado130'

describe('difícil justificación por ejercicio', () => {
  it('regla general (art. 30.2.4.ª RIRPF): 5 % y 2.000 €', () => {
    for (const a of [2018, 2022, 2024, 2025, 2027, 2030]) expect(dificilJustificacionDe(a)).toMatchObject({ porcentaje: 5, tope: 200000 })
  })
  it('2023: 7 % y 2.000 €', () => expect(dificilJustificacionDe(2023)).toMatchObject({ porcentaje: 7, tope: 200000 }))
  it('2026: 10 % y 3.000 € (RDL 43/2026), solo con el RDL convalidado', () => {
    expect(dificilJustificacionDe(2026, true)).toMatchObject({ porcentaje: 10, tope: 300000 })
    expect(dificilJustificacionDe(2026, false)).toMatchObject({ porcentaje: 5, tope: 200000 })
  })
  it('sin decir nada, manda el interruptor del RDL (hoy apagado: igual que ERP10)', () => {
    expect(dificilJustificacionDe(2026)).toEqual(dificilJustificacionDe(2026, RDL_43_2026_CONVALIDADO))
  })
  it('130 de 2026 con el RDL: el 1T–3T con la general, el 4T con la de 2026', () => {
    expect(dificilJustificacion130(2026, 3, true)).toMatchObject({ porcentaje: 5, tope: 200000 })
    expect(dificilJustificacion130(2026, 4, true)).toMatchObject({ porcentaje: 10, tope: 300000 })
    expect(dificilJustificacion130(2026, 4, false)).toMatchObject({ porcentaje: 5, tope: 200000 })
    expect(dificilJustificacion130(2023, 1)).toMatchObject({ porcentaje: 7 })
  })
  it('la Renta 2025 lee la misma tabla', () => {
    expect(PARAMETROS_2025.dificilJustificacion).toEqual({ porcentaje: 5, tope: 200000 })
  })
})
