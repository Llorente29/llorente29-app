import { describe, expect, it } from 'vitest'
import { CONTRATO, CONTRATO_DATOS, PUESTO, TODOS, cambiosDe, casillaDe, enPalabras, nombreDe, type Datos } from '@/modules/conta/laboral/ficha/campos'

const datos: Datos = {
  persona: { phone: '600000000', discapacidad: '33', autonomo: false }, empresa: null, contrato: { fecha_alta: '2026-01-05' },
  condicion: { horas_semana: 37.5 }, modelo_145: null, conceptos: [], historial: [],
}

describe('la ficha del trabajador: lo que se manda al guardar', () => {
  it('sin tocar nada no manda nada', () => {
    const casillas = Object.fromEntries(TODOS.map((c) => [`${c.sec}.${c.col}`, casillaDe(c, datos[c.sec]?.[c.col])]))
    expect(cambiosDe(TODOS, datos, casillas)).toEqual({})
  })
  it('manda solo lo cambiado, por tablas, y lo vaciado como null', () => {
    expect(cambiosDe(TODOS, datos, {
      'persona.phone': '', 'persona.autonomo': 'si', 'condicion.horas_semana': '30,5', 'contrato.fecha_alta': '2026-01-05',
    })).toEqual({ persona: { phone: null, autonomo: true }, condicion: { horas_semana: 30.5 } })
  })
  it('el historial se lee en palabras', () => {
    expect(nombreDe('lab_contrato_condicion', 'horas_semana')).toBe('Horas a la semana')
    expect(nombreDe('lab_persona', 'iban')).toBe('IBAN')
    expect(enPalabras('2026-01-05')).toBe('05/01/2026')
    expect(enPalabras(null)).toBe('nada')
    expect(enPalabras(false)).toBe('no')
  })
})

describe('ASP3b: el contrato y el puesto, en dos tarjetas', () => {
  it('juntos son la misma lista de siempre, en el mismo orden', () => {
    expect(CONTRATO).toEqual([...CONTRATO_DATOS, ...PUESTO])
    expect(CONTRATO_DATOS.every((c) => c.sec === 'contrato')).toBe(true)
    expect(PUESTO.every((c) => c.sec === 'condicion')).toBe(true)
    expect(CONTRATO.length).toBe(17)
  })
})
