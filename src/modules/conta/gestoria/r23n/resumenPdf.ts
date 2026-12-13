// src/modules/conta/gestoria/r23n/resumenPdf.ts
//
// R23n · El PDF de «Lo que se factura en <mes>» para QBO: cada apartado con su título, su frase y su tabla (el texto largo, como
// la nota interna, se parte en varias líneas: nunca se corta), su total y, al final, el cuadre. A4 apaisado, con las letras de
// la factura de QBO (Inter: el «€», las comillas «» y el signo − salen bien). jsPDF se pasa desde fuera (como en
// facturaQboPdf.ts). Lo prueba tests/unit/modules/conta/r23n/resumen.test.ts (que lo lee de vuelta con su texto).
// A11 (02/12) · Con el logo de la empresa que emite arriba a la izquierda (_shared/factura/logo.ts: sin deformar, 12 mm de alto
// como mucho y 4 veces el alto de ancho como mucho) y el título a su derecha. Sin logo, como antes.

import { INTER_400, INTER_600, INTER_700 } from '../../../../../supabase/functions/_shared/fuentes/sumied'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { APARTADOS, lineasCuadre, tablasResumen, type ResumenMes } from './resumen'
import { medidasDelLogo, tamanoDelLogo, type LogoEmpresa } from '../../../../../supabase/functions/_shared/factura/logo'
import { letrasSeguras } from '../../../../../supabase/functions/_shared/pdfLetras'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type JsPdfCtor = new (o: { unit: 'mm'; format: 'a4'; orientation: 'landscape' }) => any
type Rgb = [number, number, number]
const TINTA: Rgb = [0x14, 0x23, 0x2b]
const VERDE: Rgb = [0x0e, 0x6f, 0x6b]
const APOYO: Rgb = [0x4a, 0x5a, 0x61]
const RAYA: Rgb = [0xdc, 0xe6, 0xe5]
const ROJO: Rgb = [0xb4, 0x23, 0x18]

const cifra = (v: number) => euros(Math.round(v * 100))
/** El signo menos (−) no está en las letras incrustadas: en el PDF va el guion. */
const enPdf = (t: string) => t.replace(/−/g, '-')
/** A11 · El alto del logo en el resumen (mm): discreto, el de dos líneas de la cabecera. */
export const ALTO_LOGO_PDF = 12

/** El PDF del resumen, en bytes. */
export function resumenPdf(JsPDF: JsPdfCtor, r: ResumenMes, cabecera: { titulo: string; subtitulo: string; logo?: LogoEmpresa | null }): Uint8Array {
  const doc = letrasSeguras(new JsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' }))
  for (const [fichero, nombre, b64] of [['Inter-400.ttf', 'Inter', INTER_400], ['Inter-600.ttf', 'InterSemi', INTER_600], ['Inter-700.ttf', 'InterBold', INTER_700]] as const) {
    doc.addFileToVFS(fichero, b64); doc.addFont(fichero, nombre, 'normal')
  }
  const ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight()
  const m = 14, util = ancho - 2 * m, fin = alto - 14
  let y = 16
  const letra = (f: 'Inter' | 'InterSemi' | 'InterBold', pt: number, c: Rgb) => { doc.setFont(f, 'normal'); doc.setFontSize(pt); doc.setTextColor(c[0], c[1], c[2]) }
  const partir = (t: string, w: number): string[] => doc.splitTextToSize(t, w)
  const hoja = () => { doc.addPage(); y = 16 }
  const sitio = (h: number) => { if (y + h > fin) hoja() }

  // A11 · El logo arriba a la izquierda y, a su derecha, el título y la línea de debajo, centrados con él. Las tablas empiezan
  // debajo, a todo el ancho: el logo no las mueve de lado.
  const tam = cabecera.logo ? tamanoDelLogo(medidasDelLogo(cabecera.logo), ALTO_LOGO_PDF) : null
  let x0 = m
  if (cabecera.logo && tam) {
    const arriba = 9.5 + (ALTO_LOGO_PDF - tam.alto) / 2
    try {
      doc.addImage(cabecera.logo.base64, cabecera.logo.formato, m, arriba, tam.ancho, tam.alto)
      x0 = m + tam.ancho + 5
      y = 9.5 + ALTO_LOGO_PDF / 2 - 0.6
    } catch { /* Un logo que jsPDF no lee: el resumen sale como antes, sin logo. */ }
  }
  letra('InterBold', 17, TINTA); doc.text(cabecera.titulo, x0, y); y += 6
  letra('Inter', 9.5, APOYO); doc.text(cabecera.subtitulo, x0, y); y += 8

  for (const t of tablasResumen(r)) {
    const frase = (letra('Inter', 9, APOYO), partir(t.frase, util))
    sitio(8 + frase.length * 4 + 14)
    letra('InterBold', 12.5, VERDE); doc.text(t.titulo, m, y); y += 5
    letra('Inter', 9, APOYO); doc.text(frase, m, y); y += frase.length * 4 + 2
    const suma = t.columnas.reduce((s, c) => s + c.peso, 0)
    const w = t.columnas.map((c) => (util * c.peso) / suma)
    // Un texto detrás de una cifra empieza un poco más a la derecha: que el importe y el texto no se toquen.
    const sangria = t.columnas.map((c, i) => (!c.cifra && i > 0 && t.columnas[i - 1].cifra ? 4 : 0))
    const cabeza = () => {
      letra('InterSemi', 8, APOYO)
      let x = m
      t.columnas.forEach((c, i) => { doc.text(c.titulo.toUpperCase(), c.cifra ? x + w[i] - 1 : x + sangria[i], y, { align: c.cifra ? 'right' : 'left' }); x += w[i] })
      y += 1.8; doc.setDrawColor(TINTA[0], TINTA[1], TINTA[2]); doc.setLineWidth(0.3); doc.line(m, y, m + util, y); y += 4
    }
    cabeza()
    if (!t.filas.length) { letra('Inter', 9.5, APOYO); doc.text('Ninguna este mes.', m, y); y += 5 }
    for (const f of t.filas) {
      letra('Inter', 9.5, TINTA)
      const celdas = f.map((v, i) => (typeof v === 'number' ? [cifra(v)] : partir(enPdf(String(v ?? '')), w[i] - 2 - sangria[i])))
      const h = Math.max(...celdas.map((c) => c.length)) * 4.2
      if (y + h > fin) { hoja(); cabeza(); letra('Inter', 9.5, TINTA) }
      let x = m
      celdas.forEach((c, i) => { const der = t.columnas[i]?.cifra; doc.text(c, der ? x + w[i] - 1 : x + sangria[i], y, { align: der ? 'right' : 'left' }); x += w[i] })
      y += h; doc.setDrawColor(RAYA[0], RAYA[1], RAYA[2]); doc.setLineWidth(0.2); doc.line(m, y - 2.6, m + util, y - 2.6); y += 1
    }
    if (t.total) { sitio(6); letra('InterSemi', 10, TINTA); doc.text(`Total: ${t.total}`, m + util, y + 1, { align: 'right' }); y += 9 }
  }

  // El cuadre.
  const ls = lineasCuadre(r)
  const frase = (letra('Inter', 9, APOYO), partir(APARTADOS.cuadre.frase, util))
  sitio(16 + frase.length * 4 + ls.length * 6)
  letra('InterBold', 12.5, VERDE); doc.text(APARTADOS.cuadre.titulo, m, y); y += 5
  letra('Inter', 9, APOYO); doc.text(frase, m, y); y += frase.length * 4 + 3
  const xi = m, xd = m + 150
  ls.forEach(([t, c], i) => {
    const ultima = i === ls.length - 1
    if (ultima) { doc.setDrawColor(TINTA[0], TINTA[1], TINTA[2]); doc.setLineWidth(0.4); doc.line(xi, y - 3.6, xd, y - 3.6) }
    letra(ultima || i === 0 ? 'InterBold' : 'Inter', 10.5, ultima && c !== 0 ? ROJO : TINTA)
    // R23p · Una fila larga («− Cobros resueltos que aún no están en una factura: pulsa …») se parte: nunca pisa su cifra.
    const partes = doc.splitTextToSize(enPdf(t), 118) as string[]
    doc.text(partes, xi, y); doc.text(euros(c), xd, y, { align: 'right' }); y += 6 + (partes.length - 1) * 4.6
  })
  letra('InterSemi', 10, r.cuadre.cuadra ? VERDE : ROJO)
  doc.text(r.cuadre.cuadra ? 'Cuadra al céntimo.' : 'No cuadra: hasta que la diferencia sea 0,00 €, no se emite.', xi, y)

  const n = doc.getNumberOfPages()
  for (let p = 1; p <= n; p++) { doc.setPage(p); letra('Inter', 8, APOYO); doc.text(`Página ${p} de ${n}`, ancho - m, alto - 7, { align: 'right' }) }
  return new Uint8Array(doc.output('arraybuffer') as ArrayBuffer)
}
