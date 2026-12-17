// src/modules/conta/renta/pantalla/estados.ts
//
// Renta · R2 · Los seis estados de `conta_renta_declaracion.estado` (check de
// supabase/migrations/20261210T2150_r02_renta_tablas.sql), con la etiqueta, el orden y el tono de la pantalla
// (diseno_primera_pantalla.md §2.3, diseno_premium.md §5.1). «Desfasado» no es un estado: es derivado y no está aquí.

export const ESTADOS = ['borrador', 'datos_completos', 'calculada', 'revisada', 'presentada', 'rectificada'] as const
export type EstadoDeclaracion = (typeof ESTADOS)[number]

export interface InfoEstado {
  etiqueta: string
  /** Orden de «lo que pide trabajo»: 1 primero. */
  orden: number
  /** Tono del punto (token de la piel). */
  tono: 'ambar' | 'cielo' | 'violeta' | 'azul' | 'verde' | 'gris'
  /** Estado acabado: la insignia lleva círculo con ✓ en vez de punto. */
  acabado: boolean
}

export const INFO_ESTADO: Readonly<Record<EstadoDeclaracion, InfoEstado>> = {
  borrador: { etiqueta: 'Faltan datos', orden: 1, tono: 'ambar', acabado: false },
  datos_completos: { etiqueta: 'Por calcular', orden: 2, tono: 'cielo', acabado: false },
  calculada: { etiqueta: 'Por revisar', orden: 3, tono: 'violeta', acabado: false },
  revisada: { etiqueta: 'Revisada', orden: 4, tono: 'azul', acabado: true },
  presentada: { etiqueta: 'Presentada', orden: 5, tono: 'verde', acabado: true },
  rectificada: { etiqueta: 'Rectificada', orden: 6, tono: 'gris', acabado: false },
}

export function esEstado(v: string): v is EstadoDeclaracion {
  return (ESTADOS as readonly string[]).includes(v)
}
