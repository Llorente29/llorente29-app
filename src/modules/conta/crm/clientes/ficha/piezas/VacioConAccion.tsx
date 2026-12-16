// FD1 · Un vacío en una ficha densa es una línea: recuadro discontinuo, un texto y, si hay algo que hacer, un botón. Sin iconos grandes.
import { Link } from 'react-router-dom'
import '@/modules/conta/crm/clientes/ficha/piezas/piezas.css'

export interface AccionVacio { etiqueta: string; onClick?: () => void; a?: string }

export function VacioConAccion({ texto, accion }: { texto: string; accion?: AccionVacio }) {
  return (
    <div className="fc-vacio">
      <span>{texto}</span>
      {accion && (accion.a
        ? <Link className="eq-boton eq-boton-chico" to={accion.a}>{accion.etiqueta}</Link>
        : <button type="button" className="eq-boton eq-boton-chico" onClick={accion.onClick}>{accion.etiqueta}</button>)}
    </div>
  )
}
