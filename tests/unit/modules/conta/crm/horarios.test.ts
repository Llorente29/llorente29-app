// tests/unit/modules/conta/crm/horarios.test.ts
//
// CRM19 · Horarios y ausencias: lo que decide la pantalla sin base (src/modules/conta/crm/equipo/horarios.ts). Los
// tipos de ausencia tienen que ser los mismos que admite la base (20261214T1235: se lee el fichero), y «estar fuera»
// en las colas tiene que reconocer los textos que pone la base (20261214T1236).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  JORNADA_DE_SERIE, TIPOS, dias, fraseFuera, horasSemana, normalHora, ordenFuera, periodo, porCuando, problemaDeAusencia,
  problemaDeHorario, resumenHorario, type Ausencia, type Fuera,
} from '@/modules/conta/crm/equipo/horarios'
import { estaFuera, totalesColas, type Cola } from '@/modules/conta/crm/equipo/colas'

const aus = (extra: Partial<Ausencia>): Ausencia =>
  ({ id: 'a1', user_id: 'u1', tipo: 'vacaciones', desde: '2026-12-15', hasta: '2026-12-20', suplente: null, nota: null, creado_por: null, ...extra })

describe('horario', () => {
  it('resume la jornada partida de lunes a viernes, agrupando los días seguidos', () => {
    expect(resumenHorario(JORNADA_DE_SERIE)).toBe('L–V 9:00–14:00 y 15:00–18:00 · 40 h')
    expect(resumenHorario([{ dia: 1, desde: '08:00', hasta: '15:00' }, { dia: 2, desde: '08:00', hasta: '15:00' }, { dia: 5, desde: '08:00', hasta: '14:00' }]))
      .toBe('L–M 8:00–15:00 · V 8:00–14:00 · 20 h')
    expect(resumenHorario([])).toBe('Sin horario')
    expect(horasSemana([{ dia: 1, desde: '09:00', hasta: '13:30' }])).toBe(4.5)
  })

  it('no deja guardar tramos al revés, horas que no se entienden ni dos tramos que se pisan', () => {
    expect(problemaDeHorario(JORNADA_DE_SERIE)).toBeNull()
    expect(problemaDeHorario([{ dia: 1, desde: '18:00', hasta: '09:00' }])).toMatch(/Lunes: un tramo acaba antes de empezar/)
    expect(problemaDeHorario([{ dia: 3, desde: '9', hasta: '14:00' }])).toMatch(/Miércoles: escribe las horas/)
    expect(problemaDeHorario([{ dia: 2, desde: '09:00', hasta: '14:00' }, { dia: 2, desde: '13:00', hasta: '18:00' }])).toBe('Martes: dos tramos se pisan.')
    // Seguidos, sin pisarse, sí.
    expect(problemaDeHorario([{ dia: 2, desde: '09:00', hasta: '14:00' }, { dia: 2, desde: '14:00', hasta: '18:00' }])).toBeNull()
    expect(normalHora('9:05')).toBe('09:05')
    expect(normalHora('25:00')).toBeNull()
  })
})

describe('ausencias', () => {
  it('se reparten en ahora, las que vienen y las pasadas, sin esconder ninguna', () => {
    const b = porCuando([aus({ id: 'x' }), aus({ id: 'y', desde: '2026-12-01', hasta: '2026-12-02' }), aus({ id: 'z', desde: '2027-01-02', hasta: '2027-01-02' })], '2026-12-16')
    expect([b.ahora, b.vienen, b.pasadas].map((l) => l.map((a) => a.id))).toEqual([['x'], ['z'], ['y']])
  })

  it('dicen el periodo y los días como se leen', () => {
    expect(periodo('2026-12-15', '2026-12-20', '2026-12-14')).toBe('del 15/12 al 20/12')
    expect(periodo('2027-01-06', '2027-01-06', '2026-12-14')).toBe('el 06/01/2027')
    expect(dias('2026-12-30', '2027-01-02')).toBe(4)
  })

  it('no dejan apuntar una que se pisa con otra de la misma persona, ni cubrirse a uno mismo', () => {
    const otras = [aus({ id: 'x' })]
    const d = { user_id: 'u1', tipo: 'permiso' as const, desde: '2026-12-20', hasta: '2026-12-21', suplente: null, nota: null }
    expect(problemaDeAusencia(d, otras, null)).toMatch(/Ya hay una ausencia del 15\/12 al 20\/12/)
    expect(problemaDeAusencia(d, otras, 'x')).toBeNull()
    expect(problemaDeAusencia({ ...d, user_id: 'u2' }, otras, null)).toBeNull()
    expect(problemaDeAusencia({ ...d, user_id: 'u2', suplente: 'u2' }, otras, null)).toBe('Nadie se cubre a sí mismo: elige a otra persona.')
    expect(problemaDeAusencia({ ...d, hasta: '2026-12-19' }, [], null)).toBe('La ausencia acaba antes de empezar.')
  })

  it('usan los mismos tipos que la base', () => {
    const sql = readFileSync('supabase/migrations/20261214T1235_crm19_horarios.sql', 'utf8')
    const enBase = /tipo text not null check \(tipo in \(([^)]+)\)\)/.exec(sql)![1].match(/'(\w+)'/g)!.map((x) => x.slice(1, -1))
    expect(TIPOS.map((t) => t.tipo).sort()).toEqual([...enBase].sort())
  })
})

describe('quién está fuera', () => {
  const f = (extra: Partial<Fuera>): Fuera => ({ user_id: 'u1', motivo: 'ausencia', texto: 'De vacaciones hasta el 20/12', hasta: '2026-12-20', suplente: 'u2', cubre: 'u2', ausencia_id: 'a1', ...extra })

  it('dice quién le cubre y pone primero a los ausentes', () => {
    expect(fraseFuera(f({}), (u) => (u === 'u2' ? 'Luis' : '?'))).toBe('De vacaciones hasta el 20/12 · le cubre Luis')
    expect(ordenFuera([f({ user_id: 'h', motivo: 'horario', texto: 'Fuera de horario', hasta: null, cubre: null }), f({ user_id: 'a' })]).map((x) => x.user_id)).toEqual(['a', 'h'])
  })

  it('en las colas, la pausa que se pone sola cuenta como «en pausa o fuera», y la base escribe esos textos', () => {
    expect(estaFuera({ por_que_no: 'De vacaciones hoy' })).toBe(true)
    expect(estaFuera({ por_que_no: 'Fuera de horario' })).toBe(true)
    expect(estaFuera({ por_que_no: 'Al límite' })).toBe(false)
    expect(estaFuera({ por_que_no: null })).toBe(false)
    const c = { personas: [{ user_id: 'a', puede: 'escribir', activo: true, pausa_at: null, carga: 0, recibe: false, por_que_no: 'Fuera de horario' }], abiertas: 0, sin_dueno: 0 } as unknown as Cola
    expect(totalesColas([c]).enPausa).toBe(1)
    const sql = readFileSync('supabase/migrations/20261214T1236_crm19_ausencias_reparto.sql', 'utf8')
    for (const t of ['Solo mira', 'Sin acceso a Sumied', 'En pausa', 'Al límite', 'Fuera de horario']) expect(sql).toContain(`'${t}'`)
  })
})
