import { describe, expect, it } from 'vitest'
import { filtrarEquipo, loProximo, ordenarEquipo, textoJornada, type PersonaDelEquipo } from '../../../../../src/modules/conta/laboral/equipo/equipo'

const HOY = '2026-12-27'
const p = (id: string, extra: Partial<PersonaDelEquipo> = {}): PersonaDelEquipo => ({
  id, name: `Persona ${id}`, active: true, startDate: '2025-01-01', endDate: '', position: 'Camarera', contractType: 'Indefinido', weeklyHours: 40, dni: '', locationId: 'l1', ...extra,
})
const todas = [p('b', { active: false }), p('c'), p('a', { startDate: '2027-01-11' })]

describe('Equipo (Sumied)', () => {
  it('quien empieza arriba, quien ya se fue al final, y nadie se esconde', () => {
    expect(ordenarEquipo(todas, HOY).map((x) => x.id)).toEqual(['a', 'c', 'b'])
  })
  it('lo próximo junta avisos y altas futuras por fecha', () => {
    const r = loProximo(todas, [{ employeeId: 'c', label: 'Fin de contrato', shortLabel: 'Contrato 20d', daysLeft: 20, urgency: 'yellow' }], HOY)
    expect(r.map((x) => [x.fecha, x.texto])).toEqual([['2027-01-11', 'Empieza Persona a'], ['2027-01-16', 'Fin de contrato de Persona c']])
  })
  it('sin horas no se inventa jornada', () => {
    expect(textoJornada(0)).toBe('Horas sin poner')
    expect(textoJornada(20)).toBe('20 h a la semana')
  })
  it('filtra por situación y por autónomos', () => {
    const base = { buscar: '', centro: 'todas', contrato: 'todos', esAutonomo: new Set(['c']), hoy: HOY }
    expect(filtrarEquipo(todas, { ...base, situacion: 'baja', autonomos: '' }).map((x) => x.id)).toEqual(['b'])
    expect(filtrarEquipo(todas, { ...base, situacion: null, autonomos: 'sin' }).map((x) => x.id)).toEqual(['b', 'a'])
  })
})
