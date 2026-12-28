// src/modules/conta/laboral/nominas/anioVista.ts
//
// ASP6c · Lo que las pantallas del año sacan de la dirección y cómo se escribe una celda de su tabla.

import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { eurosExactos, hoyEnMadrid } from '@/modules/conta/lib/formato'
import { leerAnio, type Renglon } from './anio'
import type { Mes } from './nominas'

export interface FilaAncha { clave: string; texto: ReactNode; celdas: ReactNode[]; clase?: 'grupo' | 'linea' | 'suma' }

/** El año de la dirección, y cómo se cambia lo que va en ella. */
export function useDireccion() {
  const [q, setQ] = useSearchParams()
  const d = new Date(`${hoyEnMadrid()}T12:00:00`)
  const hoy: Mes = { anio: d.getFullYear(), mes: d.getMonth() + 1 }
  const pon = (cambios: Record<string, string>) => {
    const n = new URLSearchParams(q)
    for (const [k, v] of Object.entries(cambios)) { if (v) n.set(k, v); else n.delete(k) }
    setQ(n, { replace: true })
  }
  return { q, pon, hoy, anio: leerAnio(q.get('anio'), hoy) }
}

/** Un importe en una celda estrecha: sin el símbolo, que ya lo dice la cuenta de arriba. */
export const cifra = (n: number | null): string => (n === null ? '' : eurosExactos(n).replace(/\s*€/, ''))
export const deRenglones = (rs: readonly Renglon[]): FilaAncha[] =>
  rs.map((r) => ({ clave: r.clave, texto: r.texto, clase: r.clase, celdas: [...r.valores, r.total].map((v) => (r.cuenta ? (v === null ? '' : String(v)) : cifra(v))) }))
