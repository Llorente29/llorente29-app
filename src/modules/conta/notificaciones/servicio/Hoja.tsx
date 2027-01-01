// src/modules/conta/notificaciones/servicio/Hoja.tsx
//
// NOT5 · La hoja que se le da al cliente, con el nombre y el logo del despacho. En pantalla, a pantalla completa y en papel es la misma.
import type { ReactNode, Ref } from 'react'
import type { Despacho } from './useHoja'
import './servicio.css'

export function Hoja({ d, para, titular, children, nombre, caja }: { d: Despacho; para: string; titular: string; children: ReactNode; nombre: string; caja?: Ref<HTMLElement> }) {
  return (
    <article className="nts-hoja" aria-label={nombre} ref={caja}>
      <header>{d.logo ? <img src={d.logo} alt={d.nombre} /> : <strong>{d.nombre}</strong>}<span>{para}</span></header>
      <h2>{titular}</h2>
      {children}
    </article>
  )
}
