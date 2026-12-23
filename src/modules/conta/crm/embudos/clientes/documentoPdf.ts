// src/modules/conta/crm/embudos/clientes/documentoPdf.ts
//
// EMB9 · Un documento relleno, en PDF: título, apartados, puntos, la tabla del presupuesto y el número de página. Se carga solo al pedirlo.
import { jsPDF } from 'jspdf'
import { letrasSeguras } from '../../../../../../supabase/functions/_shared/pdfLetras'
import { bloquesDe, tablaDe, type PresupuestoDoc } from './documento'

const IZQ = 22, ANCHO = 166, ARRIBA = 24, ABAJO = 274
export function hacerPdf(texto: string, presupuesto: PresupuestoDoc | null, empresa: string): Blob {
  const doc = letrasSeguras(new jsPDF({ unit: 'mm', format: 'a4' }))
  let y = ARRIBA
  const sitio = (alto: number) => { if (y + alto > ABAJO) { doc.addPage(); y = ARRIBA } }
  const letra = (tamano: number, fuerte = false, gris = 25) => doc.setFont('helvetica', fuerte ? 'bold' : 'normal').setFontSize(tamano).setTextColor(gris)
  /** Escribe partiendo por líneas, y por páginas si hace falta. */
  const escribir = (t: string, x: number, ancho: number, alto: number) => {
    for (const l of doc.splitTextToSize(t, ancho) as string[]) { sitio(alto); doc.text(l, x, y); y += alto }
  }
  for (const b of bloquesDe(texto)) {
    if (b.tipo === 'titulo') { letra(17, true); escribir(b.texto, IZQ, ANCHO, 7.5); y += 3 }
    else if (b.tipo === 'apartado') { sitio(18); y += 2.5; letra(12, true); escribir(b.texto, IZQ, ANCHO, 5.6); y += 1.2 }
    else if (b.tipo === 'punto') { letra(10.5); sitio(5.2); doc.text('•', IZQ + 1.5, y); escribir(b.texto, IZQ + 6, ANCHO - 6, 5.2); y += 1 }
    else if (b.tipo === 'parrafo') { letra(10.5); escribir(b.texto, IZQ, ANCHO, 5.2); y += 3 }
    else if (presupuesto) {
      const t = tablaDe(presupuesto), raya = () => { doc.setDrawColor(205).setLineWidth(0.2).line(IZQ, y - 3.6, IZQ + ANCHO, y - 3.6) }
      for (const f of t.filas) {
        letra(10.5); const que = doc.splitTextToSize(f.que, ANCHO - 48) as string[]
        letra(9); const mas = f.mas ? doc.splitTextToSize(f.mas, ANCHO - 48) as string[] : []
        sitio(que.length * 5 + mas.length * 4.2 + 4); raya(); y += 1.6
        letra(10.5); doc.text(f.importe, IZQ + ANCHO, y, { align: 'right' }); doc.text(que, IZQ, y); y += que.length * 5
        if (mas.length) { letra(9, false, 100); doc.text(mas, IZQ, y - 0.6); y += mas.length * 4.2 }
        y += 2
      }
      sitio(14); raya(); y += 2
      letra(11, true); doc.text('Total, IVA incluido', IZQ, y); doc.text(t.total, IZQ + ANCHO, y, { align: 'right' }); y += 5.4
      if (t.despues) { letra(9, false, 100); escribir(t.despues, IZQ, ANCHO, 4.4) }
      y += 4
    }
  }
  const paginas = doc.getNumberOfPages()
  for (let i = 1; i <= paginas; i++) { doc.setPage(i); letra(8.5, false, 110); doc.text(empresa, IZQ, 286); doc.text(`Página ${i} de ${paginas}`, IZQ + ANCHO, 286, { align: 'right' }) }
  return doc.output('blob')
}
