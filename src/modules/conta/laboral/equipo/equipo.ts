// src/modules/conta/laboral/equipo/equipo.ts
//
// Lo puro de «Equipo» en Sumied: el orden, lo que viene, la jornada en palabras y las filas del Excel.

import { situacionHoy, type SituacionHoy } from '@/modules/personal/laboral/personas'

export interface PersonaDelEquipo {
  id: string; name: string; active: boolean; startDate: string; endDate: string; position: string
  contractType: string; weeklyHours: number; dni: string; locationId: string
}

export interface Aviso { employeeId: string; label: string; shortLabel: string; daysLeft: number; urgency: 'red' | 'orange' | 'yellow' }

const ORDEN: Record<SituacionHoy, number> = { empieza: 0, activo: 1, baja: 2 }

/** Quien empieza, arriba; después quien está y al final quien ya se fue; cada grupo, por nombre. Nadie se esconde. */
export function ordenarEquipo<T extends PersonaDelEquipo>(personas: readonly T[], hoy: string): T[] {
  return [...personas].sort((a, b) => ORDEN[situacionHoy(a, hoy)] - ORDEN[situacionHoy(b, hoy)] || a.name.localeCompare(b.name, 'es'))
}

export const diaMesAno = (iso: string): string => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')

export const mesLargo = (iso: string): string =>
  (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }) : '')

export const diaCorto = (iso: string): string =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '')

const DIA = 86_400_000
export const sumarDias = (iso: string, dias: number): string => new Date(Date.parse(`${iso}T12:00:00Z`) + dias * DIA).toISOString().slice(0, 10)
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / DIA)

export const enCuanto = (dias: number): string => (dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${dias} días`)

export interface Proximo { id: string; employeeId: string; fecha: string; dias: number; texto: string }

/** Lo que viene en este equipo: los avisos de contrato y de prueba (los de siempre) y quien empieza. Por fecha. */
export function loProximo(personas: readonly PersonaDelEquipo[], avisos: readonly Aviso[], hoy: string): Proximo[] {
  const nombre = new Map(personas.map((p) => [p.id, p.name || 'Sin nombre']))
  const out: Proximo[] = avisos.map((a, i) => ({
    id: `aviso-${i}`, employeeId: a.employeeId, fecha: sumarDias(hoy, a.daysLeft), dias: a.daysLeft,
    texto: `${a.label} de ${nombre.get(a.employeeId) ?? 'alguien'}`,
  }))
  for (const p of personas) {
    if (situacionHoy(p, hoy) !== 'empieza') continue
    const fecha = p.startDate.slice(0, 10)
    out.push({ id: `empieza-${p.id}`, employeeId: p.id, fecha, dias: diasEntre(hoy, fecha), texto: `Empieza ${p.name || 'sin nombre'}` })
  }
  return out.sort((a, b) => a.dias - b.dias || a.texto.localeCompare(b.texto, 'es'))
}

export const textoJornada = (horas: number): string => (horas > 0 ? `${horas.toLocaleString('es-ES')} h a la semana` : 'Horas sin poner')

export type FiltroAutonomos = '' | 'sin' | 'solo'

export function filtrarEquipo<T extends PersonaDelEquipo>(personas: readonly T[], f: {
  buscar: string; centro: string; contrato: string; situacion: SituacionHoy | null; autonomos: FiltroAutonomos; esAutonomo: ReadonlySet<string>; hoy: string
}): T[] {
  const q = f.buscar.trim().toLocaleLowerCase('es-ES')
  return personas.filter((p) => {
    if (f.centro !== 'todas' && p.locationId !== f.centro) return false
    if (f.situacion && situacionHoy(p, f.hoy) !== f.situacion) return false
    if (f.contrato === 'sin_contrato' && p.contractType) return false
    if (f.contrato !== 'todos' && f.contrato !== 'sin_contrato' && p.contractType !== f.contrato) return false
    if (f.autonomos === 'sin' && f.esAutonomo.has(p.id)) return false
    if (f.autonomos === 'solo' && !f.esAutonomo.has(p.id)) return false
    return !q || [p.name, p.dni, p.position].some((t) => (t ?? '').toLocaleLowerCase('es-ES').includes(q))
  })
}

export function filasDeExcel(personas: readonly PersonaDelEquipo[], centro: (id: string) => string, hoy: string): Record<string, string | number>[] {
  const comoEsta: Record<SituacionHoy, string> = { activo: 'Activo', empieza: 'Empieza más adelante', baja: 'De baja' }
  return personas.map((p) => ({
    Nombre: p.name, NIF: p.dni, Puesto: p.position, Centro: centro(p.locationId), Contrato: p.contractType,
    'Horas a la semana': p.weeklyHours > 0 ? p.weeklyHours : '', Alta: diaMesAno(p.startDate), 'Fin de contrato': diaMesAno(p.endDate),
    'Cómo está': comoEsta[situacionHoy(p, hoy)],
  }))
}
