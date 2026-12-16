// FD1 · Esqueleto: barras grises animadas con la altura del contenido real (fila de tabla, fila de campo…) para que nada salte al cargar.
import '@/modules/conta/crm/clientes/ficha/piezas/piezas.css'

export function Esqueleto({ filas = 3, etiqueta = 'Cargando…' }: { filas?: number; etiqueta?: string }) {
  return (
    <div className="fc-esqueleto" role="status" aria-busy="true" aria-label={etiqueta}>
      {Array.from({ length: filas }, (_, i) => <span key={i} className="fc-esq-fila" aria-hidden style={{ width: `${100 - ((i * 17) % 40)}%` }} />)}
    </div>
  )
}
