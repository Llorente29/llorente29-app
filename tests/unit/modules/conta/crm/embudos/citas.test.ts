// EMB11 · Las agendas y la semana de citas.
import { describe, expect, it } from 'vitest'
import { agendaNueva, cabenEnLaSemana, faltaEnAgenda, lunesDe, momento, nombreSemana, paraGuardarAgenda, semana, semanaMas, type Cita } from '@/modules/conta/crm/embudos/clientes/citas'
import { historialDe } from '@/modules/conta/crm/embudos/clientes/modelo'
import { momentoDe } from '@/modules/conta/crm/clientes/ficha/modelo'

const b = { ...agendaNueva('e1', 'p1', 'yo'), nombre: 'Consulta', titulo: 'Reserva' }
const cita = (id: string, desde: string, hasta: string, x: Partial<Cita> = {}): Cita => ({ id, registro_id: null, user_id: 'yo', desde, hasta, titulo: id, sitio: 'llamada', donde: null, telefono: null, correo: null, nota: null, origen: 'despacho', agenda: null, anulada_at: null, anulada_por: null, ...x })

describe('una agenda', () => {
  it('dice lo que falta con palabras', () => {
    expect(faltaEnAgenda(b)).toBeNull()
    expect(faltaEnAgenda({ ...b, personas: [] })).toMatch('con quién')
    expect(faltaEnAgenda({ ...b, sitio: 'video' })).toMatch('enlace')
    expect(faltaEnAgenda({ ...b, horario: [{ dia: 2, desde: '09:00', hasta: '09:20' }] })).toBe('El martes, de 09:00 a 09:20, no cabe una cita de 30 minutos.')
    expect(faltaEnAgenda({ ...b, horario: [{ dia: 2, desde: '09:00', hasta: '11:00' }, { dia: 2, desde: '10:00', hasta: '12:00' }] })).toMatch('se pisan')
    expect(faltaEnAgenda({ ...b, horario: [{ dia: 2, desde: '', hasta: '11:00' }] })).toMatch('falta una hora')
  })
  it('cuenta las que caben como la base: de 9 a 11, media hora y diez de descanso, tres', () => {
    expect(cabenEnLaSemana({ horario: [{ dia: 3, desde: '09:00', hasta: '11:00' }], minutos: 30, margen: 10 })).toBe(3)
    expect(cabenEnLaSemana(b)).toBe(45)
  })
  it('guarda los días en orden, y de una llamada no guarda el sitio', () => {
    const p = paraGuardarAgenda({ ...b, donde: 'x', horario: [{ dia: 3, desde: '16:00', hasta: '18:00' }, { dia: 3, desde: '09:00', hasta: '11:00' }] }, () => 'em', 'https://x.test')
    expect(p).toMatchObject({ embudo_id: 'em', donde: null, horario: [{ desde: '09:00' }, { desde: '16:00' }] })
  })
})
describe('la semana', () => {
  it('empieza en lunes y se nombra bien entre dos meses', () => {
    expect([lunesDe('2026-12-24'), lunesDe('2026-12-21'), lunesDe('2026-12-27'), semanaMas('2026-12-21', 1)]).toEqual(['2026-12-21', '2026-12-21', '2026-12-21', '2026-12-28'])
    expect(nombreSemana('2026-12-28')).toBe('Del 28 de diciembre al 3 de enero de 2027')
    expect(nombreSemana('2026-12-21')).toBe('Del 21 al 27 de diciembre de 2026')
  })
  it('la hora escrita es la de Madrid, en invierno, en verano y el día del cambio', () => {
    expect(momento('2027-01-13', '10:00')).toBe('2027-01-13T09:00:00.000Z')
    expect(momento('2027-07-13', '10:00')).toBe('2027-07-13T08:00:00.000Z')
    expect(momento('2027-03-28', '10:00')).toBe('2027-03-28T08:00:00.000Z')
  })
  it('pone al lado las que coinciden, quita las anuladas y enseña el sábado solo si hay algo', () => {
    const s = semana('2027-01-11', [
      cita('a', '2027-01-13T09:00:00Z', '2027-01-13T10:00:00Z'), cita('b', '2027-01-13T09:30:00Z', '2027-01-13T10:00:00Z'), cita('c', '2027-01-13T10:00:00Z', '2027-01-13T10:30:00Z'),
      cita('x', '2027-01-13T09:00:00Z', '2027-01-13T10:00:00Z', { anulada_at: '2027-01-01T00:00:00Z' }),
    ])
    expect(s.dias).toHaveLength(5)
    expect(s.dias[2].citas.map((p) => [p.cita.id, p.arriba, p.columna, p.columnas])).toEqual([['a', 600, 0, 2], ['b', 630, 1, 2], ['c', 660, 0, 1]])
    const t = semana('2027-01-11', [cita('s', '2027-01-16T06:30:00Z', '2027-01-16T07:00:00Z')])
    expect([t.dias.length, t.primera, t.ultima]).toEqual([6, 7, 19])
  })
})
it('la cita se lee en el historial de la ficha, no como «Cambio: ficha»', () => {
  const texto = 'Cita el viernes 22 de enero a las 10:00 con Persona Inventada, reservada por el cliente.'
  const a = { id: 'h', registro_id: 'r', tipo: 'sistema', datos: { cita: 'c1', texto }, origen: 'cita', autor_id: null, at: '2027-01-13T09:00:00Z' } as never
  expect(historialDe([a], { pasos: [], campos: [], persona: (u) => u })[0]).toMatchObject({ titulo: texto, texto: null, clase: 'conversacion' })
  expect(momentoDe(a, new Map()).titulo).toBe(texto)
})
