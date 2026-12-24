// src/modules/conta/renta/mesa/SabeEnPanel.tsx
//
// REN6 · En el panel de una renta: lo que toca ahora, con su botón, y lo que Sumied ya sabe del cliente, de dónde sale y qué hay que pedirle.
import { ArrowRight, Sparkles } from 'lucide-react'
import { textoResultado } from './modelo'
import { loQueSabe, quePedirle, type Sabe, type Siguiente } from './guia'
import type { RentaMesa } from './modelo'

export function TocaEnPanel({ s, ocupado, alHacer }: { s: Siguiente; ocupado: boolean; alHacer: (s: Siguiente) => void }) {
  return (
    <section className="mesa-toca" aria-label="Lo que toca ahora">
      <h3>Lo que toca ahora</h3>
      <b>{s.titulo}</b><p>{s.porque}</p>
      {s.boton && <button type="button" className="tar-boton ren-boton principal" disabled={ocupado} onClick={() => alHacer(s)}>{ocupado ? 'Un momento…' : s.boton}<ArrowRight size={14} aria-hidden /></button>}
    </section>
  )
}

export function SabeEnPanel({ r, s, ejercicio, libros }: { r: RentaMesa; s: Sabe | null; ejercicio: number; libros: boolean }) {
  if (!s) return null
  const datos = loQueSabe(r, s, ejercicio, (c) => textoResultado(c)!.toLowerCase()), cerrada = r.estado === 'presentada' || r.estado === 'rectificada'
  return (
    <section className="mesa-sabe" aria-label="Lo que ya sabe Sumied">
      <h3><Sparkles size={14} aria-hidden />Lo que ya sabe Sumied</h3>
      {!datos.length && !libros && <p className="tar-gris">De este cliente aún no hay nada más que su nombre.</p>}
      <dl>
        {datos.map((d) => <div key={`${d.que}-${d.valor}`}><dt>{d.que}</dt><dd>{d.valor}<small>{d.de}</small></dd></div>)}
        {libros && <div><dt>Actividad</dt><dd>Tiene libros de {ejercicio}<small>de Contabilidad, van a la pre-renta</small></dd></div>}
        <div><dt>Hacienda</dt><dd>{s.apoderado ? 'Con apoderamiento' : 'Sin apoderamiento apuntado'}<small>sus datos fiscales aún no se traen solos</small></dd></div>
      </dl>
      {!cerrada && <details><summary>Qué hay que pedirle</summary><ul>{quePedirle(s, libros, r.hijos > 0).map((x) => <li key={x}>{x}</li>)}</ul></details>}
    </section>
  )
}
