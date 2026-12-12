// src/modules/conta/crm/equipo/CaraDeUsuario.tsx
//
// CRM08 · La cara de un usuario de Sumied por su id (lo que guardan tareas, bandeja y fichas), sin tener que pasar el
// equipo de mano en mano: lo lee una vez para todo el CRM (useEquipo, en caché).
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'

export default function CaraDeUsuario({ userId, nombre, tam = 18 }: { userId: string | null | undefined; nombre?: string | null; tam?: number }) {
  const { accountId: cuenta } = useCuentaConta()
  const { persona } = useEquipo(cuenta)
  if (!userId && !nombre) return null
  return <Cara persona={persona(userId)} nombre={nombre} tam={tam} />
}
