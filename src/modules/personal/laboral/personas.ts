// src/modules/personal/laboral/personas.ts
//
// W08 (28/10/2026). El orden de las personas en Registro de jornada: primero las
// activas y después las de baja, cada grupo por nombre. La pantalla abre con la
// primera ACTIVA: abría con la primera de la lista por nombre, y en producción
// era una persona de baja.

export interface PersonaDeLaLista { id: string; name: string; active: boolean }

/**
 * ALT1b · Una alta con fecha futura se guarda (active = true) pero NO es un trabajador de hoy. Una sola vara para toda cifra que cuente
 * gente: de baja, empieza más adelante (start_date posterior a hoy) o activo hoy. Las tres suman el total.
 */
export type SituacionHoy = 'activo' | 'empieza' | 'baja'
export function situacionHoy(e: { active: boolean; startDate?: string | null }, hoy: string): SituacionHoy {
  if (!e.active) return 'baja'
  return e.startDate && e.startDate.slice(0, 10) > hoy ? 'empieza' : 'activo'
}
/** «12 empleados · 10 activos · 1 empieza más adelante · 1 de baja»: el desglose suma el total (regla 9). */
export function resumenPlantilla(personas: readonly { active: boolean; startDate?: string | null }[], hoy: string): { total: number; activos: number; empiezan: number; bajas: number } {
  const c = { total: personas.length, activos: 0, empiezan: 0, bajas: 0 }
  for (const p of personas) {
    const s = situacionHoy(p, hoy)
    if (s === 'activo') c.activos++; else if (s === 'empieza') c.empiezan++; else c.bajas++
  }
  return c
}

/** Activas primero y después las de baja; dentro de cada grupo, por nombre. */
export function ordenarPersonas<T extends PersonaDeLaLista>(personas: readonly T[]): T[] {
  return [...personas].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es'))
}

/** Con quién abre la pantalla si no lo dice el enlace: la primera activa (o, si no hay, la primera). */
export function personaPorDefecto(personas: readonly PersonaDeLaLista[]): string {
  return ordenarPersonas(personas)[0]?.id ?? ''
}
