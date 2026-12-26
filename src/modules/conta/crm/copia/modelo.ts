// src/modules/conta/crm/copia/modelo.ts
//
// CRM05 · Lo que enseña «Estado de la copia» de Bitrix24 (encargo 4, paso 1), sin pantalla: si va al día y por qué.

export interface TipoCopiado { tipo: string; nombre: string | null; en_bitrix: number; borradas: number; en_sumied: number; por_copiar: number }
export interface EstadoCopia {
  conectada: boolean
  portal: string | null
  copia: {
    encendida: boolean; encendida_at: string | null; encendida_por_name: string | null; carga_inicial_at: string | null
    ultima_pasada_at: string | null; ultima_pasada: Record<string, unknown> | null; ultimo_error: string | null; ultimo_error_at: string | null
  } | null
  tipos: TipoCopiado[]
  embudos: number
  usuarios: number
  sin_usuario: { nombre: string | null; correo: string | null; fichas: number }[]
  revisar: { tipo: string; id: string; titulo: string | null; url: string | null; porque: string | null }[]
}

/** Minutos sin ponerse al día a partir de los cuales se avisa (la pasada es cada 5). */
export const AVISO_MINUTOS = 15

export type Semaforo = { color: 'verde' | 'ambar' | 'rojo' | 'gris'; frase: string }

/** ¿Va al día? Regla 8: siempre una frase con contenido, nunca un «OK» mudo. */
export function semaforo(e: EstadoCopia, ahora = Date.now()): Semaforo {
  if (!e.conectada) return { color: 'gris', frase: 'Esta cuenta no tiene Bitrix24 conectado.' }
  const c = e.copia
  if (!c?.encendida) return { color: 'gris', frase: 'La copia está apagada: no se lee nada de Bitrix24.' }
  if (!c.ultima_pasada_at) return { color: 'ambar', frase: 'Encendida: la primera pasada empieza en unos minutos.' }
  const min = Math.floor((ahora - Date.parse(c.ultima_pasada_at)) / 60000)
  const hace = min < 1 ? 'hace menos de un minuto' : `hace ${min} min`
  if (c.ultimo_error && c.ultimo_error_at && c.ultimo_error_at >= c.ultima_pasada_at) {
    return { color: 'rojo', frase: `La última pasada (${hace}) falló: ${c.ultimo_error}` }
  }
  if (min > AVISO_MINUTOS) return { color: 'rojo', frase: `La copia lleva ${min} minutos sin ponerse al día.` }
  if (!c.carga_inicial_at && !avisosDe(e).length) {
    const faltan = e.tipos.reduce((s, t) => s + t.por_copiar, 0)
    return { color: 'ambar', frase: `Cargando todo Bitrix24 por primera vez (última pasada ${hace}${faltan ? `, ${faltan.toLocaleString('es-ES')} por pasar a fichas` : ''}).` }
  }
  const avisos = avisosDe(e)
  if (avisos.length) return { color: 'ambar', frase: `Al día con lo que se puede leer (última pasada ${hace}), pero a la clave de Bitrix24 le faltan permisos para ${avisos.length === 1 ? 'una cosa' : `${avisos.length} cosas`}: abajo, cuáles.` }
  return { color: 'verde', frase: `Al día: última pasada ${hace}.` }
}

/** Lo que la última pasada no ha podido leer por falta de permiso en la clave de Bitrix24 (regla 7: se enseña). */
export function avisosDe(e: EstadoCopia): string[] {
  const a = (e.copia?.ultima_pasada as { avisos?: unknown } | null)?.avisos
  return Array.isArray(a) ? a.map(String) : []
}

/** BCOP · Qué ha hecho la última pasada con lo borrado en Bitrix24 y con los comentarios, en frases. Vacío: aún no lo ha mirado. */
export function borradoYComentarios(e: EstadoCopia): { frases: string[]; avisos: string[] } {
  const p = e.copia?.ultima_pasada as { borradas?: Record<string, unknown> | null; comentarios?: Record<string, unknown> | null } | null | undefined
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
  const n = (v: number) => v.toLocaleString('es-ES', { useGrouping: 'always' })
  const lista = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])
  const frases: string[] = []
  const b = p?.borradas
  if (b) {
    const marcadas = num(b.marcadas)
    const vuelven = num(b.vuelven)
    const que = [marcadas ? `${n(marcadas)} ${marcadas === 1 ? 'dada' : 'dadas'} por ${marcadas === 1 ? 'borrada' : 'borradas'}` : null, vuelven ? `${n(vuelven)} que ${vuelven === 1 ? 'ha' : 'han'} vuelto` : null].filter(Boolean).join(' y ')
    frases.push(typeof b.hecha_at === 'string'
      ? `Lo borrado en Bitrix24 se repasó entero por última vez el ${new Date(b.hecha_at).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })}${que ? `. En esta pasada, ${que}` : ''}.`
      : `Se está repasando lo borrado en Bitrix24 por primera vez${que ? `: ${que} en esta pasada` : ''}.`)
  }
  const c = p?.comentarios
  if (c) {
    const sin = num(c.sin_mirar) - num(c.fichas)
    frases.push(`Comentarios de las fichas: ${n(num(c.nuevos))} ${num(c.nuevos) === 1 ? 'nuevo' : 'nuevos'} en esta pasada${sin > 0 ? `; quedan ${n(sin)} fichas por mirar por primera vez` : ''}.`)
  }
  return { frases, avisos: [...lista(b?.avisos), ...lista(c?.avisos).map((a) => `Comentarios: ${a}`)] }
}
