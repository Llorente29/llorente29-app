// src/modules/conta/cinta360/EnLaCinta.tsx
//
// Sumied (Julio, 21/12: «empieza con todas las pantallas») · El CRM, que trae su propio marco, dentro del menú nuevo y con su
// color. Con el menú de antes, o dentro de una pestaña de trabajo (que ya tiene marco), tal cual era.

import type { ReactNode } from 'react'
import { MarcoMenu } from '@/modules/conta/menu/MarcoMenu'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'
import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'

export function EnLaCinta({ children }: { children: ReactNode }) {
  const menuNuevo = useMenuNuevo()
  const enPestana = usePestana() !== null
  return menuNuevo && !enPestana ? <MarcoMenu entera>{children}</MarcoMenu> : <>{children}</>
}
