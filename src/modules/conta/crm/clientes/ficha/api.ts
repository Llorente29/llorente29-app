// src/modules/conta/crm/clientes/ficha/api.ts
//
// CRM23 · Las lecturas de la ficha 360. Todo con RLS (la gente de la cuenta) y SIEMPRE con el account_id (regla 9).
// Nombres de tablas y columnas comprobados contra information_schema y pg_constraint el 14/12 (regla 40):
// conta_crm_cliente_estado, conta_crm_fuente, conta_crm_duplicado, conta_crm_registro (con embudo_id → conta_crm_embudo y
// paso_id → conta_crm_paso), conta_crm_actividad, conta_crm_tarea.
//
// CRM24 (PR 3b) · Lo que se ESCRIBE desde la ficha, siempre con las funciones de la 20261214T2012 (nunca a mano en las
// tablas): notas y llamadas (conta_crm_cliente_nota_guardar / _borrar), la tarea del cliente (conta_crm_cliente_tarea,
// que crea con conta_crm_tarea_crear y la cuelga del cliente) y el alta de lo nuevo de Bitrix24 (conta_crm_cliente_alta).
// En Bitrix24 no se escribe nunca.
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import {
  claveDeRegistro,
  type FilaActividad, type FilaDuplicado, type FilaEstado360, type FilaFuente, type FilaNota, type FilaParty, type FilaRegistro, type FilaTarea,
} from '@/modules/conta/crm/clientes/ficha/modelo'
import type { NuevaTarea } from '@/modules/conta/crm/tareas/modelo'
import type { RespuestaAvisos } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import type { FilaVence } from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'
import type { FilaPospuesto } from '@/modules/conta/crm/clientes/ficha/v4/modeloAtencion'

/** Cuántos momentos de la línea de tiempo se traen de una vez (la pantalla dice cuántos hay en total). */
export const MOMENTOS = 200
const TROZO = 150

export interface DatosFicha360 {
  party: FilaParty | null
  estado: FilaEstado360 | null
  fuentes: FilaFuente[]
  duplicados: FilaDuplicado[]
  nombres: Map<string, string>
  registros: FilaRegistro[]
  actividad: FilaActividad[]
  actividadTotal: number
  tareas: FilaTarea[]
  notas: FilaNota[]
}

const trozos = <T,>(xs: T[], n: number): T[][] => { const f: T[][] = []; for (let i = 0; i < xs.length; i += n) f.push(xs.slice(i, i + n)); return f }

function hecho<T>(r: { data: unknown; error: { message: string; code?: string; details?: string; hint?: string } | null }, que: string): T {
  if (r.error) throw new Error(mensaje(`No se ha podido leer ${que}`, r.error))
  return r.data as T
}

const SEL_REGISTRO = 'id, externo_id, externo_url, titulo, importe, paso_desde, creado_at, archivado_at, embudo:embudo_id(nombre), paso:paso_id(nombre, orden, cierre), objeto:objeto_id(clave)'

/** Ficha v4 · Lo de la primera pantalla, en UN solo viaje: cabecera, notas, tareas y sus fichas propias. */
export interface BaseFicha360 {
  party: FilaParty | null; estado: FilaEstado360 | null; fuentes: FilaFuente[]; duplicados: FilaDuplicado[]; notas: FilaNota[]
  tareasDelCliente: FilaTarea[]; registrosPropios: FilaRegistro[]
  /** Ficha v4 · PR 2: lo que trae además conta_crm_ficha_primera en el mismo viaje (sin ella, no viene y se lee aparte). */
  extra?: { avisos: RespuestaAvisos; vencimientos: FilaVence[]; pospuestos: FilaPospuesto[] }
}
/** Lo que llega después: los nombres de sus relaciones, sus fichas copiadas del CRM externo y su actividad. */
export interface RestoFicha360 { nombres: Map<string, string>; registros: FilaRegistro[]; actividad: FilaActividad[]; actividadTotal: number; tareas: FilaTarea[] }

interface RespuestaBase {
  party: FilaParty | null; estado?: FilaEstado360 | null; fuentes?: FilaFuente[]; duplicados?: FilaDuplicado[]; notas?: FilaNota[]
  tareas?: FilaTarea[]; registros?: FilaRegistro[]; avisos?: RespuestaAvisos; vencimientos?: FilaVence[]; pospuestos?: FilaPospuesto[]
}

/** Sin la función en la base (la tanda aún no aplicada), PostgREST dice PGRST202 y Postgres 42883: se lee como en el PR 1. */
const faltaFuncion = (e: unknown) => /PGRST202|42883|Could not find the function/i.test(e instanceof Error ? e.message : String(e))

/**
 * Ficha v4 · PR 2 · La primera pantalla en UN viaje: conta_crm_ficha_primera (migración 20261219T1500, sin JIT)
 * trae lo de las siete lecturas de antes, los avisos de FD9, los vencimientos de Obligaciones y lo pospuesto. Sin ella, las
 * siete lecturas. Regla 40: conta_crm_ficha_primera(uuid, uuid, integer), comprobada en pg_proc de la base local el 19/12.
 */
export async function leerFichaBase(cuenta: string, partyId: string): Promise<BaseFicha360> {
  try {
    const r = await rpc<RespuestaBase>('conta_crm_ficha_primera', { p_cuenta: cuenta, p_party: partyId, p_dias: DIAS_FICHA })
    if (!r?.party) return { party: null, estado: null, fuentes: [], duplicados: [], notas: [], tareasDelCliente: [], registrosPropios: [] }
    return {
      party: r.party, estado: r.estado ?? null, fuentes: r.fuentes ?? [], duplicados: r.duplicados ?? [], notas: r.notas ?? [],
      tareasDelCliente: r.tareas ?? [], registrosPropios: r.registros ?? [],
      extra: r.avisos ? { avisos: r.avisos, vencimientos: r.vencimientos ?? [], pospuestos: r.pospuestos ?? [] } : undefined,
    }
  } catch (e) {
    if (!faltaFuncion(e)) throw e
    return leerFichaBaseSiete(cuenta, partyId)
  }
}

/** Los días de vencimientos que trae la base (los de «Plazo» de la cabecera y de la regla (a)). */
export const DIAS_FICHA = 90

async function leerFichaBaseSiete(cuenta: string, partyId: string): Promise<BaseFicha360> {
  const [p, e, f, d, n, tc, rp] = await Promise.all([
    tabla('party').select('id, name, tax_id, archived_at, created_at, source').eq('account_id', cuenta).eq('id', partyId).maybeSingle(),
    tabla('conta_crm_cliente_estado').select('party_id, estado, estimado, revisar, porque, cobro_al_mes, solo_renta, solo_renta_porque, fuentes, calculado_at')
      .eq('account_id', cuenta).eq('party_id', partyId).maybeSingle(),
    tabla('conta_crm_fuente').select('tipo, externo_id, nombre, nif, correo, telefono, url, como, visto_at, creado_externo, borrado_externo_at')
      .eq('account_id', cuenta).eq('party_id', partyId).order('tipo').order('externo_id').limit(1000),
    tabla('conta_crm_duplicado').select('id, clase, a_party, b_party, motivo, papel')
      .eq('account_id', cuenta).eq('estado', 'abierta').is('ya_no_at', null).or(`a_party.eq.${partyId},b_party.eq.${partyId}`).limit(200),
    tabla('conta_crm_cliente_nota').select('id, tipo, texto, fijada, autor_id, creado_at, editado_at')
      .eq('account_id', cuenta).eq('party_id', partyId).is('borrado_at', null).order('creado_at', { ascending: false }).limit(MOMENTOS),
    tabla('conta_crm_tarea').select('id, registro_id, titulo, vence_at, estado, hecha_at, responsable_id, pausa_suspension_id, esperando_motivo')
      .eq('account_id', cuenta).eq('party_id', partyId).is('archivado_at', null).order('creado_at', { ascending: false }).limit(500),
    tabla('conta_crm_registro').select(SEL_REGISTRO).eq('account_id', cuenta).eq('party_id', partyId).limit(500),
  ])
  return {
    party: hecho<FilaParty | null>(p, 'el cliente'), estado: hecho<FilaEstado360 | null>(e, 'su estado'),
    fuentes: hecho<FilaFuente[]>(f, 'sus fichas en Nexo') ?? [], duplicados: hecho<FilaDuplicado[]>(d, 'sus relaciones') ?? [],
    notas: hecho<FilaNota[]>(n, 'sus notas') ?? [], tareasDelCliente: hecho<FilaTarea[]>(tc, 'sus tareas') ?? [],
    registrosPropios: hecho<FilaRegistro[]>(rp, 'sus fichas en los embudos') ?? [],
  }
}

export async function leerFichaResto(cuenta: string, partyId: string, b: BaseFicha360): Promise<RestoFicha360> {
  const { fuentes, duplicados } = b
  // Los nombres de las otras fichas de cliente con las que se relaciona.
  const otras = [...new Set(duplicados.flatMap((x) => [x.a_party, x.b_party]).filter((x): x is string => !!x && x !== partyId))]
  const nombres = new Map<string, string>()
  // Sus fichas en embudos: las copiadas del CRM externo (por su «tipo:id») y las de Sumied con su party_id (ya en la base).
  const claves = fuentes.map(claveDeRegistro)
  const [rn, ...externas] = await Promise.all([
    otras.length ? tabla('party').select('id, name').eq('account_id', cuenta).in('id', otras) : Promise.resolve(null),
    ...trozos(claves, TROZO).map((t) => tabla('conta_crm_registro').select(SEL_REGISTRO).eq('account_id', cuenta).in('externo_id', t).limit(TROZO)),
  ])
  if (rn) for (const x of hecho<{ id: string; name: string | null }[]>(rn, 'los nombres de sus relaciones') ?? []) nombres.set(x.id, x.name?.trim() || 'Sin nombre')
  const registros = new Map<string, FilaRegistro>(b.registrosPropios.map((x) => [x.id, x]))
  for (const r of externas) for (const x of hecho<FilaRegistro[]>(r, 'sus fichas en los embudos') ?? []) registros.set(x.id, x)
  const ids = [...registros.keys()]

  let actividad: FilaActividad[] = []
  let actividadTotal = 0
  let tareas: FilaTarea[] = [...b.tareasDelCliente]
  if (ids.length) {
    const partes = trozos(ids, TROZO)
    const [acts, tars] = await Promise.all([
      Promise.all(partes.map((t) => tabla('conta_crm_actividad').select('id, registro_id, tipo, origen, datos, at', { count: 'exact' })
        .eq('account_id', cuenta).in('registro_id', t).order('at', { ascending: false }).limit(MOMENTOS))),
      Promise.all(partes.map((t) => tabla('conta_crm_tarea').select('id, registro_id, titulo, vence_at, estado, hecha_at, responsable_id, pausa_suspension_id, esperando_motivo')
        .eq('account_id', cuenta).in('registro_id', t).is('archivado_at', null).order('creado_at', { ascending: false }).limit(500))),
    ])
    for (const r of acts) {
      actividad.push(...(hecho<FilaActividad[]>(r, 'su actividad') ?? []))
      actividadTotal += r.count ?? 0
    }
    actividad = actividad.sort((a, b) => b.at.localeCompare(a.at)).slice(0, MOMENTOS)
    for (const r of tars) tareas.push(...(hecho<FilaTarea[]>(r, 'sus tareas') ?? []))
  }
  // Una tarea creada desde la ficha y colgada además de una ficha de embudo sale una sola vez.
  tareas = [...new Map(tareas.map((t) => [t.id, t])).values()].slice(0, 500)
  return { nombres, registros: [...registros.values()], actividad, actividadTotal, tareas }
}

/** La ficha entera con lo que haya llegado: sin el resto, sus fichas propias, sus notas y sus tareas, sin actividad de embudos. */
export function unirFicha(b: BaseFicha360, r: RestoFicha360 | null): DatosFicha360 {
  return {
    party: b.party, estado: b.estado, fuentes: b.fuentes, duplicados: b.duplicados, notas: b.notas,
    nombres: r?.nombres ?? new Map(), registros: r?.registros ?? b.registrosPropios, actividad: r?.actividad ?? [],
    actividadTotal: r?.actividadTotal ?? 0, tareas: r?.tareas ?? b.tareasDelCliente,
  }
}

/** La ficha entera de una vez (la usan el panel del buscador y lo que no necesita pintar antes). */
export async function leerFicha360(cuenta: string, partyId: string): Promise<DatosFicha360> {
  const b = await leerFichaBase(cuenta, partyId)
  return unirFicha(b, await leerFichaResto(cuenta, partyId, b))
}

// ── Escribir desde la ficha (CRM24) ──────────────────────────────────────────

/** Apunta una nota o llamada en la ficha del cliente. Devuelve su id. */
export const apuntarNota = (cuenta: string, partyId: string, tipo: 'nota' | 'llamada', texto: string) =>
  rpc<string>('conta_crm_cliente_nota_guardar', { p_cuenta: cuenta, p_party: partyId, p_id: null, p_tipo: tipo, p_texto: texto, p_fijada: null })

/** Fija una nota arriba (suelta la que estuviera fijada) o la suelta. */
export const fijarNota = (cuenta: string, partyId: string, notaId: string, fijada: boolean) =>
  rpc<string>('conta_crm_cliente_nota_guardar', { p_cuenta: cuenta, p_party: partyId, p_id: notaId, p_tipo: null, p_texto: null, p_fijada: fijada })

/** Borra una nota (no se pierde: queda con su fecha de borrado). Quien la escribió o un administrador del CRM. */
export const borrarNota = (cuenta: string, notaId: string) => rpc<void>('conta_crm_cliente_nota_borrar', { p_cuenta: cuenta, p_id: notaId })

/** Crea una tarea colgada del cliente, con los permisos de siempre de las tareas. */
export const crearTareaDelCliente = (cuenta: string, partyId: string, datos: NuevaTarea) =>
  rpc<string>('conta_crm_cliente_tarea', { p_cuenta: cuenta, p_party: partyId, p_datos: datos })

/** Lo que devuelve el alta de una empresa o un contacto suelto de Bitrix24. */
export interface ResultadoAlta { party_id: string; nombre: string; nuevo: boolean; ya_estaba: boolean; colgadas: number }

/** Da de alta en Sumied una empresa o un contacto suelto de Bitrix24 (o lo une al cliente que ya tiene su NIF). */
export const darDeAltaDesdeBitrix = (cuenta: string, tipo: 'company' | 'contact', externoId: string) =>
  rpc<ResultadoAlta>('conta_crm_cliente_alta', { p_cuenta: cuenta, p_tipo: tipo, p_externo_id: externoId })

// ── CRM27 · Ficha de gestoría F1: lo que cobra el despacho a este cliente y sus datos fiscales ──────────────────────
// Tablas y columnas comprobadas contra information_schema el 16/12 (regla 40): conta_linea (party_id, servicio_id,
// suscripcion_gc_id, baja_el), conta_servicio (id, nombre), conta_gc_suscripcion (gc_id, estado, al_mes, inicio,
// proximo_cobro_fecha, proximo_cobro_importe), customer_fiscal (party_id, legal_name, fiscal_*, phone, email, entity_kind),
// conta_crm_bitrix_crudo (tipo, bitrix_id, datos).
import type { DatosCobros, FilaLineaCobro, FilaSuscripcion } from '@/modules/conta/crm/clientes/ficha/modeloCobros'

export async function leerCobrosCliente(cuenta: string, partyId: string): Promise<DatosCobros> {
  const l = await tabla('conta_linea').select('servicio_id, suscripcion_gc_id, baja_el, hasta, employee_id, empleado_nombre').eq('account_id', cuenta).eq('party_id', partyId).limit(500)
  const lineas = hecho<FilaLineaCobro[]>(l, 'sus servicios') ?? []
  const gcs = [...new Set(lineas.map((x) => x.suscripcion_gc_id).filter((x): x is string => !!x))]
  const sids = [...new Set(lineas.map((x) => x.servicio_id).filter((x): x is string => !!x))]
  const [s, v] = await Promise.all([
    gcs.length ? tabla('conta_gc_suscripcion').select('gc_id, nombre, estado, al_mes, inicio, proximo_cobro_fecha, proximo_cobro_importe').eq('account_id', cuenta).in('gc_id', gcs).limit(500) : Promise.resolve({ data: [], error: null }),
    sids.length ? tabla('conta_servicio').select('id, nombre').eq('account_id', cuenta).in('id', sids).limit(500) : Promise.resolve({ data: [], error: null }),
  ])
  const suscripciones = hecho<FilaSuscripcion[]>(s, 'sus suscripciones') ?? []
  const servicios = new Map((hecho<{ id: string; nombre: string }[]>(v, 'sus servicios') ?? []).map((x) => [x.id, x.nombre]))
  return { suscripciones, lineas, servicios }
}

export interface FiscalCliente {
  legal_name: string | null; trade_name: string | null; tax_id_type: string | null; tax_id_check_status: string | null; entity_kind: string | null
  fiscal_street: string | null; fiscal_postal_code: string | null; fiscal_city: string | null; fiscal_province: string | null
  phone: string | null; email: string | null; website: string | null
}

export async function leerFiscalCliente(cuenta: string, partyId: string): Promise<FiscalCliente | null> {
  const r = await tabla('customer_fiscal')
    .select('legal_name, trade_name, tax_id_type, tax_id_check_status, entity_kind, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, phone, email, website')
    .eq('account_id', cuenta).eq('party_id', partyId).maybeSingle()
  return hecho<FiscalCliente | null>(r, 'sus datos fiscales')
}

/** Quién lleva al cliente hoy en Bitrix24 (ASSIGNED_BY_ID de su ficha de empresa). Quien no administra puede no verlo: null. */
export async function leerResponsableBitrix(cuenta: string, fuentes: { tipo: string; externo_id: string; borrado_externo_at: string | null }[]): Promise<string | null> {
  const emp = fuentes.find((f) => f.tipo === 'company' && !f.borrado_externo_at)
  if (!emp) return null
  const r = await tabla('conta_crm_bitrix_crudo').select('datos').eq('account_id', cuenta).eq('tipo', 'company').eq('bitrix_id', emp.externo_id).maybeSingle()
  if (r.error || !r.data) return null
  const id = (r.data as { datos: Record<string, unknown> | null }).datos?.ASSIGNED_BY_ID
  if (id === null || id === undefined || id === '') return null
  const u = await tabla('conta_crm_bitrix_usuario').select('nombre').eq('account_id', cuenta).eq('bitrix_id', String(id)).maybeSingle()
  return u.error ? null : ((u.data as { nombre: string | null } | null)?.nombre?.trim() || null)
}

// CRM28 · F2 · Editar en el sitio lo fiscal del cliente (nombre, NIF, teléfono, correo y dirección). Se escribe con la función
// que ya usa «Datos de los clientes» (conta_cliente_dato_guardar, de la R23h): valida, apunta en conta_cliente_dato_cambio y solo
// la usa un administrador o encargado. Necesita la empresa de la cuenta a la que se le cobra al cliente (conta_cobro_cliente).
export type CampoFiscalEscribible = 'nombre' | 'nif' | 'telefono' | 'correo' | 'calle' | 'cp' | 'ciudad' | 'provincia'
export async function leerEmpresaDeCliente(cuenta: string, partyId: string): Promise<string | null> {
  const r = await tabla('conta_cobro_cliente').select('company_id').eq('account_id', cuenta).eq('party_id', partyId).limit(1)
  return (hecho<{ company_id: string }[] | null>(r, 'su empresa') ?? [])[0]?.company_id ?? null
}
export async function guardarDatoFiscal(empresa: string, partyId: string, campo: CampoFiscalEscribible, valor: string): Promise<string> {
  const r = await rpc<{ frase?: string } | null>('conta_cliente_dato_guardar', { p_company: empresa, p_party: partyId, p_campo: campo, p_valor: valor, p_fuente: null })
  return r?.frase ?? 'Guardado en la ficha.'
}

// FD6 · «Último cambio allí»: la fecha más reciente en que se tocó, en Bitrix24, alguna de sus fichas vivas. Solo lectura de
// conta_crm_bitrix_crudo (tipo, bitrix_id, modificado_bitrix; comprobadas en 20261211T1915). Quien no administra puede no verlo: null.
export async function leerUltimoCambioBitrix(cuenta: string, fuentes: { tipo: string; externo_id: string; borrado_externo_at: string | null }[]): Promise<string | null> {
  const vivas = fuentes.filter((f) => !f.borrado_externo_at)
  if (!vivas.length) return null
  const ids = [...new Set(vivas.map((f) => f.externo_id))]
  const tipos = [...new Set(vivas.map((f) => f.tipo))]
  const r = await tabla('conta_crm_bitrix_crudo').select('tipo, bitrix_id, modificado_bitrix').eq('account_id', cuenta).in('tipo', tipos).in('bitrix_id', ids.slice(0, 200)).not('modificado_bitrix', 'is', null).order('modificado_bitrix', { ascending: false }).limit(50)
  if (r.error || !r.data) return null
  const propias = new Set(vivas.map((f) => `${f.tipo}:${f.externo_id}`))
  const fila = (r.data as { tipo: string; bitrix_id: string; modificado_bitrix: string | null }[]).find((x) => propias.has(`${x.tipo}:${x.bitrix_id}`))
  return fila?.modificado_bitrix ?? null
}

// FD10 · «Quién lo lleva»: un responsable por área (20261217T1530). Funciones comprobadas contra pg_proc en la base local
// con la estructura de staging (regla 40): conta_crm_cliente_responsables, conta_crm_cliente_responsable_poner / _aceptar /
// _descartar, conta_crm_bitrix_campo_area_guardar, conta_crm_cliente_responsable_proponer; tablas conta_crm_bitrix_campo_area
// (campo, area, etiqueta, estado) y conta_crm_bitrix_usuario (bitrix_id, nombre). En Bitrix24 no se escribe nunca.
import type { CambioResponsable, CampoMapaArea, FilaResponsable } from '@/modules/conta/crm/clientes/ficha/modeloResponsables'

export const leerResponsables = (cuenta: string, partyId: string) =>
  rpc<FilaResponsable[]>('conta_crm_cliente_responsables', { p_cuenta: cuenta, p_party: partyId }).then((x) => x ?? [])
export const ponerResponsable = (cuenta: string, partyId: string, area: string, userId: string | null) =>
  rpc<CambioResponsable>('conta_crm_cliente_responsable_poner', { p_cuenta: cuenta, p_party: partyId, p_area: area, p_user: userId })
export const aceptarPropuestaResponsable = (cuenta: string, partyId: string, area: string) =>
  rpc<CambioResponsable>('conta_crm_cliente_responsable_aceptar', { p_cuenta: cuenta, p_party: partyId, p_area: area })
export const descartarPropuestaResponsable = (cuenta: string, partyId: string, area: string) =>
  rpc<{ descartadas: number }>('conta_crm_cliente_responsable_descartar', { p_cuenta: cuenta, p_party: partyId, p_area: area })

/** Los nombres de unas personas de Bitrix24 (para una propuesta sin usuario en Sumied). Quien no administra puede no verlos. */
export async function leerNombresBitrix(cuenta: string, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const r = await tabla('conta_crm_bitrix_usuario').select('bitrix_id, nombre').eq('account_id', cuenta).in('bitrix_id', ids.slice(0, 100))
  if (r.error || !r.data) return new Map()
  return new Map((r.data as { bitrix_id: string; nombre: string | null }[]).filter((x) => x.nombre?.trim()).map((x) => [x.bitrix_id, x.nombre!.trim()]))
}

export async function leerMapaAreas(cuenta: string): Promise<CampoMapaArea[]> {
  const r = await tabla('conta_crm_bitrix_campo_area').select('campo, area, etiqueta, estado').eq('account_id', cuenta).order('campo')
  return hecho<CampoMapaArea[] | null>(r, 'el mapa de Bitrix24') ?? []
}
export const guardarCampoMapaArea = (cuenta: string, campo: string, area: string | null) =>
  rpc<{ estado: string }>('conta_crm_bitrix_campo_area_guardar', { p_cuenta: cuenta, p_campo: campo, p_area: area })
export const rehacerPropuestasResponsables = (cuenta: string) =>
  rpc<{ propuestas: number; sin_usuario: number; varios: number; quitadas: number }>('conta_crm_cliente_responsable_proponer', { p_cuenta: cuenta })
