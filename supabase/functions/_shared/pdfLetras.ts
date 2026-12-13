// supabase/functions/_shared/pdfLetras.ts
//
// PDF1 · LAS LETRAS DE UN PDF SOLO ESCRIBEN LO QUE TIENEN (Julio, 13/12). En los PDF de Facturación la retención salía
// `" 1 2 6 , 0 0` en vez de «-126,00 €»: se escribía con «−» (U+2212, el menos tipográfico) y ninguna de las letras lo
// tiene. La Helvetica de jsPDF solo sabe WinAnsi: con un carácter de fuera, jsPDF escribe la cadena entera en UTF-16 y
// sale basura con espacios. Las letras incrustadas (Inter y Space Grotesk, fuentes/sumied.ts, recortadas al latino) no
// tienen ese glifo: el signo no sale y la cifra queda corrida.
//
// El arreglo va en el origen, no línea a línea: `letrasSeguras(doc)`, justo después de crear el documento, hace que todo
// lo que escribe y mide (text, getTextWidth, getStringUnitWidth y splitTextToSize) pase antes por `aLasLetras` con la
// letra que está puesta en ese momento:
//   · lo que la letra tiene, tal cual;
//   · lo que no, por su equivalente que sí está (REEMPLAZOS: «−» → «-», «…» → «...», comillas tipográficas → rectas,
//     espacios raros → espacio, «€» → «EUR»…; o la letra sin su tilde, si la tilde no está), y si no hay ninguno, «?».
// Qué tiene cada letra no se escribe a mano: la incrustada, su propio cmap (jsPDF lo lee del TTF al añadirla); la
// Helvetica, Times y Courier de jsPDF, WinAnsi. Así una letra nueva o un dato raro del cliente (un nombre con comillas
// tipográficas pegado de Word) nunca vuelve a salir roto.
// Lo usan todos los PDF de _shared y de src/modules/conta que escriben texto. Lo prueba
// tests/unit/modules/conta/pdf1/letras.test.ts: cada carácter que llega a jsPDF está en su letra.
// Sin dependencias de Node ni de Deno.

/** WinAnsi: lo que escriben bien la Helvetica, la Times y la Courier de jsPDF (medido con pdfjs el 13/12). */
export const WIN_ANSI: ReadonlySet<number> = new Set<number>([
  ...Array.from({ length: 0x7e - 0x20 + 1 }, (_, i) => 0x20 + i),
  ...Array.from({ length: 0xff - 0xa0 + 1 }, (_, i) => 0xa0 + i),
  0x152, 0x153, 0x160, 0x161, 0x178, 0x17d, 0x17e, 0x192, 0x2c6, 0x2dc, 0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d,
  0x201e, 0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2039, 0x203a, 0x20ac, 0x2122,
])

/** Lo que se pone en lugar de un carácter que la letra no tiene, por orden de preferencia. */
export const REEMPLAZOS: Readonly<Record<number, readonly string[]>> = {
  // Los guiones y el signo menos: el menos de un importe es «-» («-126,00 €»), como lo escribe Intl en es-ES.
  0x2212: ['-'], 0x2010: ['-'], 0x2011: ['-'], 0x2012: ['-'], 0x2013: ['-'], 0x2014: ['-'], 0x2015: ['-'], 0xfe63: ['-'], 0xff0d: ['-'],
  // Las comillas y los primos.
  0x2018: ["'"], 0x2019: ["'"], 0x201a: [','], 0x201b: ["'"], 0x2032: ["'"], 0x2039: ['<'], 0x203a: ['>'],
  0x201c: ['"'], 0x201d: ['"'], 0x201e: ['"'], 0x201f: ['"'], 0x2033: ['"'], 0x00ab: ['"'], 0x00bb: ['"'],
  // Puntos y viñetas.
  0x2026: ['...'], 0x2022: ['·', '-'], 0x2219: ['·', '-'], 0x25cf: ['·', '-'], 0x00b7: ['-'],
  // Espacios: los raros, espacio; los de anchura cero y el guion blando, nada.
  0x00a0: [' '], 0x2000: [' '], 0x2001: [' '], 0x2002: [' '], 0x2003: [' '], 0x2004: [' '], 0x2005: [' '], 0x2006: [' '], 0x2007: [' '],
  0x2008: [' '], 0x2009: [' '], 0x200a: [' '], 0x202f: [' '], 0x205f: [' '], 0x3000: [' '],
  0x200b: [''], 0x200c: [''], 0x200d: [''], 0x2060: [''], 0xfeff: [''], 0x00ad: [''],
  // Signos.
  0x20ac: ['EUR'], 0x2122: ['TM'], 0x00d7: ['x'], 0x2264: ['<='], 0x2265: ['>='], 0x2260: ['!='], 0x2192: ['->'], 0x2190: ['<-'],
  0x00ba: ['o'], 0x00aa: ['a'], 0x2116: ['No'],
}

/** Una prueba de «esta letra tiene este carácter». */
export type TieneLetra = (cp: number) => boolean

/**
 * El texto con solo lo que la letra tiene: lo demás, por su reemplazo, por la letra sin su tilde o, sin nada, por «?».
 * Un salto de línea se queda (jsPDF parte por él).
 */
export function aLasLetras(texto: string, tiene: TieneLetra): string {
  let fuera = false
  for (const ch of texto) { const cp = ch.codePointAt(0)!; if (cp !== 10 && cp !== 13 && !tiene(cp)) { fuera = true; break } }
  if (!fuera) return texto
  let out = ''
  for (const ch of texto) out += unoALaLetra(ch, tiene)
  return out
}

const todoDentro = (s: string, tiene: TieneLetra) => [...s].every((c) => tiene(c.codePointAt(0)!))
function unoALaLetra(ch: string, tiene: TieneLetra): string {
  const cp = ch.codePointAt(0)!
  if (cp === 10 || cp === 13 || tiene(cp)) return ch
  for (const r of REEMPLAZOS[cp] ?? []) if (todoDentro(r, tiene)) return r
  // La letra sin su tilde (ā → a, ő → o), o su forma compatible (ﬁ → fi, ² → 2), si eso sí está.
  const base = ch.normalize('NFKD').replace(/\p{M}/gu, '')
  if (base && base !== ch && todoDentro(base, tiene)) return base
  return tiene(0x3f) ? '?' : ''
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = any
const MARCA = '__pdf1LetrasSeguras'
const PORLETRA = new WeakMap<object, TieneLetra>()

/**
 * Lo que tiene la letra puesta ahora en el documento: la incrustada, su cmap (el que jsPDF leyó del TTF); la Helvetica,
 * la Times y la Courier, WinAnsi. La Symbol y la ZapfDingbats (que nadie usa aquí) se dejan como están.
 */
export function letraPuesta(doc: Doc): TieneLetra | null {
  const f = doc.getFont?.()
  if (!f) return null
  if (f.encoding === 'Identity-H') {
    const ya = PORLETRA.get(f)
    if (ya) return ya
    const mapa: Record<string, number> | undefined = f.metadata?.cmap?.unicode?.codeMap
    if (!mapa) return null
    const tiene: TieneLetra = (cp) => cp !== 0xffff && (mapa[cp] ?? 0) > 0
    PORLETRA.set(f, tiene)
    return tiene
  }
  const nombre = String(f.fontName ?? '').toLowerCase()
  if (nombre === 'symbol' || nombre === 'zapfdingbats') return null
  return (cp) => WIN_ANSI.has(cp)
}

/** El texto (o las líneas) con solo lo que tiene la letra puesta ahora. */
export function paraLaLetra<T extends string | string[]>(doc: Doc, t: T): T {
  const tiene = letraPuesta(doc)
  if (!tiene) return t
  if (typeof t === 'string') return aLasLetras(t, tiene) as T
  if (Array.isArray(t)) return t.map((x) => (typeof x === 'string' ? aLasLetras(x, tiene) : x)) as T
  return t
}

/**
 * PDF1 · Desde aquí, todo lo que el documento escribe o mide pasa por `paraLaLetra` con la letra de ese momento. Se llama
 * justo después de crear el documento. Si ya se llamó (un mismo documento para varias facturas, r22/pdf.ts), no hace nada.
 */
export function letrasSeguras<D>(doc: D): D {
  const d = doc as Doc
  if (!d || d[MARCA]) return doc
  const text = d.text, ancho = d.getTextWidth, unidad = d.getStringUnitWidth, partir = d.splitTextToSize
  d.text = function (t: string | string[], ...resto: unknown[]) { return text.call(this, paraLaLetra(d, t), ...resto) }
  if (typeof ancho === 'function') d.getTextWidth = function (t: string) { return ancho.call(this, paraLaLetra(d, t)) }
  if (typeof unidad === 'function') d.getStringUnitWidth = function (t: string, ...resto: unknown[]) { return unidad.call(this, paraLaLetra(d, t), ...resto) }
  if (typeof partir === 'function') d.splitTextToSize = function (t: string | string[], ...resto: unknown[]) { return partir.call(this, paraLaLetra(d, t), ...resto) }
  d[MARCA] = true
  return doc
}
