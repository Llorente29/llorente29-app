// src/modules/conta/renta/pantalla/avatar.ts
//
// Renta · R2 · Las iniciales y el tono de un avatar. Sin nombre no hay iniciales (regla 30: ningún literal que
// parezca un nombre); la pieza pinta entonces «?» en ámbar.

/** «Ana Prueba Uno» → «AU» (primera y última palabra); una palabra → su inicial; vacío → null. */
export function iniciales(nombre: string | null | undefined): string | null {
  const partes = (nombre ?? '').trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return null
  const ini = (p: string) => p.charAt(0).toLocaleUpperCase('es')
  return partes.length === 1 ? ini(partes[0]) : ini(partes[0]) + ini(partes[partes.length - 1])
}

/** Un tono (0–359) estable para el mismo nombre: el avatar no cambia de color entre visitas. */
export function tonoDe(nombre: string): number {
  let h = 0
  for (const ch of nombre) h = (h * 31 + ch.codePointAt(0)!) % 360
  return h
}
