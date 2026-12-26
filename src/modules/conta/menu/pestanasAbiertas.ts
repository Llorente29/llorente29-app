// src/modules/conta/menu/pestanasAbiertas.ts
//
// Sumied (26/12) · Las pantallas abiertas del menú nuevo, por cuenta y en esta ventana del navegador (sessionStorage): son
// accesos para volver, no pantallas vivas. Fuera del marco porque el CRM y las demás pantallas montan cada una el suyo.

import { useCallback, useSyncExternalStore } from 'react'
import { leerAbiertas, type Abierta } from './modeloMenu'

const clave = (cuenta: string | null) => `sumied:menu:abiertas:${cuenta ?? '-'}`
const listas = new Map<string, readonly Abierta[]>()
const oyentes = new Set<() => void>()

function leer(k: string): readonly Abierta[] {
  const ya = listas.get(k)
  if (ya) return ya
  let texto: string | null = null
  try { texto = sessionStorage.getItem(k) } catch { /* sin almacén: solo en memoria */ }
  const lista = leerAbiertas(texto)
  listas.set(k, lista)
  return lista
}

export function useAbiertas(cuenta: string | null) {
  const k = clave(cuenta)
  const abiertas = useSyncExternalStore((f) => { oyentes.add(f); return () => { oyentes.delete(f) } }, () => leer(k), () => leer(k))
  const poner = useCallback((como: (l: readonly Abierta[]) => readonly Abierta[]) => {
    const nueva = como(leer(k))
    listas.set(k, nueva)
    try { sessionStorage.setItem(k, JSON.stringify(nueva)) } catch { /* sin almacén: solo en memoria */ }
    oyentes.forEach((f) => f())
  }, [k])
  return { abiertas, poner }
}
