// src/modules/conta/services/rentaLibrosService.ts
//
// REN2 (19/12) · Lleva a la declaración del titular las casillas de actividad que REN1 calcula desde los libros.
// La función de la base (conta_renta_pasar_libros) busca o crea la declaración y sustituye solo lo suyo (origen sumied).

import { rpc } from './bd'
import { entradaMotor, type ActividadRenta } from '@/modules/conta/estimacion/renta'

export interface ResultadoPaso { declaracionId: string; creada: boolean; casillas: number; sustituidas: number; actividades: number }

/** Lo que se manda: por actividad, solo las casillas de entrada del motor (sin las calculadas), en céntimos. */
export function actividadesParaLaDeclaracion(actividades: readonly ActividadRenta[]) {
  return actividades.map((a) => ({ actividad_id: a.actividadId, nombre: a.nombre, modalidad: a.modalidad, casillas: entradaMotor(a) }))
}

export async function pasarLibrosALaRenta(accountId: string, companyId: string, ejercicio: number, actividades: readonly ActividadRenta[]): Promise<ResultadoPaso> {
  const r = await rpc<{ declaracion_id: string; creada: boolean; casillas: number; sustituidas: number; actividades: number }>(
    'conta_renta_pasar_libros', { p_cuenta: accountId, p_company: companyId, p_ejercicio: ejercicio, p_actividades: actividadesParaLaDeclaracion(actividades) })
  return { declaracionId: r.declaracion_id, creada: r.creada, casillas: r.casillas, sustituidas: r.sustituidas, actividades: r.actividades }
}
