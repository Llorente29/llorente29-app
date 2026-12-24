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
  /** El mensaje por el que seguir hacia delante; null si ya se ha llegado al último. */
  sigue: number | null
}

/** Cuántos mensajes ya guardados se releen cada vez: recoge lo corregido hace poco. */
export const RELEIDOS = 50

/** Una página, con reintento si Bitrix24 pide ir más despacio. Del error solo sale su código: nunca la dirección ni el chat. */
async function pagina(pedir: typeof fetch, url: string, desde: number, esperar: (ms: number) => Promise<void>): Promise<Crudo> {
  for (let intento = 0; ; intento++) {
    let r: Response
    try {
      r = await pedir(`${url.trim().replace(/\/?$/, '/')}${METODO}.json`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ DIALOG_ID: `chat${CHAT}`, LIMIT: POR_PAGINA, FIRST_ID: desde }),
      })
    } catch {
      // El error de red de Deno lleva la dirección entera, con la clave: no se copia.
      throw new Error('No se ha podido conectar con Bitrix24.')
    }
    const d = await r.json().catch(() => null) as { result?: Crudo; error?: string } | null
    if ((r.status === 503 || d?.error === 'QUERY_LIMIT_EXCEEDED') && intento < 3) { await esperar(2000); continue }
    if (!r.ok || !d?.result || d.error) throw new Error(`Bitrix24 no deja leer el chat: ${String(d?.error ?? `HTTP ${r.status}`).replace(/[^A-Za-z0-9_ ]/g, '').slice(0, 60)}.`)
    return d.result
  }
}

/**
 * Lee hacia delante desde `desde` y va guardando, hasta que no llega nada nuevo. Hacia delante (FIRST_ID) por dos cosas:
 * sin él, Bitrix24 empieza por el primer no leído (y aquí no se marca nada como leído), y una lectura cortada no deja
 * huecos, porque el mayor guardado es siempre un punto seguro por el que seguir.
 */
export async function leerChat(pedir: typeof fetch, url: string, o: {
  desde: number
  guardar: (m: Mensaje[]) => Promise<void>
  esperar: (ms: number) => Promise<void>
  hayTiempo: () => boolean
}): Promise<Tramo> {
  let desde = o.desde
  let leidos = 0
  for (;;) {
    const mensajes = mensajesDe(await pagina(pedir, url, desde, o.esperar)).sort((a, b) => a.mensaje_id - b.mensaje_id)
    const ultimo = mensajes.at(-1)?.mensaje_id ?? 0
    if (ultimo <= desde) return { leidos, sigue: null }
    await o.guardar(mensajes)
    leidos += mensajes.length
    desde = ultimo
    if (!o.hayTiempo()) return { leidos, sigue: desde }
    await o.esperar(ESPERA_MS)
  }
}
