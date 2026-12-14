// src/modules/conta/crm/equipo/horarios.ts
//
// CRM19 · Horarios y ausencias (módulo 2 del mapa del CRM, PR 5): lo que no necesita base ni navegador
// (tests/unit/modules/conta/crm/horarios.test.ts). Salen de conta_crm_horarios (20261214T1235): el horario del
// despacho, el propio de quien lo tiene, las ausencias con su suplente y quién está fuera ahora. La base es la que
// decide quién está fuera (y con eso reparte las colas, avisa al suplente y le deja ver lo de quien cubre); aquí se
// enseña y se monta.

export interface Tramo { dia: number; desde: string; hasta: string }
export type TipoAusencia = 'vacaciones' | 'baja' | 'permiso' | 'formacion' | 'festivo' | 'otra'

export interface Ausencia {
  id: string; user_id: string | null; tipo: TipoAusencia; desde: string; hasta: string
  suplente: string | null; nota: string | null; creado_por: string | null
}

/** Quién está fuera ahora, como lo da la base. */
export interface Fuera {
  user_id: string; motivo: 'ausencia' | 'cerrado' | 'horario'; texto: string; tipo?: TipoAusencia
  hasta: string | null; suplente: string | null; cubre: string | null; ausencia_id: string | null
}

export interface Horarios {
  puede_cambiar: boolean; yo: string | null; zona: string; hoy: string
  despacho: Tramo[]; propios: Record<string, Tramo[]>; ausencias: Ausencia[]; fuera: Fuera[]
}

/** Lo que se manda a conta_crm_ausencia_guardar. */
export interface DatosAusencia {
  user_id: string | null; tipo: TipoAusencia; desde: string; hasta: string; suplente: string | null; nota: string | null
}

export const DIAS: readonly { dia: number; corto: string; largo: string }[] = [
  { dia: 1, corto: 'L', largo: 'Lunes' }, { dia: 2, corto: 'M', largo: 'Martes' }, { dia: 3, corto: 'X', largo: 'Miércoles' },
  { dia: 4, corto: 'J', largo: 'Jueves' }, { dia: 5, corto: 'V', largo: 'Viernes' }, { dia: 6, corto: 'S', largo: 'Sábado' },
  { dia: 7, corto: 'D', largo: 'Domingo' },
]

export const TIPOS: readonly { tipo: TipoAusencia; nombre: string; tono: 'cielo' | 'rojo' | 'violeta' | 'ambar' | 'gris' | 'turquesa' }[] = [
  { tipo: 'vacaciones', nombre: 'Vacaciones', tono: 'cielo' },
  { tipo: 'baja', nombre: 'Baja', tono: 'rojo' },
  { tipo: 'permiso', nombre: 'Permiso', tono: 'violeta' },
  { tipo: 'formacion', nombre: 'Formación', tono: 'turquesa' },
  { tipo: 'otra', nombre: 'Otra', tono: 'gris' },
  { tipo: 'festivo', nombre: 'Despacho cerrado', tono: 'ambar' },
]

export const nombreDeTipo = (t: TipoAusencia) => TIPOS.find((x) => x.tipo === t)?.nombre ?? t
export const tonoDeTipo = (t: TipoAusencia) => TIPOS.find((x) => x.tipo === t)?.tono ?? 'gris'

/** La jornada de serie para empezar (L-V, 9:00–14:00 y 15:00–18:00), que luego se cambia. */
export const JORNADA_DE_SERIE: readonly Tramo[] = [1, 2, 3, 4, 5].flatMap((dia) => [
  { dia, desde: '09:00', hasta: '14:00' }, { dia, desde: '15:00', hasta: '18:00' },
])

const aMinutos = (h: string): number | null => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(h.trim())
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/** «9:00» → «09:00» (lo que guarda la base); null si no se entiende. */
export function normalHora(h: string): string | null {
  const m = aMinutos(h)
  return m == null ? null : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** «09:00» → «9:00», para leer. */
export const hora = (h: string) => h.replace(/^0(\d)/, '$1')

/** Lo que impide guardar un horario, en palabras; null si se puede. */
export function problemaDeHorario(tramos: readonly Tramo[]): string | null {
  for (const t of tramos) {
    const d = aMinutos(t.desde); const h = aMinutos(t.hasta)
    const dia = DIAS.find((x) => x.dia === t.dia)?.largo ?? 'Un día'
    if (d == null || h == null) return `${dia}: escribe las horas como 9:00 o 18:30.`
    if (d >= h) return `${dia}: un tramo acaba antes de empezar (${t.desde} a ${t.hasta}).`
  }
  for (const a of tramos) for (const b of tramos) {
    if (a === b || a.dia !== b.dia) continue
    if (aMinutos(a.desde)! < aMinutos(b.hasta)! && aMinutos(b.desde)! < aMinutos(a.hasta)!) return `${DIAS.find((x) => x.dia === a.dia)?.largo}: dos tramos se pisan.`
  }
  return null
}

/** Horas a la semana de un horario. */
export function horasSemana(tramos: readonly Tramo[]): number {
  return Math.round(tramos.reduce((s, t) => s + ((aMinutos(t.hasta) ?? 0) - (aMinutos(t.desde) ?? 0)), 0) / 6) / 10
}

/** Una línea legible: «L–V 9:00–14:00 y 15:00–18:00 · 40 h». Agrupa los días seguidos con la misma jornada. */
export function resumenHorario(tramos: readonly Tramo[]): string {
  if (tramos.length === 0) return 'Sin horario'
  const porDia = new Map<number, string>()
  for (const d of DIAS) {
    const del = tramos.filter((t) => t.dia === d.dia).sort((a, b) => a.desde.localeCompare(b.desde))
    if (del.length) porDia.set(d.dia, del.map((t) => `${hora(t.desde)}–${hora(t.hasta)}`).join(' y '))
  }
  const grupos: { de: number; a: number; jornada: string }[] = []
  for (const [dia, jornada] of porDia) {
    const ult = grupos[grupos.length - 1]
    if (ult && ult.jornada === jornada && ult.a === dia - 1) ult.a = dia
    else grupos.push({ de: dia, a: dia, jornada })
  }
  const corto = (d: number) => DIAS[d - 1].corto
  return grupos.map((g) => `${g.de === g.a ? corto(g.de) : `${corto(g.de)}–${corto(g.a)}`} ${g.jornada}`).join(' · ') + ` · ${horasSemana(tramos)} h`
}

/** «2026-12-20» → «20/12» (o «20/12/2027» si no es el año de hoy). */
export function fecha(f: string, hoy: string): string {
  const [a, m, d] = f.split('-')
  return `${d}/${m}${a !== hoy.slice(0, 4) ? `/${a}` : ''}`
}

/** «del 15/12 al 20/12», «el 24/12». */
export function periodo(desde: string, hasta: string, hoy: string): string {
  return desde === hasta ? `el ${fecha(desde, hoy)}` : `del ${fecha(desde, hoy)} al ${fecha(hasta, hoy)}`
}

/** Días naturales de una ausencia (los dos incluidos). */
export function dias(desde: string, hasta: string): number {
  return Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1
}

/** Las ausencias en tres bloques: ahora, las que vienen y las ya pasadas (de los últimos 30 días). Ninguna se esconde. */
export function porCuando(aus: readonly Ausencia[], hoy: string) {
  const ahora = aus.filter((a) => a.desde <= hoy && a.hasta >= hoy)
  const vienen = aus.filter((a) => a.desde > hoy).sort((a, b) => a.desde.localeCompare(b.desde))
  const pasadas = aus.filter((a) => a.hasta < hoy).sort((a, b) => b.hasta.localeCompare(a.hasta))
  return { ahora, vienen, pasadas }
}

/** Lo que impide guardar una ausencia, en palabras; null si se puede. */
export function problemaDeAusencia(d: DatosAusencia, otras: readonly Ausencia[], id: string | null): string | null {
  if (!d.desde) return 'Di desde qué día.'
  const hasta = d.hasta || d.desde
  if (hasta < d.desde) return 'La ausencia acaba antes de empezar.'
  if (dias(d.desde, hasta) > 367) return 'Una ausencia de más de un año: pártela.'
  if (d.user_id && d.suplente === d.user_id) return 'Nadie se cubre a sí mismo: elige a otra persona.'
  if ((d.nota ?? '').length > 200) return 'La nota es demasiado larga (hasta 200 letras).'
  const pisa = otras.find((o) => o.id !== id && o.user_id === d.user_id && o.desde <= hasta && d.desde <= o.hasta)
  if (pisa) return `Ya hay una ausencia ${periodo(pisa.desde, pisa.hasta, d.desde)}: cámbiala en vez de poner otra.`
  return null
}

/** La frase corta de quién está fuera, para una tarjeta o para Hoy: «De vacaciones hasta el 20/12 · le cubre Luis». */
export function fraseFuera(f: Fuera, nombre: (userId: string) => string): string {
  return f.texto + (f.cubre ? ` · le cubre ${nombre(f.cubre)}` : '')
}

/** Los de fuera ahora, primero los ausentes (lo que dura días) y luego los que solo están fuera de horario. */
export function ordenFuera(fuera: readonly Fuera[]): Fuera[] {
  const peso = { ausencia: 0, cerrado: 1, horario: 2 } as const
  return [...fuera].sort((a, b) => peso[a.motivo] - peso[b.motivo] || (a.hasta ?? '').localeCompare(b.hasta ?? ''))
}
