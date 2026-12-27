// src/modules/personal/laboral/useAppLaboral.ts
//
// LSE1b · Lo mismo que useApp(), pero con la gente de la empresa abierta en
// Sumied. Las pantallas de Personal que entran en Sumied › Laboral lo usan en
// vez de useApp(). En Folvy devuelve useApp() tal cual.

import { useCallback, useMemo } from 'react'
import { useApp } from '@/context/AppContext'
import type { Employee } from '@/types'
import { deLaEmpresa, useProductoLaboral } from './productoLaboral'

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
  /** El alta nueva nace en la empresa abierta. */
  const createEmployee = (locationId: string): Employee => (
    empresaId ? { ...app.createEmployee(locationId), companyId: empresaId } : app.createEmployee(locationId)
  )
  return { ...app, staff, createEmployee, esDeAqui }
}
