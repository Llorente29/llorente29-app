// src/modules/conta/crm/agentes/modelo.ts
//
// IAN4 · Lo que la pantalla de los agentes necesita sin navegador: leer lo que va contestando la función, partir la respuesta en texto y
// tablas (una tabla se pinta y se descarga aparte) y ordenar las charlas de antes. Núcleo puro.

import type { Accion } from '../../../../../supabase/functions/_shared/agentes/acciones.ts'

export type Suceso = { tipo: 'paso' | 'fin' | 'error'; texto: string; id?: string; acciones?: Accion[] }

/** Las líneas enteras que ya han llegado y lo que queda a medias. */
export function leerSucesos(resto: string, trozo: string): { sucesos: Suceso[]; resto: string } {
  const lineas = (resto + trozo).split('\n')
  const queda = lineas.pop() ?? ''
  const sucesos = lineas.flatMap((l): Suceso[] => {
    try { const x = JSON.parse(l) as Suceso; return ['paso', 'fin', 'error'].includes(x.tipo) && typeof x.texto === 'string' ? [x] : [] } catch { return [] }
  })
  return { sucesos, resto: queda }
}

export interface BloqueTabla { tipo: 'tabla'; titulo: string; cabecera: string[]; derecha: boolean[]; filas: string[][] }
export type Bloque = { tipo: 'texto'; texto: string } | BloqueTabla

const celdas = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((x) => x.trim())
const SEPARADOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/

/** Parte la respuesta en trozos de texto y tablas. La línea en negrita justo encima de una tabla es su título. */
export function trocear(md: string): Bloque[] {
  const lineas = md.split('\n'), out: Bloque[] = []
  let texto: string[] = []
  const soltar = () => { const x = texto.join('\n').trim(); if (x) out.push({ tipo: 'texto', texto: x }); texto = [] }
  for (let i = 0; i < lineas.length; i++) {
    if (!lineas[i].trim().startsWith('|') || !SEPARADOR.test(lineas[i + 1] ?? '') || !lineas[i + 1].includes('-')) { texto.push(lineas[i]); continue }
    while (texto.length && !texto[texto.length - 1].trim()) texto.pop()
    const t = /^\*\*([^*]+)\*\*$/.exec(texto[texto.length - 1]?.trim() ?? '')
    if (t) texto.pop()
    soltar()
    const cabecera = celdas(lineas[i]).map((x) => x.replace(/\*\*/g, ''))
    const derecha = celdas(lineas[i + 1]).map((x) => /-:$/.test(x))
    const filas: string[][] = []
    for (i += 2; i < lineas.length && lineas[i].trim().startsWith('|'); i++) filas.push(cabecera.map((_, k) => (celdas(lineas[i])[k] ?? '').replace(/\*\*/g, '')))
    i--
    out.push({ tipo: 'tabla', titulo: t?.[1] ?? '', cabecera, derecha, filas })
  }
  soltar()
  return out
}

/** Una celda para el Excel: los importes y los números, como número. */
export function valorExcel(x: string): string | number {
  const m = /^([−-]?)(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?( €)?$/.exec(x)
  if (!m || (!m[3] && !m[4] && /^0\d/.test(m[2]))) return x
  return Number(`${m[1] ? '-' : ''}${m[2].replace(/\./g, '')}.${m[3] ?? '0'}`)
}

export interface PreguntaGuardada { id: string; charla_id: string; agente: string; pregunta: string; respuesta: string | null; acciones: Accion[]; estado: 'en_curso' | 'bien' | 'mal'; creado_at: string }
export interface Charla { id: string; agente: string; titulo: string; dia: string; preguntas: PreguntaGuardada[] }

/** Las charlas de antes, la última primero, con sus preguntas en orden. */
export function charlasDe(filas: readonly PreguntaGuardada[]): Charla[] {
  const de = new Map<string, PreguntaGuardada[]>()
  for (const f of [...filas].sort((a, b) => a.creado_at.localeCompare(b.creado_at))) { const x = de.get(f.charla_id); if (x) x.push(f); else de.set(f.charla_id, [f]) }
  return [...de].map(([id, ps]) => ({ id, agente: ps[0].agente, titulo: ps[0].pregunta, dia: ps[ps.length - 1].creado_at, preguntas: ps })).sort((a, b) => b.dia.localeCompare(a.dia))
}
