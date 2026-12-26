// src/modules/conta/renta/tarifas/modelo.ts
//
// REN15 · Las tarifas de Renta y el precio de cada una: cómo se leen, se escriben y se explican. Sin red ni pantalla
// (tests/unit/modules/conta/renta/tarifas.test.ts). El precio lo calcula la base (conta_renta_precios), en un solo sitio; aquí solo se cuenta.
import { leerCentimos } from '@/modules/conta/renta/mesa/modelo'

export type Clase = 'sencilla' | 'inversiones' | 'autonomo_cuota' | 'autonomo' | 'trabajador'
export type Cuando = 'reserva' | 'despues'
export const CLASES: readonly { clave: Clase; nombre: string; ayuda: string }[] = [
  { clave: 'sencilla', nombre: 'Particular, renta sencilla', ayuda: 'Cuando no es ninguna de las otras' },
  { clave: 'inversiones', nombre: 'Con alquileres, venta de casa o inversiones', ayuda: 'Si en sus ingresos hay una casa alquilada o una venta' },
  { clave: 'autonomo_cuota', nombre: 'Autónomo que ya paga cuota', ayuda: 'Con actividad y alguna cuota viva con el despacho' },
  { clave: 'autonomo', nombre: 'Autónomo sin cuota', ayuda: 'Con actividad y sin ninguna cuota viva' },
  { clave: 'trabajador', nombre: 'Trabajador de una empresa cliente', ayuda: 'Sumied no lo sabe: se elige en cada renta' },
]
/** La primera renta con tarifas: las de antes ya se cobraron con otras. */
export const PRIMERO_CON_TARIFAS = 2026
export const nombreClase = (c: Clase) => CLASES.find((x) => x.clave === c)!.nombre

export interface Tarifa { reserva_hasta: string; precios: Record<Clase, Record<Cuando, number>>; conjunta_cents: number; familia_pct: number }
/** Lo que da conta_renta_tarifa. «de»: guardada en ese ejercicio, la del anterior, o la de fábrica. */
export interface TarifaLeida extends Tarifa { de: 'guardada' | 'anterior' | 'fabrica'; guardada_at?: string; guardada_por?: string | null }
/** Una fila de conta_renta_precios. */
export interface PrecioRenta {
  declaracion_id: string; clase: Clase; propuesta: Clase; reservada: boolean; dia: string; base_cents: number; conjunta_cents: number; familia: boolean; familia_cents: number
  fijo_cents: number | null; total_cents: number | null; a_mano: boolean; motivo: string | null; cambiado_at: string | null; cambiado_por: string | null
}

/** 5500 → «55»; 5550 → «55,50». Así se escribe en los cuadros. */
export function aTexto(cents: number): string {
  const e = Math.floor(cents / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return cents % 100 ? `${e},${String(cents % 100).padStart(2, '0')}` : e
}
export const conEuro = (cents: number) => `${aTexto(cents)} €`

// ── El formulario ──
export interface Borrador { reservaHasta: string; precios: Record<Clase, Record<Cuando, string>>; conjunta: string; familia: string }
export const aBorrador = (t: Tarifa): Borrador => ({
  reservaHasta: t.reserva_hasta, conjunta: aTexto(t.conjunta_cents), familia: String(t.familia_pct),
  precios: Object.fromEntries(CLASES.map((c) => [c.clave, { reserva: aTexto(t.precios[c.clave].reserva), despues: aTexto(t.precios[c.clave].despues) }])) as Borrador['precios'],
})
const TOPE = 1_000_000
/** Un precio escrito: de 0 a 10.000 €. Null si no vale. */
export function leerPrecio(t: string): number | null {
  const c = leerCentimos(t)
  return c === null || c > TOPE ? null : c
}
/** La tarifa que sale de lo escrito, o lo primero que está mal. La base lo vuelve a mirar. */
export function leerBorrador(b: Borrador, ejercicio: number): { tarifa: Tarifa } | { error: string } {
  const precios = {} as Tarifa['precios']
  for (const c of CLASES) {
    const reserva = leerPrecio(b.precios[c.clave].reserva), despues = leerPrecio(b.precios[c.clave].despues)
    if (reserva === null || despues === null) return { error: `Revisa el precio de «${c.nombre}»: un importe de 0 a 10.000 €, por ejemplo 55 o 55,50.` }
    precios[c.clave] = { reserva, despues }
  }
  const conjunta = leerPrecio(b.conjunta)
  if (conjunta === null) return { error: 'Revisa lo que se suma por ser conjunta: un importe de 0 a 10.000 €.' }
  if (!/^\d{1,3}$/.test(b.familia.trim()) || Number(b.familia) > 100) return { error: 'El descuento de familia va de 0 a 100, sin decimales.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.reservaHasta) || b.reservaHasta < `${ejercicio}-01-01` || b.reservaHasta > `${ejercicio + 2}-12-31`) return { error: `Revisa el último día para reservar la renta de ${ejercicio}.` }
  return { tarifa: { reserva_hasta: b.reservaHasta, precios, conjunta_cents: conjunta, familia_pct: Number(b.familia) } }
}
const plana = (t: Tarifa) => JSON.stringify([t.reserva_hasta, t.conjunta_cents, t.familia_pct, ...CLASES.map((c) => [t.precios[c.clave].reserva, t.precios[c.clave].despues])])
export const sonIguales = (a: Tarifa, b: Tarifa) => plana(a) === plana(b)
export const diaLargo = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' })

// ── El precio de una renta ──
/** De dónde sale el precio, línea a línea. Con uno puesto a mano no hay cuenta que enseñar. */
export function desglose(p: PrecioRenta): { que: string; cents: number }[] {
  if (p.fijo_cents !== null || p.a_mano) return []
  return [
    { que: nombreClase(p.clase), cents: p.base_cents },
    ...(p.conjunta_cents ? [{ que: 'Conjunta', cents: p.conjunta_cents }] : []),
    ...(p.familia ? [{ que: 'Descuento de familia', cents: -p.familia_cents }] : []),
  ]
}
/** Cuántas rentas tiene cada precio, y cuántas no se mueven al cambiar la tabla. */
export function cuantasDe(ps: readonly PrecioRenta[]): { por: Partial<Record<Clase, number>>; fijas: number; sinPrecio: number } {
  const por: Partial<Record<Clase, number>> = {}
  let fijas = 0, sinPrecio = 0
  for (const p of ps) {
    if (p.fijo_cents !== null) fijas++
    else if (p.a_mano) sinPrecio++
    else por[p.clase] = (por[p.clase] ?? 0) + 1
  }
  return { por, fijas, sinPrecio }
}
