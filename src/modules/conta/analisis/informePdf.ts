// src/modules/conta/analisis/informePdf.ts
//
// E6i · El PDF del «Informe para el cliente» de un mes, calcado de la maqueta aprobada (E6, «Lo que recibe el cliente», y
// los PDF de ejemplo Informe_noviembre_2026_EMPRESA_DE_EJEMPLO.pdf e Informe_octubre_2026_LLORENTE29_FOOD.pdf): A4 vertical,
// arriba el logotipo y el nombre del despacho en su color, a la derecha la empresa y «Informe de gestión · <mes>», y al pie
// el despacho, «contabilidad a <día>» y «hecho con Sumied · página N de M». Lo que dice sale de informe.ts (lo mismo que el
// Excel):
//   1. «<Mes>, en pocas palabras»: las frases, las cuatro cifras de arriba, el resultado de 12 meses y qué hay en el informe.
//   2. Cuenta de pérdidas y ganancias (modelo oficial): mes, mismo mes del año pasado, lo que va de año, % ingresos, el año
//      pasado a la misma fecha y la variación.
//   3. Quién se lleva cada cosa: el % de los ingresos con su punto frente a la referencia, por local, por marca y por canal
//      (cada tabla solo si la base tiene ese dato).
//   4. Lo que conviene revisar: los avisos de la base, en frases.
// Con las letras de las facturas de Sumied (Inter, incrustada: el «€» y las comillas «» salen bien; el signo − no está en
// ellas y va «–»). jsPDF se pasa desde fuera (como en resumenPdf.ts): se genera en el navegador y se prueba en Node.

import { INTER_400, INTER_600, INTER_700 } from '../../../../supabase/functions/_shared/fuentes/sumied'
import { medidasDelLogo, tamanoDelLogo } from '../../../../supabase/functions/_shared/factura/logo'
import { cifra, punto, textoReferencia, TEXTO_PUNTO, type Punto } from '@/modules/conta/lib/analisis'
import type { ContenidoInforme, Trozo } from './informe'
import type { ImagenInforme } from './imagen'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type JsPdfCtor = new (o: { unit: 'mm'; format: 'a4'; orientation: 'portrait' }) => any
type Rgb = [number, number, number]

// Los colores de la maqueta (los que no son del despacho).
const TINTA: Rgb = [0x1d, 0x2a, 0x38]
const APOYO: Rgb = [0x4a, 0x5a, 0x6a]
const SUAVE: Rgb = [0x6b, 0x7a, 0x8a]
const PIE: Rgb = [0x87, 0x94, 0xa3]
const BORDE: Rgb = [0xdf, 0xe6, 0xee]
const RAYA_TH: Rgb = [0xcf, 0xd9, 0xe3]
const RAYA_TD: Rgb = [0xee, 0xf2, 0xf6]
const FONDO_TH: Rgb = [0xf6, 0xf8, 0xfa]
const FONDO_TOTAL: Rgb = [0xf3, 0xf6, 0xf9]
const VERDE: Rgb = [0x0e, 0x8a, 0x7a]
const ROJO: Rgb = [0xc0, 0x39, 0x2b]
const NEG: Rgb = [0xbb, 0x33, 0x33]
const SALMON: Rgb = [0xd9, 0x7a, 0x6c]
const PUNTO_RGB: Record<Punto, Rgb> = { bien: [0x12, 0xa0, 0x8f], vigilar: [0xf0, 0xa4, 0x3a], corregir: [0xd6, 0x45, 0x45], sinDato: [0xb8, 0xc2, 0xcc] }
const TONO_RGB: Record<'mal' | 'aviso' | 'info' | 'bien', Rgb> = { mal: [0xd6, 0x45, 0x45], aviso: [0xf0, 0xa4, 0x3a], info: [0x9f, 0xb0, 0xc3], bien: [0x12, 0xa0, 0x8f] }

const W = 210, H = 297, M = 16, UTIL = W - 2 * M
const ARRIBA = 37          // donde empieza lo de cada página, debajo de la cabecera
const ABAJO = H - 18       // lo de cada página acaba aquí; debajo, el pie
const ALTO_LOGO = 11

/** El signo menos (−) no está en las letras incrustadas: en el PDF va «–». */
export const enPdf = (t: string) => t.replace(/−/g, '–')
const euros = (n: number, dec = 2) => `${enPdf(cifra(n, dec))} €`
const num = (n: number) => (Math.round(n * 100) === 0 ? '' : enPdf(cifra(n)))

/** «#0b4f7c» → [11, 79, 124]; mal escrito, el azul de Sumied. */
export function rgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim())
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0x0b, 0x4f, 0x7c]
}
/** El color mezclado con blanco: 0 es el color, 1 es blanco. */
const claro = (c: Rgb, f: number): Rgb => [0, 1, 2].map((i) => Math.round(c[i] + (255 - c[i]) * f)) as Rgb

/** «22.620,69» → «+22,6k»; «−409» → «–409»: el valor corto bajo cada barra. */
export function corto(v: number): string {
  const r = Math.round(v)
  if (r === 0) return '0'
  const s = r > 0 ? '+' : '–'
  return Math.abs(r) >= 1000 ? `${s}${cifra(Math.abs(r) / 1000, 1)}k` : `${s}${cifra(Math.abs(r), 0)}`
}

type Celda = string | { t: string; color?: Rgb; punto?: Punto | null; negrita?: boolean }
interface Columna { titulo: string; w: number; derecha?: boolean }
interface Fila { celdas: Celda[]; estilo?: 'normal' | 'total' | 'resultado' }

/** El PDF del informe, en bytes. */
export function informePdf(JsPDF: JsPdfCtor, c: ContenidoInforme, imagen: ImagenInforme): Uint8Array {
  const doc: Doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  for (const [fichero, nombre, b64] of [['Inter-400.ttf', 'Inter', INTER_400], ['Inter-600.ttf', 'InterSemi', INTER_600], ['Inter-700.ttf', 'InterBold', INTER_700]] as const) {
    doc.addFileToVFS(fichero, b64); doc.addFont(fichero, nombre, 'normal')
  }
  doc.setProperties({ title: `Informe de ${c.subtitulo.replace(/^.*· /, '')} · ${c.empresa}`, author: imagen.nombre, creator: 'Sumied' })
  const P = rgb(imagen.principal)
  const fondoResultado = claro(P, 0.9)
  const rayaResultado = claro(P, 0.5)
  let y = ARRIBA

  const letra = (f: 'Inter' | 'InterSemi' | 'InterBold', pt: number, col: Rgb = TINTA) => { doc.setFont(f, 'normal'); doc.setFontSize(pt); doc.setTextColor(col[0], col[1], col[2]) }
  const relleno = (col: Rgb) => doc.setFillColor(col[0], col[1], col[2])
  const trazo = (col: Rgb, ancho = 0.2) => { doc.setDrawColor(col[0], col[1], col[2]); doc.setLineWidth(ancho) }
  const mm = (pt: number) => pt * 0.3528

  // ── La cabecera de cada página ──
  const cabecera = () => {
    let x = M
    const tam = imagen.logo ? tamanoDelLogo(medidasDelLogo(imagen.logo), ALTO_LOGO, 60) : null
    if (imagen.logo && tam) {
      try { doc.addImage(imagen.logo.base64, imagen.logo.formato, M, 15 + (ALTO_LOGO - tam.alto) / 2, tam.ancho, tam.alto); x = M + tam.ancho + 3.5 } catch { /* un logotipo que jsPDF no lee: sin él */ }
    }
    letra('InterBold', 15, P)
    const nombre = (doc.splitTextToSize(imagen.nombre, 105 - (x - M)) as string[])[0] ?? ''
    doc.text(nombre, x, 15 + ALTO_LOGO / 2 + mm(15) * 0.35)
    letra('InterBold', 9.5, TINTA); doc.text(c.empresa, W - M, 21.5, { align: 'right' })
    letra('Inter', 8, APOYO); doc.text(c.subtitulo, W - M, 25.5, { align: 'right' })
    trazo(P, 0.8); doc.line(M, 29, W - M, 29)
  }
  const pagina = () => { doc.addPage(); cabecera(); y = ARRIBA }
  const sitio = (alto: number) => { if (y + alto > ABAJO) { pagina(); return true } return false }

  // ── Texto ──
  /** Un párrafo con trozos en negrita; devuelve el y de debajo. */
  const parrafo = (trozos: Trozo[], x: number, ancho: number, pt: number, col: Rgb = TINTA, interlinea = 1.5) => {
    const alto = mm(pt) * interlinea
    const piezas = trozos.flatMap((tr) => (tr.t.match(/\s*\S+\s*/g) ?? []).map((t) => ({ t, b: !!tr.b })))
    let cx = x
    const lineas: { t: string; b: boolean; x: number }[][] = [[]]
    for (const p of piezas) {
      letra(p.b ? 'InterBold' : 'Inter', pt, col)
      const sin = p.t.replace(/\s+$/, '')
      if (cx > x && cx + doc.getTextWidth(sin) > x + ancho) { lineas.push([]); cx = x; p.t = p.t.replace(/^\s+/, '') }
      lineas[lineas.length - 1].push({ t: p.t, b: p.b, x: cx })
      cx += doc.getTextWidth(p.t)
    }
    sitio(lineas.length * alto)
    for (const l of lineas) {
      y += alto
      for (const p of l) { letra(p.b ? 'InterBold' : 'Inter', pt, col); doc.text(p.t, p.x, y - alto * 0.28) }
    }
    return y
  }
  const titulo = (t: string, nota?: string) => {
    sitio(14)
    letra('InterBold', 12, P); doc.text(t, M, y + 5)
    if (nota) { const w = doc.getTextWidth(t); letra('Inter', 8, SUAVE); doc.text(nota, M + w + 2.5, y + 5) }
    y += 8
  }
  const grande = (t: string) => { letra('InterBold', 19, P); doc.text(t, M, y + 6); y += 11 }

  // ── Tablas ──
  const tabla = (cols: Columna[], filas: Fila[], pt = 8.5) => {
    const pad = 2, lh = mm(pt) * 1.3
    const cab = () => {
      letra('Inter', 7, SUAVE)
      const lineas = cols.map((k) => doc.splitTextToSize(k.titulo, k.w - 2 * pad) as string[])
      const h = Math.max(...lineas.map((l) => l.length)) * mm(7) * 1.25 + 2 * pad
      relleno(FONDO_TH); doc.rect(M, y, UTIL, h, 'F')
      trazo(RAYA_TH); doc.line(M, y + h, M + UTIL, y + h)
      let x = M
      cols.forEach((k, i) => {
        lineas[i].forEach((l, j) => doc.text(l, k.derecha ? x + k.w - pad : x + pad, y + pad + mm(7) * (0.95 + j * 1.25), { align: k.derecha ? 'right' : 'left' }))
        x += k.w
      })
      y += h
    }
    cab()
    for (const f of filas) {
      const fuerte = f.estilo === 'total' || f.estilo === 'resultado'
      letra(fuerte ? 'InterBold' : 'Inter', pt)
      const primera = doc.splitTextToSize(texto(f.celdas[0]), cols[0].w - 2 * pad) as string[]
      const h = primera.length * lh + 2 * pad - (lh - mm(pt))
      if (y + h > ABAJO) { pagina(); cab() }
      if (f.estilo === 'total') { relleno(FONDO_TOTAL); doc.rect(M, y, UTIL, h, 'F') }
      if (f.estilo === 'resultado') { relleno(fondoResultado); doc.rect(M, y, UTIL, h, 'F'); trazo(rayaResultado, 0.4); doc.line(M, y, M + UTIL, y) }
      let x = M
      f.celdas.forEach((cel, i) => {
        const k = cols[i]
        const o = typeof cel === 'string' ? { t: cel } : cel
        letra(fuerte || (typeof cel !== 'string' && cel.negrita) ? 'InterBold' : 'Inter', pt, o.color ?? TINTA)
        const base = y + pad + mm(pt) * 0.8
        if (i === 0) primera.forEach((l, j) => doc.text(l, x + pad, base + j * lh))
        else {
          const tx = enPdf(o.t)
          const xd = k.derecha ? x + k.w - pad - (o.punto ? 3.2 : 0) : x + pad
          doc.text(tx, xd, base, { align: k.derecha ? 'right' : 'left' })
          if (o.punto) { relleno(PUNTO_RGB[o.punto]); doc.circle(x + k.w - pad - 1, base - mm(pt) * 0.33, 0.95, 'F') }
        }
        x += k.w
      })
      y += h
      trazo(RAYA_TD); doc.line(M, y, M + UTIL, y)
    }
  }
  const texto = (cel: Celda) => enPdf(typeof cel === 'string' ? cel : cel.t)
  const conSigno = (n: number, txt = num(n)): Celda => ({ t: txt, color: n < 0 ? NEG : TINTA })

  // ══ 1. En pocas palabras ══
  cabecera()
  grande(c.portada.titulo)
  for (const p of c.portada.parrafos) { parrafo(p, M, UTIL, 10); y += 2.2 }
  y += 1.5

  // Las cuatro cifras de arriba.
  const gap = 3, wk = (UTIL - 3 * gap) / 4, hk = 21
  c.portada.cifras.forEach((k, i) => {
    const x = M + i * (wk + gap)
    trazo(BORDE, 0.3); doc.roundedRect(x, y, wk, hk, 1.6, 1.6, 'S')
    letra('Inter', 7.5, SUAVE); doc.text((doc.splitTextToSize(k.titulo, wk - 6) as string[])[0], x + 3, y + 5.5)
    letra('InterBold', 13.5, k.tono === 'mal' ? ROJO : TINTA); doc.text(k.valor === null ? '—' : euros(k.valor, 0), x + 3, y + 12.6)
    const nota = enPdf(k.nota)
    const colNota = k.id === 'ingresos' && /^[+×]/.test(nota) ? VERDE : k.id === 'ingresos' && /^–/.test(nota) ? ROJO : APOYO
    letra(k.id === 'ingresos' ? 'InterSemi' : 'Inter', 7.5, colNota); doc.text((doc.splitTextToSize(nota, wk - 6) as string[])[0] ?? '', x + 3, y + 17.6)
  })
  y += hk + 7

  // El resultado mes a mes.
  titulo('Resultado mes a mes', 'últimos 12 meses, en euros')
  const barras = c.portada.barras
  const altoB = 38
  const maxPos = Math.max(0, ...barras.map((b) => b.valor))
  const maxNeg = Math.max(0, ...barras.map((b) => -b.valor))
  const escala = maxPos + maxNeg > 0 ? altoB / (maxPos + maxNeg) : 0
  const cero = y + 2 + maxPos * escala
  const n = Math.max(1, barras.length), hueco = 2.2, wb = (UTIL - (n - 1) * hueco) / n
  trazo(RAYA_TD, 0.3); doc.line(M, y + 2, M + UTIL, y + 2); doc.line(M, y + 2 + altoB, M + UTIL, y + 2 + altoB)
  barras.forEach((b, i) => {
    const x = M + i * (wb + hueco)
    const h = Math.max(Math.round(b.valor * 100) === 0 ? 0 : 0.4, Math.abs(b.valor) * escala)
    if (h > 0) {
      relleno(b.valor >= 0 ? (b.actual ? P : claro(P, 0.55)) : (b.actual ? ROJO : SALMON))
      if (b.valor >= 0) doc.rect(x, cero - h, wb, h, 'F'); else doc.rect(x, cero, wb, h, 'F')
    }
    letra(b.actual ? 'InterBold' : 'Inter', 7, b.actual ? TINTA : SUAVE); doc.text(b.etiqueta, x + wb / 2, y + altoB + 6, { align: 'center' })
    letra('Inter', 6.3, b.valor < 0 ? NEG : SUAVE); doc.text(corto(b.valor), x + wb / 2, y + altoB + 9.2, { align: 'center' })
  })
  trazo([0x9f, 0xb0, 0xc3], 0.3); doc.line(M, cero, M + UTIL, cero)
  y += altoB + 12
  letra('Inter', 8, APOYO); doc.text(enPdf(c.portada.notaBarras), M, y + 1.5)
  y += 8

  // Qué hay en este informe: las páginas se ponen al final, cuando se sabe dónde empieza cada parte.
  titulo('Qué hay en este informe')
  const yIndice = y
  y += c.indice.length * 8 + 2
  const empieza: Record<string, number> = {}

  // ══ 2. Cuenta de pérdidas y ganancias ══
  pagina()
  empieza[c.indice[0]] = doc.getNumberOfPages()
  grande(c.indice[0])
  parrafo([{ t: c.pyg.subtitulo }], M, UTIL, 8.5, APOYO, 1.45); y += 3
  const wc = [54, 21, 21, 23.5, 15, 23.5, 20]
  tabla([{ titulo: '', w: wc[0] }, ...c.pyg.columnas.map((t, i) => ({ titulo: t, w: wc[i + 1], derecha: true }))],
    c.pyg.filas.map((f) => ({
      estilo: f.clase === 'resultado' ? 'resultado' : f.clase === 'total' ? 'total' : 'normal',
      celdas: [f.texto, conSigno(f.mes), conSigno(f.mesAnioAnterior), conSigno(f.anio), { t: f.pct, color: APOYO }, conSigno(f.anioAnterior),
        { t: f.variacion, color: f.mejora === null ? APOYO : f.mejora ? VERDE : ROJO }],
    })))
  y += 4
  parrafo([{ t: 'Variación: lo que va de año frente al año pasado a la misma fecha. ' }, { t: 'En verde', b: true }, { t: ' lo que mejora el resultado (ingresos que suben, gastos que bajan); ' }, { t: 'en rojo', b: true }, { t: ' lo que lo empeora.' }], M, UTIL, 7.5, SUAVE, 1.4)

  // ══ 3. Quién se lleva cada cosa ══
  pagina()
  empieza[c.indice[1]] = doc.getNumberOfPages()
  grande(c.indice[1])
  parrafo([{ t: c.reparto.subtitulo }], M, UTIL, 8.5, APOYO, 1.45); y += 3
  const nCols = c.reparto.columnas.length
  const wRef = 22, wTexto = Math.max(46, UTIL - wRef - nCols * 22)
  const wCol = (UTIL - wRef - wTexto) / nCols
  tabla([{ titulo: '', w: wTexto }, ...c.reparto.columnas.map((k) => ({ titulo: k.nombre, w: wCol, derecha: true })), { titulo: 'Referencia', w: wRef, derecha: true }],
    c.reparto.filas.map((f) => ({
      estilo: f.fuerte ? 'total' : 'normal',
      celdas: [f.texto, ...f.valores.map((v, i): Celda => {
        const k = c.reparto.columnas[i]
        if (v === null) return { t: '—', color: SUAVE }
        return { t: `${cifra(v, 1)} %`, punto: k.tipo === 'asignado' || k.tipo === 'total' ? punto(v, f.referencia) : null }
      }), { t: f.referencia ? textoReferencia(f.referencia) : '', color: SUAVE }],
    })), 8.3)
  y += 3
  // La leyenda de los puntos.
  sitio(6)
  let lx = M
  letra('Inter', 7.3, SUAVE)
  for (const p of ['bien', 'vigilar', 'corregir', 'sinDato'] as const) {
    relleno(PUNTO_RGB[p]); doc.circle(lx + 1, y + 1.6, 0.95, 'F')
    const t = TEXTO_PUNTO[p]; doc.text(t, lx + 3, y + 2.6); lx += doc.getTextWidth(t) + 8
  }
  y += 5
  parrafo([{ t: c.reparto.nota }], M, UTIL, 7.3, SUAVE, 1.4)
  y += 4

  if (c.locales) {
    titulo(c.locales.titulo, c.subtitulo.replace(/^.*· /, ''))
    tabla([{ titulo: c.locales.nombreEje, w: 82 }, { titulo: 'Ingresos', w: 32, derecha: true }, { titulo: 'Gastos', w: 32, derecha: true }, { titulo: 'Resultado', w: 32, derecha: true }],
      c.locales.filas.map((f) => ({
        estilo: f.tipo === 'total' ? 'resultado' : 'normal',
        celdas: [f.nombre, enPdf(cifra(f.ingresos)), conSigno(f.gastos, enPdf(cifra(f.gastos))), conSigno(f.resultado, enPdf(cifra(f.resultado)))],
      })))
    y += 5
  }
  if (c.marcas) {
    titulo(c.marcas.titulo)
    tabla([{ titulo: c.marcas.nombreEje, w: 112 }, { titulo: 'Ventas', w: 33, derecha: true }, { titulo: '% de las ventas', w: 33, derecha: true }],
      c.marcas.filas.map((f) => ({
        estilo: f.tipo === 'total' ? 'total' : 'normal',
        celdas: [f.nombre, enPdf(cifra(f.ventas)), f.pct === null ? '' : `${cifra(f.pct, 1)} %`],
      })))
    y += 5
  }
  if (c.canales) {
    titulo(c.canales.titulo, 'por canal, después de sus gastos')
    tabla([{ titulo: 'Canal', w: 128 }, { titulo: 'Lo que queda de cada 100 €', w: 50, derecha: true }],
      c.canales.filas.map((f) => ({ celdas: [f.nombre, conSigno(f.queda, `${enPdf(cifra(f.queda))} €`)] })))
  }

  // ══ 4. Lo que conviene revisar ══
  pagina()
  empieza[c.indice[2]] = doc.getNumberOfPages()
  grande(c.indice[2])
  parrafo([{ t: c.avisos.intro }], M, UTIL, 10); y += 4
  for (const f of c.avisos.frases) {
    const y0 = y
    parrafo([{ t: f.fuerte, b: true }, { t: ` ${f.resto}` }], M + 4, UTIL - 4, 9, TINTA, 1.5)
    const yFin = y + 1.6
    // Si la frase ha pasado de hoja, la marca va solo en la nueva.
    const desde = y0 > y ? ARRIBA : y0 + 0.4
    relleno(TONO_RGB[f.tono]); doc.rect(M, desde + 0.8, 1.1, yFin - desde - 1.6, 'F')
    y = yFin
    trazo(RAYA_TD); doc.line(M, y, M + UTIL, y)
    y += 1.6
  }
  y += 4
  parrafo([{ t: 'Cómo se lee: ', b: true }, { t: 'cada cifra de este informe sale de los asientos de la contabilidad y se puede abrir en Sumied hasta el apunte y la factura. Con la analítica al día (cada gasto con su local y su marca), los huecos de esta página se cierran solos.' }], M, UTIL, 8.5, APOYO, 1.5)
  y += 3
  parrafo([{ t: c.avisos.cierre }], M, UTIL, 7.5, SUAVE)

  // ── El índice, ya con sus páginas, y el pie de todas ──
  const total = doc.getNumberOfPages()
  doc.setPage(1)
  y = yIndice
  c.indice.forEach((t) => {
    letra('Inter', 10, TINTA); doc.text(t, M, y + 5)
    doc.text(String(empieza[t] ?? ''), W - M, y + 5, { align: 'right' })
    trazo(RAYA_TH, 0.25); doc.setLineDashPattern([0.4, 0.8], 0); doc.line(M, y + 7.5, W - M, y + 7.5); doc.setLineDashPattern([], 0)
    y += 8
  })
  for (let p = 1; p <= total; p++) {
    doc.setPage(p)
    trazo([0xe1, 0xe7, 0xee], 0.25); doc.line(M, H - 12, W - M, H - 12)
    letra('Inter', 7, PIE)
    doc.text((doc.splitTextToSize(enPdf(c.pie), 115) as string[])[0] ?? '', M, H - 8.5)
    const derecha = ` · página ${p} de ${total}`
    const wd = doc.getTextWidth(derecha)
    doc.text(derecha, W - M, H - 8.5, { align: 'right' })
    letra('InterBold', 7, P); const ws = doc.getTextWidth('Sumied'); doc.text('Sumied', W - M - wd, H - 8.5, { align: 'right' })
    letra('Inter', 7, PIE); doc.text('hecho con ', W - M - wd - ws, H - 8.5, { align: 'right' })
  }
  return new Uint8Array(doc.output('arraybuffer') as ArrayBuffer)
}
