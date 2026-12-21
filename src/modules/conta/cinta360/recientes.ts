// src/modules/conta/cinta360/recientes.ts
//
// Paso 2 de Sumied · «Recientes» de la barra de contexto: las últimas pantallas abiertas desde la cinta, de esta persona en
// esta cuenta, guardadas en el navegador (localStorage). Nada en la base. La lógica, pura, para la prueba.

import { useCallback, useState } from 'react'

export interface Reciente { ruta: string; nombre: string }

export const MAX_RECIENTES = 4

/** La lista con `r` delante, sin repetir su ruta, y como mucho `max`. */
export function apuntar(lista: readonly Reciente[], r: Reciente, max = MAX_RECIENTES): Reciente[] {
  return [r, ...lista.filter((x) => x.ruta !== r.ruta)].slice(0, max)
}

/** Lo guardado, o [] si no hay o no se entiende (nunca rompe la pantalla). */
export function leerGuardados(texto: string | null): Reciente[] {
  if (!texto) return []
  try {
    const v: unknown = JSON.parse(texto)
    if (!Array.isArray(v)) return []
    return v.filter((x): x is Reciente => typeof x?.ruta === 'string' && typeof x?.nombre === 'string').slice(0, MAX_RECIENTES)
  } catch { return [] }
}

const clave = (accountId: string | null, userId: string | null) => `sumied:cinta:recientes:${accountId ?? '-'}:${userId ?? '-'}`

export function useRecientes(accountId: string | null, userId: string | null): { recientes: Reciente[]; apuntarReciente: (r: Reciente) => void } {
  const k = clave(accountId, userId)
  const [estado, setEstado] = useState<{ k: string; lista: Reciente[] }>(() => ({ k, lista: leerDe(k) }))
  const lista = estado.k === k ? estado.lista : leerDe(k)
  const apuntarReciente = useCallback((r: Reciente) => {
    const nueva = apuntar(leerDe(k), r)
    try { localStorage.setItem(k, JSON.stringify(nueva)) } catch { /* sin almacén: solo en memoria */ }
    setEstado({ k, lista: nueva })
  }, [k])
  return { recientes: lista, apuntarReciente }
}

function leerDe(k: string): Reciente[] {
  try { return leerGuardados(localStorage.getItem(k)) } catch { return [] }
}
