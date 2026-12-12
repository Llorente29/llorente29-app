// src/modules/conta/crm/piel/volver.ts
//
// CRM11 · Módulo 1 del mapa del CRM (aprobado por Julio el 12/12): el CRM se abre a pantalla completa, con su propio
// marco, y arriba un «Volver a Sumied» que lleva a la última pantalla de Sumied que se tenía delante. Las ventanas que
// estaban abiertas en Sumied no se pierden: el marco del núcleo las guarda solo en esta pestaña del navegador
// (sessionStorage) y las recupera al volver.
//
// Aquí, la parte pura (qué dirección es del CRM y adónde se vuelve) y el guardado, que nunca falla la pantalla.
// Se prueba sin navegador (tests/unit/modules/conta/crm/volver.test.ts).

/** Dónde se apunta la última pantalla de Sumied (solo en esta pestaña del navegador). */
export const CLAVE_VOLVER = 'sumied.crm.volver'

/** Las direcciones del CRM: `/conta/crm` y lo que cuelga de ella. */
export function esDelCrm(pathname: string): boolean {
  return /^\/conta\/crm(\/|$)/.test(pathname)
}

/**
 * Adónde lleva «Volver a Sumied»: la última pantalla de Sumied apuntada, si es de Sumied (empieza por `/conta/` y no es
 * del CRM); si no hay ninguna, la de entrada que se le pase.
 */
export function aDondeVolver(apuntada: string | null, entrada: string): string {
  if (!apuntada || !apuntada.startsWith('/conta')) return entrada
  const camino = apuntada.split('?')[0]
  return esDelCrm(camino) ? entrada : apuntada
}

const almacen = (): Storage | null => { try { return window.sessionStorage } catch { return null } }

/** Apunta una pantalla de Sumied (las del CRM no se apuntan). */
export function apuntarPantallaDeSumied(pathname: string, search: string): void {
  if (esDelCrm(pathname) || !pathname.startsWith('/conta')) return
  try { almacen()?.setItem(CLAVE_VOLVER, `${pathname}${search}`) } catch { /* sin almacén: se vuelve a la entrada */ }
}

export function leerPantallaDeSumied(): string | null {
  try { return almacen()?.getItem(CLAVE_VOLVER) ?? null } catch { return null }
}
