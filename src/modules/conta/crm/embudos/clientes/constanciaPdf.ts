// src/modules/conta/crm/embudos/clientes/constanciaPdf.ts
//
// EMB7 · La constancia de una firma, en PDF: quién firmó, cuándo, desde dónde y qué documento, con su huella. Se carga solo al pedirla.
import { jsPDF } from 'jspdf'
import { letrasSeguras } from '../../../../../../supabase/functions/_shared/pdfLetras'
import { filasConstancia, type Firma } from './firma'

export function bajarConstancia(f: Firma): string {
  const doc = letrasSeguras(new jsPDF({ unit: 'mm', format: 'a4' })), izq = 20, ancho = 170
  doc.setFont('helvetica', 'bold').setFontSize(16).text('Constancia de firma electrónica', izq, 26)
  let y = 38
  for (const [k, v] of filasConstancia(f)) {
    const lineas = doc.setFont('helvetica', 'normal').setFontSize(10.5).splitTextToSize(v, ancho - 62) as string[]
    doc.setTextColor(90).text(doc.splitTextToSize(k, 56) as string[], izq, y).setTextColor(20).text(lineas, izq + 62, y)
    y += Math.max(lineas.length, (doc.splitTextToSize(k, 56) as string[]).length) * 5 + 3.5
  }
  doc.setTextColor(90).setFontSize(9.5).text(doc.splitTextToSize('Quien firma abrió el documento desde el enlace que recibió, escribió sus datos y marcó que lo había leído y lo aceptaba. La huella identifica el contenido exacto del archivo: si cambia una sola letra, deja de coincidir. Es una firma electrónica simple, según el Reglamento (UE) 910/2014.', ancho) as string[], izq, y + 6)
  const nombre = `Constancia de firma - ${f.titulo.replace(/[\\/:*?"<>|]/g, ' ').trim()}.pdf`
  doc.save(nombre)
  return nombre
}
