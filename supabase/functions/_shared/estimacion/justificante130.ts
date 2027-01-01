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

/**
 * T130b (1/01) · El PDF que da la propia Sede al presentar (el «M130 3T 2026 ….pdf» que el despacho adjunta suelto): los rótulos y los números de las
 * casillas van dibujados, no escritos, así que de la página solo salen los importes. El impreso es siempre el mismo: cada casilla tiene su fila fija.
 * Altura en puntos del importe de cada una, medida en los del 1T, 2T y 3T de 2026 (las que venían vacías, 08 a 11, 15, 16 y 18, por el borde de su caja).
 * Vale solo para 2026: antes de leer los de otro año hay que medir uno, porque nada más distingue la 05 de la 06 ni la 15 de la 16.
 */
const EJERCICIO_SEDE = '2026'
const FILA_SEDE: Record<Casilla, number> = {
  '01': 603.6, '02': 592, '03': 580.1, '04': 568.3, '05': 544.8, '06': 520.4, '07': 496.2, '08': 460.3, '09': 448.3, '10': 436.7, '11': 424.3,
  '12': 388.3, '13': 376.6, '14': 364.7, '15': 340, '16': 315.7, '17': 304.9, '18': 280, '19': 268.7,
}
const cerca = (a: number, b: number) => Math.abs(a - b) <= MISMA_FILA

/** Las casillas de la página del modelo en el PDF de la Sede (null si no es ese PDF). Cualquier cosa fuera de su sitio, y no se lee. */
function casillasDeLaSede(p: PaginaTexto, csv: string | null): Partial<Record<Casilla, number>> | null {
  const t = p.trozos.filter((x) => x.str.trim()).map((x) => ({ ...x, str: x.str.trim() }))
  const pie = t.filter((x) => x.y < 30).map((x) => x.str).join(' ')
  // El pie lleva el CSV: tiene que ser el de la hoja de la presentación.
  if (!csv || !/La autenticidad de este documento/i.test(pie) || !new RegExp(`\\b${csv}\\b`).test(pie)) return null
  const no = () => { throw new JustificanteNoLeido('Las cifras de ese PDF no están donde van en el impreso del 130: no se guarda nada.') }
  if (!t.some((x) => x.str === EJERCICIO_SEDE && cerca(x.y, 729.7) && x.x > 400 && x.x < 470) || !t.some((x) => /^[1-4]T$/.test(x.str) && cerca(x.y, 729.7) && x.x > 520)) no()
  const fuera: Partial<Record<Casilla, number>> = {}
  let ingreso: number | null = null
  for (const x of t) {
    if (x.y > 620 || x.y < 200) continue
    if (!IMPORTE.test(x.str)) { if (/\d/.test(x.str) && x.x > 400) no(); continue }
    if (x.x < 250 && cerca(x.y, 213.8)) { ingreso = centimos(x.str); continue }
    const k = CASILLAS_130.find((c) => cerca(FILA_SEDE[c], x.y))
    if (!k || k in fuera || x.x < 476 || x.x > 566) no()
    else fuera[k] = centimos(x.str)
  }
  if (!Object.keys(fuera).length) return null
  // Aquí el número de la casilla no está escrito: además de las sumas de siempre, el 20 % y el 2 % y el importe del ingreso tienen que casar.
  const v = (k: Casilla) => fuera[k] ?? 0
  const pct = (k: Casilla, de: Casilla, por: number) => Math.abs(v(k) - Math.max(0, v(de)) * por) > 1
  if (pct('04', '03', 0.2) || pct('09', '08', 0.02) || (ingreso !== null && ingreso !== v('19'))) no()
  return fuera
}

const fechaIso = (d: string) => { const m = d.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null }

const NIF = /\b([0-9XYZKLM]\d{7}[A-Z]|[A-HJNP-SUVW]\d{7}[0-9A-J])\b/g
const nifsDe = (texto: string) => [...new Set([...texto.toUpperCase().matchAll(NIF)].map((m) => m[1]))]

const esHoja = (texto: string) => /INFORMACI[OÓ]N DE LA PRESENTACI[OÓ]N/i.test(texto)
const esBorrador = (texto: string) => /Borrador no v[aá]lido para su presentaci[oó]n/i.test(texto)

/**
 * T130 (1/01) · Los 130 que hay dentro de un PDF. El «Resumen de declaraciones» que el despacho manda a cada cliente junta los justificantes de
 * todos sus modelos (130, 303, 111…): cada uno empieza en su hoja «Información de la presentación» y llega hasta la siguiente.
 */
export function documentos130(paginas: readonly PaginaTexto[]): PaginaTexto[][] {
  const fuera: PaginaTexto[][] = []
  let actual: PaginaTexto[] | null = null
  for (const p of paginas) {
    const texto = lineas(p).join('\n')
    if (esHoja(texto)) {
      actual = /Modelo\s*:?\s*130\b/.test(texto) ? [] : null
      if (actual) fuera.push(actual)
    }
    // Detrás del último justificante el despacho pega a veces el borrador de otro modelo.
    if (esBorrador(texto)) actual = null
    actual?.push(p)
  }
  return fuera.filter((d) => d.length)
}

/**
 * Lee el justificante (si el PDF junta varios modelos, el primer 130). Lanza JustificanteNoLeido con el porqué (en palabras de la pantalla) si no es un 130 presentado
 * o si sus cifras no casan entre sí.
 */
export function leerJustificante130(pdf: readonly PaginaTexto[]): Justificante130 {
  const noEs = 'No parece el justificante de un modelo 130: no dice «Modelo 130» ni «Pago fraccionado».'
  const suyas = documentos130(pdf)[0]
  // Con la hoja de presentación de otro modelo, lo que venga detrás no es un 130 presentado: sería el borrador con la fecha y el CSV de otro.
  if (!suyas && pdf.some((p) => esHoja(lineas(p).join('\n')))) throw new JustificanteNoLeido(noEs)
  const paginas = suyas ?? pdf.filter((p) => !esBorrador(lineas(p).join('\n')))
  const todas = paginas.map(lineas)
  const texto = todas.flat().join('\n')
  // La fecha, el justificante y el CSV, solo de la hoja de la presentación: lo que venga detrás puede ser de otro documento.
  const hoja = suyas ? todas[0].join('\n') : texto
  const csv = hoja.match(/C[oó]digo Seguro de Verificaci[oó]n:?\s*([A-Z0-9]{16})\b/)
  let deLaSede = false
  const porPagina = paginas.map((p, i) => {
    const c = casillasDe(p)
    if (c || !suyas || i === 0) return c
    const s = casillasDeLaSede(p, csv?.[1] ?? null)
    if (s) deLaSede = true
    return s
  })
  if (!/Modelo\s*:?\s*130|\b130\b/.test(texto) || (!/Pago fraccionado/i.test(texto) && !deLaSede)) throw new JustificanteNoLeido(noEs)

  // El modelo: la página con las casillas.
  let leidas: Partial<Record<Casilla, number>> | null = null
  let pagModelo = -1
  for (let i = 0; i < paginas.length; i++) {
    const c = porPagina[i]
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

  const fecha = hoja.match(/Presentaci[oó]n realizada el:?\s*(\d{2}[-/.]\d{2}[-/.]\d{4})(?:\s*a las\s*(\d{2}:\d{2}(?::\d{2})?))?/i)
  const presentadoEl = fecha ? fechaIso(fecha[1]) : null
  if (!presentadoEl) throw new JustificanteNoLeido('No se ve la fecha de presentación («Presentación realizada el: …»): sin ella no consta como presentado.')
  const just = hoja.match(/(?:N[uú]mero|N\.?º)\s*(?:de\s*)?justificante:?\s*(\d{13})\b/i)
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
