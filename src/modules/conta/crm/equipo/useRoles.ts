// src/modules/conta/crm/equipo/useRoles.ts
//
// CRM17 · Los roles del despacho (conta_crm_roles), compartidos por la pestaña Roles, la ficha de una persona y el
// alta. Mientras llegan, los de serie.
import { useQuery } from '@tanstack/react-query'
import { leerRoles } from '@/modules/conta/crm/equipo/api'
import { ROLES_DE_SERIE, type RolDef } from '@/modules/conta/crm/equipo/roles'

export function useRoles(cuenta: string | null | undefined) {
  const q = useQuery({ queryKey: ['crm', cuenta, 'roles'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerRoles(cuenta!) })
  const roles: readonly RolDef[] = q.data && q.data.length ? q.data : ROLES_DE_SERIE
  return { ...q, roles }
}
