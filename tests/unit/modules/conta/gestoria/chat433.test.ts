// CHAT433 · Solo lee el chat 433, con un método que no marca ni escribe; para en lo ya guardado y no da vueltas.
import { describe, expect, it } from 'vitest'
import { CHAT, METODO, leerChat, mensajesDe, type Mensaje } from '../../../../../supabase/functions/conta-bitrix-leer/chat'

const sinEsperar = async () => {}

/** Un Bitrix24 de mentira con los mensajes 1..n; como el de verdad, da los anteriores a LAST_ID, de más nuevo a más antiguo. */
function portal(n: number, o: { error?: string; repite?: boolean } = {}) {
  const pedidas: { url: string; cuerpo: Record<string, unknown> }[] = []
  const pedir = (async (url: string, init: { body: string }) => {
    const cuerpo = JSON.parse(init.body) as { LAST_ID?: number; LIMIT: number }
    pedidas.push({ url, cuerpo })
    if (o.error) return { ok: false, status: 403, json: async () => ({ error: o.error }) }
    const desde = o.repite ? n : Math.min(cuerpo.LAST_ID ? cuerpo.LAST_ID - 1 : n, n)
    const messages = []
    for (let id = desde; id > 0 && messages.length < cuerpo.LIMIT; id--) messages.push({ id, author_id: 7, date: '2026-12-01T10:00:00+01:00', text: `mensaje ${id}` })
    return { ok: true, status: 200, json: async () => ({ result: { messages, users: [{ id: 7, name: 'Persona Inventada' }], files: [] } }) }
  }) as unknown as typeof fetch
  return { pedir, pedidas }
}

async function leer(p: ReturnType<typeof portal>, o: { antes?: number; conocido?: number; hayTiempo?: () => boolean } = {}) {
  const guardados: Mensaje[] = []
  const tramo = await leerChat(p.pedir, 'https://prueba.example/rest/1/clave', {
    antes: o.antes ?? null, conocido: o.conocido ?? 0, esperar: sinEsperar, hayTiempo: o.hayTiempo ?? (() => true),
    guardar: async (m) => { guardados.push(...m) },
  })
  return { tramo, guardados }
}

describe('CHAT433', () => {
  it('lee el chat entero la primera vez, solo con ese método y ese chat', async () => {
    const p = portal(120)
    const { tramo, guardados } = await leer(p)
    expect(tramo).toEqual({ leidos: 120, sigue: null })
    expect(new Set(guardados.map((m) => m.mensaje_id)).size).toBe(120)
    expect(p.pedidas.every((x) => x.url.endsWith(`/${METODO}.json`) && x.cuerpo.DIALOG_ID === `chat${CHAT}`)).toBe(true)
    expect(METODO).not.toMatch(/add|update|delete|read|send/i)
  })
  it('para al llegar a lo que ya estaba', async () => {
    const p = portal(500)
    await leer(p, { conocido: 480 })
    expect(p.pedidas).toHaveLength(1)
  })
  it('sin tiempo, dice por dónde seguir, y siguiendo no se salta ninguno', async () => {
    const a = await leer(portal(120), { hayTiempo: () => false })
    expect(a.tramo.sigue).toBe(71)
    const b = await leer(portal(120), { antes: 71 })
    expect(a.guardados.length + b.guardados.length).toBe(120)
  })
  it('si Bitrix24 no deja o repite, falla sin contar nada del chat', async () => {
    await expect(leer(portal(5, { error: 'ACCESS_ERROR' }))).rejects.toThrow('Bitrix24 no deja leer el chat: ACCESS_ERROR.')
    await expect(leer(portal(60, { repite: true }))).rejects.toThrow('repite')
  })
  it('saca autor, fecha y nombres de archivo', () => {
    expect(mensajesDe({ messages: [{ id: 3, author_id: 0, date: 'x', params: { FILE_ID: [9] } }], files: { 9: { id: 9, name: 'papel.pdf' } } }))
      .toEqual([{ mensaje_id: 3, autor: null, escrito_at: null, texto: '', archivos: ['papel.pdf'] }])
  })
})
