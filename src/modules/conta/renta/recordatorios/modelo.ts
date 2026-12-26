// src/modules/conta/renta/recordatorios/modelo.ts
//
// REN17 · Los recordatorios de Renta: cómo están, a quién le tocaría y lo que ha salido. Sin red ni pantalla (tests/unit/modules/conta/renta/recordatorios.test.ts).
// A quién le toca lo decide la base (_conta_renta_recordar_lista): aquí solo se cuenta.
export type Que = 'documentacion' | 'visto'
export const NOMBRE_QUE: Readonly<Record<Que, string>> = { documentacion: 'Su documentación', visto: 'Su visto bueno' }
export interface Espera { declaracion_id: string; nombre: string; ejercicio: number; que: Que; numero: number; toca_at: string; para: string | null }
export interface Hecho { id: string; declaracion_id: string; nombre: string; ejercicio: number; que: Que; numero: number; para: string; at: string; estado: string; fallo: string | null }
/** Lo que da conta_renta_recordatorios. */
export interface Recordatorios {
  encendido: boolean; a_los_dias: number; cada_dias: number; veces: number; cambiado_at: string | null; cambiado_por: string | null; puedo_encender: boolean; hay_correo: boolean
  esperan: Espera[]; no_recordar: { declaracion_id: string; nombre: string; ejercicio: number }[]; hechos: Hecho[]; textos: Record<Que, { asunto: string; texto: string }>
}
export interface Ajuste { a_los_dias: number; cada_dias: number; veces: number }

const entero = (t: string) => (/^\d{1,2}$/.test(t.trim()) ? Number(t) : NaN)
/** Lo escrito, o lo primero que está mal. La base lo vuelve a mirar. */
export function leerAjuste(b: Readonly<Record<keyof Ajuste, string>>): { ajuste: Ajuste } | { error: string } {
  const a = { a_los_dias: entero(b.a_los_dias), cada_dias: entero(b.cada_dias), veces: entero(b.veces) }
  if (!(a.a_los_dias >= 2 && a.a_los_dias <= 60) || !(a.cada_dias >= 2 && a.cada_dias <= 60)) return { error: 'Los días van de 2 a 60.' }
  if (!(a.veces >= 1 && a.veces <= 5)) return { error: 'Las veces van de 1 a 5.' }
  return { ajuste: a }
}
export const cuantosClientes = (n: number) => (n === 1 ? '1 cliente' : `${n.toLocaleString('es-ES')} clientes`)
export const comoHaIdo = (h: Pick<Hecho, 'estado' | 'fallo'>) => (h.estado === 'fallido' ? `No ha salido${h.fallo ? `: ${h.fallo}` : ''}` : h.estado === 'pendiente' || h.estado === 'enviando' ? 'Saliendo' : 'Enviado')
