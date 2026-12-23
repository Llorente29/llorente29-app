// src/modules/conta/impuestos/ue349.ts
//
// 349a1 · Operaciones con la UE (modelo 349): lo que no es pantalla. El cálculo está en la base
// (conta_impuesto_349_calcular, desde la [10] del 303); aquí, los textos y el orden de lo que enseña
// Ue349Page. Sin React ni red: se prueba solo.

import { eurosExactos } from '@/modules/conta/lib/formato'

/** Un operador del 349 tal como lo dejó el cálculo (tax_return_line.frozen). */
export interface Operador349 {
  tipo: 'operador'; pais: string | null; nif: string | null; numero: string | null; nombre: string | null; clave: 'A' | 'I' | 'E' | 'S' | null
  base: number; documentos: number; numeros?: (string | null)[]; sin_enlace?: boolean; de_donde?: 'documento' | 'inversion' | 'marcada' | 'proveedor' | 'actividad' | null
}

/** Una rectificación del 349: un abono de una factura de otro periodo. */
export interface Rectificacion349 {
  tipo: 'rectificacion'; pais: string | null; nif: string | null; nombre: string | null; clave: 'A' | 'I' | 'E' | 'S' | null
  ejercicio_orig: number; periodo_orig: string; base_anterior: number; base: number; documentos: number; numeros?: (string | null)[]
}

export type Linea349 = Operador349 | Rectificacion349

/** Lo que devuelve conta_impuesto_349_calcular. */
export interface Calculo349 {
  declaracion: string; ejercicio: number; periodo: string; operadores: number; rectificaciones: number
  casillas: Record<string, number>; cuadra_con_303: boolean | null; errores: number; avisos: number
}

/** '3T' → «3T», '07' → «julio». */
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export function periodoEnPalabras(periodo: string): string {
  return /^(0[1-9]|1[0-2])$/.test(periodo) ? MESES[Number(periodo) - 1] : periodo
}

/** El plazo de un 349 si el calendario aún no lo ha dado: el 20 del mes siguiente (el 4T, el 30 de enero). 'YYYY-MM-DD'. */
export function plazoPorDefecto349(ejercicio: number, periodo: string): string {
  if (periodo === '4T') return `${ejercicio + 1}-01-30`
  const ultimoMes = /^[1-4]T$/.test(periodo) ? Number(periodo[0]) * 3 : Number(periodo)
  const mes = ultimoMes === 12 ? 1 : ultimoMes + 1
  const anio = ultimoMes === 12 ? ejercicio + 1 : ejercicio
  return `${anio}-${String(mes).padStart(2, '0')}-20`
}

/** «Operaciones con la UE · 3T 2026 · vence el 20/10/2026». */
export function cabecera349(ejercicio: number, periodo: string, vence: string): string {
  const [y, m, d] = vence.slice(0, 10).split('-')
  return `Operaciones con la UE · ${periodoEnPalabras(periodo)} ${ejercicio} · vence el ${d}/${m}/${y}`
}

/** La clave en palabras. */
export function claveEnPalabras349(clave: 'A' | 'I' | 'E' | 'S' | null): string {
  return clave === 'A' ? 'Bienes que compras (A)' : clave === 'I' ? 'Servicios que te prestan (I)'
    : clave === 'E' ? 'Bienes que vendes (E)' : clave === 'S' ? 'Servicios que prestas (S)' : 'Sin decir (bienes o servicios)'
}

/** De dónde sale la clave, para la fila. */
export function origenDeClave349(d: Operador349['de_donde']): string | null {
  return d === 'documento' ? 'de la factura' : d === 'inversion' ? 'bien de inversión' : d === 'marcada' ? 'la marcaste tú' : d === 'proveedor' ? 'como las facturas anteriores de este proveedor' : d === 'actividad' ? 'por la actividad (epígrafe)' : null
}

/** Operadores primero (por país y NIF), rectificaciones después (por periodo corregido). */
export function ordenarLineas349(lineas: Linea349[]): { operadores: Operador349[]; rectificaciones: Rectificacion349[] } {
  const ultimo = (x: string | null) => (x === null ? 1 : 0)   // lo que no tiene país o NIF, al final
  const operadores = lineas.filter((l): l is Operador349 => l.tipo === 'operador')
    .sort((a, b) => ultimo(a.pais) - ultimo(b.pais) || (a.pais ?? '').localeCompare(b.pais ?? '') || ultimo(a.nif) - ultimo(b.nif) || (a.nif ?? '').localeCompare(b.nif ?? '')
      || ultimo(a.clave) - ultimo(b.clave) || (a.clave ?? '').localeCompare(b.clave ?? ''))
  const rectificaciones = lineas.filter((l): l is Rectificacion349 => l.tipo === 'rectificacion')
    .sort((a, b) => a.ejercicio_orig - b.ejercicio_orig || a.periodo_orig.localeCompare(b.periodo_orig) || (a.nif ?? '').localeCompare(b.nif ?? ''))
  return { operadores, rectificaciones }
}

/** El mensaje del botón «Calcular» (regla 8): con su cifra y si cuadra con la [10] del 303. */
export function mensajeCalculado349(c: Calculo349): string {
  const n = c.operadores
  const partes = [`${n} ${n === 1 ? 'operador' : 'operadores'}, ${eurosExactos(c.casillas['02'] ?? 0)}`]
  if (c.rectificaciones > 0) partes.push(`${c.rectificaciones} ${c.rectificaciones === 1 ? 'rectificación' : 'rectificaciones'}`)
  const cuadre = c.cuadra_con_303 === true ? ' Cuadra con la [10] del 303.' : c.cuadra_con_303 === false ? ' No cuadra con la [10] del 303: míralo en «Lo comprobado».' : ''
  const pega = c.errores > 0 ? ` ${c.errores} ${c.errores === 1 ? 'cosa por arreglar' : 'cosas por arreglar'} antes de presentar.` : ''
  if (n === 0 && c.rectificaciones === 0) return `Calculado: este periodo no tiene operaciones con la UE, no hay 349 que presentar.${cuadre}`
  return `Calculado: ${partes.join(' y ')}.${cuadre}${pega}`
}

/** ¿Se puede presentar? Con un solo error de «Lo comprobado» no (la regla de la clave que falta incluida). */
export function sePuedePresentar349(c: { errores: number } | null): boolean {
  return c !== null && c.errores === 0
}

type Comp349 = { clave: string; resultado: 'ok' | 'warning' | 'error'; aceptado: boolean }

/**
 * 349a2 · Por qué todavía no se puede bajar el fichero (null = se puede). Misma cuenta que hace la base
 * (conta_impuesto_349_fichero): errores primero; después los abonos sin su factura, que piden la confirmación guardada;
 * después cualquier otro aviso sin mirar.
 */
export function porQueNoFichero349(d: { estado: string; calculado: boolean } | null, checks: readonly Comp349[] | null, hayOperaciones: boolean): string | null {
  if (!d || !d.calculado) return 'Primero hay que calcularlo.'
  if (['filed', 'booked', 'paid', 'offset', 'refunded'].includes(d.estado)) return null
  if (!checks) return 'Leyendo lo comprobado…'
  if (!hayOperaciones) return 'Este periodo no tiene operaciones: no hay fichero que presentar.'
  const errores = checks.filter((c) => c.resultado === 'error').length
  if (errores > 0) return `Para bajar el fichero falta resolver ${errores === 1 ? 'una cosa' : `${errores} cosas`} de «Lo comprobado».`
  if (checks.some((c) => c.clave === 'eu_349_correction' && c.resultado === 'warning' && !c.aceptado)) {
    return 'Hay abonos sin la factura que corrigen: confirma en «Lo comprobado» que se compensan dentro del periodo (con tu motivo) y se desbloquea el fichero.'
  }
  const avisos = checks.filter((c) => c.resultado === 'warning' && !c.aceptado).length
  if (avisos > 0) return `Antes, mira ${avisos === 1 ? 'el aviso' : `los ${avisos} avisos`} de «Lo comprobado» y dalo por bueno si lo está.`
  return null
}
