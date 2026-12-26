// tests/unit/modules/conta/crm/hoySecciones.test.ts
//
// HOY2 · Lo de hoy, lo atrasado aparte y sin repetidos; cómo va cada persona; los bloques de lo que lleva cada una. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import type { BaseFiscal } from '@/modules/conta/crm/agentes/parteFiscal'
import { alternar, enOrden, frasePapeles } from '@/modules/conta/crm/equipo/papeles'
import type { TareaFila } from '@/modules/conta/crm/tareas/modelo'
import {
  areasDeTareas, bloquesDe, fraseAtrasado, fraseHoy, gruposDeRepaso, loQueViene, pareceCortesia, plazosPorModelo, porPersona, seccionar,
} from '@/modules/conta/crm/hoy/secciones'

// Sábado 26/12/2026 a las 11:00 de Madrid.
const AHORA = new Date('2026-12-26T10:00:00Z')
const H = 3_600_000
const hace = (h: number) => new Date(AHORA.getTime() - h * H).toISOString()
const dentro = (h: number) => new Date(AHORA.getTime() + h * H).toISOString()

const tarea = (id: string, extra: Partial<TareaFila> = {}): TareaFila => ({
  id, titulo: `Tarea ${id}`, estado: 'pendiente', prioridad: 0, vence_at: dentro(2), empieza_at: null, responsable_id: 'yo', creada_por: null,
  registro_id: null, registro_titulo: null, conversacion_id: null, padre_id: null, etiquetas: [], pide_aprobacion: false, repetir: null,
  orden: null, creado_at: hace(500), hecha_at: null, esperando_motivo: null, esperando_hasta: null, mi_papel: 'responsable',
  puntos_total: 0, puntos_hechos: 0, subtareas_total: 0, subtareas_hechas: 0, bloqueada: false, archivos: 0, sin_leer: 0, minutos: 0, estimado_min: null, ...extra,
})
const conv = (id: string, horas: number, extra: Partial<FilaBandeja> = {}): FilaBandeja => ({
  id, canal: 'correo', contacto: `${id}@ejemplo.invalid`, nombre: null, registro_id: 'r1', responsable: 'yo', estado: 'sin_contestar',
  ultima_entrada_at: hace(horas), ultima_salida_at: null, avisada_at: null, cliente_nombre: null, ultimo_at: hace(horas), ultimo_direccion: 'entrada',
  ultimo_asunto: null, ultimo_texto: 'Hola', adjuntos: false, etiquetas: [], mensajes: 1, ficha_titulo: `Cliente ${id}`, ficha_correo: null,
  ficha_telefono: null, ficha_paso: null, ficha_responsable: null, ficha_importe: null, ...extra,
})
const claves = (xs: { clave: string }[]) => xs.map((x) => x.clave)

describe('HOY2 · lo de hoy y lo atrasado', () => {
  it('lo vencido hace años no se pone encima de lo de hoy', () => {
    const s = seccionar({ tareas: [tarea('vieja', { vence_at: hace(870 * 24) }), tarea('ayer', { vence_at: hace(12) }), tarea('temprano', { vence_at: hace(2) }), tarea('luego')], mensajes: [conv('nuevo', 3), conv('viejo', 72)] }, AHORA)
    expect(claves(s.hoy)).toEqual(['t:temprano', 'c:nuevo', 't:luego'])
    expect(claves(s.atrasado)).toEqual(['t:vieja', 't:ayer', 'c:viejo'])
    expect(fraseAtrasado(s.atrasado, AHORA)).toBe('La más antigua, de hace 870 días.')
  })
  it('el día es el de Madrid: lo que vencía a las 23:30 de ayer ya es atrasado', () => {
    expect(claves(seccionar({ tareas: [tarea('a', { vence_at: '2026-12-25T22:30:00Z' }), tarea('b', { vence_at: '2026-12-25T23:30:00Z' })], mensajes: [] }, AHORA).atrasado)).toEqual(['t:a'])
  })
  it('una «Contestar a…» y su mensaje son una sola cosa; si ya se contestó, sobra', () => {
    const s = seccionar({
      tareas: [tarea('1', { titulo: 'Contestar a Uno (correo)', conversacion_id: 'uno', vence_at: hace(100) }), tarea('2', { titulo: 'Contestar a Dos (correo)', conversacion_id: 'dos' }), tarea('3', { titulo: 'Contestar a Tres (correo)', conversacion_id: 'no-la-veo' })],
      mensajes: [conv('uno', 1), conv('dos', 1, { estado: 'contestada' })],
    }, AHORA)
    expect(claves(s.hoy).sort()).toEqual(['c:uno', 't:3'])
    expect(s.atrasado).toEqual([])
  })
  it('una tarea sacada de un mensaje que espera lleva el mensaje dentro, y si el mensaje es de hoy, sale hoy', () => {
    const s = seccionar({ tareas: [tarea('1', { titulo: 'Mandar el certificado', conversacion_id: 'uno', vence_at: hace(100) }), tarea('2', { titulo: 'Otra cosa', conversacion_id: 'uno' })], mensajes: [conv('uno', 1)] }, AHORA)
    expect(claves(s.hoy).sort()).toEqual(['t:1', 't:2'])
    expect(s.hoy.find((f) => f.id === '1')!.conversacion?.id).toBe('uno')
    expect(s.hoy.find((f) => f.id === '2')!.conversacion).toBeUndefined()
  })
  it('no se pierde ninguna fila: cada una está en una lista y solo en una', () => {
    const tareas = Array.from({ length: 40 }, (_, i) => tarea(String(i), { vence_at: hace(i * 7 - 10) })), mensajes = Array.from({ length: 30 }, (_, i) => conv(`m${i}`, i * 5))
    const s = seccionar({ tareas, mensajes }, AHORA), todas = [...claves(s.hoy), ...claves(s.atrasado)]
    const deManana = tareas.filter((t) => Date.parse(t.vence_at!) > Date.parse('2026-12-26T23:00:00Z')).length
    expect(new Set(todas).size).toBe(todas.length)
    expect(todas.length).toBe(70 - deManana)
  })
  it('la frase de arriba', () => {
    expect([fraseHoy(0, 0), fraseHoy(0, 3), fraseHoy(1, 0), fraseHoy(4, 9)]).toEqual([
      'No te queda nada para hoy.', 'Nada nuevo para hoy. Lo atrasado, abajo.', '1 cosa para hoy, lo más urgente arriba.', '4 cosas para hoy, lo más urgente arriba.'])
  })
})

describe('HOY2 · cómo va el equipo', () => {
  it('por persona, la más atrasada arriba; y lo que no lleva nadie', () => {
    const r = porPersona({
      tareas: [tarea('a', { responsable_id: 'ana' }), tarea('b', { responsable_id: 'luis', vence_at: hace(50) }), tarea('c', { responsable_id: null }), tarea('d', { responsable_id: 'eva', vence_at: dentro(200) })],
      mensajes: [conv('m1', 1, { responsable: null, ficha_responsable: 'ana' }), conv('m2', 100, { responsable: null })],
    }, AHORA)
    expect(r.personas).toEqual([{ usuario: 'luis', hoy: 0, atrasado: 1, masAntiguo: 2 }, { usuario: 'ana', hoy: 2, atrasado: 0, masAntiguo: 0 }])
    expect(r.sinNadie).toEqual({ tareas: 1, mensajes: 1, hoy: 1, atrasado: 1 })
  })
  it('lo que viene: de mañana a siete días, por fecha', () => {
    expect(loQueViene([tarea('hoy'), tarea('lejos', { vence_at: dentro(24 * 9) }), tarea('b', { vence_at: dentro(24 * 5) }), tarea('a', { vence_at: dentro(24) }), tarea('hecha', { vence_at: dentro(24), estado: 'hecha' })], AHORA).map((t) => t.id)).toEqual(['a', 'b'])
  })
})

describe('HOY2 · lo que lleva cada persona', () => {
  it('la principal primero y sin repetir bloques; las fichas paradas, siempre que haya', () => {
    expect(enOrden({ papeles: ['contable', 'laboral', 'fiscal'], principal: 'laboral' })).toEqual(['laboral', 'contable', 'fiscal'])
    expect(bloquesDe(['laboral', 'contable', 'fiscal'], false)).toEqual(['semana', 'revisar', 'plazos'])
    expect(bloquesDe(['atencion'], true)).toEqual(['citas', 'parados'])
    expect(bloquesDe([], true)).toEqual(['semana', 'parados'])
  })
  it('quitar la principal deja otra; quitar la última, ninguna', () => {
    const p = { papeles: ['laboral', 'contable'] as const, principal: 'laboral' as const }
    expect(alternar({ ...p, papeles: [...p.papeles] }, 'laboral')).toEqual({ papeles: ['contable'], principal: 'contable' })
    expect(alternar({ papeles: ['laboral'], principal: 'laboral' }, 'laboral')).toEqual({ papeles: [], principal: null })
    expect(alternar({ papeles: ['laboral'], principal: 'laboral' }, 'cobros').principal).toBe('laboral')
    expect(frasePapeles({ papeles: ['contable', 'laboral'], principal: 'laboral' })).toBe('Laboral (principal) y Contable')
  })
  it('el área de una tarea: la suya o la del cliente si solo lo llevo en una', () => {
    const r = areasDeTareas({
      tareas: [{ id: '1', area: 'fiscal', party_id: 'x' }, { id: '2', area: null, party_id: 'x' }, { id: '3', area: null, party_id: 'y' }, { id: '4', area: null, party_id: null }],
      llevo: [{ party_id: 'x', area: 'laboral' }, { party_id: 'y', area: 'laboral' }, { party_id: 'y', area: 'contable' }],
    })
    expect([...r]).toEqual([['1', 'fiscal'], ['2', 'laboral']])
  })
  it('los modelos por fecha, los de sus clientes', () => {
    const m = (modelo: string, presentacion: string, preparada: boolean) => ({ clave: modelo, modelo, ejercicio: 2026, periodo: '4T', presentacion, domiciliacion: null, confirmado: true, preparada, tarea: null })
    const quien = (party_id: string, para: string) => ({ party_id, cliente: `Cliente ${party_id}`, para, para_nombre: null })
    const base: BaseFiscal = { clientes: 3, notificaciones: [], sin_modelos: [], subiendo: ['c'], modelos: [
      { ...quien('a', 'yo'), modelos: [m('303', '2027-02-01', false), m('111', '2027-01-20', true)] }, { ...quien('b', 'otra'), modelos: [m('111', '2027-01-20', false)] }, { ...quien('c', 'yo'), modelos: [m('111', '2027-01-20', false)] }] }
    expect(plazosPorModelo(base, null).map((p) => [p.modelo, p.preparados, p.pendientes])).toEqual([['111', 1, 2], ['303', 0, 1]])
    expect(plazosPorModelo(base, 'yo').map((p) => [p.modelo, p.preparados, p.pendientes])).toEqual([['111', 1, 1], ['303', 0, 1]])
  })
})

describe('HOY2 · repasar lo atrasado', () => {
  const c = (ultimo_texto: string, extra: Partial<FilaBandeja> = {}) => conv('x', 100, { ultimo_texto, ...extra })
  it('solo parece cortesía lo que no pide nada; ante la duda, no', () => {
    for (const t of ['Muchas gracias, todo perfecto', 'Recibido', 'Ok, gracias']) expect(pareceCortesia(c(t)), t).toBe(true)
    for (const t of ['Gracias, ¿me lo mandas?', 'Gracias. Necesito el modelo 200', 'Ok, pero falta una factura', 'Hola', '', 'Gracias por adelantado, quiero darme de alta', 'Vale, no me cuadra']) expect(pareceCortesia(c(t)), t).toBe(false)
    expect(pareceCortesia(c('Gracias', { adjuntos: true }))).toBe(false)
    expect(pareceCortesia(c('Gracias', { ultimo_direccion: 'salida' }))).toBe(false)
    expect(pareceCortesia(c('Vuelvo el lunes', { ultimo_asunto: 'Respuesta automática: vacaciones' }))).toBe(true)
  })
  it('en grupos, sin perder ninguna, lo más antiguo arriba y lo de hace años aparte', () => {
    const s = seccionar({
      tareas: [tarea('ayer', { vence_at: hace(40) }), tarea('sem', { vence_at: hace(200) }), tarea('años', { vence_at: hace(870 * 24) })],
      mensajes: [conv('gracias', 90, { ultimo_texto: 'Gracias' }), conv('pide', 90, { ultimo_texto: '¿Cuándo me llamáis?' })],
    }, AHORA)
    expect(gruposDeRepaso(s.atrasado, AHORA).map((g) => [g.clave, claves(g.filas)])).toEqual([
      ['cortesia', ['c:gracias']], ['mensajes', ['c:pide']], ['tareas', ['t:sem', 't:ayer']], ['antiguas', ['t:años']]])
  })
})
