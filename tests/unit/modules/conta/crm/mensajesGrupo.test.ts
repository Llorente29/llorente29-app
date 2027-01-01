// tests/unit/modules/conta/crm/mensajesGrupo.test.ts
//
// MSJ1 · Qué conversaciones esperan respuesta: ante la duda, todas; cada una en un solo grupo.
import { describe, expect, it } from 'vitest'
import { aGrupos, esperanA, grupoDe, repartir } from '@/modules/conta/crm/mensajesGrupo'

const AHORA = new Date('2027-01-01T12:00:00Z')
const c = (id: string, p: Partial<{ estado: 'sin_contestar' | 'contestada' | 'cerrada'; ultima_entrada_at: string | null; externo_crm: string | null; externo_hasta: string | null; de: string }> = {}) =>
  ({ id, estado: 'sin_contestar' as const, ultima_entrada_at: '2026-12-30T10:00:00Z', externo_crm: null, externo_hasta: null, de: 'u1', ...p })
const grupos = aGrupos([{ id: 'doc', grupo: 'documentos' }, { id: 'org', grupo: 'organismo' }, { id: 'raro', grupo: 'otro' }, { id: 'hecha', grupo: 'gracias' }])

describe('grupoDe', () => {
  it('la que no sale en la lectura espera, y si la lectura falla esperan todas', () => {
    expect(grupoDe(c('x'), grupos, AHORA)).toBe('espera')
    expect(grupoDe(c('doc'), grupos, AHORA)).toBe('documentos')
    expect(grupoDe(c('doc'), undefined, AHORA)).toBe('espera')
    expect(grupoDe(c('raro'), grupos, AHORA)).toBe('espera')
  })
  it('contestada, cerrada o llevada en otro CRM: no está pendiente', () => {
    expect(grupoDe(c('hecha', { estado: 'contestada' }), grupos, AHORA)).toBeNull()
    expect(grupoDe(c('x', { estado: 'cerrada' }), grupos, AHORA)).toBeNull()
    expect(grupoDe(c('x', { externo_crm: 'bitrix24', externo_hasta: '2026-12-30T10:00:00Z' }), grupos, AHORA)).toBeNull()
  })
  it('de hace más de un año, antiguos; sin fecha, espera', () => {
    expect(grupoDe(c('x', { ultima_entrada_at: '2024-11-01T10:00:00Z' }), grupos, AHORA)).toBe('antiguos')
    expect(grupoDe(c('x', { ultima_entrada_at: null }), grupos, AHORA)).toBe('espera')
  })
})

it('repartir no pierde ni repite, y la que más espera va primero', () => {
  const lista = [c('a'), c('b', { ultima_entrada_at: '2026-12-01T10:00:00Z' }), c('doc'), c('org'), c('hecha', { estado: 'contestada' })]
  const r = repartir(lista, grupos, AHORA)
  expect(r.espera.map((x) => x.id)).toEqual(['b', 'a'])
  expect(Object.values(r).flat()).toHaveLength(4)
})

it('esperanA: solo las que esperan y son de esa persona', () => {
  const lista = [c('a'), c('b', { de: 'u2' }), c('doc')]
  expect(esperanA(lista, grupos, 'u1', (x) => x.de, AHORA).map((x) => x.id)).toEqual(['a'])
  expect(esperanA(lista, grupos, null, (x) => x.de, AHORA)).toEqual([])
})
