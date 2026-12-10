// src/modules/conta/nucleo/bancos/FranjaPasada.tsx
//
// B32 · Lo que dice la pasada del agente (FranjaPasada) y lo que no ha salido de ella, en Tesorería y Conciliar: arriba, debajo de la barra, una franja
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

/**
 * Lo que dice la pasada, en su banda propia debajo de la barra (como las franjas de Conciliar): mientras corre, en gris
 * y que corre; al acabar, en verde y con las cifras de la lista. En una banda, a todo el ancho y partida en dos líneas si
 * hace falta: en la barra, a 1366, la frase se cortaba en «…» (B32, 10/12).
 */
export function FranjaPasada({ pasada }: { pasada: EstadoPasada }) {
  if (!pasada.aviso) return null
  return <p className="kp-pasada" data-tono={pasada.aviso.tono} role="status" data-prueba="aviso-pasada">{pasada.aviso.texto}</p>
}
