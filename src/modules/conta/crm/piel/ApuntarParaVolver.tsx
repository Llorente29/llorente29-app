// src/modules/conta/crm/piel/ApuntarParaVolver.tsx
//
// CRM11 · Va en cada pantalla de Sumied (enMarco, module.tsx) y apunta en esta pestaña del navegador cuál es, para que
// «Volver a Sumied» del CRM lleve a ella.
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { apuntarPantallaDeSumied } from './volver'

export function ApuntarParaVolver() {
  const { pathname, search } = useLocation()
  useEffect(() => { apuntarPantallaDeSumied(pathname, search) }, [pathname, search])
  return null
}
