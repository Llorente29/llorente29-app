// src/modules/conta/crm/bandejaModelo.ts
//
// CW6 · Lo que decide la bandeja sin pintar nada (tests/unit/modules/conta/crm/bandejaModelo.test.ts): qué entra en
// cada vista y cuántas hay, la búsqueda, la hora corta de la lista («18:40», «ayer», «9 dic»), cuánto lleva esperando
// una conversación y las iniciales de su avatar.
import type { FilaBandeja } from '@/modules/conta/crm/canal'

export type Vista = 'mias' | 'sin_asignar' | 'sin_contestar' | 'abiertas' | 'por_clasificar' | 'clientes' | 'cerradas'
export type FiltroCanal = 'todo' | 'correo' | 'whatsapp' | 'web'
/** El canal que pide la dirección (`?canal=whatsapp`, la entrada «WhatsApp» del menú); sin él, o si no vale, todos. */
export const canalDeLaDireccion = (search: string): FiltroCanal => {
  const c = new URLSearchParams(search).get('canal')
  return c === 'correo' || c === 'whatsapp' || c === 'web' ? c : 'todo'
}

export const VISTAS: { clave: Vista; nombre: string; ayuda: string }[] = [
  { clave: 'mias', nombre: 'Para mí', ayuda: 'Las abiertas de las que eres responsable' },
  { clave: 'sin_asignar', nombre: 'Sin asignar', ayuda: 'Abiertas que no son de nadie todavía' },
  { clave: 'sin_contestar', nombre: 'Sin contestar', ayuda: 'Te han escrito y nadie ha contestado' },
  { clave: 'abiertas', nombre: 'Todas abiertas', ayuda: 'Todo lo que no está cerrado' },
  { clave: 'por_clasificar', nombre: 'Por clasificar', ayuda: 'Quien escribe no tiene ficha ni es cliente: decides tú' },
  { clave: 'clientes', nombre: 'Clientes sin ficha', ayuda: 'Clientes del despacho que aún no tienen ficha en Nexo' },
  { clave: 'cerradas', nombre: 'Cerradas', ayuda: 'Cerradas en los últimos 30 días' },
]

/**
 * CRM09 · ¿Se lleva en otro CRM (Bitrix24)? Copiada de allí y sin nada más nuevo entrado por Sumied: allí se contesta,
 * así que no cuenta como «Sin contestar» ni tiene espera. Si después escribe por el WhatsApp de Sumied, vuelve a contar.
 */
export function seLlevaFuera(c: Pick<FilaBandeja, 'externo_crm' | 'externo_hasta' | 'ultima_entrada_at'>): boolean {
  if (!c.externo_crm) return false
  return !(c.ultima_entrada_at && c.externo_hasta && Date.parse(c.ultima_entrada_at) > Date.parse(c.externo_hasta))
}

/** HOY3 · De quién es una conversación: su responsable; si no, el de su ficha; si no, quien lleva a ese cliente en su cartera. */
export function quienLleva(c: Pick<FilaBandeja, 'responsable' | 'ficha_responsable' | 'cartera_responsable'>): string | null {
  return c.responsable ?? c.ficha_responsable ?? c.cartera_responsable ?? null
}

/** ¿Entra esta conversación en esta vista? `yo`: el usuario de quien mira. */
export function enVista(c: FilaBandeja, v: Vista, yo: string | null): boolean {
  const abierta = c.estado !== 'cerrada'
  switch (v) {
    case 'mias': return abierta && !!yo && quienLleva(c) === yo
    case 'sin_asignar': return abierta && !quienLleva(c) && !!c.registro_id && !(seLlevaFuera(c) && c.externo_responsable)
    case 'sin_contestar': return c.estado === 'sin_contestar' && !seLlevaFuera(c)
    case 'abiertas': return abierta
    case 'por_clasificar': return abierta && !c.registro_id && !c.cliente_nombre
    case 'clientes': return abierta && !c.registro_id && !!c.cliente_nombre
    case 'cerradas': return !abierta
  }
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Busca en nombre, contacto, asunto, texto, ficha, cliente y etiquetas; todas las palabras, sin mirar tildes. */
export function encaja(c: FilaBandeja, busca: string): boolean {
  const palabras = sinTildes(busca).split(/\s+/).filter(Boolean)
  if (!palabras.length) return true
  const todo = sinTildes([c.nombre, c.contacto, c.ultimo_asunto, c.ultimo_texto, c.ficha_titulo, c.cliente_nombre, ...(c.etiquetas ?? [])].filter(Boolean).join(' '))
  return palabras.every((p) => todo.includes(p))
}

export function filtrar(lista: FilaBandeja[], v: Vista, yo: string | null, canal: FiltroCanal, busca: string, etiqueta: string | null): FilaBandeja[] {
  return lista.filter((c) => enVista(c, v, yo) && (canal === 'todo' || c.canal === canal) && (!etiqueta || (c.etiquetas ?? []).includes(etiqueta)) && encaja(c, busca))
}

export function cuentas(lista: FilaBandeja[], yo: string | null, canal: FiltroCanal): Record<Vista, number> {
  const r = Object.fromEntries(VISTAS.map((v) => [v.clave, 0])) as Record<Vista, number>
  for (const c of lista) if (canal === 'todo' || c.canal === canal) for (const v of VISTAS) if (enVista(c, v.clave, yo)) r[v.clave]++
  return r
}

const ZONA = 'Europe/Madrid'
const dia = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)

/** La hora corta de la lista, en hora de Madrid: hoy «18:40», ayer «ayer», este año «9 dic», otro año «9/12/25». */
export function horaCorta(iso: string | null, ahora: Date = new Date()): string {
  if (!iso) return ''
  const d = new Date(iso)
  const hoy = dia(ahora), ese = dia(d)
  if (ese === hoy) return new Intl.DateTimeFormat('es-ES', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)
  if (ese === dia(new Date(ahora.getTime() - 86_400_000))) return 'ayer'
  if (ese.slice(0, 4) === hoy.slice(0, 4)) return new Intl.DateTimeFormat('es-ES', { timeZone: ZONA, day: 'numeric', month: 'short' }).format(d).replace('.', '')
  return new Intl.DateTimeFormat('es-ES', { timeZone: ZONA, day: 'numeric', month: 'numeric', year: '2-digit' }).format(d)
}

/** Fecha y hora larga, para la cabecera de un mensaje: «jue, 11 dic, 18:40». */
export function horaLarga(iso: string): string {
  return new Intl.DateTimeFormat('es-ES', { timeZone: ZONA, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(iso)).replace(/\./g, '')
}

/** Cuánto lleva esperando respuesta («2 h», «3 días»), o null si no espera. Urgente a partir de 2 h (el aviso del CRM). */
export function espera(c: Pick<FilaBandeja, 'estado' | 'ultima_entrada_at' | 'externo_crm' | 'externo_hasta'>, ahora: Date = new Date()): { texto: string; urgente: boolean } | null {
  if (c.estado !== 'sin_contestar' || !c.ultima_entrada_at || seLlevaFuera(c)) return null
  const min = Math.max(0, Math.floor((ahora.getTime() - Date.parse(c.ultima_entrada_at)) / 60_000))
  const texto = min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} ${Math.floor(min / 1440) === 1 ? 'día' : 'días'}`
  return { texto, urgente: min >= 120 }
}

/** Dos letras para el avatar: «Ana Pérez» → «AP»; «info@x.es» → «IN». */
export function iniciales(nombre: string | null, contacto: string): string {
  const n = (nombre ?? '').replace(/[^\p{L}\s]/gu, ' ').trim()
  const partes = n.split(/\s+/).filter(Boolean)
  if (partes.length >= 2) return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase()
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return contacto.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '?'
}

/** Uno de los ocho colores de avatar, siempre el mismo para el mismo contacto. */
export function colorAvatar(contacto: string): number {
  let h = 0
  for (const ch of contacto) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return (h % 8) + 1
}

export function tamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`
}

/** Lo citado de un correo (lo que Gmail esconde tras «…»): Gmail, Outlook y Apple Mail. */
export const CITAS = ['.gmail_quote', 'blockquote[type="cite"]', '#appendonsend ~ *', '#divRplyFwdMsg', '#divRplyFwdMsg ~ *', '.moz-cite-prefix', '.yahoo_quoted']

/** El html de un correo, listo para un iframe sin scripts: sin <script>, con los enlaces a otra pestaña y la letra de Sumied. */
export function documentoCorreo(html: string | null, texto: string | null): string {
  const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const cuerpo = html != null
    ? html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    : `<div style="white-space:pre-wrap">${escapar(texto ?? '')}</div>`
  return '<!doctype html><html><head><meta charset="utf-8">'
    + `<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; frame-src 'none'">`
    + '<base target="_blank">'
    + '<style>html,body{margin:0;padding:0;background:transparent}body{font:14px/1.5 Inter,"Helvetica Neue",Arial,sans-serif;color:#172443;overflow-wrap:anywhere}'
    + 'img{max-width:100%;height:auto}table{max-width:100%}blockquote{margin:0 0 0 8px;padding-left:8px;border-left:2px solid #DCE5F0;color:#4A5B73}a{color:#1E63C9}'
    + `body.sin-citas ${CITAS.join(',body.sin-citas ')}{display:none!important}</style>`
    + `</head><body>${cuerpo}</body></html>`
}

/** Separa lo citado («El jue, 11 dic … escribió:» y lo que sigue) del texto nuevo, como hace Gmail con «…». */
export function sinCitar(texto: string): { nuevo: string; citado: string | null } {
  const m = texto.match(/\n\s*(El .{3,80} escribió:|On .{3,80} wrote:|-{2,} ?Mensaje original ?-{2,}|De: .+\n(Enviado|Fecha): )/i)
  if (!m || m.index === undefined || m.index < 1) return { nuevo: texto, citado: null }
  return { nuevo: texto.slice(0, m.index).trimEnd(), citado: texto.slice(m.index).trim() }
}

/**
 * CRML1 · Las etiquetas que son direcciones del despacho se leen por lo de delante de la arroba («laboral», no
 * «laboral@despacho.es» cortado a la mitad): el dominio que más se repite se calla. Las de otros dominios salen enteras.
 */
export function nombresDeEtiqueta(etiquetas: readonly string[]): Map<string, string> {
  const dominio = (e: string) => e.match(/^[^@\s]+@([^@\s]+)$/)?.[1].toLowerCase() ?? null
  const veces = new Map<string, number>()
  for (const e of etiquetas) { const d = dominio(e); if (d) veces.set(d, (veces.get(d) ?? 0) + 1) }
  const comun = [...veces].sort((a, b) => b[1] - a[1])[0]
  return new Map(etiquetas.map((e) => [e, comun && comun[1] > 1 && dominio(e) === comun[0] ? e.slice(0, e.indexOf('@')) : e]))
}
