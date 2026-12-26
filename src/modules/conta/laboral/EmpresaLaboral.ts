// src/modules/conta/laboral/EmpresaLaboral.ts
//
// LSE1b · En Sumied se trabaja con la empresa abierta: aquí se le dice a las
// pantallas de Personal cuál es (van dentro de conProductoLaboral).

import { useMemo } from 'react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { SUMIED, type ProductoLaboral } from '@/modules/personal/laboral/productoLaboral'

export function useSumiedConEmpresa(): { producto: ProductoLaboral; cargando: boolean; error: string | null; recargar: () => void } {
  const { activa, empresas, cargando, error, recargar } = useEmpresas()
  const empresaId = activa?.id ?? null
  const unaEmpresa = empresas.length <= 1
  const producto = useMemo(() => ({ ...SUMIED, empresaId, unaEmpresa }), [empresaId, unaEmpresa])
  return { producto, cargando, error, recargar }
}
