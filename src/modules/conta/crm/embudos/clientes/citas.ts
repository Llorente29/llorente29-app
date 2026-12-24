// src/modules/conta/crm/embudos/clientes/citas.ts
//
// EMB11 · Las citas con clientes y las agendas que se reservan desde un enlace. Núcleo puro: tests/unit/modules/conta/crm/embudos/citas.test.ts.
// Las horas se ven y se escriben en la hora de Madrid, estés donde estés.
import { diaMadrid } from '@/modules/conta/crm/tareas/modelo'

export type Sitio = 'llamada' | 'oficina' | 'video'
export const SITIOS: readonly { clave: Sitio; nombre: string; donde: string | null }[] = [{ clave: 'llamada', nombre: 'Llamada', donde: null }, { clave: 'oficina', nombre: 'En la oficina', donde: 'Dirección de la oficina' }, { clave: 'video', nombre: 'Videollamada', donde: 'Enlace de la videollamada' }]
export interface Cita {
  id: string; registro_id: string | null; user_id: string; desde: string; hasta: string; titulo: string; sitio: Sitio; donde: string | null; telefono: string | null; correo: string | null; nota: string | null
  origen: 'cliente' | 'despacho'; agenda: string | null; anulada_at: string | null; anulada_por: 'cliente' | 'despacho' | null
}
export interface Tramo { dia: number; desde: string; hasta: string }
export interface Agenda {
  id: string; nombre: string; titulo: string; texto: string | null; empresa_id: string; embudo_id: string; paso_id: string; minutos: number; margen: number; antelacion_horas: number; dias_vista: number
  sitio: Sitio; donde: string | null; personas: string[]; horario: Tramo[]; confirmar: boolean; recordar: boolean; token: string; activa: boolean; citas: number
}
export type BorradorAgenda = Omit<Agenda, 'id' | 'texto' | 'donde' | 'embudo_id' | 'token' | 'citas'> & { id: string | null; texto: string; donde: string }
export interface MiCalendario { token: string; de: 'Google' | 'Outlook' | 'iCloud' | null; leido_at: string | null; error: string | null; ocupado: number }

export const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIA = 86_400_000

export const agendaNueva = (empresa: string, paso: string, yo: string | null): BorradorAgenda => ({
  id: null, nombre: '', titulo: '', texto: '', empresa_id: empresa, paso_id: paso, minutos: 30, margen: 0, antelacion_horas: 12, dias_vista: 30, sitio: 'llamada', donde: '', personas: yo ? [yo] : [],
  horario: [1, 2, 3, 4, 5].map((dia) => ({ dia, desde: '09:30', hasta: '14:00' })), confirmar: true, recordar: true, activa: true,
})
export const agendaDe = ({ id, nombre, titulo, texto, empresa_id, paso_id, minutos, margen, antelacion_horas, dias_vista, sitio, donde, personas, horario, confirmar, recordar, activa }: Agenda): BorradorAgenda =>
  ({ id, nombre, titulo, texto: texto ?? '', empresa_id, paso_id, minutos, margen, antelacion_horas, dias_vista, sitio, donde: donde ?? '', personas, horario, confirmar, recordar, activa })

const enMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
/** Cuántas citas caben en una semana, con una persona. */
export const cabenEnLaSemana = (b: Pick<BorradorAgenda, 'horario' | 'minutos' | 'margen'>): number =>
  b.horario.reduce((s, t) => s + Math.max(0, Math.floor((enMinutos(t.hasta) - enMinutos(t.desde) - b.minutos) / (b.minutos + b.margen)) + 1), 0)

export function faltaEnAgenda(b: BorradorAgenda): string | null {
  if (!b.nombre.trim()) return 'Ponle un nombre a la agenda, para reconocerla tú.'
  if (!b.titulo.trim()) return 'Escribe el título que verá el cliente.'
  if (!b.empresa_id) return 'Elige qué empresa recibe.'
  if (!b.paso_id) return 'Elige a qué paso va la ficha.'
  if (!b.personas.length) return 'Elige con quién es la cita.'
  if (b.sitio !== 'llamada' && !b.donde.trim()) return b.sitio === 'video' ? 'Escribe el enlace de la videollamada.' : 'Escribe la dirección de la oficina.'
  if (!b.horario.length) return 'Pon al menos un día con sus horas.'
  for (const t of b.horario) {
    const nombre = DIAS[t.dia - 1]
    if (!t.desde || !t.hasta) return `Al ${nombre} le falta una hora.`
    if (enMinutos(t.hasta) - enMinutos(t.desde) < b.minutos) return `El ${nombre}, de ${t.desde} a ${t.hasta}, no cabe una cita de ${b.minutos} minutos.`
    if (b.horario.some((o) => o !== t && o.dia === t.dia && o.desde < t.hasta && o.hasta > t.desde)) return `El ${nombre} tiene dos tramos que se pisan.`
  }
  return null
}
export const paraGuardarAgenda = (b: BorradorAgenda, embudoDe: (paso: string) => string | null, base: string): Record<string, unknown> => ({
  ...b, id: b.id ?? undefined, nombre: b.nombre.trim(), titulo: b.titulo.trim(), texto: b.texto.trim() || null, donde: b.sitio === 'llamada' ? null : b.donde.trim(), embudo_id: embudoDe(b.paso_id), base,
  horario: [...b.horario].sort((x, y) => x.dia - y.dia || x.desde.localeCompare(y.desde)),
})
export const urlAgenda = (origen: string, token: string): string => `${origen}/cita.html?t=${token}`

// ── La semana ──
const masDias = (dia: string, n: number): string => new Date(Date.parse(`${dia}T00:00:00Z`) + n * DIA).toISOString().slice(0, 10)
export const diaDeSemana = (dia: string): number => (new Date(`${dia}T00:00:00Z`).getUTCDay() + 6) % 7 + 1
export const lunesDe = (dia: string): string => masDias(dia, 1 - diaDeSemana(dia))
export const semanaMas = (lunes: string, n: number): string => masDias(lunes, 7 * n)

const reloj = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const horaMadrid = (iso: string): string => reloj.format(new Date(iso))
/** «2027-01-13» y «10:00», de Madrid, al momento. */
export function momento(dia: string, hora: string): string {
  const pared = Date.parse(`${dia}T${hora}:00Z`)
  const mal = (t: number) => { const d = new Date(t); return Date.parse(`${diaMadrid(d)}T${horaMadrid(d.toISOString())}:00Z`) - t }
  return new Date(pared - mal(pared - mal(pared))).toISOString()
}
export const diaLargo = (dia: string): string => `${DIAS[diaDeSemana(dia) - 1]} ${Number(dia.slice(8))} de ${MESES[Number(dia.slice(5, 7)) - 1]}`
export function nombreSemana(lunes: string): string {
  const fin = masDias(lunes, 6), [m1, m2] = [lunes, fin].map((d) => MESES[Number(d.slice(5, 7)) - 1]), anio = fin.slice(0, 4)
  return m1 === m2 ? `Del ${Number(lunes.slice(8))} al ${Number(fin.slice(8))} de ${m2} de ${anio}` : `Del ${Number(lunes.slice(8))} de ${m1} al ${Number(fin.slice(8))} de ${m2} de ${anio}`
}

export interface Puesta { cita: Cita; arriba: number; alto: number; columna: number; columnas: number }
export interface DiaSemana { dia: string; citas: Puesta[] }
/** Las citas de la semana en su sitio: las que coinciden se ponen al lado, y el fin de semana sale solo si hay algo. */
export function semana(lunes: string, citas: readonly Cita[]): { dias: DiaSemana[]; primera: number; ultima: number } {
  const vivas = citas.filter((c) => !c.anulada_at)
  const minutosDe = (iso: string) => enMinutos(horaMadrid(iso))
  const dias = [0, 1, 2, 3, 4, 5, 6].map((n) => {
    const dia = masDias(lunes, n)
    const suyas = vivas.filter((c) => diaMadrid(new Date(c.desde)) === dia).map((cita) => {
      const arriba = minutosDe(cita.desde), largo = Math.round((Date.parse(cita.hasta) - Date.parse(cita.desde)) / 60_000)
      return { cita, arriba, alto: Math.min(largo, 24 * 60 - arriba), columna: 0, columnas: 1 }
    }).sort((a, b) => a.arriba - b.arriba || b.alto - a.alto)
    // Grupos que se pisan entre sí: cada cita, en la primera columna libre.
    let grupo: Puesta[] = [], hasta = -1
    const cerrar = () => { const n2 = Math.max(0, ...grupo.map((g) => g.columna)) + 1; for (const g of grupo) g.columnas = n2; grupo = [] }
    for (const p of suyas) {
      if (p.arriba >= hasta) cerrar()
      const ocupadas = new Set(grupo.filter((g) => g.arriba + g.alto > p.arriba).map((g) => g.columna))
      while (ocupadas.has(p.columna)) p.columna++
      grupo.push(p); hasta = Math.max(hasta, p.arriba + p.alto)
    }
    cerrar()
    return { dia, citas: suyas }
  }).filter((d, i) => i < 5 || d.citas.length > 0)
  const todas = dias.flatMap((d) => d.citas)
  return { dias, primera: Math.min(9, ...todas.map((p) => Math.floor(p.arriba / 60))), ultima: Math.max(19, ...todas.map((p) => Math.ceil((p.arriba + p.alto) / 60))) }
}
