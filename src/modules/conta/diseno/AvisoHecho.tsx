// src/modules/conta/diseno/AvisoHecho.tsx
//
// Paso 2 de Sumied (20/12) · El aviso de confirmación del sistema (lienzo, tablero Fundamentos; regla 8): dice QUÉ se
// ha hecho («Aprobadas 12 facturas. Avisado Pablo»), nunca «Hecho», y lleva «Deshacer» cuando se puede. Se anuncia
// a los lectores de pantalla (role="status"). No se va solo: lo cierra la persona o lo siguiente que haga.

import type { ReactNode } from 'react'
import { Boton } from './Boton'

export function AvisoHecho({ children, deshacer, cerrar, tono = 'ok' }: {
  /** Lo hecho, con contenido. */
  children: ReactNode
  deshacer?: () => void
  cerrar?: () => void
  /** verde = hecho · rojo = no se ha podido (con el porqué en el texto). */
  tono?: 'ok' | 'falta'
}) {
  return (
    <div className="s-aviso-hecho" data-tono={tono} role={tono === 'falta' ? 'alert' : 'status'}>
      <span className="s-aviso-hecho-texto">{children}</span>
      {deshacer && <Boton variante="fantasma" onClick={deshacer}>Deshacer</Boton>}
      {cerrar && <Boton variante="fantasma" icono="cerrar" aria-label="Cerrar el aviso" onClick={cerrar} />}
    </div>
  )
}
