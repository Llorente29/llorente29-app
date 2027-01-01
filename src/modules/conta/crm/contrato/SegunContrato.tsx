// src/modules/conta/crm/contrato/SegunContrato.tsx
//
// El CRM se contrata aparte (Julio, 01/01/2027) · Lo que se ve al entrar por un enlace en algo que la cuenta no tiene:
//   · una pantalla del CRM sin el CRM contratado: un aviso, dentro del menú;
//   · una pantalla de la contabilidad con solo el CRM: la entrada lleva a Hoy, y lo demás, un aviso. Ajustes sí se abre.
// Mientras no se sabe lo de la cuenta, la pantalla sale como siempre. Los datos los protege la RLS, no esto.

import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { Vacio } from '@/modules/conta/crm/piel/Piel'
import { useCuentaDelCrm } from '@/modules/conta/crm/useCrmEnElMenu'
import { loQueSeVe } from './contrato'

export function SegunContrato({ de, children }: { de: 'crm' | 'conta'; children: ReactNode }) {
  const cuenta = useCuentaDelCrm()
  const { pathname } = useLocation()
  const ve = loQueSeVe(de, pathname, cuenta)
  if (ve === 'hoy') return <Navigate to={rutaConta('crm/hoy')} replace />
  if (ve === 'pantalla') return <>{children}</>
  const crm = ve === 'sin-crm'
  return (
    <div data-prueba="sin-contratar">
      <Vacio icono={Lock} titulo={crm ? 'Esta cuenta no tiene contratado el CRM' : 'Esta cuenta no tiene contratada la contabilidad'}>
        {crm ? 'Para usar clientes, mensajes, tareas y embudos, pide que te lo activen.' : 'Para usar esta pantalla, pide que te la activen.'} Lo que ya hubiera guardado no se ha borrado.{' '}
        <Link to={rutaConta(crm ? CONTA.rutas.inicio : 'crm/hoy')}>{crm ? 'Ir al inicio' : 'Ir a Hoy'}</Link>
      </Vacio>
    </div>
  )
}
