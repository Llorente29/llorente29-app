// src/modules/conta/nucleo/piezas/periodo.ts
//
// El «Periodo» de las pantallas de asientos a mano (Julio, 1/01/2027: «no puedes cambiar el año»). Al elegir otro
// ejercicio, la fecha se va a él: hoy si cae dentro; si el ejercicio ya pasó, su último día; si aún no ha empezado, el primero.

export interface Periodo { id: string; code: string; inicio: string; fin: string; abierto: boolean }

export const fechaDelPeriodo = (e: Pick<Periodo, 'inicio' | 'fin'>, hoy: string): string =>
  hoy >= e.inicio && hoy <= e.fin ? hoy : hoy > e.fin ? e.fin : e.inicio

export const periodoDe = <T extends Pick<Periodo, 'inicio' | 'fin'>>(periodos: readonly T[], fecha: string): T | null =>
  periodos.find((e) => fecha >= e.inicio && fecha <= e.fin) ?? null
