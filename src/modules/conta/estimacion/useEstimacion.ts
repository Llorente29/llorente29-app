// src/modules/conta/estimacion/useEstimacion.ts
//
// AUT1 · Lo que comparten las pantallas de estimación: la cuenta, la empresa activa, su régimen, sus actividades, las
// reglas del grupo y el catálogo de grupos de un tipo. Se lee una vez por empresa (y otra al pedir `recargar`).

import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { leerActividades, leerGrupos, leerReglas, leerRegimen, type ActividadFicha } from '@/modules/conta/services/estimacionService'
import type { Grupo, ReglasGrupo, TipoLibro } from './libro'
import type { Regimen } from './regimen'

export interface DatosEstimacion { regimen: Regimen; actividades: ActividadFicha[]; reglas: ReglasGrupo; grupos: Grupo[] }

export function useEstimacion(tipo: TipoLibro) {
  const { accountId, userName } = useCuentaConta()
  const { activa } = useEmpresas()
  const companyId = activa?.id ?? null
  const r = useLeer<DatosEstimacion>(accountId && companyId ? async () => {
    const [regimen, actividades, grupos] = await Promise.all([leerRegimen(accountId, companyId), leerActividades(accountId, companyId), leerGrupos(tipo)])
    const reglas = await leerReglas(accountId, companyId, actividades)
    return { regimen, actividades, reglas, grupos }
  } : null, `${accountId}:${companyId}:estimacion:${tipo}`)
  return { accountId, companyId, empresa: activa, quien: userName, ...r }
}

/** El año de hoy y el trimestre que está abierto (Madrid). */
export function hoyTrimestre(hoy: string): { anio: number; trimestre: 1 | 2 | 3 | 4 } {
  return { anio: Number(hoy.slice(0, 4)), trimestre: (Math.floor((Number(hoy.slice(5, 7)) - 1) / 3) + 1) as 1 | 2 | 3 | 4 }
}
