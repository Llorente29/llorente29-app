// CHW1 · Lo que decide la página del chat para quien visita la web. Datos inventados.
import { describe, it, expect } from 'vitest'
import { cadaCuanto, cuando, faltaParaEmpezar, sinVer, type MensajeChat } from '@/publicas/chatPuro'

const m = (mio: boolean): MensajeChat => ({ id: Math.random().toString(), mio, texto: 'x', at: '2026-12-26T10:00:00Z', quien: null })
describe('CHW1 · la página del chat', () => {
  it('pregunta seguido si lo está mirando, menos si no, y para a la media hora', () => {
    expect(cadaCuanto(true, 0)).toBe(3_000); expect(cadaCuanto(true, 6 * 60_000)).toBe(8_000); expect(cadaCuanto(false, 0)).toBe(20_000); expect(cadaCuanto(true, 31 * 60_000)).toBeNull()
  })
  it('cuenta las respuestas que no ha visto, no las suyas', () => { expect(sinVer([m(true), m(false), m(false)], 1)).toBe(1); expect(sinVer([m(false)], 5)).toBe(0) })
  it('la hora, y el día si no es de hoy', () => {
    const d = new Date(2026, 11, 26, 9, 5); expect(cuando(d.toISOString(), new Date(2026, 11, 26, 18, 0))).toMatch(/^0?9:05$/); expect(cuando(d.toISOString(), new Date(2026, 11, 27))).toContain('26 dic')
  })
  it('lo que falta para empezar, y en qué caja', () => {
    const d = { nombre: 'Ana', contacto: 'ana@ejemplo.test', texto: 'Hola', acepto: true }
    expect(faltaParaEmpezar(d)).toBeNull(); expect(faltaParaEmpezar({ ...d, contacto: '600 000 000' })).toBeNull()
    expect(faltaParaEmpezar({ ...d, nombre: 'A' })?.caja).toBe('nombre'); expect(faltaParaEmpezar({ ...d, contacto: 'ana@' })?.caja).toBe('contacto'); expect(faltaParaEmpezar({ ...d, contacto: '12' })?.caja).toBe('contacto')
    expect(faltaParaEmpezar({ ...d, texto: ' ' })?.caja).toBe('texto'); expect(faltaParaEmpezar({ ...d, acepto: false })?.caja).toBe('acepto')
  })
})
