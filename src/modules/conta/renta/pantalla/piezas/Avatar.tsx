// src/modules/conta/renta/pantalla/piezas/Avatar.tsx
//
// Renta · R2 · Avatar de iniciales con un tono estable; la pareja, solapada. Sin nombre: «?» en ámbar (regla 30).
import type { CSSProperties } from 'react'
import { iniciales, tonoDe } from '../avatar'

function Uno({ nombre }: { nombre: string | null | undefined }) {
  const ini = iniciales(nombre)
  if (!ini) return <span className="renta-ava renta-ava-anon" aria-hidden>?</span>
  return <span className="renta-ava" style={{ '--renta-h': tonoDe(nombre!) } as CSSProperties} aria-hidden>{ini}</span>
}

export function Avatar({ nombres }: { nombres: (string | null | undefined)[] }) {
  if (nombres.length < 2) return <Uno nombre={nombres[0]} />
  return <span className="renta-ava-par" aria-hidden><Uno nombre={nombres[0]} /><Uno nombre={nombres[1]} /></span>
}
