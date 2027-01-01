// CRML1 · Las columnas de la lista de tareas y su Excel.
import type { CeldaExcel, ListaExcel } from '@/modules/conta/crm/listas/excel'
import type { Columna, ColumnaElegida } from '@/modules/conta/crm/listas/columnas'
import { nombreEstado, nombrePrioridad, quienTarea, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

export type ColTarea = 'vence' | 'estado' | 'persona' | 'hecho' | 'tiempo' | 'mensajes' | 'etiquetas' | 'cliente' | 'paso' | 'prioridad' | 'empieza' | 'creador' | 'creada'
export const CLAVE_COLUMNAS_TAREAS = 'sumied.tareas.columnas'
export const COLUMNAS_TAREAS: readonly Columna<ColTarea>[] = [
  { clave: 'cliente', nombre: 'Cliente' }, { clave: 'paso', nombre: 'Siguiente paso' },
  { clave: 'vence', nombre: 'Vence' }, { clave: 'estado', nombre: 'Estado' }, { clave: 'persona', nombre: 'La lleva' }, { clave: 'hecho', nombre: 'Hecho' },
  { clave: 'tiempo', nombre: 'Tiempo' }, { clave: 'mensajes', nombre: 'Mensajes' }, { clave: 'etiquetas', nombre: 'Etiquetas' },
  { clave: 'prioridad', nombre: 'Prioridad', apagada: true }, { clave: 'empieza', nombre: 'Empieza', apagada: true },
  { clave: 'creador', nombre: 'La creó', apagada: true }, { clave: 'creada', nombre: 'Creada', apagada: true },
]
const ANCHO: Record<ColTarea, number> = { cliente: 190, paso: 220, vence: 92, estado: 104, persona: 150, hecho: 74, tiempo: 104, mensajes: 68, etiquetas: 104, prioridad: 96, empieza: 92, creador: 130, creada: 92 }
/** Las que siguen en la lista cuando es estrecha; las demás pasan a la línea de debajo del título. */
const PRINCIPALES: readonly ColTarea[] = ['cliente', 'paso', 'vence', 'estado', 'persona']
export const esExtra = (c: ColTarea) => !PRINCIPALES.includes(c)

/** El reparto del ancho de la lista: entera, a media anchura y estrecha (lo lee lista.css). */
export function anchos(visibles: readonly ColumnaElegida<ColTarea>[]): Record<'--tl-cols' | '--tl-cols-media' | '--tl-cols-corta' | '--tl-min', string> {
  const base = '20px 24px minmax(0, 1fr)'
  const px = (cs: readonly ColTarea[]) => cs.map((c) => `${ANCHO[c]}px`).join(' ')
  const todas = visibles.map((c) => c.clave)
  const pocas = todas.filter((c) => !esExtra(c))
  return {
    '--tl-cols': `${base} ${px(todas)}`, '--tl-cols-media': `${base} ${px(pocas)}`,
    '--tl-cols-corta': `${base} ${pocas.filter((c) => c === 'vence' || c === 'persona').map((c) => (c === 'persona' ? 'auto' : `${ANCHO[c]}px`)).join(' ')}`,
    // Con muchas columnas, el título conserva 260 px y la lista se desliza de lado.
    '--tl-min': `${todas.reduce((s, c) => s + ANCHO[c] + 10, 0) + 352}px`,
  }
}

const fecha = (iso: string | null): CeldaExcel => (iso ? { fecha: iso } : null)
function celdas(t: TareaFila, c: ColTarea, nombreDe: (u: string | null) => string): CeldaExcel[] {
  switch (c) {
    case 'vence': return [fecha(t.vence_at)]
    case 'estado': return [nombreEstado(t.estado)]
    case 'persona': return [quienTarea(t) ? nombreDe(quienTarea(t)) : null]
    case 'hecho': return [t.puntos_total > 0 ? `${t.puntos_hechos} de ${t.puntos_total} pasos` : t.subtareas_total > 0 ? `${t.subtareas_hechas} de ${t.subtareas_total} subtareas` : null]
    case 'tiempo': return [t.minutos || null, t.estimado_min]
    case 'mensajes': return [t.sin_leer || null, t.archivos || null]
    case 'etiquetas': return [t.etiquetas.join(', ') || null]
    case 'cliente': return []
    case 'paso': return [t.siguiente_paso ?? null]
    case 'prioridad': return [t.prioridad > 0 ? nombrePrioridad(t.prioridad) : null]
    case 'empieza': return [fecha(t.empieza_at)]
    case 'creador': return [t.creada_por ? nombreDe(t.creada_por) : null]
    case 'creada': return [fecha(t.creado_at)]
  }
}
const TITULOS: Partial<Record<ColTarea, string[]>> = { tiempo: ['Minutos hechos', 'Minutos previstos'], mensajes: ['Mensajes sin leer', 'Archivos'], cliente: [] }

/** La tarea y su cliente van siempre; detrás, las columnas que se ven, en su orden. */
export function excelDeTareas(nombre: string, tareas: readonly TareaFila[], visibles: readonly ColumnaElegida<ColTarea>[], nombreDe: (u: string | null) => string): ListaExcel {
  return {
    nombre, columnas: ['Tarea', 'Cliente', ...visibles.flatMap((c) => TITULOS[c.clave] ?? [c.nombre])],
    filas: tareas.map((t) => [t.titulo, t.registro_titulo, ...visibles.flatMap((c) => celdas(t, c.clave, nombreDe))]),
  }
}
