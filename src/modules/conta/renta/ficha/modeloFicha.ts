// FD15 · «Renta» de la ficha del cliente (§4.12): lo que pinta la sección, sin red ni pantalla (se prueba con datos inventados).
// Las filas las da conta_renta_ficha_cliente (20261218T2000_fd15_renta_ficha): la renta del cliente y la de sus socios y
// administradores. Los estados son los de conta_renta_declaracion.estado (renta/pantalla/estados.ts).
import { INFO_ESTADO, esEstado, type EstadoDeclaracion } from '@/modules/conta/renta/pantalla/estados'
import type { TonoChip } from '@/modules/conta/crm/piel/Piel'

export interface FilaRentaFicha {
  declaracion_id: string; ejercicio: number; estado: string; modalidad: string; resultado_cents: number | null
  presentada_at: string | null; cambiado_at: string; titular_party_id: string; quien: string; papel: string | null
}

const MADRID = 'Europe/Madrid'
const PAPEL: Record<string, string> = { administrador: 'Administrador', socio: 'Socio', admin_socio: 'Administrador y socio' }
const TONO: Record<'ambar' | 'cielo' | 'violeta' | 'azul' | 'verde' | 'gris', TonoChip> = { ambar: 'ambar', cielo: 'cielo', violeta: 'violeta', azul: 'azul', verde: 'verde', gris: 'gris' }

/** El año natural de hoy en Madrid: es el de la CAMPAÑA (la que se hace en 2026 declara el ejercicio 2025). */
export const anioDeHoy = (ahora: Date): number => Number(new Intl.DateTimeFormat('en-CA', { timeZone: MADRID, year: 'numeric' }).format(ahora))
/** El ejercicio que toca declarar: el año de Madrid menos 1. */
export const ejercicioDeLaCampania = (ahora: Date): number => anioDeHoy(ahora) - 1

/** «Renta 2025 (campaña 2026)»: el texto del botón de la ficha; con declaración ya abierta de ese ejercicio, «Abrir renta 2025». */
export const textoBotonRenta = (filas: readonly { ejercicio: number }[], ahora: Date): string => {
  const ej = ejercicioDeLaCampania(ahora)
  return filas.some((f) => f.ejercicio === ej) ? `Abrir renta ${ej}` : `Renta ${ej} (campaña ${anioDeHoy(ahora)})`
}

export const papelDe = (p: string | null): string => (p ? (PAPEL[p] ?? p) : 'Titular')
export function etiquetaEstado(e: string): string { return esEstado(e) ? INFO_ESTADO[e].etiqueta : e }
export function tonoEstado(e: string): TonoChip { return esEstado(e) ? TONO[INFO_ESTADO[e].tono] : 'gris' }
const acabada = (e: string): boolean => esEstado(e) && INFO_ESTADO[e as EstadoDeclaracion].acabado

/** Regla 7: todas las filas; las que piden trabajo (no acabadas) primero, y dentro, el ejercicio más reciente. */
export function ordenarRenta(filas: readonly FilaRentaFicha[]): FilaRentaFicha[] {
  return [...filas].sort((a, b) => Number(acabada(a.estado)) - Number(acabada(b.estado)) || b.ejercicio - a.ejercicio
    || Number(a.papel !== null) - Number(b.papel !== null) || a.quien.localeCompare(b.quien, 'es'))
}

export function resumenRenta(filas: readonly FilaRentaFicha[]): string {
  if (filas.length === 0) return 'Sin rentas hechas por el despacho'
  const pendientes = filas.filter((f) => !acabada(f.estado)).length
  const n = filas.length
  return `${n} ${n === 1 ? 'declaración' : 'declaraciones'}${pendientes ? ` · ${pendientes} por terminar` : ' · todas acabadas'}`
}

/** «Presentada el 03/04/2026» o la etiqueta del estado, en hora de Madrid. */
export function lineaEstado(f: FilaRentaFicha): string {
  if (f.estado === 'presentada' && f.presentada_at) {
    const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: MADRID, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(f.presentada_at)).split('-')
    return `Presentada el ${d}/${m}/${y}`
  }
  return etiquetaEstado(f.estado)
}

export function textoResultado(cents: number | null): string {
  if (cents == null) return '—'
  const e = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(Math.abs(cents) / 100)
  return cents < 0 ? `A devolver ${e}` : cents > 0 ? `A pagar ${e}` : e
}
