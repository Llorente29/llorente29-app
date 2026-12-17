// src/modules/conta/renta/pantalla/piezas/TarjetaCifra.tsx
//
// Renta · R3 · Una tarjeta de cifra de la lista (diseno_premium.md §4): descripción, insignia opcional (la tendencia, solo con
// fechas reales), cifra de 30 px, pie con la «mayor» o la «más parada» y, si procede, una barra de avance.
import type { ReactNode } from 'react'

export interface PropsTarjetaCifra {
  descripcion: string
  /** Tendencia o aviso («+2 esta semana»); `null`/ausente = sin insignia (no se inventa). */
  insignia?: string | null
  cifra: ReactNode
  /** Pie: una línea principal y otra de apoyo. */
  pie?: { principal?: ReactNode; apoyo?: ReactNode }
  /** 0–100; solo si hay un avance real. */
  avance?: number | null
  /** Marca de qué es: tiñe el punto del pie. */
  tono?: 'devolver' | 'ingresar' | 'neutro'
}

export function TarjetaCifra({ descripcion, insignia, cifra, pie, avance, tono = 'neutro' }: PropsTarjetaCifra) {
  return (
    <article className="renta-kpi" aria-label={descripcion}>
      <div className="renta-kpi-cab">
        <span className="renta-kpi-desc">{descripcion}</span>
        {insignia ? <span className="renta-kpi-insignia">{insignia}</span> : null}
      </div>
      <div className="renta-kpi-cifra">{cifra}</div>
      {typeof avance === 'number' ? (
        <div className="renta-kpi-avance" role="img" aria-label={`${Math.round(avance)} % de avance`}><i style={{ width: `${Math.max(0, Math.min(100, avance))}%` }} /></div>
      ) : null}
      {pie && (pie.principal || pie.apoyo) ? (
        <div className="renta-kpi-pie">
          {pie.principal ? <b className={`renta-kpi-pie-${tono}`}>{pie.principal}</b> : null}
          {pie.apoyo ? <span>{pie.apoyo}</span> : null}
        </div>
      ) : null}
    </article>
  )
}
