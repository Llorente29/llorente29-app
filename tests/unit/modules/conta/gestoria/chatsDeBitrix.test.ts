// CHB1 · Los chats de grupo de Bitrix24: solo se lee, nunca un directo, y ni se pierde ni se repite un mensaje.
import { describe, expect, it } from 'vitest'
import { copiarChat, DIRECTO, dialogoDe, type Fila, genteDe, LEEN, type Leer, lector, listar, listarDirectos, porQueNo, preparar } from '../../../../../supabase/functions/conta-bitrix-chats/copiar'
import { textoDelChatComun, textoDeMarcar, textoDeQuitar } from '../../../../../supabase/functions/conta-bitrix-suspension/plan'

const chat = (id: number, c: Fila = {}, extra: Fila = {}) => ({ id: `chat${id}`, type: 'chat', message: { id: id * 10, date: '2026-12-01T10:00:00+01:00' }, chat: { name: `Grupo ${id}`, message_type: 'C', type: 'chat', entity_type: '', ...c }, ...extra })
const m = (id: number, text = `mensaje ${id}`, extra: Fila = {}) => ({ id, author_id: 7, date: '2026-12-01T10:00:00+01:00', text, params: [], ...extra })

describe('CHB1 · qué se puede pedir', () => {
  it('ningún método escribe, avisa ni marca como leído', () => {
    for (const x of LEEN) expect(x).toMatch(/\.(list|get)$/)
  })
  it('un directo no se abre, y lo que no está en la lista no sale', async () => {
    const pedidas: string[] = []
    const leer = lector(async (u) => { pedidas.push(u); return { ok: true, status: 200, json: async () => ({ result: [] }) } }, 'https://prueba.example/rest/1/clave', async () => {})
    for (const DIALOG_ID of ['7', 'sg3', 'chat0', '', 'chat5; 7']) await expect(leer('im.dialog.messages.get', { DIALOG_ID })).rejects.toThrow('nunca un directo')
    await expect(leer('im.message.add' as never, { DIALOG_ID: 'chat5' })).rejects.toThrow('solo se lee')
    expect(pedidas).toEqual([])
  })
  it('un error no enseña la dirección, que es la llave', async () => {
    const leer = lector(async (u) => ({ ok: false, status: 403, json: async () => ({ error: `ACCESS_ERROR ${u}` }) }), 'https://prueba.example/rest/1/clavesecreta', async () => {})
    await expect(leer('im.recent.list', { SKIP_DIALOG: 'Y' })).rejects.toThrow(/^(?!.*:\/\/).*ACCESS_ERROR/)
  })
})

describe('CHB1 · qué chats entran', () => {
  it('los de grupo sí; directos, de tareas, canales abiertos y lo demás, no', () => {
    expect([chat(1), chat(2, { message_type: 'O', type: 'open' }), chat(3, { type: 'general', message_type: 'O' }), chat(4, { entity_type: 'SONET_GROUP' })].map(porQueNo)).toEqual([null, null, null, null])
    expect(porQueNo({ id: 7, type: 'user', user: {} })).toBe('directo')
    expect(porQueNo(chat(5, { message_type: 'P', type: 'private' }))).toBe('directo')
    expect(porQueNo(chat(6, { entity_type: 'TASKS_TASK' }))).toBe('de_tarea')
    expect(porQueNo(chat(7, { entity_type: 'LINES', message_type: 'L' }))).toBe('canal_abierto')
    expect(porQueNo(chat(8, { message_type: 'A' }))).toBe('otro')
  })
  it('la lista entera sigue hasta el final; la de cada minuto, solo la primera página', async () => {
    const paginas = [[chat(1), chat(2)], [chat(2), chat(3)], []]
    const pedidas: Fila[] = []
    const leer: Leer = async (_x, c) => { pedidas.push(c); const i = Number(c.OFFSET) / 200; return { items: paginas[i], hasMore: i < 2 } }
    const l = await listar(leer, true)
    expect([l.entera, l.chats.map((c) => c.id)]).toEqual([true, [1, 2, 3]])
    expect(pedidas.every((c) => c.SKIP_DIALOG === 'Y' && c.SKIP_OPENLINES === 'Y')).toBe(true)
    expect((await listar(leer, false)).chats.map((c) => c.id)).toEqual([1, 2])
  })
  it('la gente, con más de una página', async () => {
    const leer: Leer = async (_x, c) => Array.from({ length: 230 }, (_v, i) => ({ id: i + 1 })).filter((u) => u.id > Number(c.LAST_ID)).slice(0, 200)
    expect((await genteDe(leer, 5)).length).toBe(230)
  })
})

describe('CHB1 · los mensajes', () => {
  it('copia hacia delante sin perder ni repetir, y sigue donde se quedó', async () => {
    const todos = Array.from({ length: 120 }, (_v, i) => m(i + 5))
    const leer: Leer = async (_x, c) => ({ messages: todos.filter((x) => x.id > Number(c.FIRST_ID)).slice(0, 50).reverse(), users: [{ id: 7, name: 'Persona Inventada' }], files: [] })
    const guardados: string[] = []; let leido = 0; let vueltas = 0
    const guardar = async (x: Fila[], hasta: number) => { guardados.push(...x.map((y) => String(y.id))); leido = hasta; return x.length }
    const a = await copiarChat(leer, 5, { desde: 0, cobros: false, hayTiempo: () => vueltas++ < 1, guardar })
    expect([a.alDia, leido]).toEqual([false, 54])
    expect((await copiarChat(leer, 5, { desde: leido, cobros: false, hayTiempo: () => true, guardar })).alDia).toBe(true)
    expect(guardados).toEqual(todos.map((x) => String(x.id)))
  })
  it('en «Cobros» no entran los avisos que Sumied ya escribió en el suyo; lo que dice la gente, sí', () => {
    const cliente = 'Cliente Inventado SL'
    const suyos = [textoDeMarcar({ cliente, deudaCent: 12345, desde: '2026-12-18T10:00:00Z' }),
      textoDeQuitar({ cliente, como: 'a_mano', motivo: 'x', cuando: '2026-12-19T10:00:00Z' }), textoDeQuitar({ cliente, como: 'pago', motivo: null, cuando: '2026-12-19T10:00:00Z' })]
      .map((t, i) => m(i + 1, textoDelChatComun(cliente, t, { texto: '[USER=7]Persona Inventada[/USER]' })))
    const r = { messages: [...suyos, m(9, 'Ya ha pagado, lo he visto en el banco')], users: [], files: [] }
    expect(preparar(r, true)).toMatchObject({ hasta: 9, repetidos: 3, mensajes: [{ id: '9' }] })
    expect(preparar(r, false).mensajes.length).toBe(4)
  })
  it('un archivo va con su mensaje; el que no cabe se dice y no se pide', () => {
    const r = preparar({ messages: [m(3, '', { params: { FILE_ID: [70, 71] } })], users: [], files: [{ id: 70, name: 'nota.pdf', size: 1000 }, { id: 71, name: 'video.mp4', size: 90 * 1_048_576 }] }, false)
    expect(r.mensajes[0].archivos).toEqual([{ id: '70', nombre: 'nota.pdf' }])
    expect(r.mensajes[0].texto).toBe('Archivo adjunto\n«video.mp4» sigue solo en Bitrix24: pesa 90 MB.')
  })
  it('un mensaje borrado allí no entra, pero no para la copia', () => {
    expect(preparar({ messages: [m(4, 'x', { params: { IS_DELETED: 'Y' } })] }, false)).toEqual({ hasta: 4, repetidos: 0, mensajes: [] })
  })
})

describe('CHB2 · los directos, solo los del dueño de la conexión', () => {
  const con = (id: number, u: Fila = {}) => ({ id, type: 'user', title: `Persona ${id}`, message: { id: id * 10, date: '2026-12-01T10:00:00+01:00' }, user: { id, name: `Persona ${id}`, bot: false, connector: false, ...u } })
  const conRed = (dueno: string | null) => {
    const pedidas: string[] = []
    return { pedidas, leer: lector(async (u) => { pedidas.push(u); return { ok: true, status: 200, json: async () => ({ result: [] }) } }, 'https://prueba.example/rest/1/clave', async () => {}, dueno) }
  }
  it('sin dueño comprobado no sale ni la lista ni una conversación', async () => {
    const { leer, pedidas } = conRed(null)
    await expect(leer('im.recent.list', { SKIP_CHAT: 'Y' })).rejects.toThrow('no se piden')
    await expect(leer('im.dialog.messages.get', { DIALOG_ID: '7' })).rejects.toThrow('nunca un directo')
    expect(pedidas).toEqual([])
  })
  it('con él se abre la otra persona; ni uno mismo ni algo raro; y sigue sin escribir', async () => {
    const { leer, pedidas } = conRed('1')
    await leer('im.dialog.messages.get', { DIALOG_ID: '7' })
    for (const DIALOG_ID of ['1', 'sg3', '', '7; 8']) await expect(leer('im.dialog.messages.get', { DIALOG_ID })).rejects.toThrow('nunca un directo')
    await expect(leer('im.message.add' as never, { DIALOG_ID: '7' })).rejects.toThrow('solo se lee')
    expect(pedidas.length).toBe(1)
  })
  it('entran las personas; robots, clientes de canales, uno mismo, grupos y conversaciones vacías, no', async () => {
    const leer: Leer = async () => ({ items: [con(7), con(1), con(8, { bot: true }), con(9, { connector: true }), chat(5), { ...con(10), message: { id: 0 } }], hasMore: false })
    const l = await listarDirectos(leer, '1', true)
    expect(l.chats).toEqual([{ con: '7', id: DIRECTO + 7, titulo: 'Persona 7', clase: 'directo', ultimo: 70, at: '2026-12-01T10:00:00+01:00' }])
    expect(l.fuera).toEqual({ conmigo: 1, robot: 1, canal_abierto: 1, grupo: 1, sin_mensajes: 1 })
  })
  it('cada uno se abre por su nombre', () => {
    expect([dialogoDe(DIRECTO + 7), dialogoDe(7)]).toEqual(['7', 'chat7'])
  })
})
