// src/modules/conta/movil/SegunMovil.tsx
//
// Sumied (21/12) · En el móvil con la barra clara o la cinta encendidas (interruptor.ts), la pantalla de móvil; si no, lo
// que había, tal cual (en el ordenador, SegunCinta decide entre la barra, la cinta y lo de siempre).
//
// Cada lado lleva su marco (module.tsx: `movil={enMarco(...)}`); la pantalla de móvil, con las fichas de la barra clara
// (FichasMovil) solo por dentro del marco de siempre, que no cambia.

import type { ReactNode } from 'react'
import { useSumiedMovil } from './interruptor'

export function SegunMovil({ movil, children }: { movil: ReactNode; children: ReactNode }) {
  return <>{useSumiedMovil() ? movil : children}</>
}

/** Las fichas del sistema (las de la barra clara) para una pantalla de móvil dentro del marco de siempre. */
export function FichasMovil({ children }: { children: ReactNode }) {
  return <div className="s-despacho" data-tema="claro" data-densidad="comoda" data-prueba="sumied-movil">{children}</div>
}
