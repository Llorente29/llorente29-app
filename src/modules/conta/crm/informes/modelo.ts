// src/modules/conta/crm/informes/modelo.ts
//
// CRM04 · Los informes del CRM en el cliente: lo que devuelve la base (20261211T1440) y las cuentas puras que hace
// la pantalla con ello (periodos, conversión entre pasos, textos). Sin React y sin red, para probarlo solo.
import { diaNatural } from '@/lib/fechas'

export interface PasoDelEmbudo {
  paso_id: string; nombre: string; orden: number; cierre: 'ganado' | 'perdido' | null; color: string | null
  llegaron: number; estan: number; perdidas_desde: number; atascadas: number
}
export interface InformeEmbudo {
  calculado_at: string | null; total: number; abiertas: number; ganadas: number; perdidas: number; pasos: PasoDelEmbudo[]
}
export interface FilaOrigen { origen: string; fichas: number; ganadas: number; perdidas: number; abiertas: number; cobrado: number }
export interface InformeOrigen { calculado_at: string | null; filas: FilaOrigen[] }
export interface FilaRespuesta {
  persona: string | null; esperas: number; respondidas: number; sin_responder: number
  mediana_min: number | null; p90_min: number | null; en_una_hora: number
}
export interface HoraRespuesta { hora: number; esperas: number; sin_responder: number; mediana_min: number | null }
export interface InformeRespuesta {
  calculado_at: string | null; total: number; sin_responder: number; mediana_min: number | null
  personas: FilaRespuesta[]; horas: HoraRespuesta[]; nombres: Record<string, string>
}
export interface FilaIngresos {
  mes: string; servicio: string | null; enviadas: number; enviado: number; cobradas: number; cobrado: number
  pendientes: number; pendiente: number
}
export interface InformeIngresos { calculado_at: string | null; filas: FilaIngresos[] }
export interface FilaCarga { persona: string | null; tareas: number; vencidas: number; hoy: number; fichas: number; atascadas: number }
export interface InformeCarga { calculado_at: string | null; filas: FilaCarga[]; nombres: Record<string, string> }

export interface FichaDelNumero {
  id: string; titulo: string; paso: string | null; responsable_id: string | null; importe: number | null
  telefono: string | null; correo: string | null; ultima_actividad_at: string
}
export interface TareaDelNumero { id: string; titulo: string; vence_at: string | null; responsable_id: string | null; ficha: string | null }
export type Detalle =
  | { tipo: 'fichas'; total: number; filas: FichaDelNumero[] }
  | { tipo: 'tareas'; filas: TareaDelNumero[] }

/** Lo que se pide al abrir un número (conta_crm_inf_fichas). */
export type Filtro = Record<string, string | number | null>

export type Periodo = '30d' | '90d' | 'anio' | 'todo'
export const PERIODOS: { id: Periodo; nombre: string }[] = [
  { id: '30d', nombre: 'Últimos 30 días' }, { id: '90d', nombre: 'Últimos 90 días' },
  { id: 'anio', nombre: 'Este año' }, { id: 'todo', nombre: 'Desde el principio' },
]

/** Las fechas (de Madrid, inclusive) de un periodo; null = sin límite. */
export function fechasDelPeriodo(p: Periodo, hoy: Date): { desde: string | null; hasta: string | null } {
  const h = diaNatural(hoy)
  if (p === 'todo') return { desde: null, hasta: null }
  if (p === 'anio') return { desde: `${h.slice(0, 4)}-01-01`, hasta: h }
  const dias = p === '30d' ? 29 : 89
  const [a, m, d] = h.split('-').map(Number)
  const desde = new Date(Date.UTC(a, m - 1, d - dias))
  return { desde: desde.toISOString().slice(0, 10), hasta: h }
}

/** Porcentaje entero de a sobre b, o null si b es 0 (no «0 %», que miente: no hay de qué). */
export function porcentaje(a: number, b: number): number | null {
  return b > 0 ? Math.round((a / b) * 100) : null
}

/** Los pasos abiertos en orden con la conversión desde el anterior y desde el primero; después, los de cierre. */
export function pasosConConversion(pasos: PasoDelEmbudo[]): (PasoDelEmbudo & { desdeAnterior: number | null; desdePrimero: number | null })[] {
  const abiertos = pasos.filter((p) => !p.cierre).sort((a, b) => a.orden - b.orden)
  const cierre = pasos.filter((p) => p.cierre).sort((a, b) => (a.cierre === b.cierre ? a.orden - b.orden : a.cierre === 'ganado' ? -1 : 1))
  const primero = abiertos[0]?.llegaron ?? 0
  return [
    ...abiertos.map((p, i) => ({
      ...p,
      desdeAnterior: i === 0 ? null : porcentaje(p.llegaron, abiertos[i - 1].llegaron),
      desdePrimero: porcentaje(p.llegaron, primero),
    })),
    ...cierre.map((p) => ({ ...p, desdeAnterior: null, desdePrimero: porcentaje(p.llegaron, primero) })),
  ]
}

/** El paso abierto donde más fichas se pierden (para la frase de arriba del embudo), o null si no se pierde ninguna. */
export function dondeMasSePierden(pasos: PasoDelEmbudo[]): PasoDelEmbudo | null {
  let peor: PasoDelEmbudo | null = null
  for (const p of pasos) if (!p.cierre && p.perdidas_desde > 0 && (!peor || p.perdidas_desde > peor.perdidas_desde)) peor = p
  return peor
}

export const euros = (n: number | null | undefined) =>
  (n ?? 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

/** Minutos como se dicen: «12 min», «1 h 5 min», «2 d 3 h». Null: «—». */
export function duracion(min: number | null | undefined): string {
  if (min == null) return '—'
  if (min < 60) return `${min} min`
  if (min < 60 * 24) { const h = Math.floor(min / 60); const m = min % 60; return m ? `${h} h ${m} min` : `${h} h` }
  const d = Math.floor(min / 1440); const h = Math.floor((min % 1440) / 60)
  return h ? `${d} d ${h} h` : `${d} d`
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «2026-11» → «noviembre 2026». */
export function nombreDelMes(ym: string): string {
  const [a, m] = ym.split('-').map(Number)
  return MESES[m - 1] ? `${MESES[m - 1]} ${a}` : ym
}

/** El nombre de una clave de origen o de servicio: el de la opción del campo si la hay; si no, la clave legible. */
export function nombreDeClave(clave: string | null, opciones: { clave: string; nombre: string }[] = []): string {
  if (!clave) return 'Sin indicar'
  if (clave === 'sin_origen') return 'Sin origen'
  const o = opciones.find((x) => x.clave === clave)
  if (o) return o.nombre
  const t = clave.replace(/_/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** «Calculado hace N min» (los informes se recalculan cada 2 minutos; la carga es en vivo). */
export function haceCuanto(iso: string | null, ahora: Date): string {
  if (!iso) return 'Aún sin calcular: el primer cálculo llega en unos minutos.'
  const min = Math.max(0, Math.round((ahora.getTime() - new Date(iso).getTime()) / 60000))
  return min < 1 ? 'Calculado hace menos de un minuto' : `Calculado hace ${duracion(min)}`
}

/** Los ingresos por mes (sumando los servicios), del más reciente al más antiguo. */
export function totalesPorMes(filas: FilaIngresos[]): FilaIngresos[] {
  const m = new Map<string, FilaIngresos>()
  for (const f of filas) {
    const t = m.get(f.mes) ?? { mes: f.mes, servicio: null, enviadas: 0, enviado: 0, cobradas: 0, cobrado: 0, pendientes: 0, pendiente: 0 }
    t.enviadas += f.enviadas; t.enviado += Number(f.enviado); t.cobradas += f.cobradas; t.cobrado += Number(f.cobrado)
    t.pendientes += f.pendientes; t.pendiente += Number(f.pendiente)
    m.set(f.mes, t)
  }
  return [...m.values()].sort((a, b) => b.mes.localeCompare(a.mes))
}
