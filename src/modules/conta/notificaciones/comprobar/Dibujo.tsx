// src/modules/conta/notificaciones/comprobar/Dibujo.tsx
//
// NOT5 · Los dos embargos, dibujados: del sueldo, qué parte no se toca y qué parte se retiene en cada tramo; del proveedor, de qué facturas sale lo
// retenido. El ancho es el dinero; lo oscuro, lo que se lleva el organismo. Las cifras van escritas al lado: el dibujo no es la única forma de saberlas.
import { euros, type ReparteProveedor, type retenerSueldo } from './modelo'

const Leyenda = ({ a, b }: { a: string; b: string }) => <p className="cmp-leyenda"><i data-de="retenido" />{a}<i data-de="libre" />{b}</p>

export function DibujoSueldo({ liquido, r }: { liquido: number; r: ReturnType<typeof retenerSueldo> }) {
  if (liquido <= 0) return null
  // Con la deuda casi pagada se retiene menos que la escala: el dibujo diría otra cosa que la cifra.
  if (r.tope) return null
  return (
    <figure className="cmp-dibujo">
      <div className="cmp-barra" aria-hidden="true">
        <span data-de="protegido" style={{ flexGrow: Math.min(r.protegido, liquido) }}>Protegido</span>
        {r.tramos.map((t) => <span key={t.pct} style={{ flexGrow: t.base }}><i style={{ height: `${t.pct}%` }} /></span>)}
      </div>
      <figcaption><Leyenda a="Se retiene" b="Lo cobra" /></figcaption>
    </figure>
  )
}

export function DibujoFacturas({ r }: { r: ReparteProveedor }) {
  if (!r.filas.length || r.debe === 0) return null
  return (
    <figure className="cmp-dibujo">
      <div className="cmp-barra" data-bajo="" aria-hidden="true">{r.filas.map((f) => (
        <span key={f.id} style={{ flexGrow: f.pendiente }} title={`${f.numero ?? 'Sin número'}: ${euros(f.pendiente)}`}><i data-lado="" style={{ width: `${(f.retener / f.pendiente) * 100}%` }} /></span>))}</div>
      <figcaption><Leyenda a="Se retiene" b="Se le puede pagar" /></figcaption>
    </figure>
  )
}
