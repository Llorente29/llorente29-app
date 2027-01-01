// supabase/functions/_shared/estimacion/justificante130.ts
//
// P130 (16/12) · Leer el 130 YA PRESENTADO de su justificante en PDF (el de la Sede de la AEAT o el que saca ERP10, que
// es el mismo documento: página de «Información de la presentación» + el modelo con sus casillas).
//
// Para qué: los trimestres presentados fuera de Sumied (ERP10, la Sede) se enseñan EXACTAMENTE como se presentaron,
// no como los calcula Sumied hoy (Julio, 16/12: «1T–3T cerrados, lo presentado tal cual»). Teclear 19 casillas a mano
// es donde se cuela el error; aquí se leen del PDF y la persona solo las mira y confirma.
//
// Determinista: el texto del PDF con su posición (getTextContent de pdfjs). Cada importe («41.557,91», «-2.076,04»)
// es de la casilla cuyo número de dos cifras está en su misma fila y más cerca por su izquierda (la columna de las
// cajas). Una casilla sin importe en el PDF es 0, como la deja la AEAT. Nada se adivina: si falta el ejercicio, el
// periodo, la fecha o alguna cifra no casa (03 = 01 − 02, 07 = 04 − 05 − 06, 19 = 17 − 18), no se lee.

import { CASILLAS_130, type Casilla, type Casillas } from './modelo130.ts'
import type { Trimestre } from './libro.ts'

/** Un trozo de texto del PDF: su texto y dónde empieza (x, y en puntos, y hacia arriba). */
export interface Trozo { str: string; x: number; y: number }
export interface PaginaTexto { trozos: Trozo[] }

export interface Justificante130 {
  ejercicio: number
  trimestre: Trimestre
  /** En céntimos, como el resto del 130 de Sumied. */
  casillas: Casillas
  /** AAAA-MM-DD. */
  presentadoEl: string
  justificante: string | null
  csv: string | null
  /** La hora de la presentación (HH:MM:SS), si sale: entre dos del mismo día manda la última. */
  hora: string | null
  /** Los NIF de 9 caracteres que salen en el documento (para comprobar que es de esta empresa). */
  nifs: string[]
  /** T130 · El NIF de quien declara: el único de la página del modelo (en la hoja de presentación sale también el de quien lo presentó). */
  nifDeclarante: string | null
}

export class JustificanteNoLeido extends Error {}

const IMPORTE = /^-?\d{1,3}(?:\.\d{3})*,\d{2}$/
const MISMA_FILA = 4
/** Una cifra con decimales escrita de otra forma («−12,00», «- 12,00», «12,00-»): sin esto pasaría por casilla vacía. */
const CASI_IMPORTE = /^[^A-Za-z]*\d\s*,\s*\d{1,2}[^A-Za-z\d]*$/
const SIGNO = /^[-−–]$/

const centimos = (s: string) => {
  const neg = s.startsWith('-')
  const n = Number(s.replace(/^-/, '').replace(/\./g, '').replace(',', ''))
  return neg ? -n : n
}

/** Las líneas de texto de una página (los trozos de una fila, de izquierda a derecha), de arriba abajo. */
function lineas(p: PaginaTexto): string[] {
  const filas: { y: number; t: Trozo[] }[] = []
  for (const t of [...p.trozos].sort((a, b) => b.y - a.y)) {
    if (!t.str.trim()) continue
    const f = filas.find((x) => Math.abs(x.y - t.y) <= MISMA_FILA)
    if (f) f.t.push(t); else filas.push({ y: t.y, t: [t] })
  }
  return filas.map((f) => f.t.sort((a, b) => a.x - b.x).map((t) => t.str.trim()).join(' '))
}

/** Las casillas de la página del modelo (null si en esta página no hay ninguna). */
function casillasDe(p: PaginaTexto): Partial<Record<Casilla, number>> | null {
  const cajas = p.trozos.filter((t) => /^(0[1-9]|1[0-9])$/.test(t.str.trim()))
  const importes = p.trozos.filter((t) => IMPORTE.test(t.str.trim()))
  const fuera: Partial<Record<Casilla, number>> = {}
  let n = 0
  const enCaja = (t: Trozo) => cajas.some((c) => Math.abs(c.y - t.y) <= MISMA_FILA && c.x < t.x)
  for (const v of importes) {
    const caja = cajas.filter((c) => Math.abs(c.y - v.y) <= MISMA_FILA && c.x < v.x).sort((a, b) => b.x - a.x)[0]
    if (!caja) continue
    const k = caja.str.trim() as Casilla
    if (k in fuera) throw new JustificanteNoLeido(`La casilla ${k} sale dos veces en el PDF.`)
    fuera[k] = centimos(v.str.trim()); n++
  }
  if (n && p.trozos.some((t) => { const s = t.str.trim(); return enCaja(t) && !IMPORTE.test(s) && (CASI_IMPORTE.test(s) || (SIGNO.test(s) && importes.some((v) => Math.abs(v.y - t.y) <= MISMA_FILA && v.x > t.x && v.x - t.x < 60))) })) {
    throw new JustificanteNoLeido('Una cifra del PDF está escrita de una forma que no se reconoce: no se guarda nada.')
  }
  return n ? fuera : null
}

const fechaIso = (d: string) => { const m = d.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null }

const NIF = /\b([0-9XYZKLM]\d{7}[A-Z]|[A-HJNP-SUVW]\d{7}[0-9A-J])\b/g
const nifsDe = (texto: string) => [...new Set([...texto.toUpperCase().matchAll(NIF)].map((m) => m[1]))]

/**
 * T130 (1/01) · Los 130 que hay dentro de un PDF. El «Resumen de declaraciones» que el despacho manda a cada cliente junta los justificantes de
 * todos sus modelos (130, 303, 111…): cada uno empieza en su hoja «Información de la presentación» y llega hasta la siguiente.
 */
export function documentos130(paginas: readonly PaginaTexto[]): PaginaTexto[][] {
  const fuera: PaginaTexto[][] = []
  let actual: PaginaTexto[] | null = null
  for (const p of paginas) {
    const texto = lineas(p).join('\n')
    if (/INFORMACI[OÓ]N DE LA PRESENTACI[OÓ]N/i.test(texto)) {
      actual = /Modelo\s*:?\s*130\b/.test(texto) ? [] : null
      if (actual) fuera.push(actual)
    }
    actual?.push(p)
  }
  return fuera
}

/**
 * Lee el justificante (si el PDF junta varios modelos, el primer 130). Lanza JustificanteNoLeido con el porqué (en palabras de la pantalla) si no es un 130 presentado
 * o si sus cifras no casan entre sí.
 */
export function leerJustificante130(pdf: readonly PaginaTexto[]): Justificante130 {
  const paginas = documentos130(pdf)[0] ?? pdf
  const todas = paginas.map(lineas)
  const texto = todas.flat().join('\n')
  if (!/Modelo\s*:?\s*130|\b130\b/.test(texto) || !/Pago fraccionado/i.test(texto)) throw new JustificanteNoLeido('No parece el justificante de un modelo 130: no dice «Modelo 130» ni «Pago fraccionado».')

  // El modelo: la página con las casillas.
  let leidas: Partial<Record<Casilla, number>> | null = null
  let pagModelo = -1
  for (let i = 0; i < paginas.length; i++) {
    const c = casillasDe(paginas[i])
    if (!c) continue
    if (leidas) throw new JustificanteNoLeido('Detrás de la hoja de presentación hay más de una página con casillas: no se sabe cuál es la suya.')
    leidas = c; pagModelo = i
  }
  if (!leidas) throw new JustificanteNoLeido('El PDF no trae las casillas del modelo (¿es solo la hoja de la presentación o un escaneo?).')

  // Ejercicio y periodo: «Ejercicio ... 2026  Período ... 3T» (en la página del modelo, el dato puede ir en su propia fila).
  const lm = todas[pagModelo].join('\n')
  const per = lm.match(/\b(20\d{2})\b[^\n]*?\b([1-4])\s*T\b/) ?? texto.match(/Ejercicio[^\n]*?(20\d{2})[^\n]*?Per[ií]odo[^\n]*?([1-4])\s*T\b/i)
  if (!per) throw new JustificanteNoLeido('No se ve el ejercicio ni el periodo («2026 · 3T») en el PDF.')
  const ejercicio = Number(per[1]), trimestre = Number(per[2]) as Trimestre

  // La fecha, el justificante y el CSV, solo de la hoja de la presentación: lo que venga detrás puede ser de otro documento.
  const hoja = paginas === pdf ? texto : todas[0].join('\n')
  const fecha = hoja.match(/Presentaci[oó]n realizada el:?\s*(\d{2}[-/.]\d{2}[-/.]\d{4})(?:\s*a las\s*(\d{2}:\d{2}(?::\d{2})?))?/i)
  const presentadoEl = fecha ? fechaIso(fecha[1]) : null
  if (!presentadoEl) throw new JustificanteNoLeido('No se ve la fecha de presentación («Presentación realizada el: …»): sin ella no consta como presentado.')
  const just = hoja.match(/(?:N[uú]mero|N\.?º)\s*(?:de\s*)?justificante:?\s*(\d{13})\b/i)
  const csv = hoja.match(/C[oó]digo Seguro de Verificaci[oó]n:?\s*([A-Z0-9]{16})\b/)
  const enModelo = lm.match(/justificante:?[^\n\d]*(\d{13})\b/i)
  if (just && enModelo && just[1] !== enModelo[1]) throw new JustificanteNoLeido('El número de justificante de la hoja de presentación no es el del modelo: no son del mismo 130.')
  const nifs = nifsDe(texto)
  const declarante = nifsDe(lm)

  const casillas = {} as Casillas
  for (const k of CASILLAS_130) casillas[k] = leidas[k] ?? 0
  const no = (que: string) => { throw new JustificanteNoLeido(`Las cifras leídas no casan (${que}): no se guarda nada. Revisa que el PDF sea el justificante entero.`) }
  if (casillas['03'] !== casillas['01'] - casillas['02']) no('03 ≠ 01 − 02')
  if (casillas['07'] !== casillas['04'] - casillas['05'] - casillas['06']) no('07 ≠ 04 − 05 − 06')
  if (casillas['11'] !== casillas['09'] - casillas['10']) no('11 ≠ 09 − 10')
  if (casillas['12'] !== Math.max(0, casillas['07'] + casillas['11'])) no('12 ≠ 07 + 11')
  if (casillas['14'] !== casillas['12'] - casillas['13']) no('14 ≠ 12 − 13')
  if (casillas['17'] !== casillas['14'] - casillas['15'] - casillas['16']) no('17 ≠ 14 − 15 − 16')
  if (casillas['19'] !== casillas['17'] - casillas['18']) no('19 ≠ 17 − 18')

  return { ejercicio, trimestre, casillas, presentadoEl, justificante: just?.[1] ?? null, csv: csv?.[1] ?? null, hora: fecha?.[2] ?? null, nifs,
    nifDeclarante: declarante.length === 1 ? declarante[0] : null }
}

/** Lo que se usa de pdfjs-dist para sacar el texto con su posición. */
export interface PdfJsTexto {
  getDocument: (src: { data: Uint8Array; verbosity?: number; isEvalSupported?: boolean }) => {
    promise: Promise<{ numPages: number; getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: unknown[] }> }> }>
    destroy: () => Promise<void>
  }
}

/** Las páginas del PDF como trozos de texto con su posición. */
export async function paginasTexto(pdfjs: PdfJsTexto, bytes: ArrayBuffer): Promise<PaginaTexto[]> {
  const carga = pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)), verbosity: 0, isEvalSupported: false })
  try {
    const doc = await carga.promise
    const fuera: PaginaTexto[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const tc = await (await doc.getPage(n)).getTextContent()
      const trozos: Trozo[] = []
      for (const it of tc.items as { str?: unknown; transform?: unknown }[]) {
        if (typeof it.str !== 'string' || !Array.isArray(it.transform)) continue
        trozos.push({ str: it.str, x: Number(it.transform[4]), y: Number(it.transform[5]) })
      }
      fuera.push({ trozos })
    }
    return fuera
  } finally { await carga.destroy() }
}
