// src/modules/conta/crm/piel/menuFijo.ts
//
// Ficha v4 · C v4.2, PR 1 (esqueleto): el menú lateral del CRM va plegado en un carril de 56 px con iconos; al pasar el
// ratón (o al entrar con el teclado) se despliega POR ENCIMA del contenido, con sombra, sin empujarlo. «Dejar el menú
// abierto» lo deja fijo a 216 px. La elección es de cada persona y se recuerda en este navegador, con su id en la clave
// (dos personas en el mismo ordenador no se pisan), como «Tu forma de verlo» (forma.ts).
//
// La parte pura (qué vale lo guardado y la clave) se prueba sin navegador (tests/unit/modules/conta/crm/menuFijo.test.ts).
import { useCallback, useSyncExternalStore } from 'react'

export const CLAVE_MENU = 'sumied.crm.menuFijo'

/** La clave de cada persona; sin persona (aún cargando), la general. */
export const claveMenu = (persona: string | null | undefined): string => (persona ? `${CLAVE_MENU}.${persona}` : CLAVE_MENU)

/** Lo guardado: solo «1» deja el menú abierto; cualquier otra cosa (vacío, roto, de otra versión), plegado. */
export const menuFijoGuardado = (texto: string | null): boolean => texto === '1'

const almacen = (): Storage | null => { try { return window.localStorage } catch { return null } }
const leer = (clave: string): boolean => { try { return menuFijoGuardado(almacen()?.getItem(clave) ?? null) } catch { return false } }

const oyentes = new Set<() => void>()
const suscribir = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
// Lo que vale mientras no se recarga, por clave (si el almacén falla, la elección dura hasta recargar).
const enMemoria = new Map<string, boolean>()

/** Si esta persona tiene el menú fijo, y cómo cambiarlo. */
export function useMenuFijo(persona: string | null | undefined): [boolean, (fijo: boolean) => void] {
  const clave = claveMenu(persona)
  const fijo = useSyncExternalStore(suscribir, () => enMemoria.get(clave) ?? leer(clave), () => false)
  const cambiar = useCallback((v: boolean) => {
    enMemoria.set(clave, v)
    try { almacen()?.setItem(clave, v ? '1' : '0') } catch { /* sin almacén: vale hasta recargar */ }
    oyentes.forEach((f) => f())
  }, [clave])
  return [fijo, cambiar]
}
