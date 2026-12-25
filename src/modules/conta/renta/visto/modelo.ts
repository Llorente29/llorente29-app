// src/modules/conta/renta/visto/modelo.ts
//
// REN16 · El visto bueno del cliente: lo que se le enseña, lo que contesta y si sigue siendo lo que hay. Sin red ni pantalla
// (tests/unit/modules/conta/renta/visto.test.ts). El resultado va con signo: más de cero, a pagar; menos, a devolver.
import { leerCentimos, type Modalidad } from '@/modules/conta/renta/mesa/modelo'

/** Una fila de conta_renta_vistos: lo que el cliente ve ahora en su enlace. */
export interface Visto {
  id: string; declaracion_id: string; resultado_cents: number; precio_cents: number; modalidad: Modalidad; nota: string | null; puesto_at: string; puesto_por: string | null
  visto_at: string | null; aprobado_at: string | null; duda: string | null; duda_at: string | null
}
export type EstadoVisto = 'espera' | 'duda' | 'aprobada'
export const estadoVisto = (v: Pick<Visto, 'aprobado_at' | 'duda_at'>): EstadoVisto => (v.aprobado_at ? 'aprobada' : v.duda_at ? 'duda' : 'espera')

/** Lo que ha cambiado en la renta desde que se le enseñó: lo que aprueba tiene que ser lo que se presenta y se cobra. */
export function haCambiado(v: Visto, ahora: { modalidad: Modalidad; precio: number | null }): string | null {
  const que = [v.modalidad !== ahora.modalidad ? `ahora es ${ahora.modalidad}` : null, ahora.precio !== null && ahora.precio !== v.precio_cents ? 'el precio es otro' : null].filter(Boolean)
  return que.length ? `Desde que se la enseñaste, ${que.join(' y ')}. Enséñasela otra vez.` : null
}

export type Sale = 'devolver' | 'pagar' | 'cero'
export const saleDe = (cents: number): Sale => (cents < 0 ? 'devolver' : cents > 0 ? 'pagar' : 'cero')
/** El resultado escrito, con su signo. Null si no vale. */
export function leerResultado(sale: Sale | '', importe: string): number | null {
  if (sale === 'cero') return 0
  const c = sale ? leerCentimos(importe) : null
  return !c ? null : sale === 'devolver' ? -c : c
}
export const mensajeVisto = (url: string, ejercicio: number) =>
  `Hola. Ya tenemos lista tu renta de ${ejercicio}. Aquí puedes ver el resultado y el precio, y decirnos si la apruebas o si tienes alguna duda:\n\n${url}\n\nTe pedirá los cuatro últimos caracteres de tu DNI. No la presentamos hasta que nos des tu visto bueno.`
