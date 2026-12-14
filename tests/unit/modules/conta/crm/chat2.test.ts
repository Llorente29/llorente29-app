// tests/unit/modules/conta/crm/chat2.test.ts
//
// CRM21 · Chat interno, fase 2: hilos, encuestas y las horas de «Guardar» y «Programar» (siempre en hora de Madrid).
import { describe, expect, it } from 'vitest'
import {
  cifrasFase2, diasParaElegir, enElChat, enHilo, enMadrid, encuestaDe, etiquetaCuando, horasRapidas, HORAS_DEL_DIA, opcionesLimpias, recuento,
  type Guardado, type Programado,
} from '@/modules/conta/crm/chat/modelo'

describe('hilos', () => {
  it('una respuesta en hilo no sale en el chat, salvo «también al chat»; una cita sí', () => {
    const hilo = { respuesta_a: 'r', datos: { en_hilo: true } }
    const tambien = { respuesta_a: 'r', datos: { en_hilo: true, tambien_en_chat: true } }
    const cita = { respuesta_a: 'r', datos: {} }
    expect([enHilo(hilo), enHilo(tambien), enHilo(cita)]).toEqual([true, true, false])
    expect([enElChat(hilo), enElChat(tambien), enElChat(cita), enElChat({ respuesta_a: null, datos: { en_hilo: true } })]).toEqual([false, true, true, true])
  })
})

describe('encuestas', () => {
  it('lee una encuesta bien hecha y rechaza la que no lo es', () => {
    expect(encuestaDe({ encuesta: { pregunta: '¿Qué día?', opciones: ['Lunes', 'Martes'], multiple: true } }))
      .toEqual({ pregunta: '¿Qué día?', opciones: ['Lunes', 'Martes'], multiple: true, cerrada_at: null })
    expect(encuestaDe({ encuesta: { pregunta: 'x', opciones: ['Solo una'] } })).toBeNull()
    expect(encuestaDe({})).toBeNull()
    expect(encuestaDe({ encuesta: { opciones: ['a', 'b'], cerrada_at: '2026-12-14T10:00:00Z' } })?.cerrada_at).toBe('2026-12-14T10:00:00Z')
  })
  it('limpia las opciones: sin huecos, sin repetidas aunque cambien tildes o mayúsculas, 10 como mucho', () => {
    expect(opcionesLimpias([' Lunes ', '', 'lunes', 'Miércoles', 'miercoles', 'Martes'])).toEqual(['Lunes', 'Miércoles', 'Martes'])
    expect(opcionesLimpias(Array.from({ length: 14 }, (_, i) => `O${i}`))).toHaveLength(10)
  })
  it('cuenta cada opción sobre quien ha votado y marca la mía', () => {
    const enc = { pregunta: 'p', opciones: ['A', 'B', 'C'], multiple: true, cerrada_at: null }
    const r = recuento(enc, { comentario_id: 'c', votos: { 0: ['u1', 'u2'], 2: ['u2'] }, mias: [2], votantes: 2, faltan: ['u3'] })
    expect(r.map((x) => [x.opcion, x.votos, x.parte, x.mia])).toEqual([['A', 2, 1, false], ['B', 0, 0, false], ['C', 1, 0.5, true]])
    expect(recuento(enc, null).every((x) => x.votos === 0 && x.parte === 0)).toBe(true)
  })
})

describe('horas en Madrid', () => {
  it('convierte una hora de Madrid al instante, en invierno y en verano', () => {
    expect(enMadrid('2026-12-15', '09:00').toISOString()).toBe('2026-12-15T08:00:00.000Z')
    expect(enMadrid('2026-07-01', '09:00').toISOString()).toBe('2026-07-01T07:00:00.000Z')
  })
  it('dice cuándo como lo dice la base al confirmar', () => {
    const ahora = new Date('2026-12-14T15:00:00Z') // lunes 14/12, 16:00 en Madrid
    expect(etiquetaCuando('2026-12-14T16:00:00Z', ahora)).toBe('hoy a las 17:00')
    expect(etiquetaCuando('2026-12-15T08:00:00Z', ahora)).toBe('mañana a las 09:00')
    expect(etiquetaCuando('2026-12-21T08:00:00Z', ahora)).toBe('el lun 21/12 a las 09:00')
    expect(etiquetaCuando('2027-01-04T08:00:00Z', ahora)).toBe('el lun 04/01/2027 a las 09:00')
  })
  it('las horas rápidas: en 1 hora, esta tarde si aún da tiempo, mañana y el lunes (sin repetir el lunes si es mañana)', () => {
    const lunesManana = horasRapidas(new Date('2026-12-14T09:00:00Z')) // lunes, 10:00 en Madrid
    expect(lunesManana.map((h) => h.clave)).toEqual(['hora', 'tarde', 'manana', 'lunes'])
    expect(lunesManana[0].at.toISOString()).toBe('2026-12-14T10:00:00.000Z')
    expect(lunesManana[1].at.toISOString()).toBe('2026-12-14T16:00:00.000Z')
    expect(lunesManana[3].at.toISOString()).toBe('2026-12-21T08:00:00.000Z')
    const domingoNoche = horasRapidas(new Date('2026-12-13T20:00:00Z')) // domingo, 21:00 en Madrid: mañana ya es lunes
    expect(domingoNoche.map((h) => h.clave)).toEqual(['hora', 'manana'])
  })
  it('los días y las horas para elegir a mano', () => {
    const d = diasParaElegir(new Date('2026-12-14T15:00:00Z'), 3)
    expect(d.map((x) => x.valor)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16'])
    expect(d[0].etiqueta).toBe('Hoy')
    expect(d[2].etiqueta).toMatch(/^Miércoles, 16 de diciembre|^Miércoles 16 de diciembre/)
    expect(HORAS_DEL_DIA[0]).toBe('07:00')
    expect(HORAS_DEL_DIA.at(-1)).toBe('22:45')
  })
})

describe('cifras de «Guardados» y «Programados»', () => {
  it('cuenta lo pendiente, lo que ya avisó y lo que falló', () => {
    const g = (o: Partial<Guardado>): Guardado => ({ comentario_id: 'c', chat_id: 'x', chat: null, autor_id: null, autor: null, texto: null, mensaje_at: '',
      nota: null, recordar_at: null, avisado_at: null, hecho_at: null, creado_at: '', motivo: null, ...o })
    const p = (estado: Programado['estado']): Programado => ({ id: 'p', chat_id: 'x', chat: null, texto: 't', menciones: [], respuesta_a: null, datos: {},
      enviar_at: '', enviado_at: null, comentario_id: null, cancelado_at: null, fallo: null, creado_at: '', estado })
    expect(cifrasFase2([g({}), g({ avisado_at: 'x' }), g({ hecho_at: 'x' })], [p('pendiente'), p('pendiente'), p('fallo'), p('enviado')]))
      .toEqual({ guardados: 2, vencidos: 1, programados: 2, fallos: 1 })
  })
})
