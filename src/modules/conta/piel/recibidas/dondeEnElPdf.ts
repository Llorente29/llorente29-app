// src/modules/conta/piel/recibidas/dondeEnElPdf.ts
//
// D3 · «Verde = leído del PDF. Pasa el ratón por un campo: te enseño de dónde» (maqueta aprobada, vista 1). Sin tocar la
// lectura: se busca el valor de cada casilla en la capa de texto del PDF (la que da pdf.js con su posición) y se dice
// dónde está, para marcarlo encima del PDF. Sin React ni pdf.js: se prueba solo (tests/unit/modules/conta/d3recibidas).
//
//   · Se busca normalizado: mayúsculas y sin acentos; las fechas en sus formas (07/11/2026, 7-11-26, 2026-11-07,
//     «7 de noviembre de 2026», «Nov 7, 2026»); los importes con coma o punto, con o sin miles (1.234,56 · 1234.56 ·
//     1,234.56) y sin confundir 40 con 40000017; el NIF con o sin guiones, espacios ni «ES» delante; el número de factura
//     con sus separadores; el nombre del proveedor sin la forma jurídica (S.L., S.A.U.…).
//   · Un PDF escaneado (una foto, sin texto) no tiene capa de texto: no sale ninguna marca, y no pasa nada más.

/** Un trozo de texto de una página, en las unidades de la página (origen arriba a la izquierda; `y`, su parte de arriba). */
export interface TrozoTexto { str: string; x: number; y: number; ancho: number; alto: number }
export interface PaginaTexto { ancho: number; alto: number; trozos: readonly TrozoTexto[] }

export type ClaseCampo = 'texto' | 'codigo' | 'nif' | 'fecha' | 'importe'
/** Una casilla de la ficha: su clave (la que se señala), qué es y su valor (o sus valores: el de la ficha y el leído). */
export interface CampoLeido { clave: string; clase: ClaseCampo; valores: readonly (string | number | null | undefined)[] }

/** Dónde está: la página (desde 0) y el rectángulo en partes de la página (0–1), para pintarlo a cualquier tamaño. */
export interface MarcaPdf { clave: string; pagina: number; x: number; y: number; ancho: number; alto: number }

// ── El texto de la página, seguido, y de qué trozo sale cada letra ───────────────────────────────────────────────────

interface Flujo { t: string; u: string; de: Int32Array; pos: Int32Array }

/** Una letra a mayúscula y sin su acento, sin cambiar la longitud (para que cada letra siga sabiendo de dónde viene). */
const normal = (c: string) => {
  const n = c.normalize('NFD')[0]?.toUpperCase() ?? c
  return n.length === 1 ? n : c
}

/** Todo el texto así, letra a letra (por unidades de UTF-16: la misma longitud, cada letra en su sitio). */
const normalTexto = (s: string) => s.split('').map(normal).join('')

/** Junta los trozos: pegados si se tocan en la misma línea, con un espacio si hay hueco, con un salto si cambia la línea. */
export function flujoDe(p: PaginaTexto): Flujo {
  let t = ''
  const de: number[] = []
  const pos: number[] = []
  let antes: TrozoTexto | null = null
  p.trozos.forEach((z, i) => {
    if (!z.str) return
    if (antes) {
      const mismaLinea = Math.abs(z.y - antes.y) < Math.max(z.alto, antes.alto) * 0.5
      const hueco = z.x - (antes.x + antes.ancho)
      const sep = !mismaLinea ? '\n' : hueco > Math.max(z.alto, antes.alto) * 0.2 ? ' ' : ''
      for (const c of sep) { t += c; de.push(-1); pos.push(-1) }
    }
    for (let k = 0; k < z.str.length; k++) { t += z.str[k]; de.push(i); pos.push(k) }
    antes = z
  })
  return { t, u: normalTexto(t), de: Int32Array.from(de), pos: Int32Array.from(pos) }
}

// ── Cada clase de casilla, su forma de buscarla ──────────────────────────────────────────────────────────────────────

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const ALNUM = 'A-Z0-9'
const conBordes = (cuerpo: string) => new RegExp(`(?<![${ALNUM}])(?:${cuerpo})(?![${ALNUM}])`, 'g')

function todas(re: RegExp, s: string): [number, number][] {
  const r: [number, number][] = []
  for (const m of s.matchAll(re)) if (m.index !== undefined && m[0].length) r.push([m.index, m.index + m[0].length])
  return r
}

/** El número de factura: sus trozos (letras y cifras) en orden, con sus separadores o con otros (hasta 3). */
function buscarCodigo(u: string, valor: string): [number, number][] {
  const partes = normalTexto(valor).match(/[A-Z0-9]+/g) ?? []
  if (partes.join('').length < 2) return []
  return todas(conBordes(partes.map(escapar).join(`[^${ALNUM}\\n]{0,3}`)), u)
}

/** El NIF: sus letras y cifras con o sin guiones, puntos o espacios, y con o sin «ES» delante (en el PDF o en el valor). */
function buscarNif(u: string, valor: string): [number, number][] {
  let v = normalTexto(valor).replace(/[^A-Z0-9]/g, '')
  if (/^ES[A-Z0-9]\d{7}[A-Z0-9]$/.test(v)) v = v.slice(2)
  if (v.length < 5) return []
  return todas(conBordes(`(?:ES[\\s.-]?)?${[...v].map(escapar).join('[\\s.-]?')}`), u)
}

const FORMAS = /,?\s*\b(S\.?\s?L\.?\s?(?:U|L|P|N\.?\s?E)?\.?|S\.?\s?A\.?\s?U?\.?|S\.?\s?C\.?(?:\s?P\.?)?|S\.?\s?COOP\.?(?:\s?\w+\.?)?|C\.?\s?B\.?|S\.?\s?A\.?\s?R\.?\s?L\.?|GMBH|LTD\.?|INC\.?|B\.?\s?V\.?)\s*$/

/** El nombre del proveedor: sus palabras, sin la forma jurídica; si no está entero, sus dos primeras palabras. */
function buscarTexto(u: string, valor: string): [number, number][] {
  const sin = normalTexto(valor).trim().replace(FORMAS, '').trim()
  const palabras = (sin.match(/[A-Z0-9]+/g) ?? []).filter((w) => w.length > 1 || /\d/.test(w))
  if (!palabras.length || palabras.join('').length < 3) return []
  const entero = todas(conBordes(palabras.map(escapar).join(`[^${ALNUM}]+`)), u)
  if (entero.length || palabras.length < 3) return entero
  const dos = palabras.slice(0, 2)
  return dos.join('').length >= 6 ? todas(conBordes(dos.map(escapar).join(`[^${ALNUM}]+`)), u) : []
}


const MESES: Record<string, number> = {
  ENE: 1, JAN: 1, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, AUG: 8, SEP: 9, SET: 9, OCT: 10, NOV: 11, DIC: 12, DEC: 12,
}
const mesDe = (palabra: string) => MESES[palabra.slice(0, 3)] ?? null
const anio = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y))

/** La fecha (AAAA-MM-DD) en sus formas: día/mes/año con / . - (año de 2 o 4), el año delante, y con el mes en letra. */
function buscarFecha(u: string, valor: string): [number, number][] {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor)
  if (!m) return []
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const r: [number, number][] = []
  const es = (yy: number, mm: number | null, dd: number) => yy === y && mm === mo && dd === d
  for (const x of u.matchAll(/(?<!\d)(\d{1,2})\s?[/.-]\s?(\d{1,2})\s?[/.-]\s?(\d{4}|\d{2})(?!\d)/g)) if (es(anio(x[3]), Number(x[2]), Number(x[1]))) r.push([x.index!, x.index! + x[0].length])
  for (const x of u.matchAll(/(?<!\d)(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/g)) if (es(Number(x[1]), Number(x[2]), Number(x[3]))) r.push([x.index!, x.index! + x[0].length])
  for (const x of u.matchAll(/(?<!\d)(\d{1,2})(?:\s*DE)?[\s.-]*([A-Z]{3,10})\.?(?:\s*DEL?)?[\s.,-]*(\d{4}|\d{2})(?!\d)/g)) if (es(anio(x[3]), mesDe(x[2]), Number(x[1]))) r.push([x.index!, x.index! + x[0].length])
  for (const x of u.matchAll(/(?<![A-Z])([A-Z]{3,10})\.?\s+(\d{1,2}),?\s+(\d{4})(?!\d)/g)) if (es(Number(x[3]), mesDe(x[1]), Number(x[2]))) r.push([x.index!, x.index! + x[0].length])
  return r
}

/** Lo que puede valer un número escrito: «1.234,56» → 1234,56; «1,234» → 1234 o 1,234; «40» → 40. */
export function valoresDe(escrito: string): { valores: number[]; conDecimales: boolean } {
  const s = escrito.replace(/^[-−]/, '')
  const signo = /^[-−]/.test(escrito) ? -1 : 1
  const punto = s.lastIndexOf('.'), coma = s.lastIndexOf(',')
  const num = (x: string) => Number(x)
  if (punto < 0 && coma < 0) return { valores: [signo * num(s)], conDecimales: false }
  if (punto >= 0 && coma >= 0) {
    const dec = Math.max(punto, coma)
    const ent = s.slice(0, dec).replace(/[.,]/g, '')
    return { valores: [signo * num(`${ent}.${s.slice(dec + 1)}`)], conDecimales: true }
  }
  const sep = punto >= 0 ? '.' : ','
  const trozos = s.split(sep)
  const ultimo = trozos[trozos.length - 1]
  if (trozos.length > 2) return trozos.slice(1).every((t) => t.length === 3) ? { valores: [signo * num(trozos.join(''))], conDecimales: false } : { valores: [], conDecimales: false }
  if (ultimo.length === 3) return { valores: [signo * num(trozos.join('')), signo * num(`${trozos[0]}.${ultimo}`)], conDecimales: false }
  return { valores: [signo * num(`${trozos[0]}.${ultimo}`)], conDecimales: true }
}

/** El importe: los números del PDF que valen lo mismo (al céntimo). Con decimales primero; los enteros, solo si no hay. */
function buscarImporte(t: string, valor: number): [number, number][] {
  if (!Number.isFinite(valor) || valor === 0) return []
  const objetivo = Math.round(Math.abs(valor) * 100)
  const con: [number, number][] = []
  const sin: [number, number][] = []
  for (const x of t.matchAll(/(?<![\d.,])[-−]?\d(?:[\d.,]*\d)?(?![\d])/g)) {
    const v = valoresDe(x[0])
    if (v.valores.some((n) => Math.round(Math.abs(n) * 100) === objetivo)) (v.conDecimales ? con : sin).push([x.index!, x.index! + x[0].length])
  }
  return con.length ? con : Number.isInteger(valor) && Math.abs(valor) >= 10 ? sin : []
}

const aNumero = (v: string | number | null | undefined): number | null => {
  if (typeof v === 'number') return v
  if (!v) return null
  const r = valoresDe(v.trim().replace(/\s|€/g, ''))
  return r.valores[r.valores.length > 1 ? 1 : 0] ?? null
}

function buscar(f: Flujo, c: CampoLeido): [number, number][] {
  for (const v of c.valores) {
    if (v === null || v === undefined || v === '') continue
    const r = c.clase === 'importe' ? buscarImporte(f.t, aNumero(v) ?? NaN)
      : c.clase === 'fecha' ? buscarFecha(f.u, String(v))
        : c.clase === 'nif' ? buscarNif(f.u, String(v))
          : c.clase === 'codigo' ? buscarCodigo(f.u, String(v))
            : buscarTexto(f.u, String(v))
    if (r.length) return r
  }
  return []
}

/** Los rectángulos de un tramo del texto seguido: uno por trozo que toca, en partes de la página. */
function rectangulos(p: PaginaTexto, f: Flujo, [ini, fin]: [number, number], clave: string, pagina: number): MarcaPdf[] {
  const por = new Map<number, [number, number]>()
  for (let k = ini; k < fin; k++) {
    const i = f.de[k]
    if (i < 0) continue
    const [a, b] = por.get(i) ?? [f.pos[k], f.pos[k] + 1]
    por.set(i, [Math.min(a, f.pos[k]), Math.max(b, f.pos[k] + 1)])
  }
  return [...por].map(([i, [a, b]]) => {
    const z = p.trozos[i]
    const n = Math.max(1, z.str.length)
    return { clave, pagina, x: (z.x + (z.ancho * a) / n) / p.ancho, y: z.y / p.alto, ancho: (z.ancho * (b - a)) / n / p.ancho, alto: z.alto / p.alto }
  })
}

/**
 * Dónde está en el PDF el valor de cada casilla: todas las veces que sale (el total puede salir en la línea y abajo).
 * Sin texto en el PDF (escaneado), ninguna.
 */
export function dondeEnElPdf(paginas: readonly PaginaTexto[], campos: readonly CampoLeido[]): MarcaPdf[] {
  const r: MarcaPdf[] = []
  paginas.forEach((p, n) => {
    if (!p.trozos.some((z) => z.str.trim())) return
    const f = flujoDe(p)
    for (const c of campos) for (const tramo of buscar(f, c)) r.push(...rectangulos(p, f, tramo, c.clave, n))
  })
  return r
}
