// src/modules/conta/estimacion/pdfLibro.ts
//
// AUT1 · El PDF del libro de ingresos o de gastos (como el listado de ERP10 en PDF): título, empresa y periodo; la tabla
// con cada columna alineada a su sitio (los importes a la derecha), el total, y los totales por grupo. Apaisado, A4.
// Devuelve false si no había nada que bajar (un fichero vacío parece decir que el dato no existe).

import { jsPDF } from 'jspdf'
import { columnasLibro, eur, fechaEs, numeroConParte, type ActividadLibro, type Libro } from './libro'
import { letrasSeguras } from '../../../../supabase/functions/_shared/pdfLetras'

export function pdfLibro(fichero: string, o: { titulo: string; empresa: string; periodo: string; libro: Libro; actividades: readonly ActividadLibro[] }): boolean {
  const l = o.libro
  if (!l.anotaciones.length) return false
  const doc = letrasSeguras(new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }))
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  const m = 12
  // N.º, Fecha, N.º factura, Tercero, NIF, Act., Grupo, Base, IVA, Retención, Total
  const w = [10, 20, 30, 70, 24, 10, 13, 25, 22, 22, 27]
  const der = [true, false, false, false, false, true, false, true, true, true, true]
  const num = new Map(o.actividades.map((a) => [a.id, a.numero]))
  let y = 0
  let pagina = 0
  const cabecera = () => {
    pagina++
    y = 14
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(23, 36, 67); doc.text(o.titulo, m, y)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(74, 91, 115)
    doc.text(`${o.empresa} · ${o.periodo}`, m, y + 5); doc.text(`Página ${pagina}`, ancho - m, y, { align: 'right' })
    y += 12
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5)
    let x = m
    columnasLibro(l.tipo).forEach((c, i) => { doc.text(c.toUpperCase(), der[i] ? x + w[i] - 1 : x, y, { align: der[i] ? 'right' : 'left' }); x += w[i] })
    y += 2; doc.setDrawColor(220, 229, 240); doc.line(m, y, ancho - m, y); y += 4.5
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(23, 36, 67)
  }
  const fila = (v: string[], negrita = false) => {
    if (y > alto - 14) cabecera()
    if (negrita) doc.setFont('helvetica', 'bold')
    let x = m
    v.forEach((t, i) => {
      const corto = doc.splitTextToSize(t, w[i] - 1.5)[0] ?? ''
      doc.text(corto, der[i] ? x + w[i] - 1 : x, y, { align: der[i] ? 'right' : 'left' })
      x += w[i]
    })
    if (negrita) doc.setFont('helvetica', 'normal')
    y += 5
  }
  cabecera()
  l.anotaciones.forEach((a, i) => fila([String(i + 1), fechaEs(a.fecha), numeroConParte(a), a.tercero || a.concepto, a.nif, String((a.actividadId && num.get(a.actividadId)) ?? ''), a.grupo ?? 'Sin grupo',
    eur(a.base), a.iva ? eur(a.iva) : '', a.retencion ? eur(a.retencion) : '', eur(a.total)]))
  doc.line(m, y - 3, ancho - m, y - 3)
  fila(['', '', `Total · ${l.totales.n}`, '', '', '', '', eur(l.totales.base), eur(l.totales.iva), eur(l.totales.retencion), eur(l.totales.total)], true)
  y += 4
  if (y > alto - 30) cabecera()
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('Totales por grupo', m, y); y += 5
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
  for (const g of l.porGrupo.filter((x) => x.n > 0)) {
    if (y > alto - 12) cabecera()
    doc.text(`${g.grupo ?? '—'} · ${g.descripcion}${g.noComputa ? ' (no computa)' : ''}`, m, y)
    doc.text(`${g.n}`, m + 120, y, { align: 'right' })
    doc.text(eur(g.base), m + 150, y, { align: 'right' })
    y += 5
  }
  doc.setFont('helvetica', 'bold'); doc.text(`Total ${l.tipo}`, m, y); doc.text(eur(l.totales.base), m + 150, y, { align: 'right' })
  // COM1 · El I.V.A. que no se deduce va al gasto sin ser base: detrás del total, como en la pantalla.
  doc.setFont('helvetica', 'normal')
  for (const g of l.porGrupo.filter((x) => x.computa !== x.base)) {
    y += 5
    if (y > alto - 12) cabecera()
    doc.text(`I.V.A. que no se deduce, además, al gasto${g.grupo ? ` (grupo ${g.grupo})` : ''}`, m, y); doc.text(eur(g.computa - g.base), m + 150, y, { align: 'right' })
  }
  doc.save(fichero)
  return true
}
