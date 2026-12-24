// supabase/functions/conta-bitrix-leer/chat.ts
//
// CHAT433 (24/12) · El chat interno donde el equipo de QBO apunta altas y bajas (Julio: «si accedes sería perfecto»).
// SOLO LEE Bitrix24, y solo ESE chat: el número va escrito aquí y no llega de fuera. im.dialog.messages.get no marca
// nada como leído (eso es im.dialog.read, que aquí no existe) ni avisa a nadie. Lo leído se guarda en
// conta_bitrix_chat_mensaje, que solo abre el servicio; fuera de la función salen números.

export const CUENTA_DEL_CHAT = 'f4e8032d-510a-4e57-914c-4b67732d8655'
export const CHAT = 433
export const METODO = 'im.dialog.messages.get'
const POR_PAGINA = 50
const ESPERA_MS = 500

export interface Mensaje {
  mensaje_id: number
  autor: string | null
  escrito_at: string | null
  texto: string
  archivos: string[]
}

type Crudo = Record<string, unknown>
const lista = (v: unknown): Crudo[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []) as Crudo[]

/** Los mensajes de una respuesta, con el nombre de quien escribe (0: un aviso de Bitrix24) y el de sus archivos. */
export function mensajesDe(result: Crudo): Mensaje[] {
  const autores = new Map(lista(result.users).map((u) => [Number(u.id), String(u.name ?? '')]))
  const archivos = new Map(lista(result.files).map((f) => [Number(f.id), String(f.name ?? '')]))
  return lista(result.messages).filter((m) => Number(m.id) > 0).map((m) => {
    const fecha = new Date(String(m.date ?? ''))
    const ids = (m.params as { FILE_ID?: unknown } | undefined)?.FILE_ID
    return {
      mensaje_id: Number(m.id),
      autor: autores.get(Number(m.author_id)) || null,
      escrito_at: Number.isNaN(fecha.getTime()) ? null : fecha.toISOString(),
      texto: String(m.text ?? ''),
      archivos: lista(ids).map((id) => archivos.get(Number(id)) ?? '').filter(Boolean),
    }
  })
}

export interface Tramo {
  leidos: number
  /** El mensaje más antiguo de este tramo, para seguir hacia atrás; null si ya no queda nada por leer. */
  sigue: number | null
}

/**
 * Lee de lo más nuevo hacia atrás y va guardando. Para al llegar a lo que ya estaba (`conocido`, el mayor guardado antes
 * de empezar) o al principio del chat. La primera página se relee siempre: recoge lo corregido hace poco.
 */
export async function leerChat(pedir: typeof fetch, url: string, o: {
  antes: number | null
  conocido: number
  guardar: (m: Mensaje[]) => Promise<void>
  esperar: (ms: number) => Promise<void>
  hayTiempo: () => boolean
}): Promise<Tramo> {
  let antes = o.antes
  let leidos = 0
  for (let pagina = 0; ; pagina++) {
    if (pagina > 0) await o.esperar(ESPERA_MS)
    const r = await pedir(`${url.trim().replace(/\/?$/, '/')}${METODO}.json`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ DIALOG_ID: `chat${CHAT}`, LIMIT: POR_PAGINA, ...(antes ? { LAST_ID: antes } : {}) }),
    })
    const d = await r.json().catch(() => null) as { result?: Crudo; error?: string } | null
    // Del error solo sale su código: nunca la dirección ni lo que diga el chat.
    if (!r.ok || !d?.result || d.error) throw new Error(`Bitrix24 no deja leer el chat: ${String(d?.error ?? `HTTP ${r.status}`).replace(/[^A-Za-z0-9_ ]/g, '').slice(0, 60)}.`)
    const mensajes = mensajesDe(d.result)
    if (!mensajes.length) return { leidos, sigue: null }
    const masAntiguo = Math.min(...mensajes.map((m) => m.mensaje_id))
    if (antes && masAntiguo >= antes) throw new Error('Bitrix24 repite los mismos mensajes: la lectura se para.')
    await o.guardar(mensajes)
    leidos += mensajes.length
    antes = masAntiguo
    if (masAntiguo <= o.conocido || mensajes.length < POR_PAGINA) return { leidos, sigue: null }
    if (!o.hayTiempo()) return { leidos, sigue: antes }
  }
}
