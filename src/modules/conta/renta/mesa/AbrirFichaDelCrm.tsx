// src/modules/conta/renta/mesa/AbrirFichaDelCrm.tsx
//
// REN4 · Los avisos y las tareas abren la ficha del cliente con /conta/crm?ficha=. Si esa ficha es de una renta, su sitio es la mesa: se va a
// ella (también con los avisos ya enviados). Cualquier otra ficha, o si no se puede mirar, sigue como siempre.
import type { ReactNode } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { esFichaDeRenta } from './api'

export default function AbrirFichaDelCrm({ children }: { children: ReactNode }) {
  const [params] = useSearchParams()
  const ficha = params.get('ficha')
  const q = useQuery({ queryKey: ['renta', 'es-de-renta', ficha], queryFn: () => esFichaDeRenta(ficha!), enabled: !!ficha, staleTime: Infinity, retry: false })
  if (ficha && q.isPending) return <p style={{ padding: 24 }}>Abriendo la ficha…</p>
  if (ficha && q.data) return <Navigate to={`${rutaConta('renta/declaraciones')}?ficha=${encodeURIComponent(ficha)}`} replace />
  return <>{children}</>
}
