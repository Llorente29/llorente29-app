// src/modules/conta/gestoria/r23m/cuentas555.ts
//
// R23m · Qué 555 va con un nombre (el del cliente o el de la sociedad del trámite), para «Es un suplido recibido». Puro.
import type { Cuenta555 } from '@/modules/conta/services/cegidService'

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
/** Las 555 que llevan ese nombre (todas sus palabras de 3 letras o más). */
export function cuentasDelNombre(cuentas: readonly Cuenta555[], titular: string): Cuenta555[] {
  const palabras = norm(titular).split(' ').filter((w) => w.length >= 3 && !['sl', 'slu', 'sa', 'sociedad', 'limitada'].includes(w))
  if (!palabras.length) return []
  return cuentas.filter((c) => { const n = ` ${norm(c.name)} `; return palabras.every((w) => n.includes(` ${w} `)) })
}

/** La cuenta que va: la elegida; si no, la única que lleva ese nombre; si no, ninguna («abrir una nueva»). */
export function cuentaElegida(cuentas: readonly Cuenta555[] | null, titular: string, cuenta: string): string | null {
  if (cuenta) return cuenta
  const suyas = cuentasDelNombre(cuentas ?? [], titular)
  return suyas.length === 1 ? suyas[0].id : null
}

