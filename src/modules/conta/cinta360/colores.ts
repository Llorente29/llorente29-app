// src/modules/conta/cinta360/colores.ts
//
// Paso 2 de Sumied (Julio, 20/12) · El probador de colores: gamas preestablecidas para la franja y la cinta, para
// mirarlas y enseñarlas antes de decidir. Cada gama es UN color (`--c360-marca`); lo demás sale de él (cinta360.css).
// La elegida la guarda cada persona (menu/preferencias.ts) y se elige en Ajustes › Color del programa (menu/ColorPage).
// Cuando Julio decida, se pone su color el primero de la lista (y en cinta360.css) y se quita esa pantalla.

export interface Gama { id: string; nombre: string; marca: string }

export const GAMAS: readonly Gama[] = [
  { id: 'verde', nombre: 'Verde bosque (el de la maqueta)', marca: '#0B3D2E' },
  { id: 'petroleo', nombre: 'Azul petróleo', marca: '#0E3A5B' },
  { id: 'marino', nombre: 'Azul marino', marca: '#13294B' },
  { id: 'cobalto', nombre: 'Azul cobalto', marca: '#1D3F8A' },
  { id: 'pizarra', nombre: 'Pizarra', marca: '#1F2A44' },
  { id: 'grafito', nombre: 'Grafito', marca: '#2B2F36' },
  { id: 'turquesa', nombre: 'Turquesa oscuro', marca: '#0F4C55' },
  { id: 'oliva', nombre: 'Oliva', marca: '#3B4A1E' },
  { id: 'ciruela', nombre: 'Ciruela', marca: '#4A2545' },
  { id: 'berenjena', nombre: 'Berenjena', marca: '#3A1F5C' },
  { id: 'granate', nombre: 'Granate', marca: '#5A1E2B' },
  { id: 'teja', nombre: 'Teja', marca: '#7A3418' },
  { id: 'chocolate', nombre: 'Chocolate', marca: '#4A2E1F' },
  { id: 'indigo', nombre: 'Índigo', marca: '#2E2A6B' },
]

export const CLAVE_COLOR = 'sumied:cinta:color'

/** Un color libre, elegido con el selector («#1a2b3c»). */
export function gamaLibre(hex: string): Gama | null {
  return /^#[0-9a-f]{6}$/i.test(hex) ? { id: hex.toLowerCase(), nombre: `Libre ${hex.toUpperCase()}`, marca: hex } : null
}

/** La gama guardada (una de la lista o un color libre), o null si no hay o no se entiende (entonces manda cinta360.css). */
export function gamaGuardada(id: string | null): Gama | null {
  if (!id) return null
  return GAMAS.find((g) => g.id === id) ?? gamaLibre(id)
}
