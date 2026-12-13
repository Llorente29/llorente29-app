// src/modules/conta/analisis/informePdf.ts
//
// E6i · El PDF del «Informe para el cliente» de un mes, calcado de la maqueta aprobada (E6, «Lo que recibe el cliente», y
// los PDF de ejemplo Informe_noviembre_2026_EMPRESA_DE_EJEMPLO.pdf e Informe_octubre_2026_LLORENTE29_FOOD.pdf): A4 vertical,
// arriba el logotipo y el nombre del despacho en su color, a la derecha la empresa y «Informe de gestión · <mes>», y al pie
// el despacho, «contabilidad a <día>» y «hecho con Sumied · página N de M». Lo que dice sale de informe.ts (lo mismo que el
// Excel):
//   1. «<Mes>, en pocas palabras»: el diagnóstico (en un recuadro de su tono), los tres párrafos, las cuatro cifras, el
//      resultado de 12 meses y qué hay en el informe. Basta por sí sola al que no sabe de contabilidad.
//   2. Cuenta de pérdidas y ganancias (modelo oficial), con su frase llana arriba y «Lo bueno» / «Lo que pesa» abajo.
//   3. Balance y salud financiera: «Lo que tiene» y «Cómo se financia» lado a lado, los indicadores con su punto y «qué
//      significa», y «En resumen».
//   4. Marcas, locales y plataformas: ventas por marca, lo que cuestan las plataformas, por local y quién se lleva cada cosa.
//   5. Lo que conviene revisar: las recomendaciones, los avisos de la contabilidad y el glosario de lo que aparece.
// E6pdf (08/12): cada página empieza con una o dos frases llanas (lectura.ts) y debajo van las cifras completas.
// Con las letras de las facturas de Sumied (Inter, incrustada: el «€» y las comillas «» salen bien; el signo − no está en
// ellas y va «–»). jsPDF se pasa desde fuera (como en resumenPdf.ts): se genera en el navegador y se prueba en Node.

import { INTER_400, INTER_600, INTER_700 } from '../../../../supabase/functions/_shared/fuentes/sumied'
import { medidasDelLogo, tamanoDelLogo } from '../../../../supabase/functions/_shared/factura/logo'
import { cifra, TEXTO_PUNTO, type Punto } from '@/modules/conta/lib/analisis'
import { SECCIONES, type ContenidoInforme, type Trozo } from './informe'
import type { Tono } from './lectura'
import type { ImagenInforme } from './imagen'
import { letrasSeguras } from '../../../../supabase/functions/_shared/pdfLetras'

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
// Los recuadros: «Lo bueno» en verde suave, «Lo que pesa» y «En resumen» en ámbar suave (como la maqueta).
const VERDE_CLARO: Rgb = [0xee, 0xf8, 0xf6]
const VERDE_BORDE: Rgb = [0xc9, 0xe8, 0xe2]
const AMBAR_CLARO: Rgb = [0xfe, 0xf8, 0xed]
const AMBAR_BORDE: Rgb = [0xf3, 0xdf, 0xb8]
/** El diagnóstico de arriba: su fondo y su borde según cómo va la empresa (suaves: acompaña, no alarma). */
const TONO_DIAGNOSTICO: Record<Tono, [Rgb, Rgb]> = {
  bien: [VERDE_CLARO, VERDE_BORDE],
  vigilar: [AMBAR_CLARO, AMBAR_BORDE],
  delicado: [[0xfd, 0xf1, 0xef], [0xf1, 0xc9, 0xc2]],
}
const ROTULO_DIAGNOSTICO: Record<Tono, string> = { bien: 'En resumen, va bien:', vigilar: 'En resumen, hay que vigilar:', delicado: 'En resumen, es un momento delicado:' }
/** «octubre 2026» del subtítulo, para la nota de las tablas del mes. */
const mesSoloDe = (c: ContenidoInforme) => c.subtitulo.replace(/^.*· /, '')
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
  const doc: Doc = letrasSeguras(new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' }))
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
      try { doc.addImage(imagen.logo.base64, imagen.logo.formato, M, 15 + (ALTO_LOGO - tam.alto) / 2, tam.ancho, tam.alto, 'logo-informe', 'FAST'); x = M + tam.ancho + 3.5 } catch { /* un logotipo que jsPDF no lee: sin él */ }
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
  type Linea = { t: string; b: boolean; x: number }[]
  /** Dónde cae cada palabra de un párrafo con trozos en negrita (sin pintar). */
  const medir = (trozos: Trozo[], x: number, ancho: number, pt: number): Linea[] => {
    // Cada palabra puede tener trozos en negrita y sin ella («(92.581 €)»): no se parte por dentro.
    const palabras: { t: string; b: boolean }[][] = []
    let pegada = false
    for (const tr of trozos) {
      for (const m of enPdf(tr.t).match(/\s+|\S+/g) ?? []) {
        if (/^\s/.test(m)) { if (palabras.length) palabras[palabras.length - 1].push({ t: ' ', b: !!tr.b }); pegada = false; continue }
        if (pegada && palabras.length) palabras[palabras.length - 1].push({ t: m, b: !!tr.b })
        else palabras.push([{ t: m, b: !!tr.b }])
        pegada = true
      }
    }
    const anchoDe = (ps: { t: string; b: boolean }[]) => ps.reduce((a, p) => { doc.setFont(p.b ? 'InterBold' : 'Inter', 'normal'); doc.setFontSize(pt); return a + doc.getTextWidth(p.t) }, 0)
    let cx = x
    const lineas: Linea[] = [[]]
    for (const w of palabras) {
      const sinFin = w[w.length - 1].t === ' ' ? w.slice(0, -1) : w
      if (cx > x && cx + anchoDe(sinFin) > x + ancho) { lineas.push([]); cx = x }
      for (const p of w) {
        doc.setFont(p.b ? 'InterBold' : 'Inter', 'normal'); doc.setFontSize(pt)
        lineas[lineas.length - 1].push({ t: p.t, b: p.b, x: cx })
        cx += doc.getTextWidth(p.t)
      }
    }
    return lineas
  }
  const altoParrafo = (trozos: Trozo[], ancho: number, pt: number, interlinea = 1.5) => medir(trozos, 0, ancho, pt).length * mm(pt) * interlinea
  /** Un párrafo con trozos en negrita; devuelve el y de debajo. */
  const parrafo = (trozos: Trozo[], x: number, ancho: number, pt: number, col: Rgb = TINTA, interlinea = 1.5) => {
    const alto = mm(pt) * interlinea
    const lineas = medir(trozos, x, ancho, pt)
    sitio(lineas.length * alto)
    for (const l of lineas) {
      y += alto
      for (const p of l) { letra(p.b ? 'InterBold' : 'Inter', pt, col); doc.text(p.t, p.x, y - alto * 0.28) }
    }
    return y
  }
  const titulo = (t: string, nota?: string) => {
    sitio(16)
    letra('InterBold', 12, P); doc.text(t, M, y + 5)
    if (nota) { const w = doc.getTextWidth(t); letra('Inter', 8, SUAVE); doc.text(nota, M + w + 2.5, y + 5) }
    y += 8
  }
  const grande = (t: string) => { letra('InterBold', 19, P); doc.text(t, M, y + 6); y += 11 }
  /** Un recuadro con fondo y raya a la izquierda (o borde), con un rótulo en negrita arriba si lo hay. */
  const recuadro = (trozos: Trozo[], x: number, ancho: number, fondo: Rgb, borde: Rgb, rotulo?: string, pt = 9) => {
    const pad = 3.6
    const hRot = rotulo ? mm(pt) * 1.6 : 0
    const h = hRot + altoParrafo(trozos, ancho - 2 * pad, pt) + 2 * pad
    relleno(fondo); trazo(borde, 0.3); doc.roundedRect(x, y, ancho, h, 1.6, 1.6, 'FD')
    const y0 = y
    if (rotulo) { letra('InterBold', pt, TINTA); doc.text(rotulo, x + pad, y + pad + mm(pt) * 0.9) }
    y = y0 + pad + hRot - mm(pt) * 0.25
    parrafo(trozos, x + pad, ancho - 2 * pad, pt, TINTA, 1.5)
    y = y0 + h
    return h
  }
  /** La entrada llana de cada página: lo que pasa y qué significa, antes de las cifras. */
  const enLlano = (trozos: Trozo[]) => { if (!trozos.length) return; parrafo(trozos, M, UTIL, 10, TINTA, 1.5); y += 4 }

  // ── Tablas ──
  const tabla = (cols: Columna[], filas: Fila[], pt = 8.5, x0 = M, ancho = UTIL) => {
    const pad = 2, lh = mm(pt) * 1.3
    const cab = () => {
      letra('Inter', 7, SUAVE)
      const lineas = cols.map((k) => doc.splitTextToSize(k.titulo, k.w - 2 * pad) as string[])
      const h = Math.max(...lineas.map((l) => l.length)) * mm(7) * 1.25 + 2 * pad
      relleno(FONDO_TH); doc.rect(x0, y, ancho, h, 'F')
      trazo(RAYA_TH); doc.line(x0, y + h, x0 + ancho, y + h)
      let x = x0
      cols.forEach((k, i) => {
        lineas[i].forEach((l, j) => doc.text(l, k.derecha ? x + k.w - pad : x + pad, y + pad + mm(7) * (0.95 + j * 1.25), { align: k.derecha ? 'right' : 'left' }))
        x += k.w
      })
      y += h
    }
    cab()
    for (const f of filas) {
      const fuerte = f.estilo === 'total' || f.estilo === 'resultado'
      // Las columnas de texto (a la izquierda) se parten en líneas; las de cifras, no.
      const partidas = f.celdas.map((cel, i) => {
        if (cols[i].derecha) return [texto(cel)]
        letra(fuerte || (typeof cel !== 'string' && cel.negrita) ? 'InterBold' : 'Inter', i === 0 ? pt : pt - 0.6)
        return doc.splitTextToSize(texto(cel), cols[i].w - 2 * pad) as string[]
      })
      const n = Math.max(...partidas.map((l) => l.length))
      const h = n * lh + 2 * pad - (lh - mm(pt))
      if (y + h > ABAJO) { pagina(); cab() }
      if (f.estilo === 'total') { relleno(FONDO_TOTAL); doc.rect(x0, y, ancho, h, 'F') }
      if (f.estilo === 'resultado') { relleno(fondoResultado); doc.rect(x0, y, ancho, h, 'F'); trazo(rayaResultado, 0.4); doc.line(x0, y, x0 + ancho, y) }
      let x = x0
      f.celdas.forEach((cel, i) => {
        const k = cols[i]
        const o = typeof cel === 'string' ? { t: cel } : cel
        const base = y + pad + mm(pt) * 0.8
        if (!k.derecha) {
          letra(fuerte || (typeof cel !== 'string' && cel.negrita) ? 'InterBold' : 'Inter', i === 0 ? pt : pt - 0.6, o.color ?? (i === 0 ? TINTA : APOYO))
          partidas[i].forEach((l, j) => doc.text(l, x + pad, base + j * lh))
          if (o.punto) {
            const ult = partidas[i][partidas[i].length - 1] ?? ''
            relleno(PUNTO_RGB[o.punto]); doc.circle(x + pad + doc.getTextWidth(ult) + 2, base + (partidas[i].length - 1) * lh - mm(pt) * 0.33, 0.95, 'F')
          }
        } else {
          letra(fuerte || (typeof cel !== 'string' && cel.negrita) ? 'InterBold' : 'Inter', pt, o.color ?? TINTA)
          const xd = x + k.w - pad - (o.punto ? 3.2 : 0)
          doc.text(enPdf(o.t), xd, base, { align: 'right' })
          if (o.punto) { relleno(PUNTO_RGB[o.punto]); doc.circle(x + k.w - pad - 1, base - mm(pt) * 0.33, 0.95, 'F') }
        }
        x += k.w
      })
      y += h
      trazo(RAYA_TD); doc.line(x0, y, x0 + ancho, y)
    }
  }
  const texto = (cel: Celda) => enPdf(typeof cel === 'string' ? cel : cel.t)
  const conSigno = (n: number, txt = num(n)): Celda => ({ t: txt, color: n < 0 ? NEG : TINTA })
  const leyendaPuntos = () => {
    sitio(6)
    let lx = M
    letra('Inter', 7.3, SUAVE)
    for (const p of ['bien', 'vigilar', 'corregir', 'sinDato'] as const) {
      relleno(PUNTO_RGB[p]); doc.circle(lx + 1, y + 1.6, 0.95, 'F')
      const t = TEXTO_PUNTO[p]; doc.text(t, lx + 3, y + 2.6); lx += doc.getTextWidth(t) + 8
    }
    y += 5
  }
  const empieza: Record<string, number> = {}
  const seccion = (t: string) => { pagina(); empieza[t] = doc.getNumberOfPages(); grande(t) }

  // ══ 1. En pocas palabras ══
  cabecera()
  grande(c.portada.titulo)
  {
    const d = c.portada.diagnostico
    const [fondo, borde] = TONO_DIAGNOSTICO[d.tono]
    recuadro([{ t: `${ROTULO_DIAGNOSTICO[d.tono]} `, b: true }, ...d.trozos], M, UTIL, fondo, borde, undefined, 10)
    y += 4
  }
  for (const p of c.portada.parrafos) { parrafo(p, M, UTIL, 9.6); y += 2 }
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
  y += hk + 6

  // El resultado mes a mes.
  titulo('Resultado mes a mes', 'últimos 12 meses, en euros')
  const barras = c.portada.barras
  const altoB = 30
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
  y += 7

  // Qué hay en este informe: las páginas se ponen al final, cuando se sabe dónde empieza cada parte.
  titulo('Qué hay en este informe')
  const yIndice = y
  y += c.indice.length * 7.5 + 2

  // ══ 2. Cuenta de pérdidas y ganancias ══
  seccion(SECCIONES.pyg)
  enLlano(c.pyg.llano)
  parrafo([{ t: c.pyg.subtitulo }], M, UTIL, 8, APOYO, 1.45); y += 3
  const wc = [58, 19.5, 19.5, 22, 17, 22, 20]
  tabla([{ titulo: '', w: wc[0] }, ...c.pyg.columnas.map((t, i) => ({ titulo: t, w: wc[i + 1], derecha: true }))],
    c.pyg.filas.map((f) => ({
      estilo: f.clase === 'resultado' ? 'resultado' : f.clase === 'total' ? 'total' : 'normal',
      celdas: [f.texto, conSigno(f.mes), conSigno(f.mesAnioAnterior), conSigno(f.anio), { t: f.pct, color: APOYO, punto: f.punto }, conSigno(f.anioAnterior),
        { t: f.variacion, color: f.mejora === null ? APOYO : f.mejora ? VERDE : ROJO }],
    })), 8.2)
  y += 3
  parrafo([{ t: 'Variación: lo que va de año frente al año pasado a la misma fecha. ' }, { t: 'En verde', b: true }, { t: ' lo que mejora el resultado (ingresos que suben, gastos que bajan); ' }, { t: 'en rojo', b: true }, { t: ` lo que lo empeora. El punto del «% ingresos» lo compara con la referencia: ${c.pyg.filas.filter((f) => f.referencia).map((f) => `${f.texto.replace(/^[0-9A-Z]+[.)]\s*/, '').toLowerCase()}, ${f.referencia}`).join('; ')}.` }], M, UTIL, 7.3, SUAVE, 1.4)
  y += 1
  leyendaPuntos()
  y += 4
  if (c.pyg.bueno || c.pyg.pesa) {
    const cajas = [c.pyg.bueno ? { t: c.pyg.bueno, rot: 'Lo bueno', f: VERDE_CLARO, b: VERDE_BORDE } : null, c.pyg.pesa ? { t: c.pyg.pesa, rot: 'Lo que pesa', f: AMBAR_CLARO, b: AMBAR_BORDE } : null]
      .filter((x): x is NonNullable<typeof x> => !!x)
    const wcaja = cajas.length === 2 ? (UTIL - 5) / 2 : UTIL
    const alto = Math.max(...cajas.map((k) => altoParrafo(k.t, wcaja - 7.2, 9) + 7.2 + mm(9) * 1.6))
    sitio(alto)
    const y0 = y
    let yMax = y
    cajas.forEach((k, i) => { y = y0; recuadro(k.t, M + i * (wcaja + 5), wcaja, k.f, k.b, k.rot); yMax = Math.max(yMax, y) })
    y = yMax
  }

  // ══ 3. Balance y salud financiera ══
  seccion(SECCIONES.balance)
  enLlano(c.balance.llano)
  {
    const mitad = (UTIL - 6) / 2
    const colsB = (t: string) => [{ titulo: t, w: mitad - 36 }, { titulo: c.balance.fechas[0], w: 18, derecha: true }, { titulo: c.balance.fechas[1], w: 18, derecha: true }]
    const filasB = (fs: typeof c.balance.tiene): Fila[] => fs.map((f) => ({
      estilo: f.clase === 'total' ? 'resultado' : f.clase === 'masa' ? 'total' : 'normal',
      celdas: [f.clase === 'parte' ? `   ${f.texto}` : f.texto, conSigno(f.actual, enPdf(cifra(f.actual, 0))), conSigno(f.anterior, enPdf(cifra(f.anterior, 0)))],
    }))
    sitio(60)
    const y0 = y
    tabla(colsB('Lo que tiene'), filasB(c.balance.tiene), 7.4, M, mitad)
    const yA = y
    y = y0
    tabla(colsB('Cómo se financia'), filasB(c.balance.financia), 7.4, M + mitad + 6, mitad)
    y = Math.max(yA, y) + 7
  }
  titulo('Los indicadores', 'el punto: verde bien, ámbar a vigilar, rojo a corregir')
  {
    const txt = (i: (typeof c.balance.indicadores)[number], v: number | null) => {
      if (v === null) return '—'
      return enPdf(i.unidad === 'veces' ? cifra(v, 2) : i.unidad === 'pct' ? `${cifra(v, 0)} %` : i.unidad === 'dias' ? cifra(v, 0) : cifra(v, 0))
    }
    tabla([{ titulo: '', w: 40 }, { titulo: c.balance.anios[0], w: 22, derecha: true }, { titulo: c.balance.anios[1], w: 18, derecha: true }, { titulo: 'Qué significa', w: UTIL - 80 }],
      c.balance.indicadores.map((i) => ({
        celdas: [{ t: i.texto, punto: i.punto }, { t: txt(i, i.actual), color: (i.actual ?? 0) < 0 ? NEG : TINTA }, { t: txt(i, i.anterior), color: (i.anterior ?? 0) < 0 ? NEG : APOYO }, { t: i.significa }],
      })), 7.9)
  }
  y += 4
  sitio(20)
  recuadro(c.balance.resumen, M, UTIL, AMBAR_CLARO, AMBAR_BORDE)
  // ══ 3b. Caja: lo que entra y lo que sale (si la base da la previsión) ══
  if (c.balance.caja) {
    // Es la de hoy, no la del mes del informe: lo dice debajo del título.
    const cj = c.balance.caja
    const hoyTxt = `${cj.hoy.slice(8, 10)}/${cj.hoy.slice(5, 7)}/${cj.hoy.slice(0, 4)}`
    seccion(SECCIONES.caja)
    letra('Inter', 8, SUAVE); doc.text(`Previsión de los 90 días que vienen, hecha hoy (${hoyTxt}) con los bancos y la contabilidad.`, M, y); y += 4
    enLlano(cj.llano)
    const cifras4: [string, number, string, boolean][] = [
      ['Hoy en el banco', cj.saldoHoy, `a ${hoyTxt.slice(0, 5)}`, cj.saldoHoy < 0], ['Entrará en 90 días', cj.entra, 'al ritmo de las 12 semanas', false],
      ['Saldrá en 90 días', Math.abs(cj.sale), 'pagos previstos', false], ['Día más justo', cj.minimo.saldo, `${cj.minimo.fecha.slice(8, 10)}/${cj.minimo.fecha.slice(5, 7)}`, cj.minimo.saldo < 0],
    ]
    cifras4.forEach(([t, v, nota, mal], i) => {
      const x = M + i * (wk + gap)
      trazo(BORDE, 0.3); doc.roundedRect(x, y, wk, hk, 1.6, 1.6, 'S')
      letra('Inter', 7.5, SUAVE); doc.text(t, x + 3, y + 5.5)
      letra('InterBold', 13.5, mal ? ROJO : TINTA); doc.text(euros(v, 0), x + 3, y + 12.6)
      letra('Inter', 7.5, APOYO); doc.text(nota, x + 3, y + 17.6)
    })
    y += hk + 7
    titulo('Saldo previsto', 'cada semana, en euros')
    const bs = cj.barras
    const altoC = 30
    const mp = Math.max(0, ...bs.map((b) => b.saldo)), mn = Math.max(0, ...bs.map((b) => -b.saldo))
    const esc = mp + mn > 0 ? altoC / (mp + mn) : 0
    const cero0 = y + 2 + mp * esc
    const nb = Math.max(1, bs.length), hb = 2.2, wbb = (UTIL - (nb - 1) * hb) / nb
    bs.forEach((b, i) => {
      const x = M + i * (wbb + hb)
      const h = Math.max(Math.round(b.saldo) === 0 ? 0 : 0.4, Math.abs(b.saldo) * esc)
      relleno(b.saldo >= 0 ? claro(P, b.minima ? 0 : 0.55) : (b.minima ? ROJO : SALMON))
      if (h > 0) { if (b.saldo >= 0) doc.rect(x, cero0 - h, wbb, h, 'F'); else doc.rect(x, cero0, wbb, h, 'F') }
      letra(b.minima ? 'InterBold' : 'Inter', 7, b.minima ? TINTA : SUAVE); doc.text(b.etiqueta, x + wbb / 2, y + altoC + 6, { align: 'center' })
      letra('Inter', 6.3, b.saldo < 0 ? NEG : SUAVE); doc.text(corto(b.saldo), x + wbb / 2, y + altoC + 9.2, { align: 'center' })
    })
    trazo([0x9f, 0xb0, 0xc3], 0.3); doc.line(M, cero0, M + UTIL, cero0)
    y += altoC + 15
    titulo('Los pagos grandes que vienen')
    tabla([{ titulo: 'Pago', w: 118 }, { titulo: 'Fecha', w: 25, derecha: true }, { titulo: 'Importe', w: 35, derecha: true }],
      cj.salidas.map((s) => ({ celdas: [`${s.concepto}${s.estimado ? ' · estimado' : ''}`, `${s.fecha.slice(8, 10)}/${s.fecha.slice(5, 7)}`, conSigno(s.importe, enPdf(cifra(s.importe)))] })), 8.2)
    y += 3
    parrafo([{ t: '«Estimado»: sale de la media de los últimos meses (nóminas, seguros sociales) o de lo apuntado en el trimestre (impuestos); lo demás, de los contratos y los cuadros de préstamos.' }], M, UTIL, 7.3, SUAVE, 1.4)
    y += 5
    sitio(18)
    const fecha = `${cj.minimo.fecha.slice(8, 10)}/${cj.minimo.fecha.slice(5, 7)}`
    if (cj.minimo.saldo >= 0) recuadro([{ t: 'Tranquilidad: ', b: true }, { t: `en los próximos 90 días la previsión no baja de ${euros(cj.minimo.saldo, 0)} (el ${fecha}).` }], M, UTIL, VERDE_CLARO, VERDE_BORDE)
    else recuadro([{ t: 'Atención: ', b: true }, { t: `el ${fecha} la previsión baja a ${euros(cj.minimo.saldo, 0)}. Lo que conviene hacer antes está en «Lo que conviene revisar».` }], M, UTIL, AMBAR_CLARO, AMBAR_BORDE)
  }

  // ══ 4. Marcas, locales y plataformas ══
  seccion(SECCIONES.marcas)
  const ml = c.marcasLocales
  enLlano(ml.llano)
  if (ml.marcas) {
    titulo(ml.marcas.titulo)
    tabla([{ titulo: ml.marcas.nombreEje, w: 112 }, { titulo: 'Ventas', w: 30, derecha: true }, { titulo: ml.marcas.columnaPct, w: 36, derecha: true }],
      ml.marcas.filas.map((f) => ({
        estilo: f.tipo === 'total' ? 'total' : 'normal',
        celdas: [f.nombre, enPdf(cifra(f.ventas)), f.pct === null ? '' : `${cifra(f.pct, 1)} %`],
      })), 8.3)
    y += 5
  }
  if (ml.plataformas) {
    titulo(ml.plataformas.titulo)
    tabla([{ titulo: 'Plataforma', w: 70 }, { titulo: 'Comisión', w: 36, derecha: true }, { titulo: 'Promociones', w: 36, derecha: true }, { titulo: 'Total', w: 36, derecha: true }],
      ml.plataformas.filas.map((f) => ({
        estilo: f.tipo === 'total' ? 'total' : 'normal',
        celdas: [f.nombre, num(f.comision), num(f.promociones), num(f.total)],
      })), 8.3)
    y += 1.5
    parrafo(ml.plataformas.frase, M, UTIL, 9.2)
    if (ml.plataformas.fuera) { y += 1; parrafo(ml.plataformas.fuera, M, UTIL, 7.6, SUAVE, 1.4) }
    y += 5
  } else if (ml.sinPlataformas) {
    parrafo([{ t: ml.sinPlataformas }], M, UTIL, 7.5, SUAVE, 1.4); y += 4
  }
  if (ml.locales) {
    titulo(ml.locales.titulo, mesSoloDe(c))
    tabla([{ titulo: ml.locales.nombreEje, w: 82 }, { titulo: 'Ingresos', w: 32, derecha: true }, { titulo: 'Gastos', w: 32, derecha: true }, { titulo: 'Resultado', w: 32, derecha: true }],
      ml.locales.filas.map((f) => ({
        estilo: f.tipo === 'total' ? 'resultado' : 'normal',
        celdas: [f.nombre, enPdf(cifra(f.ingresos)), conSigno(f.gastos, enPdf(cifra(f.gastos))), conSigno(f.resultado, enPdf(cifra(f.resultado)))],
      })), 8.3)
    y += 5
  }
  if (ml.canales) {
    titulo(ml.canales.titulo, 'por canal, después de sus gastos')
    tabla([{ titulo: 'Canal', w: 128 }, { titulo: 'Lo que queda de cada 100 €', w: 50, derecha: true }],
      ml.canales.filas.map((f) => ({ celdas: [f.nombre, conSigno(f.queda, `${enPdf(cifra(f.queda))} €`)] })))
  }

  // ══ 5. Lo que conviene revisar ══
  seccion(SECCIONES.avisos)
  parrafo([{ t: c.revisar.intro }], M, UTIL, 10); y += 3
  const marca = (trozos: Trozo[], color: Rgb, pt = 9) => {
    sitio(altoParrafo(trozos, UTIL - 5, pt, 1.42) + 4)
    const y0 = y
    parrafo(trozos, M + 4, UTIL - 5, pt, TINTA, 1.42)
    const yFin = y + 1.4
    relleno(color); doc.rect(M, y0 + 1.2, 1.1, yFin - y0 - 2, 'F')
    y = yFin
    trazo(RAYA_TD); doc.line(M, y, M + UTIL, y)
    y += 1.4
  }
  for (const r of c.revisar.recomendaciones) marca([{ t: `${r.fuerte} `, b: true }, ...r.resto], r.tono === 'delicado' ? TONO_RGB.mal : TONO_RGB.aviso, 8.7)
  if (c.revisar.frases.length) {
    y += 3
    titulo('En la contabilidad', 'antes de dar las cifras por definitivas')
    for (const f of c.revisar.frases) marca([{ t: f.fuerte, b: true }, { t: ` ${f.resto}` }], TONO_RGB[f.tono], 8.2)
  }
  y += 4
  sitio(20)
  recuadro(c.revisar.sumied, M, UTIL, [0xff, 0xff, 0xff], BORDE, undefined, 9)
  y += 4
  parrafo([{ t: c.revisar.cierre }], M, UTIL, 7.3, SUAVE, 1.4)
  if (c.glosario.length) {
    // El glosario, en dos columnas: solo los términos que aparecen en el informe.
    y += 5
    const wg = (UTIL - 6) / 2
    const mitad = Math.ceil(c.glosario.length / 2)
    const cols = [c.glosario.slice(0, mitad), c.glosario.slice(mitad)]
    const trozosDe = (g: { termino: string; definicion: string }): Trozo[] => [{ t: `${g.termino}: `, b: true }, { t: g.definicion }]
    const altoCol = (gs: typeof c.glosario) => gs.reduce((a, g) => a + altoParrafo(trozosDe(g), wg, 7.3, 1.4) + 0.8, 0)
    sitio(10 + Math.max(...cols.map(altoCol)))
    titulo('Las palabras de este informe')
    const y0 = y
    let yMax = y
    cols.forEach((gs, i) => {
      y = y0
      for (const g of gs) { parrafo(trozosDe(g), M + i * (wg + 6), wg, 7.3, APOYO, 1.4); y += 0.8 }
      yMax = Math.max(yMax, y)
    })
    y = yMax
  }

  // ── El índice, ya con sus páginas, y el pie de todas ──
  const total = doc.getNumberOfPages()
  doc.setPage(1)
  y = yIndice
  c.indice.forEach((t) => {
    letra('Inter', 10, TINTA); doc.text(t, M, y + 5)
    doc.text(String(empieza[t] ?? ''), W - M, y + 5, { align: 'right' })
    trazo(RAYA_TH, 0.25); doc.setLineDashPattern([0.4, 0.8], 0); doc.line(M, y + 7, W - M, y + 7); doc.setLineDashPattern([], 0)
    y += 7.5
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
