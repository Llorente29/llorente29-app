// src/modules/conta/crm/piel/ApuntarParaVolver.tsx
//
// CRM11 · Va en cada pantalla de Sumied (enMarco, module.tsx) y apunta en esta pestaña del navegador cuál es, para que
// «Volver a Sumied» del CRM lleve a ella. Solo la de fuera: dentro de las ventanas del núcleo (usePestana) no apunta,
// porque cada ventana de fondo tiene su propia dirección y la que manda es la del navegador.
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'
import { apuntarPantallaDeSumied } from './volver'

export function ApuntarParaVolver() {
  const dentro = usePestana() !== null
  const { pathname, search } = useLocation()
  useEffect(() => { if (!dentro) apuntarPantallaDeSumied(pathname, search) }, [dentro, pathname, search])
  return null
}
