// src/modules/conta/laboral/ficha/pestanas.ts
//
// ASP3a · Las cuatro pestañas de la ficha (las de la maqueta aprobada) y a cuál lleva cada dirección de antes.

export type Pestana = 'contrato' | 'persona' | 'nominas' | 'notas'
export const PESTANAS: { id: Pestana; texto: string }[] = [
  { id: 'contrato', texto: 'Contrato' },
  { id: 'persona', texto: 'Persona' },
  { id: 'nominas', texto: 'Nóminas y ausencias' },
  { id: 'notas', texto: 'Notas' },
]
/** Las direcciones de antes (siete pestañas) siguen abriendo lo que tenían, en la pestaña donde ahora vive. */
const DE_ANTES: Record<string, Pestana> = { resumen: 'contrato', quien: 'persona', irpf: 'persona', historia: 'persona', tiempo: 'nominas' }
export const pestanaDe = (v: string | null): Pestana => PESTANAS.find((p) => p.id === v)?.id ?? (v ? DE_ANTES[v] : undefined) ?? 'contrato'

