// FD12b · La rejilla de Obligaciones (§4.9): un modelo por fila y un periodo por celda, con su estado y su plazo.
// Sin red ni pantalla. Los plazos NO se calculan aquí: los da la base (conta_crm_plazo, vía conta_crm_obligaciones_cliente).
// Aquí se decide qué estado se ve, qué botones del ciclo caben y qué frase confirma. «Hoy» es el día de calendario de
// Madrid (regla 4). Regla 7: lo vencido ordena arriba, pero ninguna celda ni fila se esconde.
import {
  etiquetaPeriodo, nombreModelo, type Cadencia, type EstadoObligacion, type FilaModeloCliente, type FilaVence,
} from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'

/** Lo que ve la persona en una celda. «por_confirmar» es un plazo sin fecha: la celda sigue siendo pendiente o en curso. */
export type EstadoCelda = 'pendiente' | 'en_curso' | 'presentada' | 'fuera_de_plazo' | 'no_aplica'

export const ETIQUETA_CELDA: Record<EstadoCelda, string> = {
  pendiente: 'Pendiente', en_curso: 'En curso', presentada: 'Presentada', fuera_de_plazo: 'Fuera de plazo', no_aplica: 'No aplica',
}

/** Los periodos de una periodicidad, en orden (los mismos que _conta_crm_periodos en la base). */
export const PERIODOS: Record<Cadencia, readonly string[]> = {
  quarterly: ['1T', '2T', '3T', '4T'],
  monthly: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'],
  annual: ['0A'],
  instalments_202: ['1P', '2P', '3P'],
}

/** Etiqueta corta de la cabecera de cada celda: «1T», «ene», «Anual», «1P». */
const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']
export function etiquetaCorta(cadencia: Cadencia, periodo: string): string {
  if (cadencia === 'monthly') return MES3[Number(periodo) - 1] ?? periodo
  if (cadencia === 'annual') return 'Anual'
  return periodo
}

/** Hoy, como día «AAAA-MM-DD» de Madrid (regla 4). Se pasa `ahora` para poder probarlo. */
export function hoyMadrid(ahora: Date = new Date()): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ahora)
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${g('year')}-${g('month')}-${g('day')}`
}

/** La ventana que se pide a la base para ver el ejercicio entero: desde el 1 de enero hasta pasado el plazo del último periodo. */
export function ventanaDelEjercicio(ejercicio: number): { desde: string; dias: number } {
  return { desde: `${ejercicio}-01-01`, dias: 730 }
}

export interface Celda {
  modeloId: string
  modelo: string
  cadencia: Cadencia
  ejercicio: number
  periodo: string
  /** null = el modelo no cuenta ese periodo (no estaba apuntado entonces). */
  fila: FilaVence | null
  estado: EstadoCelda
  vencida: boolean
  /** Días hasta el plazo (negativo: pasado). null sin fecha. */
  dias: number | null
}

function diasEntre(desde: string, hasta: string): number {
  const f = (s: string) => { const [a, m, d] = s.split('-').map(Number); return Date.UTC(a, m - 1, d) }
  return Math.round((f(hasta) - f(desde)) / 86_400_000)
}

/** El estado que se ve, a partir de lo apuntado y del plazo frente a hoy. */
export function estadoDe(f: Pick<FilaVence, 'estado' | 'presentacion'> | null, hoy: string): EstadoCelda {
  if (!f) return 'no_aplica'
  if (f.estado === 'no_procede') return 'no_aplica'
  if (f.estado === 'presentada') return 'presentada'
  if (f.presentacion && f.presentacion < hoy) return 'fuera_de_plazo'
  return f.estado === 'preparada' ? 'en_curso' : 'pendiente'
}

export interface FilaRejilla { modeloId: string; modelo: string; cadencia: Cadencia; celdas: Celda[]; vencidas: number }

/** Una fila por modelo vivo, con una celda por periodo del ejercicio. Los modelos con algo vencido, arriba. */
export function armarRejilla(modelos: readonly FilaModeloCliente[], filas: readonly FilaVence[], ejercicio: number, hoy: string): FilaRejilla[] {
  const vivos = modelos.filter((m) => !m.valid_to)
  const porClave = new Map<string, FilaVence>()
  for (const f of filas) if (f.ejercicio === ejercicio) porClave.set(`${f.modelo_id}|${f.periodo}`, f)
  const out: FilaRejilla[] = vivos.map((m) => {
    const celdas: Celda[] = PERIODOS[m.cadence].map((periodo) => {
      const fila = porClave.get(`${m.id}|${periodo}`) ?? null
      const estado = estadoDe(fila, hoy)
      return { modeloId: m.id, modelo: m.form_code, cadencia: m.cadence, ejercicio, periodo, fila, estado,
        vencida: estado === 'fuera_de_plazo', dias: fila?.presentacion ? diasEntre(hoy, fila.presentacion) : null }
    })
    return { modeloId: m.id, modelo: m.form_code, cadencia: m.cadence, celdas, vencidas: celdas.filter((c) => c.vencida).length }
  })
  return out.sort((a, b) => (b.vencidas > 0 ? 1 : 0) - (a.vencidas > 0 ? 1 : 0) || a.modelo.localeCompare(b.modelo))
}

/** Lo vencido de todo el ejercicio, la más vieja primero: va arriba de la rejilla (regla 7: ordena, no esconde). */
export function vencidas(rejilla: readonly FilaRejilla[]): Celda[] {
  return rejilla.flatMap((f) => f.celdas).filter((c) => c.vencida)
    .sort((a, b) => (a.fila?.presentacion ?? '') < (b.fila?.presentacion ?? '') ? -1 : (a.fila?.presentacion ?? '') > (b.fila?.presentacion ?? '') ? 1 : a.modelo.localeCompare(b.modelo))
}

export function contarCeldas(rejilla: readonly FilaRejilla[]): Record<EstadoCelda, number> {
  const n: Record<EstadoCelda, number> = { pendiente: 0, en_curso: 0, presentada: 0, fuera_de_plazo: 0, no_aplica: 0 }
  for (const c of rejilla.flatMap((f) => f.celdas)) if (c.fila) n[c.estado]++
  return n
}

/** Los pasos del ciclo que caben desde un estado. «Avanzar» es el primero; «no procede» pide motivo; deshacer vuelve a pendiente. */
export interface PasoCiclo { a: EstadoObligacion; texto: string; pideFecha: boolean; pideMotivo: boolean; principal: boolean }

export function pasosDesde(estado: EstadoObligacion): PasoCiclo[] {
  const preparar: PasoCiclo = { a: 'preparada', texto: 'Empezar a prepararla', pideFecha: false, pideMotivo: false, principal: true }
  const presentar = (principal: boolean): PasoCiclo => ({ a: 'presentada', texto: 'Apuntar como presentada', pideFecha: true, pideMotivo: false, principal })
  const noProcede: PasoCiclo = { a: 'no_procede', texto: 'Marcar «no procede»', pideFecha: false, pideMotivo: true, principal: false }
  const volver: PasoCiclo = { a: 'pendiente', texto: 'Volver a pendiente', pideFecha: false, pideMotivo: false, principal: false }
  if (estado === 'pendiente') return [preparar, presentar(false), noProcede]
  if (estado === 'preparada') return [presentar(true), { ...volver, texto: 'Volver a pendiente' }, noProcede]
  if (estado === 'presentada') return [{ ...volver, texto: 'Deshacer: volver a pendiente' }, noProcede]
  return [{ ...volver, texto: 'Reabrir: volver a pendiente' }]
}

const dia = (s: string) => { const [, m, d] = s.split('-').map(Number); return `${d} ${MES3[m - 1]}` }

/** La frase que confirma lo hecho (regla 8): con el modelo, el periodo, la fecha y quién queda. */
export function confirmacion(c: Pick<Celda, 'modelo' | 'cadencia' | 'periodo' | 'ejercicio'>, a: EstadoObligacion, presentadaEl: string | null): string {
  const que = `${nombreModelo(c.modelo)} · ${etiquetaPeriodo(c.cadencia, c.periodo, c.ejercicio)}`
  if (a === 'presentada') return `Presentada: ${que}${presentadaEl ? `, el ${dia(presentadaEl)}` : ''}`
  if (a === 'preparada') return `En curso: ${que}`
  if (a === 'no_procede') return `Marcada como «no procede»: ${que}`
  return `Vuelve a pendiente: ${que}`
}

/** Valida lo que pide el paso antes de llamar a la base: si falta algo, la frase que se dice en pantalla. */
export function faltaAlgo(paso: PasoCiclo, presentadaEl: string, motivo: string, hoy: string): string | null {
  if (paso.pideMotivo && !motivo.trim()) return 'Di por qué no procede: queda apuntado en la ficha.'
  if (paso.pideFecha) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(presentadaEl)) return 'Pon el día en que se presentó.'
    if (presentadaEl > hoy) return 'El día de presentación no puede ser futuro.'
  }
  return null
}

/** La línea de un plazo para una celda («1 feb · hace 3 días»). */
export function plazoCorto(c: Celda): string {
  if (!c.fila?.presentacion) return c.fila ? 'Plazo por confirmar' : 'No cuenta este periodo'
  return dia(c.fila.presentacion)
}
