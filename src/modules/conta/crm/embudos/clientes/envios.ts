// src/modules/conta/crm/embudos/clientes/envios.ts
//
// EMB10 · El mismo correo a muchos clientes: a quién llega, qué falta para mandarlo, cuánto tarda y cómo va.
// Núcleo puro: tests/unit/modules/conta/crm/embudos/envios.test.ts.
export type Motivo = 'sin_correo' | 'mal_correo' | 'baja' | 'repetido'
export interface AQuien { registro_id: string; nombre: string; contacto: string | null; motivo: Motivo | null }
export type EstadoEnvio = 'en_marcha' | 'parado' | 'terminado' | 'cancelado'
export interface Envio {
  id: string; nombre: string; asunto: string; estado: EstadoEnvio; porque: string | null; empieza_at: string; por_hora: number; en_horario: boolean; creado_at: string; terminado_at: string | null
  cuantos: number; enviados: number; faltan: number; fallos: number; contestados: number; bajas: number
}
export type Como = 'pendiente' | 'saliendo' | 'enviado' | 'fallo' | 'saltado'
export interface Destino { registro_id: string | null; nombre: string; contacto: string; como: Como; motivo: string | null; at: string | null; contesto: boolean; baja: boolean }
export interface DetalleEnvio { id: string; nombre: string; asunto: string; texto: string; empresa_id: string; destinos: Destino[] }

/** A quién: las fichas marcadas en el tablero, o un embudo con sus pasos. */
export type Publico = { registros: string[] } | { embudo_id: string; pasos: string[]; responsable_id: string | null }
export interface BorradorEnvio {
  id: string; empresa_id: string; nombre: string; asunto: string; texto: string; a: Publico; quitados: string[]
  /** '' = ahora; si no, «2027-01-13T10:00», hora de aquí. */
  cuando: string; por_hora: number; en_horario: boolean
}

export const RITMOS: readonly { valor: number; nombre: string }[] = [{ valor: 30, nombre: 'Tranquilo, 30 por hora' }, { valor: 60, nombre: 'Normal, 60 por hora' }, { valor: 180, nombre: 'Rápido, 180 por hora' }]
const PORQUE: Record<Motivo, [string, string]> = {
  sin_correo: ['no tiene correo', 'no tienen correo'], mal_correo: ['tiene mal escrito el correo', 'tienen mal escrito el correo'],
  baja: ['ha pedido no recibir más', 'han pedido no recibir más'], repetido: ['tiene el mismo correo que otra', 'tienen el mismo correo que otra'],
}
export const porqueNo = (m: Motivo): string => PORQUE[m][0].replace(/^./, (x) => x.toUpperCase())

export const envioNuevo = (empresa: string, a: Publico): BorradorEnvio => ({ id: crypto.randomUUID(), empresa_id: empresa, nombre: '', asunto: '', texto: 'Hola, {nombre}:\n\n', a, quitados: [], cuando: '', por_hora: 60, en_horario: true })

export function repartir(l: readonly AQuien[], quitados: readonly string[]): { van: AQuien[]; no: AQuien[]; porques: string[] } {
  const fuera = new Set(quitados), van = l.filter((x) => !x.motivo && !fuera.has(x.registro_id)), no = l.filter((x) => x.motivo)
  const porques = (Object.keys(PORQUE) as Motivo[]).flatMap((m) => { const n = no.filter((x) => x.motivo === m).length; return n ? [`${n} ${PORQUE[m][n === 1 ? 0 : 1]}`] : [] })
  return { van, no, porques }
}

export function faltaEnEnvio(b: BorradorEnvio, van: number, ahora: Date): string | null {
  if (!b.nombre.trim()) return 'Ponle un nombre al envío, para reconocerlo tú.'
  if (!b.asunto.trim()) return 'Escribe el asunto.'
  if (!b.texto.replaceAll('{nombre}', '').replace(/^\s*Hola,?\s*:?/i, '').trim()) return 'Escribe el correo.'
  const raro = /\{(?!nombre\})[^}\s]{1,30}\}/.exec(`${b.asunto} ${b.texto}`)
  if (raro) return `«${raro[0]}» saldría tal cual. Aquí solo se rellena {nombre}.`
  if (!van) return 'No queda nadie a quien mandarlo.'
  if (b.cuando && new Date(b.cuando) <= ahora) return 'Esa hora ya ha pasado. Elige otra, o mándalo ahora.'
  return null
}
export const paraMandar = (b: BorradorEnvio, van: number, base: string): Record<string, unknown> => ({
  id: b.id, empresa_id: b.empresa_id, nombre: b.nombre.trim(), asunto: b.asunto.trim(), texto: b.texto.trim(), a: b.a, quitados: b.quitados, cuantos: van,
  empieza_at: b.cuando ? new Date(b.cuando).toISOString() : null, por_hora: b.por_hora, en_horario: b.en_horario, base,
})

export const conNombre = (texto: string, nombre: string): string => texto.replaceAll('{nombre}', () => nombre)

/** «unos 25 minutos», «unas 3 horas»: contando solo el ritmo. */
export function tarda(n: number, porHora: number): string {
  // El servidor manda por minuto lo que toca y nunca pasa del ritmo en una hora.
  const reloj = Math.floor((n - 1) / porHora) * 60 + Math.ceil((((n - 1) % porHora) + 1) / Math.ceil(porHora / 60))
  if (reloj <= 1) return 'un minuto'
  if (reloj < 90) return `unos ${reloj < 10 ? reloj : Math.ceil(reloj / 5) * 5} minutos`
  return `unas ${Math.round(reloj / 60)} horas`
}

const dia = (iso: string) => new Date(iso).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
export function comoVa(e: Envio, ahora: Date): { texto: string; tono: 'ok' | 'accion' | 'duda' | 'gris' } {
  if (e.estado === 'terminado') return { texto: e.faltan ? 'Saliendo los últimos' : 'Terminado', tono: 'ok' }
  if (e.estado === 'cancelado') return { texto: 'Cancelado', tono: 'gris' }
  if (e.estado === 'parado') return { texto: e.porque ? 'Parado, hay que mirarlo' : 'Parado', tono: 'duda' }
  return new Date(e.empieza_at) > ahora ? { texto: `Sale el ${dia(e.empieza_at)}`, tono: 'accion' } : { texto: 'Enviando', tono: 'accion' }
}
export const COMO: Record<Como, string> = { pendiente: 'Por salir', saliendo: 'Saliendo', enviado: 'Enviado', fallo: 'No ha salido', saltado: 'No se le ha mandado' }
