// tests/unit/modules/conta/crm/copiaBitrixBorradoYComentarios.test.ts
//
// BCOP · Lo borrado en Bitrix24 y los comentarios de las fichas: qué se pide, cuándo se para y cómo se enseña. Datos inventados (T11).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  FUENTES_FIJAS, comentariosDe, faltanDemasiadas, fuenteDeProceso, loteDeLecturas, numerosDe, peticionDeComentarios, peticionDeNumeros,
  quedanComentarios, tocaBuscarBorradas, vueltaDe, type MetodoDeLectura,
} from '../../../../../supabase/functions/conta-crm-bitrix-copia/copia'
import { borradoYComentarios, type EstadoCopia } from '@/modules/conta/crm/copia/modelo'
import { momentoDe } from '@/modules/conta/crm/clientes/ficha/modelo'

const deal = FUENTES_FIJAS.find((f) => f.tipo === 'deal')!
const proceso = fuenteDeProceso({ entityTypeId: 1032, title: 'Inventado' }, 0)

describe('lo borrado', () => {
  it('pide solo los números, en orden, o los que hay que confirmar', () => {
    expect(peticionDeNumeros(deal, { desde: 40 }, -1)).toEqual({ metodo: 'crm.deal.list', cuerpo: { select: ['ID'], filter: { '>ID': 40 }, order: { ID: 'ASC' }, start: -1 } })
    expect(peticionDeNumeros(proceso, { ids: ['3', '4'] }, -1)).toEqual({ metodo: 'crm.item.list', cuerpo: { entityTypeId: 1032, select: ['id'], filter: { '@id': [3, 4] }, order: { id: 'ASC' }, start: -1 } })
    expect(numerosDe(deal, { result: [{ ID: '3' }, { ID: 4 }, {}] })).toEqual(['3', '4'])
    expect(numerosDe(proceso, { result: { items: [{ id: 9 }] } })).toEqual(['9'])
  })
  it('una vuelta cada seis horas, y la que está a medias sigue', () => {
    const ahora = Date.parse('2026-12-26T12:00:00Z')
    expect(tocaBuscarBorradas(vueltaDe(undefined), ahora)).toBe(true)
    expect(tocaBuscarBorradas(vueltaDe({ tipo: null, desde: 0, hecha_at: '2026-12-26T09:00:00Z' }), ahora)).toBe(false)
    expect(tocaBuscarBorradas(vueltaDe({ tipo: null, desde: 0, hecha_at: '2026-12-26T05:00:00Z' }), ahora)).toBe(true)
    expect(tocaBuscarBorradas(vueltaDe({ tipo: 'deal', desde: 50, hecha_at: '2026-12-26T11:00:00Z' }), ahora)).toBe(true)
  })
  it('si faltan demasiadas de golpe, no se da ninguna por borrada', () => {
    expect(faltanDemasiadas(3000, 2800)).toBe(false)
    expect(faltanDemasiadas(3000, 2600)).toBe(true)
    expect(faltanDemasiadas(100, 0)).toBe(true)
    expect(faltanDemasiadas(100, 130)).toBe(false)
  })
})

describe('los comentarios', () => {
  it('se piden con el nombre que Bitrix24 da a cada tipo', () => {
    expect(peticionDeComentarios('deal:12').cuerpo.filter).toEqual({ ENTITY_ID: 12, ENTITY_TYPE: 'deal' })
    expect(peticionDeComentarios('t1032:5', 50).cuerpo).toMatchObject({ filter: { ENTITY_ID: 5, ENTITY_TYPE: 'DYNAMIC_1032' }, start: 50 })
  })
  it('llegan sin las etiquetas de Bitrix24; los vacíos no entran', () => {
    const r = comentariosDe([
      { ID: '8', CREATED: '2026-01-02T10:00:00+01:00', AUTHOR_ID: '7', COMMENT: '[B]Llamar[/B] a [USER=7]Uno Inventado[/USER] [DISK FILE ID=n4]', FILES: { 4: { id: 4 } } },
      { ID: '7', CREATED: '2026-01-02T10:00:00+01:00', AUTHOR_ID: '7', COMMENT: '' },
      { ID: '6', CREATED: '', COMMENT: 'sin fecha' },
    ])
    expect(r).toEqual([{ id: '8', at: '2026-01-02T10:00:00+01:00', autor: '7', texto: 'Llamar a Uno Inventado', ficheros: 1 }])
  })
  it('se siguen pidiendo páginas solo hasta llegar a lo que ya estaba', () => {
    expect(quedanComentarios([{ ID: '9' }, { ID: '8' }], true, 0)).toBe(true)
    expect(quedanComentarios([{ ID: '9' }, { ID: '8' }], true, 8)).toBe(false)
    expect(quedanComentarios([{ ID: '9' }], false, 0)).toBe(false)
  })
})

describe('varias lecturas en una petición', () => {
  it('cada una con sus parámetros', () => {
    const l = loteDeLecturas({ f0: peticionDeComentarios('deal:12') })
    expect(l.halt).toBe(0)
    const [metodo, resto] = l.cmd.f0.split('?')
    expect(metodo).toBe('crm.timeline.comment.list')
    expect([...new URLSearchParams(resto)]).toEqual(expect.arrayContaining([['filter[ENTITY_ID]', '12'], ['filter[ENTITY_TYPE]', 'deal'], ['select[0]', 'ID'], ['order[ID]', 'DESC'], ['start', '0']]))
  })
  it('una que escriba no se llama, y la petición de varias solo sale por ahí', () => {
    const malo = ['crm', 'timeline', 'comment', 'add'].join('.') as MetodoDeLectura
    expect(() => loteDeLecturas({ x: { metodo: malo, cuerpo: {} } })).toThrow(/no es de lectura/)
    const t = readFileSync(join(__dirname, '../../../../../supabase/functions/conta-crm-bitrix-copia/index.ts'), 'utf8')
    expect(t.match(/batch\.json/g)).toHaveLength(1)
    expect(t).toMatch(/const cuerpo = loteDeLecturas\(ps\)/)
  })
})

describe('en pantalla', () => {
  it('un comentario sale en la línea de tiempo con su autor y sus ficheros', () => {
    const m = momentoDe({ id: 'a', registro_id: 'r', tipo: 'sistema', origen: 'copia_bitrix', at: '2026-01-02T09:00:00Z', datos: { comentario_bitrix: 8, texto: 'Llamar', autor: 'Uno Inventado', ficheros: 2 } }, new Map())
    expect(m).toMatchObject({ clase: 'crm', titulo: 'Comentario de Uno Inventado en Bitrix24', texto: 'Llamar\nLleva 2 ficheros, en Bitrix24.' })
    expect(m.importado).toBeUndefined()
  })
  it('la página de la copia dice qué se ha repasado y lo que no se ha podido', () => {
    const e = (ultima_pasada: Record<string, unknown> | null) => ({ copia: { ultima_pasada } }) as unknown as EstadoCopia
    expect(borradoYComentarios(e(null))).toEqual({ frases: [], avisos: [] })
    const r = borradoYComentarios(e({ borradas: { marcadas: 3, vuelven: 1, hecha_at: '2026-12-26T11:00:00Z', avisos: ['Contactos: no se entiende'] }, comentarios: { nuevos: 1200, fichas: 750, sin_mirar: 2000, avisos: [] } }))
    expect(r.frases[0]).toMatch(/26\/12.*12:00\. En esta pasada, 3 dadas por borradas y 1 que ha vuelto\./)
    expect(r.frases[1]).toBe('Comentarios de las fichas: 1.200 nuevos en esta pasada; quedan 1.250 fichas por mirar por primera vez.')
    expect(r.avisos).toEqual(['Contactos: no se entiende'])
  })
})
