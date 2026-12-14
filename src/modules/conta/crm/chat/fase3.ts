// src/modules/conta/crm/chat/fase3.ts
//
// CRM22 · Chat interno, fase 3: lo que la pantalla pide a la base y a las funciones, y la lógica pura (la prueban las
// unitarias). Regla 40: conta_crm_chat_resumen_ultimo, conta_crm_push_clave, conta_crm_push_suscribir,
// conta_crm_push_quitar, conta_crm_push_probar y las funciones conta-crm-chat-resumen y conta-crm-push se comprobaron
// contra 20261214T1745_crm22_chat3.sql y supabase/functions de esta rama.
//   · Resumen con IA: resumir() (lo reciente, la semana, un hilo o lo pendiente) y el último que pedí.
//   · Avisos en el móvil: encender, apagar y probar en este dispositivo (push web; en iPhone, con Sumied en la
//     pantalla de inicio).
//   · Notas de voz: el formato que graba este navegador, el nombre del archivo y la duración.
import { supabase } from '@/lib/supabase'
import { hayBase, rpc } from '@/modules/conta/services/bd'
import { diaYHora } from '@/lib/fechas'

export type ModoResumen = 'reciente' | 'semana' | 'hilo' | 'pendiente'
export interface Pendiente { para: string; que: string; para_mi: boolean; mensaje_id: string | null; chat_id: string | null; cuando: string | null }
export interface ResultadoResumen { resumen: string; decisiones: string[]; pendientes: Pendiente[]; preguntas: string[] }
export interface Resumen { id: string | null; resultado: ResultadoResumen; mensajes: number; recortados?: number; creado_at: string }

async function invocar<T>(funcion: string, cuerpo: Record<string, unknown>, porDefecto: string): Promise<T> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke(funcion, { body: cuerpo })
  if (error) {
    let texto = porDefecto
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.texto) texto = j.texto } catch { /* el texto de siempre */ }
    throw new Error(texto)
  }
  const d = data as { ok?: boolean; texto?: string } & T
  if (d && d.ok === false) throw new Error(d.texto ?? porDefecto)
  return d
}

export const resumir = (cuenta: string, modo: ModoResumen, extra: { chat?: string | null; raiz?: string | null; desde?: string | null } = {}) =>
  invocar<Resumen>('conta-crm-chat-resumen', { cuenta, modo, chat: extra.chat ?? null, raiz: extra.raiz ?? null, desde: extra.desde ?? null },
    'No se ha podido hacer el resumen.')

export const ultimoResumen = (cuenta: string, modo: ModoResumen, chat?: string | null, raiz?: string | null) =>
  rpc<Resumen | null>('conta_crm_chat_resumen_ultimo', { p_cuenta: cuenta, p_modo: modo, p_chat: chat ?? null, p_raiz: raiz ?? null })

/** Un resumen sin nada dentro (ni decisiones, ni pendientes, ni preguntas). */
export const resumenVacio = (r: ResultadoResumen) => !r.decisiones.length && !r.pendientes.length && !r.preguntas.length

/** El título de la tarea que sale de un pendiente: «Presentar el 303 (para Ana, el viernes)». */
export function tareaDePendiente(p: Pendiente): { titulo: string; detalle: string } {
  const titulo = p.que.replace(/\s+/g, ' ').trim().slice(0, 140)
  const detalle = [`Sale del resumen del chat${p.para && p.para !== 'Sin dueño' ? ` · para ${p.para}` : ''}${p.cuando ? ` · ${p.cuando}` : ''}.`].join('\n')
  return { titulo, detalle }
}

// ── Avisos en el móvil ───────────────────────────────────────────────────────────────────────────────────────────

export type EstadoAvisos = 'sin_soporte' | 'necesita_instalar' | 'bloqueados' | 'apagados' | 'encendidos'

/** iPhone o iPad sin Sumied en la pantalla de inicio: allí Safari solo deja avisos a la app instalada. */
export function esIosSinInstalar(ua: string, instalada: boolean): boolean {
  return /iPhone|iPad|iPod/i.test(ua) && !instalada
}

export function hayPush(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

const instalada = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)

async function registro(): Promise<ServiceWorkerRegistration> {
  const r = await navigator.serviceWorker.getRegistration('/')
  if (r) return r
  await navigator.serviceWorker.register('/sw.js')
  return navigator.serviceWorker.ready
}

export async function estadoAvisos(): Promise<EstadoAvisos> {
  if (typeof window === 'undefined') return 'sin_soporte'
  if (esIosSinInstalar(navigator.userAgent, instalada())) return 'necesita_instalar'
  if (!hayPush()) return 'sin_soporte'
  if (Notification.permission === 'denied') return 'bloqueados'
  const r = await navigator.serviceWorker.getRegistration('/')
  const s = r ? await r.pushManager.getSubscription() : null
  return s && Notification.permission === 'granted' ? 'encendidos' : 'apagados'
}

/** La clave pública VAPID en base64url → los bytes que pide el navegador. */
export function bytesDeClave(base64url: string): Uint8Array {
  const relleno = '='.repeat((4 - (base64url.length % 4)) % 4)
  const b64 = (base64url + relleno).replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function encenderAvisos(cuenta: string): Promise<string> {
  if (!hayPush()) throw new Error('Este navegador no admite avisos. Prueba con Chrome, Edge, Firefox o Safari al día.')
  const permiso = await Notification.requestPermission()
  if (permiso !== 'granted') throw new Error('Has dicho que no a los avisos. Para encenderlos, permítelos en los ajustes del navegador para este sitio.')
  let clave = await rpc<string | null>('conta_crm_push_clave', {})
  if (!clave) clave = (await invocar<{ clave: string }>('conta-crm-push', { accion: 'clave' }, 'No se ha podido preparar los avisos.')).clave
  const r = await registro()
  let s = await r.pushManager.getSubscription()
  if (!s) s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesDeClave(clave) as BufferSource })
  const j = s.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
  return rpc<string>('conta_crm_push_suscribir', {
    p_cuenta: cuenta, p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_agente: navigator.userAgent.slice(0, 200),
  })
}

export async function apagarAvisos(): Promise<string> {
  const r = await navigator.serviceWorker.getRegistration('/')
  const s = r ? await r.pushManager.getSubscription() : null
  if (!s) return 'Este dispositivo ya no tenía los avisos encendidos.'
  const t = await rpc<string>('conta_crm_push_quitar', { p_endpoint: s.endpoint })
  await s.unsubscribe().catch(() => undefined)
  return t
}

export const probarAvisos = (cuenta: string) => rpc<string>('conta_crm_push_probar', { p_cuenta: cuenta })

// ── Notas de voz ─────────────────────────────────────────────────────────────────────────────────────────────────

/** El formato que graba este navegador (Chrome y Firefox, webm/opus; Safari, mp4/aac). */
export function formatoDeVoz(soporta: (t: string) => boolean): { mime: string; ext: string } | null {
  for (const [mime, ext] of [['audio/webm;codecs=opus', 'webm'], ['audio/webm', 'webm'], ['audio/mp4', 'm4a'], ['audio/ogg;codecs=opus', 'ogg']] as const) {
    if (soporta(mime)) return { mime, ext }
  }
  return null
}

/** 0:07, 1:32… */
export function duracion(segundos: number): string {
  const s = Math.max(0, Math.round(segundos))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** «Nota de voz 14-12 17.05.webm» (sin dos puntos, que algunos sistemas no admiten en un nombre de archivo). */
export function nombreDeNota(fecha: Date, ext: string): string {
  const f = diaYHora(fecha).replace('/', '-').replace(':', '.')
  return `Nota de voz ${f}.${ext}`
}

/** El texto del mensaje de una nota: lo transcrito o, si no hay, «🎤 Nota de voz · 0:12». */
export function textoDeNota(transcrito: string, segundos: number): string {
  const t = transcrito.replace(/\s+/g, ' ').trim()
  return t ? `🎤 ${t}` : `🎤 Nota de voz · ${duracion(segundos)}`
}

export const esAudio = (mime: string | null | undefined, nombre = '') => !!mime?.startsWith('audio/') || /\.(webm|m4a|ogg|mp3|wav)$/i.test(nombre)

/** Un mensaje con nota de voz guarda la duración y si se transcribió. */
export interface DatosVoz { segundos: number; transcrita: boolean }
export function vozDe(datos: Record<string, unknown> | null | undefined): DatosVoz | null {
  const v = datos?.voz as Partial<DatosVoz> | undefined
  return v && typeof v.segundos === 'number' ? { segundos: v.segundos, transcrita: v.transcrita === true } : null
}
