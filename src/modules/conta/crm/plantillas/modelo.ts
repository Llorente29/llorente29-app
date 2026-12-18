// src/modules/conta/crm/plantillas/modelo.ts
//
// T1 · «CRM › Ajustes › Plantillas», pestaña Tareas (diseño: docs/conta/crm/plantillas_diseno.md §6.2). Núcleo puro, sin
// React ni base: las plantillas de `conta_crm_tarea_plantilla` tal y como están hoy (T1 no lleva base), con su uso, su
// orden y su validación. Se prueba en tests/unit/modules/conta/crm/plantillasT1.test.ts.

/** Una lista de verificación de la plantilla: `[{"nombre": "Lista", "puntos": ["…"]}]`. */
export interface ListaPlantilla { nombre: string; puntos: string[] }
/** Una subtarea de la plantilla: `[{"titulo": "…", "dias_vence": 3}]`. */
export interface SubtareaPlantilla { titulo: string; dias_vence: number | null }

/** Las columnas que hoy tiene la tabla (comprobadas contra su migración, regla 40). */
export interface PlantillaTarea {
  id: string; nombre: string; sector: string | null; titulo: string; detalle: string | null; prioridad: number
  dias_vence: number | null; estimado_min: number | null; pide_aprobacion: boolean; etiquetas: string[]
  listas: ListaPlantilla[]; subtareas: SubtareaPlantilla[]; creado_at: string; archivado_at: string | null
}

/** La plantilla con lo que se calcula al leerla: cuántas tareas nacieron de ella y si la usa la cobranza. */
export interface PlantillaConUso extends PlantillaTarea {
  uso: number; ultimoUso: string | null; laUsaCobranza: boolean
  /** T2 · la última versión publicada (nulo: nunca se ha publicado). */
  version_actual: number | null
}

/** T2 · Lo que devuelve `conta_crm_plantilla_estado` (y, con más campos, `_publicar`). */
export interface EstadoVersion {
  numero: number | null; version_id: string | null; publicada_at: string | null; sin_publicar: boolean
  en_curso: number; no_empezadas: number; por_version: Record<string, number>
}
export interface Publicacion extends EstadoVersion { publicada: boolean; mensaje: string }
export interface Paso { confirmado: boolean; pasarian?: number; pasadas?: number; siguen: number; ejemplos?: string[]; numero: number; mensaje: string }

const tareas = (n: number): string => (n === 1 ? '1 tarea' : `${n.toLocaleString('es-ES')} tareas`)

/** T2 · Regla 8 y J5: lo que el diálogo dice ANTES de publicar, con números. */
export function frasePrevia(e: EstadoVersion): string {
  const sig = (e.numero ?? 0) + 1
  if (!e.sin_publicar && e.numero) return `Sin cambios desde v${e.numero}: no hay nada que publicar.`
  if (e.en_curso === 0) return `Vas a publicar v${sig}. No hay nada en curso con esta plantilla.`
  const claves = Object.keys(e.por_version)
  const donde = claves.length === 1 && claves[0].startsWith('v') ? `en ${claves[0]}` : claves.length === 1 ? 'como estaba' : 'en su versión'
  return `Vas a publicar v${sig}. Lo que está en curso sigue ${donde}: ${tareas(e.en_curso)}.`
}

/** T2 · El botón opcional de J5: solo si hay tareas sin empezar que pasar. */
export const fraseBotonPasar = (n: number, numero: number): string | null => (n > 0 ? `Pasar ${n === 1 ? 'la tarea' : `las ${n.toLocaleString('es-ES')} tareas`} sin empezar a v${numero}` : null)

/** Lo que se escribe en el formulario (todo texto, como lo teclea la persona). */
export interface BorradorPlantilla {
  nombre: string; titulo: string; detalle: string; prioridad: number; diasVence: string; estimadoMin: string
  pideAprobacion: boolean; etiquetas: string; listas: ListaPlantilla[]; subtareas: { titulo: string; diasVence: string }[]
}

/** Junto a qué campo se enseña la frase que dice qué falta. */
export type CampoError = 'nombre' | 'titulo' | 'dias' | 'estimado' | 'listas' | 'subtareas' | 'general'

export const NOMBRE_COBRANZA = 'Cobranza fin de mes'
export const PRIORIDADES = [
  { v: 0, et: 'Normal' }, { v: 1, et: 'Baja' }, { v: 2, et: 'Media' }, { v: 3, et: 'Alta' }, { v: 4, et: 'Urgente' },
] as const

export const borradorVacio = (): BorradorPlantilla => ({
  nombre: '', titulo: '', detalle: '', prioridad: 0, diasVence: '', estimadoMin: '', pideAprobacion: false, etiquetas: '', listas: [], subtareas: [],
})

export function borradorDe(p: PlantillaTarea): BorradorPlantilla {
  return {
    nombre: p.nombre, titulo: p.titulo, detalle: p.detalle ?? '', prioridad: p.prioridad,
    diasVence: p.dias_vence == null ? '' : String(p.dias_vence), estimadoMin: p.estimado_min == null ? '' : String(p.estimado_min),
    pideAprobacion: p.pide_aprobacion, etiquetas: (p.etiquetas ?? []).join(', '),
    listas: (p.listas ?? []).map((l) => ({ nombre: l.nombre ?? '', puntos: [...(l.puntos ?? [])] })),
    subtareas: (p.subtareas ?? []).map((s) => ({ titulo: s.titulo ?? '', diasVence: s.dias_vence == null ? '' : String(s.dias_vence) })),
  }
}

const entero = (t: string): number | null | 'mal' => {
  const s = t.trim()
  if (s === '') return null
  return /^\d+$/.test(s) ? Number(s) : 'mal'
}

/** Lo que la base acepta (las mismas comprobaciones que sus `check`), o la primera frase que dice qué falta. */
export function validar(b: BorradorPlantilla):
  { ok: true; fila: Omit<PlantillaTarea, 'id' | 'sector' | 'creado_at' | 'archivado_at'> } | { ok: false; falta: string; campo: CampoError } {
  const nombre = b.nombre.trim(); const titulo = b.titulo.trim()
  if (!nombre) return { ok: false, falta: 'Ponle un nombre a la plantilla.', campo: 'nombre' }
  if (nombre.length > 120) return { ok: false, falta: 'El nombre no puede pasar de 120 caracteres.', campo: 'nombre' }
  if (!titulo) return { ok: false, falta: 'Escribe el título que tendrá la tarea.', campo: 'titulo' }
  if (titulo.length > 200) return { ok: false, falta: 'El título no puede pasar de 200 caracteres.', campo: 'titulo' }
  const dias = entero(b.diasVence); const min = entero(b.estimadoMin)
  if (dias === 'mal' || (dias != null && dias > 3650)) return { ok: false, falta: 'Los días para vencer van de 0 a 3650.', campo: 'dias' }
  if (min === 'mal' || (min != null && (min < 1 || min > 100000))) return { ok: false, falta: 'El tiempo estimado va de 1 a 100000 minutos.', campo: 'estimado' }
  const listas: ListaPlantilla[] = []
  for (const l of b.listas) {
    const n = l.nombre.trim(); const puntos = l.puntos.map((p) => p.trim()).filter(Boolean)
    if (!n && !puntos.length) continue
    if (!n) return { ok: false, falta: 'Cada lista necesita un nombre.', campo: 'listas' }
    listas.push({ nombre: n, puntos })
  }
  const subtareas: SubtareaPlantilla[] = []
  for (const s of b.subtareas) {
    const t = s.titulo.trim(); const d = entero(s.diasVence)
    if (!t && d == null) continue
    if (!t) return { ok: false, falta: 'Cada subtarea necesita un título.', campo: 'subtareas' }
    if (d === 'mal' || (d != null && d > 3650)) return { ok: false, falta: `Los días de «${t}» van de 0 a 3650.`, campo: 'subtareas' }
    subtareas.push({ titulo: t, dias_vence: d })
  }
  const etiquetas = [...new Set(b.etiquetas.split(',').map((e) => e.trim()).filter(Boolean))]
  return {
    ok: true,
    fila: { nombre, titulo, detalle: b.detalle.trim() || null, prioridad: b.prioridad, dias_vence: dias, estimado_min: min,
            pide_aprobacion: b.pideAprobacion, etiquetas, listas, subtareas },
  }
}

/** Regla 7: se ven todas, de más a menos usada; a igual uso, la usada más tarde y luego por nombre. */
export function ordenarPorUso<T extends { uso: number; ultimoUso: string | null; nombre: string }>(ps: readonly T[]): T[] {
  return [...ps].sort((a, b) =>
    b.uso - a.uso || (b.ultimoUso ?? '').localeCompare(a.ultimoUso ?? '') || a.nombre.localeCompare(b.nombre, 'es'))
}

/** Si la usa la cobranza: la del ajuste de la cuenta; y, sin ajuste con plantilla, la que se llama «Cobranza fin de mes». */
export function esDeCobranza(p: Pick<PlantillaTarea, 'id' | 'nombre' | 'archivado_at'>, ajustePlantillaId: string | null): boolean {
  if (ajustePlantillaId) return p.id === ajustePlantillaId
  return p.nombre === NOMBRE_COBRANZA && !p.archivado_at
}

/** «Usada en 12 tareas» / «Sin usar todavía». */
export const fraseDeUso = (uso: number): string => (uso === 0 ? 'Sin usar todavía' : uso === 1 ? '1 tarea' : `${uso.toLocaleString('es-ES')} tareas`)

/** El plazo como se lee: «Sin plazo», «El mismo día» o «A los 5 días». */
export const fraseDePlazo = (dias: number | null): string =>
  dias == null ? 'Sin plazo' : dias === 0 ? 'El mismo día' : dias === 1 ? 'Al día siguiente' : `A los ${dias} días`

/** Pasos que lleva: puntos de sus listas y subtareas. */
export const pasosDe = (p: Pick<PlantillaTarea, 'listas' | 'subtareas'>): number =>
  (p.listas ?? []).reduce((n, l) => n + (l.puntos?.length ?? 0), 0) + (p.subtareas ?? []).length

/** Lo que se escribe tras guardar o archivar: con contenido (regla 8). */
export const fraseGuardada = (creada: boolean, nombre: string, pasos: number): string =>
  `${creada ? 'Plantilla creada' : 'Plantilla guardada'}: «${nombre}», con ${pasos === 1 ? '1 paso' : `${pasos} pasos`}.`
export const fraseArchivada = (nombre: string, uso: number): string =>
  `Plantilla archivada: «${nombre}». ` + (uso === 0 ? 'Aún no se había usado.' : uso === 1 ? 'La tarea ya creada con ella no cambia.' : `Las ${uso.toLocaleString('es-ES')} tareas ya creadas con ella no cambian.`)
export const fraseRestaurada = (nombre: string): string => `Plantilla restaurada: «${nombre}» vuelve a salir en «Desde una plantilla».`
