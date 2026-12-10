// src/modules/conta/nucleo/bancos/FranjaPasada.tsx
//
// B32 · Lo que no ha salido de la pasada del agente, en Tesorería y Conciliar: arriba, debajo de la barra, una franja
// roja con la frase de cada fallo (las del B31, para un administrativo) y «Conciliar ahora» para reintentar. Rojo porque
// hay algo que hacer; los movimientos ya están leídos y no se pierde nada.

import { QUE_HACER_SI_FALLA } from '@/modules/conta/lib/pasadaAgente'
import type { EstadoPasada } from './pasada'
import './pasada.css'

export function FranjaFalloPasada({ pasada }: { pasada: EstadoPasada }) {
  if (pasada.fallos.length === 0) return null
  return (
    <div className="kp-fallo" role="alert" data-prueba="fallo-pasada">
      <span className="kp-fallo-icono" aria-hidden="true">!</span>
      <div className="kp-fallo-texto">
        {pasada.fallos.map((f) => <strong key={f} title={f}>{f}</strong>)}
        <span>{pasada.reintentada ? `Se ha vuelto a intentar y sigue sin salir. ${QUE_HACER_SI_FALLA}` : QUE_HACER_SI_FALLA}</span>
      </div>
      <button type="button" className="kp-fallo-boton" disabled={pasada.pasando} onClick={pasada.conciliarAhora}>
        {pasada.pasando ? 'Conciliando…' : 'Conciliar ahora'}
      </button>
    </div>
  )
}

/** El aviso de la pasada en la barra (a la derecha, con los demás): mientras corre y, al acabar, con cifras. */
export function AvisoPasada({ pasada }: { pasada: EstadoPasada }) {
  if (!pasada.aviso) return null
  return <span className="kp-aviso" data-tono={pasada.aviso.tono} role="status" title={pasada.aviso.texto} data-prueba="aviso-pasada">{pasada.aviso.texto}</span>
}
