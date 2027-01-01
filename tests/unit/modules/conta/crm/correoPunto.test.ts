// tests/unit/modules/conta/crm/correoPunto.test.ts
//
// 1/01 · Correo del CRM · DÓNDE SE QUEDA LA LECTURA de un buzón. Antes, un buzón sin historyId con más de 200 correos en 30 días releía siempre
// los mismos 200 y no guardaba nunca el punto. Ahora se lee de lo más viejo a lo más nuevo y el punto solo avanza con lo ya leído.
// Un Gmail simulado (users.messages.list / users.history.list / profile) con correos inventados; se repite la vuelta como la repite el servidor.

import { describe, expect, it } from 'vitest'
import {
  elegirRegistros, idsNuevos, MENSAJES_POR_VUELTA, segundoLeido, TOPE_LISTADO,
} from '../../../../../supabase/functions/conta-crm-correo-gmail/correo'

/** Un Gmail simulado: correos con su segundo de llegada, un historial y un historyId de perfil. */
function gmailSimulado(correos: { id: string; seg: number }[], opts: { perfil?: string; historial?: { id: string; ids: string[] }[]; historialCaducado?: boolean } = {}) {
  const llamadas: string[] = []
  const f = (async (url: string) => {
    llamadas.push(url)
    const u = new URL(url)
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } })
    if (u.pathname.endsWith('/profile')) return json({ historyId: opts.perfil ?? '900' })
    if (u.pathname.endsWith('/history')) {
      if (opts.historialCaducado) return json({ error: { message: 'Requested entity was not found.' } }, 404)
      return json({ history: (opts.historial ?? []).map((h) => ({ id: h.id, messagesAdded: h.ids.map((id) => ({ message: { id } })) })) })
    }
    if (u.pathname.endsWith('/messages')) {
      const q = u.searchParams.get('q') ?? ''
      const despues = Number(/after:(\d+)/.exec(q)?.[1] ?? 0)
      const visibles = correos.filter((c) => c.seg > despues).sort((a, b) => b.seg - a.seg) // Gmail: del más nuevo al más viejo
      return json({ messages: visibles.map((c) => ({ id: c.id })) })
    }
    return json({}, 404)
  }) as unknown as typeof fetch
  return { f, llamadas }
}

/** Como hace el servidor: lee la tanda y guarda el punto que toca, vuelta tras vuelta, hasta que queda completo. */
async function ponerseAlDia(correos: { id: string; seg: number }[], maxVueltas = 50) {
  const porSegundo = new Map(correos.map((c) => [c.id, c.seg]))
  let historyId: string | null = null
  let cursor: number | null = null
  const leidos: string[] = []
  let vueltas = 0
  const g = gmailSimulado(correos)
  while (vueltas++ < maxVueltas) {
    const t = await idsNuevos(g.f, 'token', historyId, cursor)
    leidos.push(...t.ids)
    if (t.completo) { historyId = t.hasta; cursor = null; break }
    const nuevo = segundoLeido(t.ids.map((id) => (porSegundo.get(id) ?? 0) * 1000))
    if (nuevo != null && nuevo > (cursor ?? 0)) cursor = nuevo
  }
  return { historyId, cursor, leidos, vueltas }
}

const correos = (n: number, desde = 1_000_000) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, seg: desde + i * 60 }))

describe('correo · el punto de lectura de un buzón', () => {
  it('con más de 200 correos sin historyId, los lee TODOS, de 200 en 200, y acaba guardando el historyId', async () => {
    const todos = correos(MENSAJES_POR_VUELTA * 2 + 37)
    const r = await ponerseAlDia(todos)
    expect(new Set(r.leidos)).toEqual(new Set(todos.map((c) => c.id)))
    expect(r.historyId).toBe('900')
    expect(r.cursor).toBeNull()
    expect(r.vueltas).toBe(3)
  })
  it('cada vuelta lee lo más viejo que falta y el cursor no retrocede', async () => {
    const todos = correos(MENSAJES_POR_VUELTA + 50)
    const g = gmailSimulado(todos)
    const a = await idsNuevos(g.f, 't', null, null)
    expect(a.completo).toBe(false)
    expect(a.ids).toHaveLength(MENSAJES_POR_VUELTA)
    expect(a.ids[0]).toBe('m0') // el más viejo primero
    expect(a.quedan).toBe(50)
    const cursor = segundoLeido(a.ids.map((id) => todos.find((c) => c.id === id)!.seg * 1000))!
    const b = await idsNuevos(g.f, 't', null, cursor)
    expect(b.completo).toBe(true)
    expect(b.ids.at(-1)).toBe(`m${MENSAJES_POR_VUELTA + 49}`)
    expect(b.ids).toContain(`m${MENSAJES_POR_VUELTA - 1}`) // el último de la vuelta anterior se repite (no hace daño, no se pierde)
  })
  it('lo que llega mientras se pone al día entra: el punto es el historyId de ANTES de listar, y lo nuevo queda por encima del cursor', async () => {
    const todos = correos(MENSAJES_POR_VUELTA + 10)
    const g = gmailSimulado(todos, { perfil: '777' })
    const t = await idsNuevos(g.f, 't', null, null)
    expect(t.hasta).toBe('777')
    expect(g.llamadas[0]).toContain('/profile') // se pide el perfil ANTES de listar
    expect(g.llamadas[1]).toContain('/messages')
  })
  it('con historyId y pocos registros, los lee todos y deja el historyId del perfil como punto', async () => {
    const g = gmailSimulado([], { perfil: '950', historial: [{ id: '910', ids: ['a', 'b'] }, { id: '920', ids: ['c'] }] })
    const t = await idsNuevos(g.f, 't', '900')
    expect(t.ids).toEqual(['a', 'b', 'c'])
    expect(t.completo).toBe(true)
    expect(t.hasta).toBe('950')
  })
  it('con historyId y más de 200 en el historial, avanza registro a registro (no relee los mismos 200)', async () => {
    const historial = Array.from({ length: 5 }, (_, i) => ({ id: String(910 + i * 10), ids: Array.from({ length: 70 }, (_, j) => `h${i}_${j}`) }))
    const g = gmailSimulado([], { perfil: '999', historial })
    const a = await idsNuevos(g.f, 't', '900')
    expect(a.completo).toBe(false)
    expect(a.ids).toHaveLength(140) // dos registros de 70: un tercero pasaría de 200
    expect(a.siguiente).toBe('920')
    const b = await idsNuevos(gmailSimulado([], { perfil: '999', historial: historial.slice(2) }).f, 't', '920')
    expect(b.ids).toHaveLength(140)
    expect(b.siguiente).toBe('940')
  })
  it('si Gmail dice que el historyId caducó, vuelve a los 30 días con su cursor y no guarda historyId hasta terminar', async () => {
    const todos = correos(MENSAJES_POR_VUELTA + 5)
    const g = gmailSimulado(todos, { historialCaducado: true })
    const t = await idsNuevos(g.f, 't', '100', 123)
    expect(t.completo).toBe(false)
    expect(t.ids).toHaveLength(MENSAJES_POR_VUELTA)
    const lista = g.llamadas.find((l) => l.includes('/messages'))!
    expect(decodeURIComponent(lista)).toContain('newer_than:30d')
    expect(decodeURIComponent(lista)).not.toContain('after:123') // el cursor de antes no vale: se empieza de cero
  })
  it('si hay más correos en 30 días de los que se pueden listar, falla en voz alta en vez de dejar huecos', async () => {
    const muchos = correos(TOPE_LISTADO + 1)
    const g = gmailSimulado(muchos)
    // Un Gmail que pagina de 500 en 500 con su pageToken, como el de verdad.
    const f = (async (url: string) => {
      const r = await g.f(url)
      if (!url.includes('/messages')) return r
      const cuerpo = await r.json() as { messages: { id: string }[] }
      const desde = Number(new URL(url).searchParams.get('pageToken') ?? 0)
      const pagina = cuerpo.messages.slice(desde, desde + 500)
      const hayMas = desde + 500 < cuerpo.messages.length
      return new Response(JSON.stringify({ messages: pagina, ...(hayMas ? { nextPageToken: String(desde + 500) } : {}) }), { status: 200 })
    }) as unknown as typeof fetch
    await expect(idsNuevos(f, 't', null, null)).rejects.toThrow(/sin dejar huecos/)
  })
})

describe('correo · piso: no traer lo de antes de conectar', () => {
  it('un buzón con correo guardado se pone al día desde su piso, no desde hace 30 días; uno sin nada, desde hace 30 días', async () => {
    const todos = correos(50, 1_000_000)
    const g = gmailSimulado(todos)
    const conPiso = await idsNuevos(g.f, 't', null, null, 1_000_000 + 60 * 20 - 1)
    expect(conPiso.ids[0]).toBe('m20') // lo anterior al piso no se trae
    expect(conPiso.ids).toHaveLength(30)
    const sinPiso = await idsNuevos(g.f, 't', null, null, null)
    expect(sinPiso.ids).toHaveLength(50)
  })
  it('con el historyId caducado también respeta el piso', async () => {
    const todos = correos(50, 1_000_000)
    const g = gmailSimulado(todos, { historialCaducado: true })
    const t = await idsNuevos(g.f, 't', '100', null, 1_000_000 + 60 * 40 - 1)
    expect(t.ids[0]).toBe('m40')
  })
})

describe('correo · elegirRegistros y segundoLeido', () => {
  it('siempre coge el primer registro, aunque pase del tope, y corta antes de pasarse', () => {
    const r = [{ ids: Array(250).fill('x') }, { ids: ['y'] }]
    expect(elegirRegistros(r, 200)).toEqual({ registros: [r[0]], completo: false })
    const s = [{ ids: ['a'] }, { ids: ['b'] }]
    expect(elegirRegistros(s, 200)).toEqual({ registros: s, completo: true })
    expect(elegirRegistros([], 200)).toEqual({ registros: [], completo: true })
  })
  it('el segundo leído es el del correo más nuevo menos uno; sin fechas, nada', () => {
    expect(segundoLeido([1_000_000_000, 5_000_000_000, 3_000_000_000])).toBe(4_999_999)
    expect(segundoLeido([])).toBeNull()
    expect(segundoLeido([Number.NaN, 0])).toBeNull()
  })
})
