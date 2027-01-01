// tests/unit/modules/conta/crm/correoPunto.test.ts
//
// 1/01 · Correo del CRM · DÓNDE SE QUEDA LA LECTURA de un buzón. Antes, un buzón sin historyId con más de 200 correos en 30 días releía siempre
// los mismos 200 y no guardaba nunca el punto. Ahora se lee de lo más viejo a lo más nuevo y el punto solo avanza con lo ya leído.
// Un Gmail simulado (profile, messages.list con after: y páginas, history.list con startHistoryId) con correos inventados. La vuelta del servidor
// se repite con las MISMAS funciones que usa index.ts (idsNuevos y siguientePunto), y se comprueba que NINGÚN correo se queda sin leer.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const AHORA = 4_000_000 // segundos; los correos de estas pruebas caen dentro de los últimos 30 días
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(AHORA * 1000)) })
afterEach(() => { vi.useRealTimers() })
import {
  ATASCO, elegirRegistros, idsNuevos, MENSAJES_POR_VUELTA, segundoLeido, siguientePunto, type PuntoBuzon,
} from '../../../../../supabase/functions/conta-crm-correo-gmail/correo'

interface Correo { id: string; seg: number }

/** Un Gmail simulado. Cada correo que llega sube el historyId y deja un registro de historial. */
class GmailSim {
  correos: Correo[]
  historial: { id: number; ids: string[] }[] = []
  historyId = 1000
  caducado = false
  listados = 0
  /** Posiciones (en orden creciente) de dos correos que Gmail entrega cambiados. */
  desorden: [number, number] | null = null
  constructor(correos: Correo[]) { this.correos = [...correos] }
  llega(c: Correo) { this.correos.push(c); this.historyId += 10; this.historial.push({ id: this.historyId, ids: [c.id] }) }
  fetch = (async (url: string) => {
    const u = new URL(url)
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } })
    if (u.pathname.endsWith('/profile')) return json({ historyId: String(this.historyId) })
    if (u.pathname.endsWith('/history')) {
      if (this.caducado) return json({ error: { message: 'Requested entity was not found.' } }, 404)
      const desde = Number(u.searchParams.get('startHistoryId'))
      return json({ history: this.historial.filter((h) => h.id > desde).map((h) => ({ id: String(h.id), messagesAdded: h.ids.map((id) => ({ message: { id } })) })) })
    }
    if (u.pathname.endsWith('/messages')) {
      const q = u.searchParams.get('q') ?? ''
      const despues = Number(/after:(-?\d+)/.exec(q)?.[1] ?? -Infinity)
      const antes = Number(/before:(\d+)/.exec(q)?.[1] ?? Infinity)
      this.listados++
      const visibles = this.correos.filter((c) => c.seg > despues && c.seg < antes).sort((a, b) => b.seg - a.seg) // Gmail: del más nuevo al más viejo
      if (this.desorden && visibles.length > Math.max(...this.desorden)) { const [a, b] = this.desorden; const n = visibles.length; [visibles[n - 1 - a], visibles[n - 1 - b]] = [visibles[n - 1 - b], visibles[n - 1 - a]] }
      const desdeP = Number(u.searchParams.get('pageToken') ?? 0)
      const pagina = visibles.slice(desdeP, desdeP + 500)
      return json({ messages: pagina.map((c) => ({ id: c.id })), ...(desdeP + 500 < visibles.length ? { nextPageToken: String(desdeP + 500) } : {}) })
    }
    return json({}, 404)
  }) as unknown as typeof fetch
}

/** Una vuelta del servidor: lee la tanda y guarda el punto que toca, con las mismas funciones que index.ts. */
async function vuelta(g: GmailSim, bz: PuntoBuzon & { sincro_error: string | null }) {
  const tamano = bz.sincro_error === ATASCO ? MENSAJES_POR_VUELTA * 5 : MENSAJES_POR_VUELTA
  const t = await idsNuevos(g.fetch, 'token', bz.history_id, bz.sincro_cursor, tamano)
  const seg = new Map(g.correos.map((c) => [c.id, c.seg]))
  const { campos, atascado } = siguientePunto(bz, t, t.ids.map((id) => (seg.get(id) ?? 0) * 1000))
  Object.assign(bz, campos, { sincro_error: atascado ? ATASCO : null })
  return t
}

const nuevoBuzon = (): PuntoBuzon & { sincro_error: string | null } => ({ history_id: null, sincro_cursor: null, sincro_hasta: null, sincro_error: null })
const correos = (n: number, desde = 1_500_000, paso = 60): Correo[] => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, seg: desde + i * paso }))

/** Vueltas hasta que una deja el buzón con su historyId y sin cursor (y alguna más, para ver lo que llegue después). */
async function hastaElFinal(g: GmailSim, bz: ReturnType<typeof nuevoBuzon>, leidos: Set<string>, enMedio?: (vuelta: number) => void, max = 60) {
  let n = 0
  while (n < max) {
    enMedio?.(n)
    const t = await vuelta(g, bz)
    t.ids.forEach((id) => leidos.add(id))
    n++
    if (t.completo && bz.sincro_cursor == null && n > 0) break
  }
  return n
}

describe('correo · el punto de lectura de un buzón', () => {
  it('sin historyId y con más de 400 correos, los lee TODOS en tres vueltas y acaba con su historyId, sin cursor ni marca', async () => {
    const g = new GmailSim(correos(MENSAJES_POR_VUELTA * 2 + 37))
    const bz = nuevoBuzon(); const leidos = new Set<string>()
    const n = await hastaElFinal(g, bz, leidos)
    expect(n).toBeLessThanOrEqual(4)
    expect(leidos.size).toBe(MENSAJES_POR_VUELTA * 2 + 37)
    expect(bz).toMatchObject({ history_id: '1000', sincro_cursor: null, sincro_hasta: null, sincro_error: null })
  })
  it('lo que llega MIENTRAS se pone al día entra: el punto final es el historyId de la PRIMERA vuelta', async () => {
    const g = new GmailSim(correos(MENSAJES_POR_VUELTA * 2 + 10))
    const bz = nuevoBuzon(); const leidos = new Set<string>()
    await hastaElFinal(g, bz, leidos, (v) => {
      if (v === 1) { g.llega({ id: 'nuevo1', seg: 2_000_000 }); g.llega({ id: 'viejo-importado', seg: 1_000_010 }) } // uno reciente y otro importado con fecha antigua, por debajo del cursor
    })
    expect(bz.history_id).toBe('1000') // el de antes de empezar, no el de la última vuelta
    // La vuelta siguiente, ya con historial, recoge lo que llegó durante la puesta al día.
    const t = await vuelta(g, bz)
    t.ids.forEach((id) => leidos.add(id))
    expect(leidos.has('nuevo1')).toBe(true)
    expect(leidos.has('viejo-importado')).toBe(true)
    expect(bz.history_id).toBe(String(g.historyId))
  })
  it('con historyId y más de 200 en el historial, avanza registro a registro y no relee los mismos 200', async () => {
    const g = new GmailSim([])
    for (let i = 0; i < 5; i++) for (let j = 0; j < 70; j++) g.llega({ id: `h${i}_${j}`, seg: 2_000_000 + i * 100 + j })
    const bz = nuevoBuzon(); bz.history_id = '1000'
    const leidos = new Set<string>(); let n = 0
    while (n++ < 20) { const t = await vuelta(g, bz); t.ids.forEach((id) => leidos.add(id)); if (t.completo) break }
    expect(leidos.size).toBe(350)
    expect(bz.history_id).toBe(String(g.historyId))
    expect(n).toBeLessThan(8)
  })
  it('historyId caducado (404) con más de 200 correos: NO se atasca; lee los 30 días en tandas y acaba con historyId', async () => {
    const g = new GmailSim(correos(450)); g.caducado = true
    const bz = nuevoBuzon(); bz.history_id = '500'
    const leidos = new Set<string>()
    const n = await hastaElFinal(g, bz, leidos, (v) => { if (v === 1) g.caducado = false })
    expect(leidos.size).toBe(450)
    expect(n).toBeLessThanOrEqual(5)
    expect(bz.history_id).toBe('1000')
    expect(bz.sincro_cursor).toBeNull()
    expect(bz.sincro_hasta).toBeNull()
  })
  it('más correos en un mismo segundo que una tanda: lo dice (sincro_error) y la vuelta siguiente lee una tanda mayor; acaba leyendo todo', async () => {
    const g = new GmailSim([...Array.from({ length: 250 }, (_, i) => ({ id: `s${i}`, seg: 1_500_000 })), { id: 'despues', seg: 1_600_000 }])
    const bz = nuevoBuzon(); const leidos = new Set<string>()
    const a = await vuelta(g, bz); a.ids.forEach((id) => leidos.add(id))
    expect(a.completo).toBe(false)
    const b = await vuelta(g, bz); b.ids.forEach((id) => leidos.add(id)) // vuelve a dar los mismos 200: el cursor no avanza
    expect(b.completo).toBe(false)
    expect(bz.sincro_error).toBe(ATASCO)
    const c = await vuelta(g, bz); c.ids.forEach((id) => leidos.add(id)) // tanda mayor
    expect(c.completo).toBe(true)
    expect(leidos.size).toBe(251)
    expect(bz).toMatchObject({ history_id: '1000', sincro_cursor: null, sincro_error: null })
  })
  it('el cursor nunca retrocede mientras se pone al día', async () => {
    const g = new GmailSim(correos(MENSAJES_POR_VUELTA * 3))
    const bz = nuevoBuzon(); const cursores: number[] = []
    for (let i = 0; i < 3; i++) { await vuelta(g, bz); if (bz.sincro_cursor != null) cursores.push(bz.sincro_cursor) }
    expect([...cursores].sort((a, b) => a - b)).toEqual(cursores)
    expect(new Set(cursores).size).toBe(cursores.length)
  })
  it('con fechas desordenadas el cursor avanza con margen y acaba leyendo todo, también con más de 1.000 correos', async () => {
    const g = new GmailSim(correos(3000, 1_500_000, 60)); g.desorden = [50, 51]
    const bz = nuevoBuzon(); const leidos = new Set<string>()
    const n = await hastaElFinal(g, bz, leidos, undefined, 40)
    expect(n).toBeLessThan(40)
    expect(leidos.size).toBe(3000)
    expect(bz).toMatchObject({ history_id: '1000', sincro_cursor: null })
  })
  it('si Gmail no da historyId en el perfil, no se borra el que había', () => {
    const t = { ids: [], quedan: 0, hasta: null, completo: true, siguiente: null, caducado: false }
    expect(siguientePunto({ history_id: '777', sincro_cursor: null, sincro_hasta: null }, t, []).campos).toMatchObject({ history_id: '777' })
  })
  it('una ventana de días sin correo no atasca: el cursor avanza por el tiempo mirado', async () => {
    const g = new GmailSim([{ id: 'a', seg: 1_500_100 }, { id: 'b', seg: 3_900_000 }])
    const bz = nuevoBuzon(); const leidos = new Set<string>()
    const n = await hastaElFinal(g, bz, leidos)
    expect(n).toBeLessThanOrEqual(2)
    expect(leidos).toEqual(new Set(['a', 'b']))
    expect(bz.history_id).toBe('1000')
  })
  it('cada vuelta lista pocas páginas, no todo lo que queda de los 30 días', async () => {
    const g = new GmailSim(correos(6000, 1_500_000, 300))
    const bz = nuevoBuzon()
    await vuelta(g, bz)
    expect(g.listados).toBeLessThanOrEqual(24)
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
