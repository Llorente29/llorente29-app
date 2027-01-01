// src/modules/conta/automatizacion/piezas.tsx
//
// AUT1 · Las piezas de Ajustes › Automatización: el bloque de cada pregunta y la fila de cada entrada, con su estado y,
// si se cambia aquí mismo, lo que se despliega al pulsar «Cambiar».
import { useState, type ReactNode } from 'react'
import type { EstadoEntrada } from './entradas'

export function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <section className="aut-bloque" aria-label={titulo}><h3>{titulo}</h3>{children}</section>
}

const LEYENDO: EstadoEntrada = { tono: 'sin', chip: 'Leyendo…', texto: '' }

/** `estado` null: aún se está leyendo. `error`: no se ha podido leer, y se dice. */
export function FilaEntrada({ nombre, estado, error, accion, children, prueba, alCerrar }: {
  nombre: string; estado?: EstadoEntrada | null; error?: string | null
  /** Un enlace a la pantalla donde se cambia, si no es aquí. */
  accion?: ReactNode
  children?: ReactNode; prueba: string
  /** Al cerrar lo desplegado: para volver a leer el estado, que puede haber cambiado. */
  alCerrar?: () => void
}) {
  const [abierta, setAbierta] = useState(false)
  const e = error ? { tono: 'falta' as const, chip: 'Sin leer', texto: `No se ha podido leer: ${error}` } : estado === null ? LEYENDO : estado
  return (
    <li data-prueba={prueba}>
      <div className="aut-fila">
        <div className="aut-que"><strong>{nombre}</strong>{e?.texto && <span>{e.texto}</span>}</div>
        {e && <span className="aut-chip" data-tono={e.tono}>{e.chip}</span>}
        {accion}
        {children && (
          <button type="button" className="cxdo-boton-blanco" aria-expanded={abierta} aria-label={`${abierta ? 'Cerrar' : 'Cambiar'} ${nombre}`} onClick={() => { if (abierta) alCerrar?.(); setAbierta(!abierta) }}>
            {abierta ? 'Cerrar' : 'Cambiar'}
          </button>
        )}
      </div>
      {abierta && <div className="aut-cuerpo">{children}</div>}
    </li>
  )
}
