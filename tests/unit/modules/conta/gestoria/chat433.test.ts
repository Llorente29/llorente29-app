// CHAT433 · Solo lee el chat 433, con un método que no marca ni escribe; para en lo ya guardado y no da vueltas.
import { describe, expect, it } from 'vitest'
import { CHAT, METODO, leerChat, mensajesDe, type Mensaje } from '../../../../../supabase/functions/conta-bitrix-leer/chat'

const sinEsperar = async () => {}

/** Un Bitrix24 de mentira con los mensajes 1..n; como el de verdad con FIRST_ID, da los posteriores, de más nuevo a más antiguo. */
function portal(n: number, o: { error?: string; caeEn?: number; lento?: boolean } = {}) {
  const pedidas: { url: string; cuerpo: Record<string, unknown> }[] = []
  const pedir = (async (url: string, init: { body: string }) => {
    const cuerpo = JSON.parse(init.body) as { FIRST_ID: number; LIMIT: number }
    pedidas.push({ url, cuerpo })
    if (o.caeEn === pedidas.length) throw new TypeError(`error sending request for url (${url})`)
    if (o.lento && pedidas.length === 1) return { ok: false, status: 503, json: async () => ({ error: 'QUERY_LIMIT_EXCEEDED' }) }
    if (o.error) return { ok: false, status: 403, json: async () => ({ error: o.error }) }
    const messages = []
    for (let id = cuerpo.FIRST_ID + 1; id <= n && messages.length < cuerpo.LIMIT; id++) messages.unshift({ id, author_id: 7, date: '2026-12-01T10:00:00+01:00', text: `mensaje ${id}` })
    return { ok: true, status: 200, json: async () => ({ result: { messages, users: [{ id: 7, name: 'Persona Inventada' }], files: [] } }) }
  }) as unknown as typeof fetch
  return { pedir, pedidas }
}

async function leer(p: ReturnType<typeof portal>, o: { desde?: number; hayTiempo?: () => boolean; guardados?: Mensaje[] } = {}) {
  const guardados = o.guardados ?? []
  const tramo = await leerChat(p.pedir, 'https://prueba.example/rest/1/secretodeprueba', {
    desde: o.desde ?? 1, esperar: sinEsperar, hayTiempo: o.hayTiempo ?? (() => true),
    guardar: async (m) => { guardados.push(...m) },
  })
  return { tramo, guardados }
}

describe('CHAT433', () => {
  it('lee hacia delante hasta el último, solo con ese método y ese chat', async () => {
    const p = portal(121)
    const { tramo, guardados } = await leer(p)
    expect(tramo).toEqual({ leidos: 120, sigue: null })
    expect(Math.max(...guardados.map((m) => m.mensaje_id))).toBe(121)
    expect(p.pedidas.every((x) => x.url.endsWith(`/${METODO}.json`) && x.cuerpo.DIALOG_ID === `chat${CHAT}` && Number(x.cuerpo.FIRST_ID) > 0)).toBe(true)
    expect(METODO).not.toMatch(/add|update|delete|read|send/i)
  })
  it('sin tiempo, dice por dónde seguir', async () => {
    const a = await leer(portal(120), { hayTiempo: () => false })
    expect(a.tramo.sigue).toBe(51)
  })
  it('una lectura cortada no deja huecos: se sigue desde el mayor guardado', async () => {
    const guardados: Mensaje[] = []
    await expect(leer(portal(200, { caeEn: 2 }), { guardados })).rejects.toThrow('conectar')
    await leer(portal(200), { guardados, desde: Math.max(...guardados.map((m) => m.mensaje_id)) })
    expect(new Set(guardados.map((m) => m.mensaje_id)).size).toBe(199)
  })
  it('un fallo de red no enseña la dirección, y si Bitrix24 pide calma se reintenta', async () => {
    const fallo = await leer(portal(5, { caeEn: 1 })).then(() => '', (e: Error) => e.message)
    expect(fallo).toBe('No se ha podido conectar con Bitrix24.')
    expect((await leer(portal(5, { lento: true }))).tramo.leidos).toBe(4)
    await expect(leer(portal(5, { error: 'ACCESS_ERROR' }))).rejects.toThrow('Bitrix24 no deja leer el chat: ACCESS_ERROR.')
  })
  it('saca autor, fecha y nombres de archivo', () => {
    expect(mensajesDe({ messages: [{ id: 3, author_id: 0, date: 'x', params: { FILE_ID: [9] } }], files: { 9: { id: 9, name: 'papel.pdf' } } }))
      .toEqual([{ mensaje_id: 3, autor: null, escrito_at: null, texto: '', archivos: ['papel.pdf'] }])
  })
})
