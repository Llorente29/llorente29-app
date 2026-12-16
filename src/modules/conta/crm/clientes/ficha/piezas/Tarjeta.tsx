// FD1 · Tarjeta: caja con cabecera (h3 + subtítulo + lo de la derecha), cuerpo y pie opcional (= `.tarjeta` de la maqueta).
import type { ReactNode } from 'react'
import '@/modules/conta/crm/clientes/ficha/piezas/piezas.css'

export function Tarjeta({ titulo, etiqueta, sub, derecha, pie, children, sinCuerpo }: {
  titulo: string; etiqueta?: string; sub?: ReactNode; derecha?: ReactNode; pie?: ReactNode; children?: ReactNode; sinCuerpo?: boolean
}) {
  return (
    <section className="fc-tarjeta" aria-label={etiqueta ?? titulo}>
      <header className="fc-tarjeta-cab">
        <h3>{titulo}</h3>
        {sub != null && <span className="fc-tarjeta-sub">{sub}</span>}
        {derecha != null && <span className="fc-tarjeta-der">{derecha}</span>}
      </header>
      {children != null && <div className={sinCuerpo ? undefined : 'fc-tarjeta-cuerpo'}>{children}</div>}
      {pie != null && <footer className="fc-tarjeta-pie">{pie}</footer>}
    </section>
  )
}
