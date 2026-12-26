// src/modules/conta/cinta360/EnLaCinta.tsx
//
// Sumied (Julio, 21/12: «empieza con todas las pantallas») · El CRM, que trae su propio marco, dentro de la cinta y con su
// color. Con la cinta apagada, en el móvil o con `?piel=siempre`, tal cual era.

import type { ReactNode } from 'react'
import { MarcoCinta } from './MarcoCinta'
import { VolverALaCinta } from './VolverALaCinta'
import { useVaEnLaCinta } from './useVaEnLaCinta'
import { MarcoMenu } from '@/modules/conta/menu/MarcoMenu'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'
import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'

export function EnLaCinta({ children }: { children: ReactNode }) {
  const piel = useVaEnLaCinta()
  const menuNuevo = useMenuNuevo()
  const enPestana = usePestana() !== null
  if (menuNuevo && !enPestana) return <MarcoMenu entera>{children}</MarcoMenu>
  if (piel === 'cinta') return <MarcoCinta entera>{children}</MarcoCinta>
  return <>{children}{piel === 'comparando' && <VolverALaCinta />}</>
}
