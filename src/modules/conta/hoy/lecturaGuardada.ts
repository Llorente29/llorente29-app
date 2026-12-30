// src/modules/conta/hoy/lecturaGuardada.ts
//
// 30/12 · La última lectura de «Hoy» del despacho, guardada en el navegador. Leer las 385 empresas cuesta ~40 s de CPU de la base: cuando muchas
// pestañas lo hacen a la vez (el cartel de «versión nueva» recarga todas) algunas llamadas pasan de los 8 s. Con esto, recargar enseña al
// momento lo último leído, con su hora, y solo vuelve a leer si tiene más de unos minutos.
//
// NUNCA se mezcla: la clave lleva la persona y la cuenta; y solo vale con el mismo día y las mismas empresas.

const PREFIJO = 'sumied:hoy-despacho:v1'
/** Hasta aquí se enseña lo guardado; más viejo, se lee de cero. */
export const VALE_MS = 15 * 60_000
/** Más joven que esto, ni se vuelve a leer. */
export const FRESCA_MS = 2 * 60_000

export interface Guardada<T> { at: number; datos: T }
interface Almacen { getItem(k: string): string | null; setItem(k: string, v: string): void }

const clave = (persona: string, cuenta: string) => `${PREFIJO}:${persona}:${cuenta}`
const dePestana = (): Almacen | null => { try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null } }

/** Lo guardado de esta persona y cuenta, si es de hoy, de estas mismas empresas y aún vale. null: nada que enseñar. */
export function leerGuardada<T>(persona: string | null | undefined, cuenta: string | null | undefined, hoy: string, ids: string, ahora = Date.now(), almacen: Almacen | null = dePestana()): Guardada<T> | null {
  if (!persona || !cuenta || !almacen) return null
  try {
    const crudo = almacen.getItem(clave(persona, cuenta))
    if (!crudo) return null
    const g = JSON.parse(crudo) as { at: number; hoy: string; ids: string; persona: string; cuenta: string; datos: T }
    if (g.persona !== persona || g.cuenta !== cuenta || g.hoy !== hoy || g.ids !== ids) return null
    if (typeof g.at !== 'number' || ahora - g.at > VALE_MS || ahora < g.at) return null
    return { at: g.at, datos: g.datos }
  } catch { return null }
}

export function guardar<T>(persona: string | null | undefined, cuenta: string | null | undefined, hoy: string, ids: string, datos: T, ahora = Date.now(), almacen: Almacen | null = dePestana()): void {
  if (!persona || !cuenta || !almacen) return
  try { almacen.setItem(clave(persona, cuenta), JSON.stringify({ at: ahora, hoy, ids, persona, cuenta, datos })) } catch { /* sin sitio: se lee siempre */ }
}

/** «11:42», en hora de Madrid. */
export function horaDe(at: number): string {
  return new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Madrid' }).format(new Date(at))
}
