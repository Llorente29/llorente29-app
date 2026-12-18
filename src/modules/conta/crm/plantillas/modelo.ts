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
  uso: number; ultimoUso: string | null; laUsaCobranza: boolean; enCurso: number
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

// ── T1b · El submenú propio «Ajustes · Plantillas» y sus vistas (maqueta plantillas_maqueta.html) ─────────────────────────

export type VistaId = 'biblioteca' | 'editor' | 'serie' | 'mercado' | 'respuesta' | 'medidas'
export type ColorVista = 'azul' | 'violeta' | 'ambar' | 'indigo' | 'turquesa' | 'rosa'

/** Lo que dice una vista que aún no existe: qué traerá y con qué entrega llega (orden del diseño §10). */
export interface Llegada { entrega: string; nombre: string; despuesDe: string; traera: string[] }
export interface Vista { id: VistaId; et: string; color: ColorVista; sub: string; llegada: Llegada | null }

export const VISTAS: readonly Vista[] = [
  { id: 'biblioteca', et: 'Biblioteca', color: 'azul', sub: 'Lo que el despacho repite, escrito una vez y lanzado solo cuando toca.', llegada: null },
  { id: 'editor', et: 'Editor de proceso', color: 'violeta', sub: 'Los pasos de un proceso, con su responsable, su plazo y lo que espera a lo anterior.',
    llegada: { entrega: 'P1', nombre: 'Procesos a mano', despuesDe: 'T2 (versiones)',
      traera: ['Pasos con responsable, plazo y dependencias («Empieza al cerrarse el 1»).', 'Vista previa con un cliente real antes de publicar.', 'Lanzar un proceso desde la ficha del cliente.'] } },
  { id: 'serie', et: 'De serie', color: 'ambar', sub: 'Las plantillas de serie, listas para adoptar.',
    llegada: { entrega: 'P2', nombre: 'Calendario fiscal', despuesDe: 'P1 (procesos a mano)',
      traera: ['303, 111, 115, 130, 200, 390 y 347, cierre, alta, baja y renta, con sus plazos de la AEAT.', 'Las respuestas y documentos del proceso vienen con él.', 'Propuestas en Hoy cuando toca lanzar cada una.'] } },
  { id: 'mercado', et: 'Mercado', color: 'indigo', sub: 'Plantillas que se publican e instalan entre despachos.',
    llegada: { entrega: 'M1', nombre: 'Mercado: publicar e instalar', despuesDe: 'P2 (donde el mercado nace con un solo autor)',
      traera: ['Instalar una plantilla de otro autor, con sus roles y campos mapeados a los tuyos.', 'Ofrecer actualizaciones y contar quién la usa.', 'Publicar las tuyas, gratis, tras una revisión.'] } },
  { id: 'respuesta', et: 'Respuesta', color: 'turquesa', sub: 'Respuestas de correo y de WhatsApp con sus variables.',
    llegada: { entrega: 'R1', nombre: 'Variables y respuestas de correo', despuesDe: 'P3 (medidas)',
      traera: ['Variables como {{cliente.nombre}} que se rellenan solas.', '«/» en la bandeja para insertar una respuesta.', 'WhatsApp y plantillas de Meta llegan después, con R2.'] } },
  { id: 'medidas', et: 'Medidas', color: 'rosa', sub: 'Cuánto se hace a tiempo y dónde se atasca el trabajo.',
    llegada: { entrega: 'P3', nombre: 'Medidas', despuesDe: 'P2 (calendario fiscal)',
      traera: ['A tiempo por trimestre y paso más atascado, con su mediana de días.', 'Cambios en bloque sobre lo que está en marcha (reasignar, mover fechas).'] } },
]

export const vistaDe = (v: string | null): Vista => VISTAS.find((x) => x.id === v) ?? VISTAS[0]

export type PestanaId = 'procesos' | 'tareas' | 'respuestas' | 'documentos' | 'sugerencias'
export interface PestanaBiblioteca { id: PestanaId; et: string; llegada: Llegada | null }
/** Las pestañas de la biblioteca, como la maqueta. Solo Tareas existe hoy; las demás explican qué llegará. */
export const PESTANAS: readonly PestanaBiblioteca[] = [
  { id: 'procesos', et: 'Procesos', llegada: VISTAS[1].llegada },
  { id: 'tareas', et: 'Tareas', llegada: null },
  { id: 'respuestas', et: 'Respuestas', llegada: VISTAS[4].llegada },
  { id: 'documentos', et: 'Documentos', llegada: { entrega: 'D1', nombre: 'Documentos', despuesDe: 'R2 (WhatsApp)',
    traera: ['Hoja de encargo, mandato y cartas con el PDF hecho en el despacho.', 'Numeración propia y archivo en la ficha del cliente.', 'Mandar a firmar con el portal llega después, con D2.'] } },
  { id: 'sugerencias', et: 'Sugerencias', llegada: { entrega: 'IA', nombre: 'Sugerencias', despuesDe: 'D2 (firma)',
    traera: ['Detecta lo que el equipo repite a mano y propone convertirlo en plantilla.', 'Tú decides: nada se crea sin tu visto bueno.'] } },
]

export interface ChipSeLanza { tono: 'cielo' | 'rojo' | 'gris'; texto: string; titulo?: string }
/** Cuándo se lanza: la de la cobranza, cada mes; las demás, a mano desde «Nueva tarea». */
export const seLanza = (p: Pick<PlantillaConUso, 'laUsaCobranza'>): ChipSeLanza[] => p.laUsaCobranza
  ? [{ tono: 'cielo', texto: 'Cada mes', titulo: 'La cobranza de fin de mes crea sus tareas cada mes' }, { tono: 'rojo', texto: 'La usa Cobranza', titulo: 'La cobranza de fin de mes crea sus tareas con esta plantilla' }]
  : [{ tono: 'gris', texto: 'Desde Nueva tarea', titulo: 'Se elige en Tareas › Nueva tarea › Desde una plantilla' }]

const partesMadrid = (d: Date) => {
  const o = Object.fromEntries(new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(d).map((x) => [x.type, x.value]))
  return { d: o.day, m: o.month, a: o.year }
}
/** «Tocada»: la tabla solo guarda cuándo se creó (quién la tocó y cuándo se cambió llega con T2). «Hoy», «02/12» o «02/12/2025». */
export function fraseTocada(creadoAt: string, ahora: Date = new Date()): string {
  const c = partesMadrid(new Date(creadoAt)); const h = partesMadrid(ahora)
  if (c.a === h.a && c.m === h.m && c.d === h.d) return 'Creada hoy'
  return `Creada ${c.d}/${c.m}${c.a === h.a ? '' : `/${c.a}`}`
}

/** Los atajos de «Cuándo vence»: valen lo que se teclea en el campo de días. */
export const ATAJOS_PLAZO = [
  { v: '', et: 'Sin plazo' }, { v: '0', et: 'El mismo día' }, { v: '1', et: 'Al día siguiente' }, { v: '7', et: 'A los 7 días' }, { v: '30', et: 'A los 30 días' },
] as const
