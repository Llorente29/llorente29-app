// src/modules/conta/crm/embudos/clientes/documentoPdf.ts
//
// EMB9 · Un documento relleno, en PDF y con la hoja de la empresa. Las medidas son las de la hoja de encargo de QBO (Julio, 24/12): el logo a la
// izquierda y el título en su color a la derecha, sus datos y el recuadro del cliente lado a lado, las tablas con la cabeza de color, el logo
// pequeño en las hojas siguientes, el cuadro de firmas y el pie. Con la letra Inter, como su factura. Se carga solo al pedirlo.
import { jsPDF } from 'jspdf'
import { medidasDelLogo, tamanoDelLogo } from '../../../../../../supabase/functions/_shared/factura/logo'
import { INTER_400, INTER_700 } from '../../../../../../supabase/functions/_shared/fuentes/sumied'
import { letrasSeguras } from '../../../../../../supabase/functions/_shared/pdfLetras'
import { bloquesDe, tablaDe, trabajosDe, trozosDe, type HojaDoc } from './documento'

type Rgb = [number, number, number]
const TINTA: Rgb = [0x14, 0x23, 0x2b], APOYO: Rgb = [0x4a, 0x5a, 0x61], RAYA: Rgb = [0xdc, 0xe6, 0xe5], CAJA: Rgb = [0xf2, 0xf7, 0xf6], BLANCO: Rgb = [255, 255, 255]
const IZQ = 23, DER = 187, ANCHO = DER - IZQ, SEGUNDA = 27, ABAJO = 272
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb

export function hacerPdf(texto: string, h: HojaDoc): Blob {
  const m = h.membrete, COLOR = rgb(m.color), doc = letrasSeguras(new jsPDF({ unit: 'mm', format: 'a4' }))
  for (const [f, n, b] of [['Inter-400.ttf', 'Inter', INTER_400], ['Inter-700.ttf', 'InterBold', INTER_700]] as const) { doc.addFileToVFS(f, b); doc.addFont(f, n, 'normal') }
  const letra = (pt: number, fuerte = false, c: Rgb = TINTA) => doc.setFont(fuerte ? 'InterBold' : 'Inter', 'normal').setFontSize(pt).setTextColor(...c)
  const partir = (t: string, ancho: number) => doc.splitTextToSize(t, ancho) as string[]
  const caja = (x: number, arriba: number, w: number, alto: number, c: Rgb) => doc.setFillColor(...c).rect(x, arriba, w, alto, 'F')
  const raya = (alto: number) => doc.setDrawColor(...RAYA).setLineWidth(0.25).line(IZQ, alto, DER, alto)
  const logo = (alto: number, x: number, arriba: number, derecha = false) => {
    const t = m.logo && tamanoDelLogo(medidasDelLogo(m.logo), alto, 70)
    if (t) doc.addImage(m.logo!.base64, m.logo!.formato, derecha ? x - t.ancho : x, arriba + (alto - t.alto) / 2, t.ancho, t.alto, 'logo', 'FAST')
  }
  let y = 26
  const hoja = () => { doc.addPage(); logo(13.5, DER - 3, 5.5, true); y = SEGUNDA }
  const sitio = (alto: number) => { if (y + alto > ABAJO) hoja() }
  /** Escribe con negritas dentro, partiendo por palabras y por hojas. */
  const escribir = (t: string, x: number, ancho: number, pt: number, alto: number, fuerte = false) => {
    for (const parrafo of t.split('\n')) {
      let en = 0; sitio(alto)
      for (const tr of trozosDe(parrafo)) {
        letra(pt, fuerte || tr.fuerte)
        for (const p of tr.texto.split(/(?<=\s)/)) {
          const w = doc.getTextWidth(p.trimEnd())
          if (en && en + w > ancho) { y += alto; en = 0; sitio(alto); letra(pt, fuerte || tr.fuerte) }
          doc.text(p.trimEnd(), x + en, y); en += doc.getTextWidth(p)
        }
      }
      y += alto
    }
  }
  /** Una tabla con la cabeza de color. `cifra`: la última columna, a la derecha y sin negrita en la primera. */
  const tabla = (cabeza: readonly string[], filas: readonly string[][], cifra = false, ultimas: readonly string[][] = []) => {
    const n = Math.max(cabeza.length, ...filas.map((f) => f.length)), anchos = n === 1 ? [ANCHO] : cifra ? [ANCHO - 44, 44] : [46, ...Array.from({ length: n - 1 }, () => (ANCHO - 46) / (n - 1))]
    const x = anchos.map((_, i) => IZQ + anchos.slice(0, i).reduce((a, b) => a + b, 0)), PT = cifra ? 9 : 8.2, LH = cifra ? 4.3 : 3.75
    const poner = (celdas: readonly string[], alto: number, c: Rgb, fuerte: (i: number) => boolean) => celdas.forEach((t, i) => {
      letra(PT, fuerte(i), c); const l = partir(t.replace(/\*\*/g, ''), anchos[i] - 3.4), der = cifra && i === n - 1
      l.forEach((z, k) => doc.text(z, der ? x[i] + anchos[i] - 1.6 : x[i] + 1.6, alto + k * LH, der ? { align: 'right' } : undefined))
    })
    const cabecera = () => { caja(IZQ, y - 3.5, ANCHO, 5, COLOR); poner(cabeza, y, BLANCO, () => true); y += 5.2 }
    sitio(16); cabecera()
    for (const [f, final] of [...filas.map((z) => [z, false] as const), ...ultimas.map((z) => [z, true] as const)]) {
      const alto = Math.max(...f.map((t, i) => { letra(PT, final || (!cifra && !i)); return partir(t.replace(/\*\*/g, ''), anchos[i] - 3.4).length })) * LH + 1.6
      if (y + alto > ABAJO) { hoja(); cabecera() }
      if (final) caja(IZQ, y - 3.6, ANCHO, alto, [0xe2, 0xee, 0xec]); else if (!cifra && n > 1) caja(IZQ, y - 3.6, anchos[0], alto, CAJA)
      poner(f, y, TINTA, (i) => final || (!cifra && n > 1 && !i)); y += alto; raya(y - 3.6)
    }
    y += 4
  }

  // ── La cabecera ──
  const bloques = bloquesDe(texto), titulo = bloques.find((b) => b.tipo === 'titulo'), sub = bloques.filter((b) => b.tipo === 'subtitulo')
  logo(22, IZQ + 3, 20.8)
  let alto = 26.5; letra(16.5, true, COLOR)
  for (const l of partir(titulo && 'texto' in titulo ? titulo.texto : '', 90)) { doc.text(l, DER - 4, alto, { align: 'right' }); alto += 6.8 }
  for (const l of [...sub.map((b) => ('texto' in b ? b.texto : '')), `Fecha: ${h.fecha}`]) { letra(8.6); for (const z of partir(l, 90)) { doc.text(z, DER - 4, alto, { align: 'right' }); alto += 4.7 } }
  const arriba = Math.max(50, alto + 3)
  // Sus datos a la izquierda y el cliente en su recuadro.
  y = arriba + 2.4
  letra(8.6, true); for (const l of partir(m.nombre.toUpperCase(), 74)) { doc.text(l, IZQ, y); y += 4.6 }
  letra(8.6); for (const l of [`NIF ${m.nif}`, ...m.direccion, ...(m.contacto ? [m.contacto] : [])].flatMap((t) => partir(t, 74))) { doc.text(l, IZQ, y); y += 4.6 }
  letra(8.6, true); const quien = partir(h.cliente.nombre.toUpperCase(), 72)
  letra(8.6); const suyo = [...(h.cliente.nif ? [`NIF ${h.cliente.nif}`] : []), ...h.cliente.lineas].flatMap((t) => partir(t, 72))
  const altoCaja = Math.max(20, 9 + (quien.length + suyo.length) * 4.8)
  caja(103, arriba, 82, altoCaja, CAJA); letra(7.6, true, COLOR); doc.text('CLIENTE', 108.5, arriba + 4.2)
  let c = arriba + 9; letra(8.6, true); for (const l of quien) { doc.text(l, 108.5, c); c += 4.8 }
  letra(8.6); for (const l of suyo) { doc.text(l, 108.5, c); c += 4.8 }
  y = Math.max(y, arriba + altoCaja) + 8

  // ── El texto ──
  for (const b of bloques) {
    if (b.tipo === 'titulo' || b.tipo === 'subtitulo') continue
    if (b.tipo === 'apartado') { sitio(20); y += 3; letra(11.6, true, COLOR); for (const l of partir(b.texto, ANCHO)) { doc.text(l, IZQ, y); y += 5 } y += 0.9 }
    else if (b.tipo === 'punto') { sitio(4.3); letra(9.3); doc.text('•', IZQ + 0.6, y); escribir(b.texto, IZQ + 6.4, ANCHO - 6.4, 9.3, 4.3) }
    else if (b.tipo === 'parrafo') { y += 0.8; escribir(b.texto, IZQ, ANCHO, 9.3, 4.3); y += 1.6 }
    else if (b.tipo === 'tabla') tabla(b.cabeza, b.filas)
    else if (b.tipo === 'firmas') {
      sitio(48); y += 1
      const mitad = ANCHO / 2, f = m.firma, cols = [{ de: h.cliente.nombre, f: null }, { de: m.nombre, f }]
      caja(IZQ, y - 3.5, ANCHO, 5, COLOR)
      cols.forEach((k, i) => {
        const x = IZQ + 1.6 + i * mitad
        letra(8.2, true, BLANCO); doc.text(partir(`Por ${k.de}`, mitad - 4)[0], x, y); letra(8.2); doc.text('Firma:', x, y + 5.6)
        if (k.f?.imagen) { const t = doc.getImageProperties(k.f.imagen), e = Math.min(48 / t.width, 17 / t.height); doc.addImage(k.f.imagen, t.fileType, x + 14, y + 3.4 + (17 - t.height * e) / 2, t.width * e, t.height * e, 'firma', 'FAST') }
        ;[['Nombre', k.f?.nombre], ['DNI o NIE', k.f?.documento], ['Cargo', k.f?.cargo]].forEach(([q, v], j) => { letra(8.2); doc.text(partir(`${q}: ${v || '____________________________'}`, mitad - 4)[0], x, y + 25.6 + j * 5.4) })
      })
      for (let j = 0; j < 4; j++) raya(y + 21.9 + j * 5.4)
      y += 44
    } else if (h.presupuesto) {
      if (b.tipo === 'trabajos') { const t = trabajosDe(h.presupuesto); tabla(t.cabeza, t.filas) }
      else {
        const t = tablaDe(h.presupuesto)
        tabla(['Concepto', 'Importe'], [...t.filas.map((f) => [f.mas ? `${f.que} (${f.mas})` : f.que, f.importe]), ...t.iva.map((f) => [f.que, f.importe])], true, [[t.iva.length ? 'Total' : 'Total, IVA incluido', t.total]])
        if (t.despues) { escribir(t.despues, IZQ, ANCHO, 9.3, 4.3); y += 1.6 }
      }
    }
  }
  const paginas = doc.getNumberOfPages()
  for (let i = 1; i <= paginas; i++) { doc.setPage(i); letra(7.2, false, APOYO); doc.text(partir(`${m.nombre} · ${h.pie}`, 140)[0], IZQ, 283); doc.text(String(i), DER, 283, { align: 'right' }) }
  return doc.output('blob')
}
