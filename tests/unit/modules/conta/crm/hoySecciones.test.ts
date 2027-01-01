// tests/unit/modules/conta/crm/hoySecciones.test.ts
//
// HOY2 · Lo que viene y los bloques de lo que lleva cada una. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import type { BaseFiscal } from '@/modules/conta/crm/agentes/parteFiscal'
import { alternar, enOrden, frasePapeles } from '@/modules/conta/crm/equipo/papeles'
import type { TareaFila } from '@/modules/conta/crm/tareas/modelo'
import {
  areasDeTareas, bloquesDe, loQueViene, plazosPorModelo,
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

describe('HOY2 · los próximos siete días', () => {
  it('lo que viene: de mañana a siete días, por fecha', () => {
    expect(loQueViene([tarea('hoy'), tarea('lejos', { vence_at: dentro(24 * 9) }), tarea('b', { vence_at: dentro(24 * 5) }), tarea('a', { vence_at: dentro(24) }), tarea('hecha', { vence_at: dentro(24), estado: 'hecha' })], AHORA).map((t) => t.id)).toEqual(['a', 'b'])
  })
})

describe('HOY2 · lo que lleva cada persona', () => {
  it('la principal primero y sin repetir bloques; las fichas paradas, siempre que haya', () => {
    expect(enOrden({ papeles: ['contable', 'laboral', 'fiscal'], principal: 'laboral' })).toEqual(['laboral', 'contable', 'fiscal'])
    expect(bloquesDe(['laboral', 'contable', 'fiscal'], false)).toEqual(['revisar', 'plazos'])
    expect(bloquesDe(['atencion'], true)).toEqual(['citas', 'parados'])
    expect(bloquesDe([], true)).toEqual(['parados'])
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
