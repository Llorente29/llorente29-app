// src/modules/personal/laboral/useAppLaboral.ts
//
// LSE1b · Lo mismo que useApp(), pero con la gente de la empresa abierta en
// Sumied. Las pantallas de Personal que entran en Sumied › Laboral lo usan en
// vez de useApp(). En Folvy devuelve useApp() tal cual.

import { useCallback, useMemo } from 'react'
import { useApp } from '@/context/AppContext'
import type { Employee, Location } from '@/types'
import { centroVisible, deLaEmpresa, useProductoLaboral } from './productoLaboral'
import { guardarCentroOFallar } from '@/services/supabaseSync'

export function useAppLaboral() {
  const app = useApp()
  const { empresaId, unaEmpresa } = useProductoLaboral()
  const staff = useMemo(
    () => (empresaId ? app.staff.filter((e) => deLaEmpresa(e.companyId, { empresaId, unaEmpresa })) : app.staff),
    [app.staff, empresaId, unaEmpresa],
  )
  const ids = useMemo(() => new Set(staff.map((e) => e.id)), [staff])
  /** ¿Es de la empresa abierta? Para las listas que llegan de la base por cuenta (solicitudes, cambios, fichajes…). */
  const esDeAqui = useCallback((employeeId: string) => !empresaId || ids.has(employeeId), [empresaId, ids])
  // LSE1c · Centros: solo los de la empresa abierta.
  const locations = useMemo(
    () => (empresaId ? app.locations.filter((l) => centroVisible(l.companyId, { empresaId })) : app.locations),
    [app.locations, empresaId],
  )
  /**
   * El centro nuevo nace en la empresa abierta. En Sumied primero se guarda con un servicio que FALLA en alto
   * (regla 8: app.saveLocation se traga el error) y después se lleva a la pantalla.
   */
  const saveLocation = async (l: Location) => {
    if (!empresaId) return app.saveLocation(l)
    const guardado = await guardarCentroOFallar(app.activeAccountId, l.companyId ? l : { ...l, companyId: empresaId })
    await app.saveLocation(guardado)
  }
  /** El alta nueva nace en la empresa abierta. */
  const createEmployee = (locationId: string): Employee => (
    empresaId ? { ...app.createEmployee(locationId), companyId: empresaId } : app.createEmployee(locationId)
  )
  return { ...app, staff, locations, saveLocation, createEmployee, esDeAqui }
}
