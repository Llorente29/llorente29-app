// src/modules/conta/nucleo/mayorNuevo/fechas.ts
//
// MAY1 · Los botones de fechas y lo que va en la dirección. Puro.

import { periodosDe, type Periodo } from '../listado/arbol'

export interface Ejercicio { inicio: string; fin: string }

/** Con el ejercicio de hoy: «Este año» (hasta hoy), «Este trimestre» y «Este mes». En otro: entero y sus trimestres. */
export function botonesDeFechas(e: Ejercicio, hoy: string): Periodo[] {
  const ps = periodosDe(e.inicio, e.fin, hoy)
  if (hoy < e.inicio || hoy > e.fin) {
    return ps.map((p) => (p.id === 'ejercicio' ? { ...p, nombre: 'Todo el año' } : { ...p, nombre: p.id }))
  }
  const trimestre = ps.find((p) => /T$/.test(p.id) && p.desde <= hoy && hoy <= p.hasta)
  const mes = hoy.slice(0, 7)
  const ultimo = new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)), 0)).getUTCDate()
  const desdeMes = `${mes}-01` < e.inicio ? e.inicio : `${mes}-01`
  const hastaMes = `${mes}-${ultimo}` > e.fin ? e.fin : `${mes}-${ultimo}`
  return [
    { id: 'hoy', nombre: 'Este año', desde: e.inicio, hasta: hoy },
    ...(trimestre ? [{ ...trimestre, id: 'trimestre', nombre: 'Este trimestre' }] : []),
    { id: 'mes', nombre: 'Este mes', desde: desdeMes, hasta: hastaMes },
  ]
}

/** Las fechas de la dirección, si caen en el ejercicio y van en orden; si no, las de entrar. */
export function fechasDe(e: Ejercicio, hoy: string, desde: string | null, hasta: string | null): { desde: string; hasta: string } {
  const vale = (f: string | null): f is string => !!f && /^\d{4}-\d{2}-\d{2}$/.test(f) && f >= e.inicio && f <= e.fin
  if (vale(desde) && vale(hasta) && desde <= hasta) return { desde, hasta }
  return { desde: e.inicio, hasta: hoy >= e.inicio && hoy <= e.fin ? hoy : e.fin }
}

/** Lo que dice `?cuenta=`: una cuenta o un principio («43»), o un rango («4300-4309»). */
/** Lo que va en la dirección con un «desde» y un «hasta»: una sola cuenta, o el rango. Un «hasta» anterior manda él solo. Puro. */
export function cuentaDeRango(desde: string, hasta: string): string {
  if (!desde || !hasta) return desde || hasta
  if (desde === hasta || desde.slice(0, hasta.length) > hasta) return hasta
  return `${desde}-${hasta}`
}

export function rangoDeCuenta(cuenta: string): { desde: string; hasta: string; prefijo: string | undefined } {
  const [a, b] = cuenta.split('-')
  return b ? { desde: a, hasta: b, prefijo: undefined } : { desde: a, hasta: a, prefijo: a }
}
