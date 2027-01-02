// src/modules/conta/laboral/envios/envios.ts
//
// A1 · La bandeja de envíos laborales (lógica pura): cómo se llama cada estado, qué toca hacer, la cuenta que suma y el orden.
// Las filas y los pasos los da la base (lab_envios, lab_envio_ver).

import type { TonoChip } from '@/modules/conta/diseno'
import { fechaLarga } from '@/modules/conta/lib/formato'

export type Estado = 'preparado' | 'confirmado' | 'no_se_sabe' | 'enviado' | 'aceptado' | 'rechazado' | 'anulado'
export type Escenario = 'aceptado' | 'tarda' | 'rechazado' | 'sin_respuesta' | 'no_sale'

export interface Envio {
  id: string
  tramite: string
  tramite_nombre: string
  organismo: string
  titulo: string
  persona: string | null
  company_id: string
  empresa: string | null
  estado: Estado
  /** Lo último que pasó, o lo que contestó el organismo. */
  texto: string | null
  referencia: string | null
  plazo: string | null
  /** Está saliendo ahora mismo: aún no toca decir «no se sabe». */
  saliendo: boolean
  /** La puerta de ese trámite en esa empresa (en una prueba, siempre). */
  abierta: boolean
  cambiado_en: string
}
export interface Lista { hoy: string; puede: boolean; tramites: { codigo: string; nombre: string; organismo: string }[]; filas: Envio[] }
export interface Detalle { id: string; contenido: Record<string, unknown>; huella: string; pruebas: boolean; pasos: { en: string; estado: Estado; texto: string; quien: string | null }[] }

/** En el orden en que piden atención. */
const ESTADOS: readonly { id: Estado; uno: string; varios: string; tono: TonoChip }[] = [
  { id: 'no_se_sabe', uno: 'No se sabe', varios: 'No se sabe', tono: 'duda' },
  { id: 'rechazado', uno: 'Rechazado', varios: 'Rechazados', tono: 'falta' },
  { id: 'preparado', uno: 'Preparado', varios: 'Preparados', tono: 'accion' },
  { id: 'confirmado', uno: 'Confirmado', varios: 'Confirmados', tono: 'accion' },
  { id: 'enviado', uno: 'Enviado', varios: 'Enviados', tono: 'neutro' },
  { id: 'aceptado', uno: 'Aceptado', varios: 'Aceptados', tono: 'seguro' },
  { id: 'anulado', uno: 'Anulado', varios: 'Anulados', tono: 'neutro' },
]
const de = (e: Estado) => ESTADOS.find((x) => x.id === e)!
export const nombreDeEstado = (e: Envio): string => (e.saliendo ? 'Enviando' : de(e.estado).uno)
export const tonoDelEstado = (e: Envio): TonoChip => (e.saliendo ? 'neutro' : de(e.estado).tono)

/** Las pestañas: cada envío en una, y «Todos» es la suma. */
export function pestanas(filas: readonly Envio[]): { id: string; etiqueta: string; n: number }[] {
  return [{ id: 'todos', etiqueta: 'Todos', n: filas.length },
    ...ESTADOS.map((x) => ({ id: x.id as string, etiqueta: x.varios, n: filas.filter((f) => f.estado === x.id).length })).filter((x) => x.n > 0)]
}

/** Lo que pide atención, primero; dentro, lo que antes vence; y lo último que se movió. */
export function ordenar(filas: readonly Envio[]): Envio[] {
  const sitio = (e: Envio) => ESTADOS.findIndex((x) => x.id === e.estado)
  return [...filas].sort((a, b) => sitio(a) - sitio(b) || (a.plazo ?? '9999').localeCompare(b.plazo ?? '9999') || b.cambiado_en.localeCompare(a.cambiado_en))
}

const vivo = (e: Envio) => e.estado === 'preparado' || e.estado === 'confirmado'
export const fueraDePlazo = (e: Envio, hoy: string): boolean => vivo(e) && e.plazo !== null && e.plazo < hoy

export function queHacer(e: Envio): string {
  if (e.saliendo) return 'Está saliendo. Espera a la respuesta.'
  if (vivo(e) && !e.abierta) return 'Los envíos de este trámite están cerrados para esta empresa.'
  switch (e.estado) {
    case 'preparado': return 'Revisar los datos y confirmar.'
    case 'confirmado': return e.texto ? `${e.texto}` : 'Enviar.'
    case 'no_se_sabe': return 'Preguntar al organismo. No lo repitas sin comprobarlo.'
    case 'enviado': return 'Esperar la respuesta, o preguntarla.'
    case 'rechazado': return e.texto ?? 'Mirar el motivo y prepararlo de nuevo.'
    case 'aceptado': return e.referencia ? `Terminado. Referencia ${e.referencia}.` : 'Terminado.'
    case 'anulado': return e.texto ?? 'Anulado.'
  }
}

export const ESCENARIOS: readonly { valor: Escenario; texto: string }[] = [
  { valor: 'aceptado', texto: 'Lo acepta' },
  { valor: 'tarda', texto: 'Lo recoge y contesta más tarde' },
  { valor: 'rechazado', texto: 'Lo rechaza' },
  { valor: 'sin_respuesta', texto: 'Se corta y no se sabe si llegó' },
  { valor: 'no_sale', texto: 'No hay conexión y no llega a salir' },
]

const cuantos = (n: number) => `${n.toLocaleString('es-ES')} ${n === 1 ? 'envío' : 'envíos'}`
export function frase(l: Lista, pruebas: boolean): string {
  if (pruebas && l.filas.length > 0) return `${cuantos(l.filas.length)} de prueba. ${l.filas.length === 1 ? 'No sale' : 'Ninguno sale'} de Sumied.`
  if (l.filas.length === 0) return 'Lo que va a la Seguridad Social y al SEPE, de todas tus empresas.'
  return `${cuantos(l.filas.length)} a la Seguridad Social y al SEPE, de todas tus empresas.`
}

/** Un dato de lo que se manda, para leerlo antes de confirmar. */
export function valorLegible(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)) return fechaLarga(v)
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}
