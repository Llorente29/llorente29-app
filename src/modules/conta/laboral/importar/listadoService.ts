// src/modules/conta/laboral/importar/listadoService.ts
//
// LAB3c · Lo que habla con la base para traer el «Listado de trabajadores» de Cegid: las lab_listado_* de LAB3b.
// Solo las usa el administrador de la cuenta. Las funciones aún no están en database.ts.

import { supabase } from '@/lib/supabase'
import { enTrozos } from './leerFilas'
import type { FilaListado } from './listadoCegid'
import { codigoDelNombre, empresasDeLaConexion, type EmpresaAbierta } from './conexionCegid'

const MENSAJES: Record<string, string> = {
  NO_AUTORIZADO: 'Solo el administrador de la cuenta puede traer trabajadores.',
  FICHERO_SIN_NOMBRE_O_HUELLA: 'El fichero no tiene nombre o no se ha podido calcular su huella.',
  CABECERAS_MAL_FORMADAS: 'El listado no trae columnas con nombre, o una se repite.',
  FILA_MAL_FORMADA: 'Alguna fila del listado no se ha podido leer bien.',
  FILA_REPETIDA: 'Dos filas del listado llevan el mismo número.',
  TROZO_DEMASIADO_GRANDE: 'Un trozo de filas es demasiado grande para guardarlo de una vez.',
  LOTE_YA_TRAIDO: 'De este listado ya se ha traído gente. Deshaz el listado antes de volver a leerlo.',
  LOTE_NO_VALE: 'Esta lectura ya no vale: se ha vuelto a leer o se ha deshecho, quizá en otra ventana. Vuelve a leer la empresa.',
  SIN_MAPEO: 'Primero di qué es cada columna.',
  SIN_FILAS: 'El listado no tiene filas todavía.',
  FALTAN_FILAS: 'No han llegado todas las filas del fichero. Vuelve a subirlo.',
  RESUMEN_CAMBIADO: 'Algo ha cambiado desde que lo revisaste. Vuelve a revisarlo antes de traer.',
  FALTA_POR_DECIR: 'Falta decir qué columna es cada uno de estos datos',
  DATO_EN_DOS_COLUMNAS: 'Cada dato sale de una sola columna',
  COLUMNA_QUE_NO_ESTA: 'Una columna del mapeo no está en el listado',
  DATO_DESCONOCIDO: 'Hay un dato que no se conoce',
}

/** El error de la base, en palabras de oficina; si trae detalle (tras «:»), se deja. */
export function mensajeDeListado(e: { message?: string; hint?: string } | null | undefined): string {
  const m = e?.message ?? ''
  const clave = Object.keys(MENSAJES).find((k) => m.includes(k))
  if (!clave) return `No se ha podido hacer: ${m || 'error sin mensaje'}.`
  const detalle = m.includes(':') ? m.slice(m.indexOf(':') + 1).trim() : ''
  return detalle ? `${MENSAJES[clave]}: ${detalle}.` : MENSAJES[clave].endsWith('.') ? MENSAJES[clave] : `${MENSAJES[clave]}.`
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (nombre: string, args: object) => (supabase!.rpc as any)(nombre, args)

async function llamar<T>(nombre: string, args: object): Promise<T> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await rpc(nombre, args)
  if (error) throw new Error(mensajeDeListado(error))
  return data as T
}

export interface DatoPosible { dato: string; nombre: string; hace_falta: string | null }
export interface LoteAbierto {
  id: string; repetido: boolean; estado: string; subido_at: string; filas: number
  mapeo: Record<string, Record<string, string>> | null; recordado: boolean; datos: DatoPosible[]
}

export type HojaListado = 'trabajadores' | 'contratos'

export const abrirListado = (nombre: string, huella: string, columnas: string[], via: 'fichero' | 'conexion' = 'fichero', contratos?: string[]) =>
  llamar<LoteAbierto>('lab_listado_abrir', { p_nombre: nombre, p_huella: huella, p_cabeceras: { trabajadores: columnas, ...(contratos ? { contratos } : {}) }, p_via: via })

/** LAB3f · Las empresas del despacho abiertas en Sumied y con código de Cegid (de mil en mil). */
export async function leerEmpresasAbiertas(cuenta: string): Promise<EmpresaAbierta[]> {
  if (!supabase) return []
  type F = { id: string; codigo: string | null; company_id: string | null; company: { legal_name: string | null; trade_name: string | null } | null }
  const todas: F[] = []
  for (let desde = 0; ; desde += 1000) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from as any)('conta_despacho_empresa')
      .select('id, codigo, company_id, company(legal_name, trade_name)').eq('account_id', cuenta).not('company_id', 'is', null).order('id').range(desde, desde + 999)
    if (error) throw new Error(`No se han podido leer las empresas del despacho: ${error.message}`)
    const trozo = (data ?? []) as F[]
    todas.push(...trozo)
    if (trozo.length < 1000) break
  }
  return empresasDeLaConexion(todas.map((x) => ({ id: x.id, codigo: x.codigo, company_id: x.company_id, nombre: x.company?.legal_name || x.company?.trade_name || null })))
}

export const FILAS_POR_TROZO = 500

export async function cargarListado(
  lote: string, filas: FilaListado[], alAvanzar?: (hechas: number, total: number) => void, deNuevo = false, hoja: HojaListado = 'trabajadores',
): Promise<number> {
  let hechas = 0
  let primera = true
  for (const trozo of enTrozos(filas, FILAS_POR_TROZO)) {
    await llamar('lab_listado_cargar', {
      p_lote: lote, p_de_nuevo: deNuevo && primera,
      p_filas: trozo.map((f) => ({ fila: f.fila, hoja, datos: f.datos })),
    })
    primera = false
    hechas += trozo.length
    alAvanzar?.(hechas, filas.length)
  }
  return hechas
}

export const mapearListado = (lote: string, mapeo: Record<string, string>, contratos?: Record<string, string>) =>
  llamar<{ mapeo: Record<string, Record<string, string>>; sin_asignar: { hoja: string; columna: string }[] }>(
    'lab_listado_mapear', { p_lote: lote, p_mapeo: { trabajadores: mapeo, ...(contratos ? { contratos } : {}) } })

export interface ResumenEnsayo {
  filas: number
  acciones: { crear: number; completar: number; igual: number; espera_empresa: number; duda: number; ignorar: number }
  empresas: { crear: number; completar: number; espera_empresa: number }
  con_diferencias: number
  con_avisos: number
  centros_sin_casar: { company_id: string | null; centro: string; filas: number }[]
  ya_no_vienen: { employee_id: string; nombre: string; company_id: string }[]
  huella: string
}

export const ensayarListado = (lote: string, filas: number) => llamar<ResumenEnsayo>('lab_listado_ensayar', { p_lote: lote, p_filas: filas })

export interface Traidas {
  creadas: number; empresas: number; completadas: number; iguales: number; esperan: number; dudas: number; apartadas: number; filas: number
  /** Solo por la conexión. */
  contratos?: number
}
export const aplicarListado = (lote: string, resumen: ResumenEnsayo) => llamar<Traidas>('lab_listado_aplicar', { p_lote: lote, p_resumen_visto: resumen })

export interface Deshecho {
  estado: string; borradas: number; devueltos: number; contratos_quitados: number
  sin_deshacer: { employee_id: string; nombre?: string; campo?: string; porque: string }[]
}
export const deshacerListado = (lote: string) => llamar<Deshecho>('lab_listado_deshacer', { p_lote: lote })

export const apartarFila = (lote: string, fila: string, accion: 'ignorar' | 'crear' | null) =>
  llamar('lab_listado_elegir', { p_lote: lote, p_fila: fila, p_accion: accion, p_pisar: [] })

export interface FilaEnsayada {
  id: string
  fila_n: number
  accion: 'crear' | 'completar' | 'igual' | 'espera_empresa' | 'duda' | 'ignorar' | null
  mensajes: string[]
  diferencias: number
  /** Ya hay otro contrato abierto en Sumied con otra fecha: no se crea ninguno sin que alguien lo diga. */
  otroContrato: boolean
  /** En Sumied está de alta y en Cegid de baja, o al revés: no se cambia sin que alguien lo diga. */
  situacion: boolean
  /** Lo que se haría con el contrato de esa fila. */
  contrato: 'crear' | 'completar' | null
  elegido: { accion?: string } | null
}

/** Qué pasaría con cada fila, tal como lo dejó el último ensayo (de mil en mil). */
export async function leerFilasEnsayadas(lote: string, hoja: HojaListado = 'trabajadores'): Promise<FilaEnsayada[]> {
  if (!supabase) return []
  const out: FilaEnsayada[] = []
  for (let desde = 0; ; desde += 1000) {
    // lab_import_fila no está en database.ts; solo la lee el administrador (RLS).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from as any)('lab_import_fila')
      .select('id, fila_n, accion, mensajes, elegido, plan').eq('lote_id', lote).eq('hoja', hoja)
      .order('fila_n').range(desde, desde + 999)
    if (error) throw new Error(mensajeDeListado(error))
    type F = { id: string; fila_n: number; accion: FilaEnsayada['accion']; mensajes: string[] | null; elegido: FilaEnsayada['elegido']; plan: { diferencias?: { campo?: string }[]; contrato?: { id?: string } | null } | null }
    const trozo = (data ?? []) as F[]
    for (const f of trozo) {
      out.push({
        id: f.id, fila_n: f.fila_n, accion: f.accion, mensajes: f.mensajes ?? [], diferencias: f.plan?.diferencias?.length ?? 0, elegido: f.elegido,
        otroContrato: (f.plan?.diferencias ?? []).some((d) => d.campo === 'lab_contrato.nuevo'),
        situacion: (f.plan?.diferencias ?? []).some((d) => d.campo === 'employees.situacion'), contrato: f.plan?.contrato ? (f.plan.contrato.id ? 'completar' : 'crear') : null,
      })
    }
    if (trozo.length < 1000) break
  }
  return out
}

export interface LoteConexion { id: string; codigo: string; estado: string; aplicado_at: string | null }
/** LAB3f · Lo leído de Cegid por la conexión que sigue en la base: lo ya traído y lo que se quedó a medias. */
export async function leerLotesConexion(cuenta: string): Promise<LoteConexion[]> {
  if (!supabase) return []
  const out: LoteConexion[] = []
  for (let desde = 0; ; desde += 1000) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from as any)('lab_import_lote').select('id, fichero_nombre, estado, aplicado_at')
      .eq('account_id', cuenta).eq('formato', 'listado').eq('via', 'conexion').in('estado', ['abierto', 'ensayado', 'aplicado']).order('id').range(desde, desde + 999)
    if (error) throw new Error(mensajeDeListado(error))
    const trozo = (data ?? []) as { id: string; fichero_nombre: string; estado: string; aplicado_at: string | null }[]
    for (const l of trozo) out.push({ id: l.id, codigo: codigoDelNombre(l.fichero_nombre), estado: l.estado, aplicado_at: l.aplicado_at })
    if (trozo.length < 1000) break
  }
  return out
}

export const centroDeLote = (lote: string, empresa: string, centro: string, local: string) =>
  llamar('lab_listado_centro', { p_lote: lote, p_company: empresa, p_centro: centro, p_location: local })
