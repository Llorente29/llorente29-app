// src/modules/conta/notificaciones/modulo/BarraModulo.tsx
//
// NOT5 · El módulo de Notificaciones es uno solo: esta barra va arriba en todas sus pantallas y dice en qué apartado se está. Las direcciones son
// las de siempre (los avisos y los enlaces guardados siguen valiendo); solo cambia que ahora se va de una a otra sin volver al menú.
import { Link, useLocation } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { BotonEnlace } from '@/modules/conta/diseno'
import { apartadoDe, APARTADOS, subapartadoDe } from './apartados'
import './modulo.css'

export function BarraModulo() {
  const { pathname, search } = useLocation()
  const actual = apartadoDe(pathname, search), a = APARTADOS.find((x) => x.id === actual), sub = subapartadoDe(search, pathname)
  // Desde el buzón, abrir algo al lado no quita lo que se estaba mirando.
  const conHacer = (que: string) => { const p = new URLSearchParams(actual === 'trabajo' || actual === 'cartas' ? search : ''); p.delete('n'); p.set('hacer', que); return rutaConta(`despacho/notificaciones?${p}`) }
  return (
    <div className="ntm">
      <div className="ntm-barra">
        <strong className="ntm-nombre">Notificaciones</strong>
        <nav aria-label="Apartados de Notificaciones" className="ntm-apartados">
          {APARTADOS.map((x) => <Link key={x.id} to={rutaConta(x.ruta)} aria-current={x.id === actual ? 'page' : undefined}>{x.nombre}</Link>)}
        </nav>
        <div className="ntm-acciones">
          <BotonEnlace a={conHacer('verdad')}>¿Es de verdad?</BotonEnlace>
          <BotonEnlace a={conHacer('nueva')}>Apuntar una carta</BotonEnlace>
        </div>
      </div>
      {a?.dentro && <nav aria-label={a.nombre} className="ntm-dentro">
        {a.dentro.map((x) => <Link key={x.id} to={rutaConta(x.ruta)} aria-current={x.id === sub ? 'page' : undefined}>{x.nombre}</Link>)}
      </nav>}
    </div>
  )
}
