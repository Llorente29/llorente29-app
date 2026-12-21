// src/modules/conta/gestoria/cuotas/pdfPrevisto.ts
//
// PREV4 · El PDF de «Lo previsto del mes»: una hoja que dice claramente lo que se va a hacer (las frases y las casillas, con la
// cuenta principal destacada) y, detrás, una línea por cliente. Las cifras salen de informePrevisto (las mismas que el Excel).
import { jsPDF } from 'jspdf'
import { letrasSeguras } from '../../../../../supabase/functions/_shared/pdfLetras'
import type { InformePrevisto } from './resumenPrevisto'

const eur = (c: number) => {
  // Con punto de miles también en 4 cifras (es-ES no lo pone por defecto: «1200,00»).
  const [e, d] = (Math.abs(c) / 100).toFixed(2).split('.')
  return `${c < 0 ? '-' : ''}${e!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d} €`
}

export function pdfPrevisto(nombreFichero: string, inf: InformePrevisto, empresa: string, mesTexto: string, hecho: string): boolean {
  const doc = letrasSeguras(new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }))
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  const m = 14
  const util = ancho - 2 * m
  let y = 18
  const gris = () => doc.setTextColor(91, 102, 120)
  const negro = () => doc.setTextColor(14, 26, 43)

  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); negro(); doc.text(`Lo previsto a cobrar y facturar · ${mesTexto}`, m, y); y += 6
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); gris(); doc.text(`${empresa} · ${hecho}`, m, y); y += 8

  // Lo que se va a hacer, en frases.
  negro(); doc.setFontSize(10)
  for (const f of inf.frases) {
    const l = doc.splitTextToSize(`· ${f}`, util)
    if (f.startsWith('OJO')) doc.setTextColor(176, 42, 42)
    doc.text(l, m, y); y += l.length * 5
    negro()
  }
  y += 4

  // Las casillas: dos por fila; la cuenta principal primero y destacada.
  const caja = (x: number, w: number, titulo: string, n: number | null, cent: number, texto: string, fuerte: boolean) => {
    const h = 24
    if (fuerte) { doc.setFillColor(238, 243, 252); doc.rect(x, y, w, h, 'F') }
    doc.setDrawColor(214, 220, 230); doc.rect(x, y, w, h)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); gris(); doc.text(titulo.toUpperCase(), x + 3, y + 5)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(fuerte ? 14 : 12); negro(); doc.text(eur(cent), x + 3, y + 12)
    if (n !== null) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); gris(); doc.text(`${n}`, x + w - 3, y + 12, { align: 'right' }) }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); gris(); doc.text(doc.splitTextToSize(texto, w - 6).slice(0, 2), x + 3, y + 17)
    negro()
  }
  const w = (util - 4) / 2
  const filasDeCajas = (cs: InformePrevisto['casillas'], fuerte: (k: string) => boolean) => {
    for (let i = 0; i < cs.length; i += 2) {
      caja(m, w, cs[i].titulo, cs[i].n, cs[i].cent, cs[i].texto, fuerte(cs[i].clave))
      if (cs[i + 1]) caja(m + w + 4, w, cs[i + 1].titulo, cs[i + 1].n, cs[i + 1].cent, cs[i + 1].texto, fuerte(cs[i + 1].clave))
      y += 27
    }
  }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('La cuenta', m, y); y += 3
  filasDeCajas(inf.casillas.filter((c) => c.principal), (k) => k === 'previsto' || k === 'a_cobrar')
  y += 2
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Control', m, y); y += 3
  filasDeCajas(inf.casillas.filter((c) => !c.principal), () => false)

  // Por cliente.
  const cols = [
    { t: 'Cliente', w: util * 0.34, a: 'left' as const },
    { t: 'Cuotas', w: util * 0.13, a: 'right' as const },
    { t: 'Fuera de cuota', w: util * 0.14, a: 'right' as const },
    { t: 'Total', w: util * 0.13, a: 'right' as const },
    { t: 'Diferencia', w: util * 0.12, a: 'right' as const },
    { t: 'Estado', w: util * 0.14, a: 'left' as const },
  ]
  const cabecera = () => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); gris()
    let x = m
    for (const c of cols) { doc.text(c.t.toUpperCase(), c.a === 'left' ? x + (x > m ? 3 : 0) : x + c.w - 1, y, { align: c.a }); x += c.w }
    y += 2; doc.setDrawColor(230, 234, 240); doc.line(m, y, ancho - m, y); y += 4
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); negro()
  }
  doc.addPage(); y = 18
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); negro(); doc.text(`Por cliente · ${inf.clientes.length} clientes`, m, y); y += 7
  cabecera()
  for (const c of inf.clientes) {
    if (y > alto - 14) { doc.addPage(); y = 18; cabecera() }
    const v = [doc.splitTextToSize(c.fuera ? `${c.cliente} (fuera)` : c.cliente, cols[0].w - 2)[0] ?? '', c.cuotasCent ? eur(c.cuotasCent) : '', c.sueltosCent ? eur(c.sueltosCent) : '', eur(c.gcCent), c.difCent ? eur(c.difCent) : '', c.estado]
    let x = m
    v.forEach((t, i) => { doc.text(String(t), cols[i].a === 'left' ? x + (i ? 3 : 0) : x + cols[i].w - 1, y, { align: cols[i].a }); x += cols[i].w })
    y += 5
  }
  doc.save(nombreFichero)
  return true
}
