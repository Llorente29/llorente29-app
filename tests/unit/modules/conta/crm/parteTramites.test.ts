// tests/unit/modules/conta/crm/parteTramites.test.ts
//
// GIL1 · El parte de trámites y tareas de Gil. Datos inventados.
import { describe, expect, it } from 'vitest'
import { parteTramites, tareaDeParado, type BaseTramites } from '../../../../../src/modules/conta/crm/agentes/parteTramites'

const base = (x: Partial<BaseTramites> = {}): BaseTramites => ({ sin_repartir: [], ausentes: [], papeles: [], parados: [], vencidas: [], subiendo: [], ...x })
const t = { titulo: 'Pedir la escritura', vence: '2026-12-28', party_id: 'p1', cliente: 'Bar Inventado' }

describe('el parte de trámites de Gil (GIL1)', () => {
  it('reparte lo de los ausentes a su suplente y lo suelto a quien lleva al cliente', () => {
    const p = parteTramites(base({ sin_repartir: [{ ...t, id: 'a', para: 'u1', para_nombre: 'Ana' }], ausentes: [{ ...t, id: 'b', para: 'u2', para_nombre: 'Luis', de: 'Eva', hasta: '2026-12-31' }] }))
    expect(p.repartir.map((x) => [x.id, x.para, x.porque])).toEqual([['b', 'u2', 'Eva está fuera hasta el 31/12 · vence el 28/12'], ['a', 'u1', 'No la tiene nadie · vence el 28/12']])
  })
  it('sin suplente no se reparte: se dice', () => {
    const p = parteTramites(base({ ausentes: [{ ...t, id: 'b', para: null, para_nombre: null, de: 'Eva', hasta: '2026-12-31' }] }))
    expect(p.repartir).toEqual([]); expect(p.sinSuplente.map((x) => x.id)).toEqual(['b'])
  })
  it('a quien aún se sube de ERP10 no se le piden papeles, pero se cuenta', () => {
    const x = (id: string) => ({ id, party_id: `p-${id}`, cliente: id, pedido_el: '2026-12-01', para: 'x@ejemplo.test', requeridos: ['r'] })
    const p = parteTramites(base({ papeles: [x('a'), x('b')], subiendo: ['p-b'] }))
    expect([p.papeles.map((y) => y.id), p.apartados.map((y) => y.id)]).toEqual([['a'], ['b']])
  })
  it('la tarea de un trámite parado se reconoce por su título y cabe', () => {
    const d = tareaDeParado({ id: 'x', titulo: 'T'.repeat(300), paso: 'Notaría', dias: 12, limite: 10, party_id: null, cliente: null, para: null, para_nombre: null })
    expect(d.titulo.startsWith('Trámites · ')).toBe(true); expect(d.titulo.length).toBe(200); expect(d.detalle).toBe('Lleva 12 días en «Notaría», que admite 10.')
  })
})
