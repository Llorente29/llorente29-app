// src/modules/conta/nucleo/listado/hoja.ts
//
// Q06 · La hoja impresa del listado (maqueta nucleo_8): cómo es la página, y el
// PDF y el Excel con lo mismo. Las páginas salen de `paginar` (arbol.ts), las
// mismas que se ven en «Ver como se imprime», así que el PDF dice lo que se ve:
// la cabecera de la empresa y su NIF, el título y las fechas, las líneas, y al
// pie «Suma y sigue» y «Listado del … · Página 1 de 6».

import { jsPDF } from 'jspdf'
import { excelTabla, type FilaTabla } from '@/modules/conta/libros/exportar'
import { cifra } from '../ficha/textos'
import { columnasHoja, lineasDeLaHoja, paginar, SUMA_Y_SIGUE, TITULO_HOJA, type Arbol, type Celda, type Columna, type Pagina, type QueListado } from './arbol'
import { letrasSeguras } from '../../../../../supabase/functions/_shared/pdfLetras'

/** El mayor y el libro de IVA, apaisados (más columnas); sumas y saldos y el diario, en vertical. */
export const APAISADA: Record<QueListado, boolean> = { sumas: false, diario: false, mayor: true, emitidas: true, recibidas: true, iva: true, detallado: true, balance: false, pyg: false, acumulados: true, retenciones: true, suplidos: true }

/** Líneas por página: las mismas en la pantalla, el PDF y la impresora. E4: con letra más pequeña, más líneas (a 8, las de siempre). */
export const LINEAS_POR_PAGINA = (que: QueListado, apaisada = APAISADA[que], letra = 8): number => Math.floor((apaisada ? 26 : 40) * 8 / letra)

/** El ancho de cada columna en la hoja, en milímetros (A4 con 14 de margen). */
const ANCHOS: Record<QueListado, number[]> = {
  sumas: [25, 61, 24, 24, 24, 24],
  diario: [24, 98, 30, 30],
  mayor: [22, 22, 105, 30, 30, 30, 30],
  emitidas: [22, 34, 26, 85, 28, 14, 28, 32],
  recibidas: [22, 34, 26, 85, 28, 14, 28, 32],
  iva: [22, 34, 26, 85, 28, 14, 28, 32],
  detallado: [16, 18, 62, 84, 25, 32, 32],
  balance: [22, 100, 60],
  pyg: [22, 100, 60],
  // E4c · Las de Libros traen sus anchos en el árbol (cambian con las opciones); estos, por si no.
  acumulados: [24, 60],
  retenciones: [20, 18, 24, 26, 80, 40, 30, 30],
  suplidos: [20, 18, 24, 100, 34, 34, 34],
}
export const anchosDeLaHoja = (que: QueListado): number[] => ANCHOS[que]

/** Una celda como se escribe en la hoja: las cifras con dos decimales y su punto de miles. */
export function textoCelda(v: Celda, col: Columna): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return col.titulo === '%' ? v.toLocaleString('es-ES', { maximumFractionDigits: 2 }) : cifra(v)
  return v
}

export interface CabeceraHoja { empresa: string; nif: string | null; subtitulo: string; hoy: string }

/**
 * E4 · La configuración del informe de ERP10 (la de imprimir): Título, Fecha listado (va en «Listado del …»), 1ª página
 * (la primera página lleva ese número), Tamaño letra (y con ella, cuántas líneas caben), Repetir cabecera (los títulos
 * de las columnas en cada página o solo en la primera), Página por subcuenta (mayor) y Nueva página cada mes (diarios).
 */
export interface ImpresionHoja { titulo?: string; primeraPagina?: number; letra?: number; repetirCabecera?: boolean; porCuenta?: boolean; porMes?: boolean; apaisada?: boolean }

export interface Hoja {
  que: QueListado; columnas: Columna[]; paginas: Pagina[]; cabecera: CabeceraHoja; titulo: string
  /** E4 · Anchos (mm), apaisada, letra (pt), primera página y si cada página repite los títulos de las columnas. */
  anchos: number[]; apaisada: boolean; letra: number; primera: number; repetirCabecera: boolean
}

/** La hoja de un listado: sus columnas y sus páginas (sin las columnas ocultas). */
export function hojaDe(a: Arbol, que: QueListado, cabecera: CabeceraHoja, imp: ImpresionHoja = {}): Hoja {
  const ocultas = new Set(a.ocultas ?? [])
  const quitar = <T,>(xs: readonly T[]) => xs.filter((_, i) => !ocultas.has(i))
  const columnas = a.hoja || !COLUMNAS_FIJAS.has(que) ? a.columnas : columnasHoja(que)
  const anchos = a.hoja?.anchos ?? ANCHOS[que]
  const apaisada = imp.apaisada ?? a.hoja?.apaisada ?? APAISADA[que]
  const sumar = (a.hoja?.sumar ?? SUMA_Y_SIGUE[que]).filter((i) => !ocultas.has(i)).map((i) => i - [...ocultas].filter((k) => k < i).length)
  // Con muchas columnas, la letra del árbol si es más pequeña que la pedida (si no, las cifras no caben).
  const letra = Math.min(imp.letra ?? 8, a.hoja?.letra ?? 99)
  const lineas = lineasDeLaHoja(a, que, { porCuenta: imp.porCuenta, porMes: imp.porMes }).map((l) => ({ ...l, celdas: quitar(l.celdas) }))
  return {
    que, columnas: quitar(columnas), paginas: paginar(lineas, LINEAS_POR_PAGINA(que, apaisada, letra), sumar), cabecera, titulo: imp.titulo?.trim() || TITULO_HOJA[que],
    anchos: escalar(quitar(anchos), apaisada), apaisada, letra, primera: Math.max(1, Math.floor(imp.primeraPagina ?? 1)), repetirCabecera: imp.repetirCabecera ?? true,
  }
}

/** Los listados cuyas columnas son siempre las mismas (las de COLUMNAS). */
const COLUMNAS_FIJAS: ReadonlySet<QueListado> = new Set(['sumas', 'mayor', 'diario', 'emitidas', 'recibidas', 'iva'])

/** Los anchos, al ancho de la página (A4 con 14 mm de margen) si al quitar columnas sobra o falta sitio. */
function escalar(anchos: number[], apaisada: boolean): number[] {
  const total = anchos.reduce((x, y) => x + y, 0)
  const pagina = (apaisada ? 297 : 210) - 28
  return total > pagina || total < pagina - 30 ? anchos.map((w) => (w * pagina) / total) : anchos
}

const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`

/** «Suma y sigue · 74.927,30 · 46.240,77». */
export const textoSigue = (p: Pagina): string => (p.sigue ? `Suma y sigue · ${p.sigue.map((x) => cifra(x)).join(' · ')}` : '')
/** «Listado del 17/11/2026 · Página 1 de 6». */
export const textoPagina = (h: Hoja, p: Pagina): string => `Listado del ${ddmmaaaa(h.cabecera.hoy)} · Página ${p.numero + (h.primera ?? 1) - 1} de ${h.paginas.length + (h.primera ?? 1) - 1}`

/** El PDF de la hoja, página a página como se ve. */
export function pdfDeLaHoja(h: Hoja): jsPDF {
  const doc = letrasSeguras(new jsPDF({ orientation: h.apaisada ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' }))
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  const m = 14
  const anchos = h.anchos
  // E4 · El tamaño de letra de la configuración del informe (a 8, lo de siempre: 8,5 pt y 5 mm por línea).
  const k = h.letra / 8
  h.paginas.forEach((p, i) => {
    if (i) doc.addPage()
    let y = 18
    doc.setTextColor(31, 41, 51)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(h.cabecera.empresa, m, y)
    doc.text(h.titulo, ancho - m, y, { align: 'right' })
    y += 5
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5)
    if (h.cabecera.nif) doc.text(`N.I.F. ${h.cabecera.nif}`, m, y)
    doc.text(h.cabecera.subtitulo, ancho - m, y, { align: 'right' })
    y += 3.5
    doc.setDrawColor(31, 41, 51); doc.setLineWidth(0.4); doc.line(m, y, ancho - m, y)
    y += 6
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8 * k)
    let x = m
    if (h.repetirCabecera || i === 0) {
      h.columnas.forEach((c, j) => { doc.text(c.titulo, c.cifra ? x + anchos[j] - 1 : x, y, { align: c.cifra ? 'right' : 'left' }); x += anchos[j] })
      y += 2; doc.setLineWidth(0.3); doc.line(m, y, ancho - m, y)
    }
    y += 4.6 * k
    doc.setFontSize(8.5 * k)
    for (const l of p.lineas) {
      doc.setFont('helvetica', l.clase === 'linea' ? 'normal' : 'bold')
      x = m
      l.celdas.forEach((v, j) => {
        const col = h.columnas[j]
        if (!col) return
        const t = textoCelda(v, col)
        // El número que encabeza una cuenta se escribe entero: la casilla de al lado va vacía.
        const entero = col.cifra || (j === 0 && l.clase === 'cabecera' && (l.celdas[1] ?? '') === '')
        const corto = entero ? t : (doc.splitTextToSize(t, anchos[j] - 2)[0] ?? '')
        doc.text(corto, col.cifra ? x + anchos[j] - 1 : x, y, { align: col.cifra ? 'right' : 'left' })
        x += anchos[j]
      })
      y += 1.6 * k; doc.setDrawColor(223, 227, 232); doc.setLineWidth(0.1); doc.line(m, y, ancho - m, y); y += 3.4 * k
    }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(91, 102, 112)
    doc.text(textoSigue(p), m, alto - 10)
    doc.text(textoPagina(h, p), ancho - m, alto - 10, { align: 'right' })
  })
  return doc
}

/** El nombre de los ficheros: «Sumas y saldos 01-01-2026 a 31-07-2026». */
export function nombreDeFichero(titulo: string, desde: string, hasta: string): string {
  return `${titulo} ${ddmmaaaa(desde).replace(/\//g, '-')} a ${ddmmaaaa(hasta).replace(/\//g, '-')}`
}

/** El Excel: las mismas líneas, en una hoja, con su cabecera (las cifras como números). */
export function excelDeLaHoja(h: Hoja, nombre: string): boolean {
  const filas: FilaTabla[] = h.paginas.flatMap((p) => p.lineas.map((l) => l.celdas.map((v) => (v === undefined ? null : v))))
  return excelTabla(`${nombre}.xlsx`, h.titulo, h.columnas.map((c) => c.titulo), filas)
}
