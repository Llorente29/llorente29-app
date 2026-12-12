// src/modules/conta/nucleo/listado/salidasNucleo.ts
//
// E4 (06/12) · Lo de las cinco salidas de ERP10 que no es pintar (salidas.tsx lo pinta): el contexto con el que un
// listado da las suyas, leer lo que se ve como hoja y el correo con el PDF.

import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react'
import type { Celda, Columna, LineaHoja } from './arbol'

export interface Salidas {
  pantalla: () => void
  imprimir: () => void
  pdf: () => void
  xls: () => void
  correo: () => void | Promise<void>
  /** Si hay algo que sacar (si no, los botones se ven apagados). */
  listo: boolean
  /** «Ver como se imprime» encendido (Pantalla marcada). */
  enPantalla?: boolean
  /**
   * E4c · La «Descarga de documentos» del libro de requerimientos de ERP10 (E-/R-Facturas): un ZIP con los documentos
   * guardados de las facturas del listado. Solo en esos dos listados.
   */
  documentos?: () => void | Promise<void>
}

export const CtxSalidas = createContext<((s: Salidas | null) => void) | null>(null)

/** Un listado con sus propias salidas (las de su hoja) las da aquí; sin ventana de Listados alrededor, no hace nada. */
export function useSalidasPropias(s: Salidas): boolean {
  const poner = useContext(CtxSalidas)
  const ref = useRef(s)
  const conDocumentos = !!s.documentos
  useLayoutEffect(() => { ref.current = s })
  useEffect(() => {
    if (!poner) return
    poner({ ...ref.current, pantalla: () => ref.current.pantalla(), imprimir: () => ref.current.imprimir(), pdf: () => ref.current.pdf(), xls: () => ref.current.xls(), correo: () => ref.current.correo(),
      ...(ref.current.documentos ? { documentos: () => ref.current.documentos?.() } : {}) })
    return () => poner(null)
  }, [poner, s.listo, s.enPantalla, conDocumentos])
  return !!poner
}

// ── Lo que se ve, como hoja ──────────────────────────────────────────────

const NUMERO = /^-?\d{1,3}(\.\d{3})*(,\d+)?\s*€?$|^-?\d+(,\d+)?\s*€?$/
/** «1.234,56 €» → 1234.56; lo que no es una cifra, null. */
export function cifraDeTexto(t: string): number | null {
  const x = t.replace(/\u00a0/g, ' ').trim()
  if (!x || x === '—' || !NUMERO.test(x)) return null
  return Number(x.replace(/\s*€$/, '').replace(/\./g, '').replace(',', '.'))
}

/**
 * Las tablas de lo que se ve, juntas: los títulos de las columnas (los de la primera), cada tabla con su nombre como
 * cabecera si hay más de una, y sus filas. Una columna es de cifras si casi todo lo que lleva lo es (se baja como número).
 */
export function tablaDeLaPantalla(tablas: readonly { nombre: string; cabecera: string[]; filas: string[][]; total: boolean[] }[]): { columnas: Columna[]; lineas: LineaHoja[] } {
  const n = Math.max(0, ...tablas.map((t) => Math.max(t.cabecera.length, ...t.filas.map((f) => f.length))))
  const cab = tablas.find((t) => t.cabecera.length)?.cabecera ?? []
  const todas = tablas.flatMap((t) => t.filas)
  const cifra = Array.from({ length: n }, (_, i) => {
    const llenas = todas.map((f) => f[i] ?? '').filter((x) => x.trim() && x.trim() !== '—')
    return i > 0 && llenas.length > 0 && llenas.filter((x) => cifraDeTexto(x) !== null).length / llenas.length >= 0.6
  })
  const columnas: Columna[] = Array.from({ length: n }, (_, i) => ({ titulo: cab[i] ?? '', cifra: cifra[i] }))
  const lineas: LineaHoja[] = []
  for (const t of tablas) {
    if (tablas.length > 1 && t.nombre) lineas.push({ celdas: [t.nombre, ...Array(Math.max(0, n - 1)).fill(null)], clase: 'cabecera' })
    t.filas.forEach((f, k) => {
      const celdas: Celda[] = Array.from({ length: n }, (_, i) => { const x = f[i] ?? ''; return cifra[i] ? cifraDeTexto(x) : x })
      lineas.push({ celdas, clase: t.total[k] ? 'suma' : 'linea' })
    })
  }
  return { columnas, lineas }
}

/** Lee las tablas que se ven en una ventana (no las escondidas). */
export function leerTablas(zona: Element): { nombre: string; cabecera: string[]; filas: string[][]; total: boolean[] }[] {
  const visible = (e: Element) => (e as HTMLElement).offsetParent !== null || (e as HTMLElement).getClientRects().length > 0
  return [...zona.querySelectorAll('table')].filter((t) => visible(t) && !t.closest('[hidden], .kl-hoja, [role=dialog]')).map((t) => {
    const cabecera = [...t.querySelectorAll('thead tr:last-child th')].map((x) => (x.textContent ?? '').trim())
    const trs = [...t.querySelectorAll('tbody tr, tfoot tr')].filter(visible)
    const filas = trs.map((r) => [...r.querySelectorAll('th, td')].flatMap((c) => [(c.textContent ?? '').replace(/\s+/g, ' ').trim(), ...Array(Math.max(0, Number((c as HTMLTableCellElement).colSpan || 1) - 1)).fill('')]))
    const total = trs.map((r) => r.closest('tfoot') !== null || /^total/i.test((r.textContent ?? '').trim()))
    const nombre = t.getAttribute('aria-label') ?? t.querySelector('caption')?.textContent ?? ''
    return { nombre: nombre.trim(), cabecera, filas, total }
  }).filter((t) => t.filas.length)
}

/** Correo con el PDF: el «Compartir» del equipo si deja; si no, se baja y se abre el correo. Devuelve qué ha pasado. */
export async function mandarPorCorreo(pdf: Blob, nombre: string, titulo: string, empresa: string, detalle: string): Promise<string> {
  const fichero = new File([pdf], nombre, { type: 'application/pdf' })
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  if (nav.canShare?.({ files: [fichero] }) && nav.share) {
    try { await nav.share({ files: [fichero], title: titulo }); return `Enviado: ${nombre}.` } catch { /* cancelado: se baja */ }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(pdf); a.download = nombre; a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  window.location.href = `mailto:?subject=${encodeURIComponent(`${titulo} · ${empresa}`)}&body=${encodeURIComponent(`Te mando ${titulo.toLowerCase()}${detalle ? ` (${detalle})` : ''}. Va adjunto: ${nombre}.`)}`
  return `Sumied aún no manda el correo por sí mismo: se ha bajado ${nombre} y se ha abierto tu correo para adjuntarlo.`
}

