// src/modules/conta/crm/plantillas/trabajo/modelo.ts
//
// TRR1 · El trabajo que se repite en cada cliente (diseño: docs/conta/crm/plantillas_diseno.md §3.2 y §4.3, J1). Aquí, lo que se lee y las frases; la
// base decide a quién le toca y crea (supabase/migrations/20261226T2200_erftwm_trabajo_que_se_repite.sql). Puro: se prueba sin base ni navegador.

export type Modo = 'propone' | 'sola' | 'parada'
export type Situacion = 'toca' | 'luego' | 'fuera' | 'suspendido' | 'ya_tiene'
export type Cada = 'mes' | 'trimestre' | 'anio'
/** A quién le toca y cuándo: lo que se edita. */
export interface Regla {
  plantilla_id: string; toca: 'modelo' | 'servicio'; modelo: string | null; cadencia: string | null
  servicios: string[]; cada: Cada | null; dia: number | null; mes_despues: number; dias_antes: number; nace_dias: number; area: string
}
export interface Trabajo extends Regla {
  id: string; nombre: string; plantilla_archivada: boolean; modo: Modo; modo_por: string | null; modo_at: string | null
  ultima_at: string | null; ultima_n: number | null; ultimo_error: string | null
  abiertas: number; vencidas: number; hechas: number; fuera: { party_id: string; cliente: string }[]
}
export interface Fila {
  trabajo_id: string; party_id: string; cliente: string; clave: string; periodo: string; plazo: string | null; vence: string; nace: string
  situacion: Situacion; parecida: string | null; para: string | null; para_nombre: string | null
}
export interface Servicio { id: string; nombre: string; empresa: string | null; clientes: number }
export interface Datos {
  hoy: string; reglas: Trabajo[]; filas: Fila[]; servicios: Servicio[]; modelos: { modelo: string; cadencia: string; clientes: number }[]
  clientes: number; sin_modelos: number
}
export interface Creadas { creadas: number; sin_nadie: number; personas: number; lote: string; fallos: { cliente: string; periodo: string; error: string }[] }

export const MODOS: readonly { v: Modo; et: string; que: string }[] = [
  { v: 'propone', et: 'Me lo propone', que: 'Cuando toca, sale aquí la lista. Nada se crea hasta que pulsas.' },
  { v: 'sola', et: 'Se crea sola', que: 'Cada mañana, Sumied crea las que toquen ese día y avisa una vez a cada persona.' },
  { v: 'parada', et: 'Parada', que: 'No propone ni crea nada. Lo ya creado sigue.' },
]
export const CADENCIAS: Readonly<Record<string, string>> = { quarterly: 'trimestral', monthly: 'mensual', annual: 'anual', instalments_202: 'de pagos a cuenta' }
export const CADAS: readonly { v: Cada; et: string }[] = [{ v: 'mes', et: 'Cada mes' }, { v: 'trimestre', et: 'Cada trimestre' }, { v: 'anio', et: 'Cada año' }]
export const AREAS = [{ v: 'fiscal', et: 'Fiscal' }, { v: 'laboral', et: 'Laboral' }, { v: 'contable', et: 'Contable' }, { v: 'general', et: 'Responsable general' }] as const

const n = (x: number) => x.toLocaleString('es-ES')
export const cuantas = (x: number, una: string, varias: string): string => `${n(x)} ${x === 1 ? una : varias}`
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «7 de enero», y con el año si no es el de hoy. */
export function diaLargo(iso: string, hoy: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  return `${d} de ${MESES[m - 1]}${a === Number(hoy.slice(0, 4)) ? '' : ` de ${a}`}`
}

// ── Los habituales: qué plantilla de serie va con qué ──
export interface Habitual { nombre: string; regla: Omit<Regla, 'plantilla_id' | 'servicios'>; servicio?: RegExp }
const modelo = (nombre: string, m: string, cadencia: string | null, nace_dias = 25): Habitual => ({ nombre,
  regla: { toca: 'modelo', modelo: m, cadencia, cada: null, dia: null, mes_despues: 0, dias_antes: 3, nace_dias, area: 'fiscal' } })
const LABORAL = /labora|n[oó]mina/i
/** Los nombres son los del catálogo de serie (catalogo.ts): si uno cambia allí, la prueba lo dice. La renta no está: tiene su propia mesa. */
export const HABITUALES: readonly Habitual[] = [
  modelo('IVA trimestral (303)', '303', 'quarterly'), modelo('IVA mensual (303, SII o devolución mensual)', '303', 'monthly'),
  modelo('Retenciones de trabajo y profesionales (111)', '111', null), modelo('Retenciones de alquileres (115)', '115', null),
  modelo('Pago fraccionado en estimación directa (130)', '130', null), modelo('Pagos fraccionados de Sociedades (202)', '202', null),
  modelo('Operaciones intracomunitarias (349)', '349', null), modelo('Resumen anual de IVA (390)', '390', null, 30),
  modelo('Resumen anual de retenciones del trabajo (190)', '190', null, 30), modelo('Resumen anual de alquileres (180)', '180', null, 30),
  modelo('Operaciones con terceros (347)', '347', null, 45), modelo('Impuesto sobre Sociedades (200)', '200', null, 60),
  { nombre: 'Nóminas del mes', servicio: LABORAL, regla: { toca: 'servicio', modelo: null, cadencia: null, cada: 'mes', dia: 31, mes_despues: 0, dias_antes: 0, nace_dias: 11, area: 'laboral' } },
  { nombre: 'Seguros sociales: liquidación y cotización (RLC y RNT)', servicio: LABORAL, regla: { toca: 'servicio', modelo: null, cadencia: null, cada: 'mes', dia: 31, mes_despues: 1, dias_antes: 0, nace_dias: 20, area: 'laboral' } },
]
export interface PorPoner { nombre: string; clientes: number; regla: Omit<Regla, 'plantilla_id'> }
/** Los que tienen a quién aplicarse y aún no se repiten. */
export function habitualesPorPoner(d: Pick<Datos, 'reglas' | 'modelos' | 'servicios'>): PorPoner[] {
  return HABITUALES.flatMap((h): PorPoner[] => {
    if (d.reglas.some((r) => r.nombre === h.nombre)) return []
    if (h.servicio) {
      const ss = d.servicios.filter((s) => h.servicio!.test(s.nombre) && s.clientes > 0)
      return ss.length ? [{ nombre: h.nombre, clientes: ss.reduce((t, s) => t + s.clientes, 0), regla: { ...h.regla, servicios: ss.map((s) => s.id) } }] : []
    }
    const clientes = d.modelos.filter((m) => m.modelo === h.regla.modelo && (!h.regla.cadencia || m.cadencia === h.regla.cadencia)).reduce((t, m) => t + m.clientes, 0)
    return clientes ? [{ nombre: h.nombre, clientes, regla: { ...h.regla, servicios: [] } }] : []
  })
}

// ── Las frases ──
/** «A quien tiene el 303 trimestral» / «A quien paga Gestión laboral». */
export function aQuien(r: Regla, servicios: readonly Servicio[]): string {
  if (r.toca === 'modelo') return `A quien tiene apuntado el ${r.modelo}${r.cadencia ? ` ${CADENCIAS[r.cadencia]}` : ''}`
  const ns = [...new Set(r.servicios.map((id) => servicios.find((s) => s.id === id)?.nombre ?? 'un servicio que ya no está'))]
  return `A quien tiene contratado ${ns.length > 2 ? `${ns.slice(0, 2).join(', ')} y ${ns.length - 2} más` : ns.join(' o ')}`
}
export function cuandoVence(r: Regla): string {
  if (r.toca === 'modelo') return r.dias_antes === 0 ? 'vence el día del plazo de Hacienda' : `vence ${cuantas(r.dias_antes, 'día hábil', 'días hábiles')} antes del plazo de Hacienda`
  const dia = (r.dia ?? 31) >= 31 ? 'el último día hábil' : `el día ${r.dia}`
  const de = r.mes_despues === 0 ? (r.cada === 'mes' ? 'del mes' : 'del último mes') : r.mes_despues === 1 ? 'del mes siguiente' : `${r.mes_despues} meses después`
  return `${CADAS.find((c) => c.v === r.cada)?.et.toLowerCase() ?? ''}, vence ${dia} ${de}`
}

export interface Resumen { tocan: Fila[]; yaTienen: Fila[]; suspendidos: Fila[]; proxima: { nace: string; n: number } | null }
/** Lo de un trabajo: las que tocan hoy, las que ya tienen una parecida y la próxima tanda. Parada: no toca nada. */
export function resumenDe(t: Pick<Trabajo, 'id' | 'modo'>, filas: readonly Fila[], hoy: string): Resumen {
  const suyas = filas.filter((f) => f.trabajo_id === t.id)
  const luego = suyas.filter((f) => f.situacion === 'luego'), nace = luego.reduce<string | null>((a, f) => (!a || f.nace < a ? f.nace : a), null)
  const ya = (s: Situacion) => suyas.filter((f) => f.situacion === s && f.nace <= hoy)
  return { tocan: t.modo === 'parada' ? [] : ya('toca'), yaTienen: ya('ya_tiene'), suspendidos: ya('suspendido'),
    proxima: nace ? { nace, n: luego.filter((f) => f.nace === nace).length } : null }
}
/** Por periodo, en orden de vencimiento. */
export function porPeriodo(filas: readonly Fila[]): { periodo: string; vence: string; plazo: string | null; filas: Fila[] }[] {
  const m = new Map<string, Fila[]>()
  for (const f of filas) m.set(f.periodo, [...(m.get(f.periodo) ?? []), f])
  return [...m].map(([periodo, fs]) => ({ periodo, vence: fs[0].vence, plazo: fs[0].plazo, filas: [...fs].sort((a, b) => a.cliente.localeCompare(b.cliente, 'es')) }))
    .sort((a, b) => a.vence.localeCompare(b.vence))
}
/** «212 tareas para 4 personas, 3 sin nadie que las lleve». */
export function paraQuienes(filas: readonly Fila[]): string {
  const gente = new Set(filas.flatMap((f) => (f.para ? [f.para] : []))).size, solas = filas.filter((f) => !f.para).length
  return [cuantas(filas.length, 'tarea', 'tareas') + (gente ? ` para ${cuantas(gente, 'persona', 'personas')}` : ''), solas > 0 && `${n(solas)} sin nadie que ${solas === 1 ? 'la' : 'las'} lleve`].filter(Boolean).join(', ')
}
export function fraseCreadas(c: Creadas): string {
  const mal = c.fallos.length ? ` ${cuantas(c.fallos.length, 'no se ha podido crear', 'no se han podido crear')}: ${c.fallos.slice(0, 3).map((f) => `${f.cliente} (${f.error})`).join('; ')}.` : ''
  if (!c.creadas) return `No se ha creado ninguna tarea.${mal || ' Ya estaban creadas.'}`
  return `${c.creadas === 1 ? 'Creada 1 tarea' : `Creadas ${n(c.creadas)} tareas`}${c.personas ? ` para ${cuantas(c.personas, 'persona', 'personas')}` : ''}.${c.sin_nadie ? ` ${n(c.sin_nadie)} sin responsable: ${c.sin_nadie === 1 ? 'está' : 'están'} en Tareas, en «Sin asignar».` : ''}${mal}`
}
export const fraseDeshecha = (r: { quitadas: number; siguen: number }): string =>
  `${r.quitadas === 1 ? 'Quitada 1 tarea' : `Quitadas ${n(r.quitadas)} tareas`}.${r.siguen ? ` ${cuantas(r.siguen, 'sigue porque alguien ya la había empezado', 'siguen porque alguien ya las había empezado')}.` : ''}`

/** Qué falta para guardar, o null. */
export function faltaEnRegla(r: Regla): string | null {
  if (!r.plantilla_id) return 'Elige la plantilla de la tarea.'
  if (r.toca === 'modelo' && !r.modelo) return 'Elige el modelo.'
  if (r.toca === 'servicio' && !r.servicios.length) return 'Elige al menos un servicio.'
  if (r.toca === 'servicio' && !(r.dia && r.dia >= 1 && r.dia <= 31)) return 'El día va del 1 al 31.'
  if (!(r.nace_dias >= 1 && r.nace_dias <= 120)) return 'Los días de antelación van de 1 a 120.'
  if (!(r.dias_antes >= 0 && r.dias_antes <= 30)) return 'Los días hábiles de margen van de 0 a 30.'
  return null
}
/** Lo que se manda: sin restos de la otra forma de tocar. */
export const limpia = (r: Regla): Regla => r.toca === 'modelo'
  ? { ...r, servicios: [], cada: null, dia: null, mes_despues: 0 } : { ...r, modelo: null, cadencia: null, cada: r.cada ?? 'mes' }
export const reglaDe = (t: Regla): Regla => ({ plantilla_id: t.plantilla_id, toca: t.toca, modelo: t.modelo, cadencia: t.cadencia, servicios: t.servicios, cada: t.cada, dia: t.dia,
  mes_despues: t.mes_despues, dias_antes: t.dias_antes, nace_dias: t.nace_dias, area: t.area })
