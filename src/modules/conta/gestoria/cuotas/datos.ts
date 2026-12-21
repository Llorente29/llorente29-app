// src/modules/conta/gestoria/cuotas/datos.ts
//
// CUO1 · Lo que lee y hace «Lo que se cobrará en {mes}». Lee la pantalla de Clientes (la misma de G04: tarifa, líneas y fiscal)
// y las suscripciones de GoCardless de la empresa (conta_gc_suscripcion y conta_gc_cliente, siempre por account_id y company_id,
// regla 9). Escribe SOLO por conta_cobro_igualar_cuotas (20261219T2300_…_cuo1): una persona administradora o encargada, con
// lo que ve en pantalla como comprobación. Nombres de la base comprobados contra pg_class y pg_proc (regla 40).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { supabase } from '@/lib/supabase'
import { leerClientes, type DatosClientes } from '../g04/datos'
import { resumirMesGc, type CargoSueltoGc, type ClienteGc, type MesAnteriorGc, type Pantalla, type SuscripcionGc } from './cuotasDelMes'
import { mesAnterior } from '../../../../../supabase/functions/_shared/cobro/recibo'

type Fila = Record<string, unknown>

export interface DatosCuotas { pantalla: Pantalla; susc: SuscripcionGc[]; gcClientes: ClienteGc[] }

const aPantalla = (d: DatosClientes): Pantalla => ({
  clientes: d.clientes, servicios: d.servicios, precios: d.precios, asignaciones: d.asignaciones, niveles: d.niveles, paquetes: d.paquetes,
  lineasDePaquete: d.lineasDePaquete, ajustes: d.ajustes, fiscal: d.fiscal,
})

async function todas(consulta: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<Fila[]> {
  const fuera: Fila[] = []
  for (let a = 0; ; a += 1000) {
    const { data, error } = await consulta(a, a + 999)
    if (error) throw new Error(`No se han podido leer ${que}: ${error.message}`)
    const f = (data ?? []) as Fila[]
    fuera.push(...f)
    if (f.length < 1000) return fuera
  }
}

export async function leerCuotas(cuenta: string, empresa: string): Promise<DatosCuotas> {
  const [d, susc, cli] = await Promise.all([
    leerClientes(cuenta),
    todas((a, b) => tabla('conta_gc_suscripcion').select('gc_id, gc_cliente_id, nombre, proximo_cobro_importe, proximo_cobro_fecha, estado, intervalo, cada, importe, fin').eq('account_id', cuenta).eq('company_id', empresa).order('gc_id').range(a, b), 'las suscripciones de GoCardless'),
    todas((a, b) => tabla('conta_gc_cliente').select('gc_id, nombre, party_id').eq('account_id', cuenta).eq('company_id', empresa).order('gc_id').range(a, b), 'los clientes de GoCardless'),
  ])
  return {
    pantalla: aPantalla(d),
    susc: susc.map((s) => ({ gcId: String(s.gc_id), gcClienteId: String(s.gc_cliente_id), nombre: String(s.nombre ?? ''), importe: s.proximo_cobro_importe == null ? null : Number(s.proximo_cobro_importe),
      fecha: (s.proximo_cobro_fecha as string | null) ?? null, estado: String(s.estado), intervalo: (s.intervalo as string | null) ?? null,
      cada: s.cada == null ? null : Number(s.cada), importeBase: s.importe == null ? null : Number(s.importe), fin: (s.fin as string | null) ?? null })),
    gcClientes: cli.map((c) => ({ gcId: String(c.gc_id), nombre: (c.nombre as string | null) ?? null, partyId: (c.party_id as string | null) ?? null })),
  }
}

/**
 * PREV3 · Los cargos de GoCardless que no son de una suscripción (conta_gc_cobro con suscripcion_gc_id nulo) del mes, con su cliente de
 * GoCardless por el mandato (conta_gc_mandato), y lo que GoCardless intentó cobrar el mes anterior, para comparar. Siempre por account_id
 * y company_id (regla 9). Columnas comprobadas contra information_schema (regla 40).
 */
export async function leerCobrosGc(cuenta: string, empresa: string, mes: string): Promise<{ sueltos: CargoSueltoGc[]; anterior: MesAnteriorGc; mesAnterior: string }> {
  const ant = mesAnterior(mes)
  const fin = (m: string) => { const [a, b] = m.split('-').map(Number); return new Date(Date.UTC(a!, b!, 0)).toISOString().slice(0, 10) }
  const [sueltos, previos, mandatos] = await Promise.all([
    todas((a, b) => tabla('conta_gc_cobro').select('gc_id, mandato_gc_id, fecha, importe, descripcion, estado').eq('account_id', cuenta).eq('company_id', empresa).is('suscripcion_gc_id', null)
      .gte('fecha', `${mes}-01`).lte('fecha', fin(mes)).order('gc_id').range(a, b), 'los cargos sueltos de GoCardless'),
    todas((a, b) => tabla('conta_gc_cobro').select('gc_id, importe, estado, suscripcion_gc_id').eq('account_id', cuenta).eq('company_id', empresa)
      .gte('fecha', `${ant}-01`).lte('fecha', fin(ant)).order('gc_id').range(a, b), 'los cobros de GoCardless del mes anterior'),
    todas((a, b) => tabla('conta_gc_mandato').select('gc_id, gc_cliente_id').eq('account_id', cuenta).eq('company_id', empresa).order('gc_id').range(a, b), 'los mandatos de GoCardless'),
  ])
  const clienteDe = new Map(mandatos.map((m) => [String(m.gc_id), (m.gc_cliente_id as string | null) ?? null]))
  return {
    sueltos: sueltos.map((c) => ({ gcId: String(c.gc_id), gcClienteId: clienteDe.get(String(c.mandato_gc_id)) ?? null, fecha: String(c.fecha), importe: Number(c.importe ?? 0),
      descripcion: String(c.descripcion ?? ''), estado: String(c.estado) })),
    anterior: resumirMesGc(previos.map((c) => ({ importe: Number(c.importe ?? 0), estado: String(c.estado), deSuscripcion: c.suscripcion_gc_id != null }))),
    mesAnterior: ant,
  }
}

/** PREV1 · Las empresas de la cuenta que tienen suscripciones de GoCardless (conta_gc_suscripcion, siempre por account_id, regla 9): las que cobran por ahí. */
export async function leerEmpresasConGc(cuenta: string): Promise<string[]> {
  const f = await todas((a, b) => tabla('conta_gc_suscripcion').select('company_id').eq('account_id', cuenta).order('company_id').range(a, b), 'las empresas con GoCardless')
  return [...new Set(f.map((x) => String(x.company_id)))]
}

export interface Igualada { linea: string; baseCent: number; gcCent: number; propioAntes: number | null }

/** «Igualar a GoCardless»: pone el importe propio de cada cuota y devuelve la frase con contenido (regla 8). */
export async function igualarCuotas(empresa: string, mes: string, cambios: readonly Igualada[]): Promise<string> {
  const r = await rpc<{ frase?: string } | null>('conta_cobro_igualar_cuotas', {
    p_company: empresa, p_mes: mes, p_cambios: cambios.map((c) => ({ linea: c.linea, importe: c.baseCent / 100, gc_cent: c.gcCent, antes: c.propioAntes })),
  })
  if (!r?.frase) throw new Error(mensaje('No se ha podido igualar', null))
  return r.frase
}

// ── CUO2 · Aprobar el cobro del mes con candado ────────────────────────────────────────────────────────────────────────────────
// Lo que se aprobaría lo calcula conta-cobro (acción «aprobar_vista») con la MISMA función que prepara la nota de cargo; aprobar es la acción
// «aprobar» (que guarda por _conta_cuota_aprobar). Lo ya aprobado, quién aprueba y el estado de cada cliente: conta_cuota_aprobacion_estado.
// Personas: conta_cobro_aprobadores, conta_cobro_aprobador_poner y _quitar (20261220T0100_mkydw9_cuo2_aprobar_cuotas). El historial lee
// conta_gestoria_cambio (columnas: registro_id, accion, antes, despues, quien_name, cuando; regla 40, comprobadas contra la migración g01).
export type EstadoAprobacion = 'aprobada' | 'cambiada' | 'sin_aprobar'
export interface ProblemaAprobar { cliente: string | null; concepto: string | null; motivo: string }
export interface ClienteParaAprobar { party_id: string; cliente: string; cobrar_cent: number; gc_cent: number | null; pausada: boolean; conceptos: string[] }
/** Lo que se aprobaría ahora (conta-cobro). */
export interface ParaAprobar { n: number; n_cuotas: number; total_cent: number; problemas: ProblemaAprobar[]; fuera: ProblemaAprobar[]; pausada: boolean; clientes: ClienteParaAprobar[] }
export interface CambioTrasAprobar { cuando: string; quien: string | null; origen: string; tabla: string; party_id: string | null; cliente: string | null; motivo: string | null }
/** Lo ya aprobado y quién aprueba (la base). Los estados van por cliente (party_id). */
export interface EstadoDeLaAprobacion {
  mes: string; hay_aprobadores: boolean; soy_aprobador: boolean; aprobadores: string[]
  aprobacion: { id: string; aprobada_at: string; por: string | null; n: number; n_cuotas: number; total_cent: number } | null
  estados: Record<string, EstadoAprobacion>; frenan: number; cambios: CambioTrasAprobar[]
}
/** para: lo que se aprobaría (null si nadie aprueba aún o si no se ha podido calcular; paraError dice por qué). */
export interface VistaAprobacion extends EstadoDeLaAprobacion { para: ParaAprobar | null; paraError: string | null }
export interface Aprobadores {
  soy_admin: boolean
  aprobadores: { user_id: string; nombre: string; desde: string; por: string | null }[]
  candidatos: { user_id: string; nombre: string; rol: string }[]
}
export interface CambioCuota { cuando: string; quien: string | null; accion: string; antes: Fila | null; despues: Fila | null }

async function cobro<T>(body: Record<string, unknown>, que: string): Promise<T> {
  if (!supabase) throw new Error(`${que}: no hay conexión con la base.`)
  const { data, error } = await supabase.functions.invoke('conta-cobro', { body })
  if (!error) return data as T
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? ((await ctx.clone().json().catch(() => null)) as Fila | null) : null
  throw new Error(typeof cuerpo?.error === 'string' ? cuerpo.error : `${que}: ${ctx?.status === 404 ? 'el cobro aún no está publicado en este entorno' : error.message}`)
}

/** Lo ya aprobado siempre; lo que se aprobaría solo si alguien aprueba en la empresa. Si eso falla (p. ej. quien no prepara el cobro), la
 *  pantalla sigue: el fallo se queda en el bloque de aprobar. */
export async function leerAprobacion(empresa: string, mes: string): Promise<VistaAprobacion> {
  const estado = await rpc<EstadoDeLaAprobacion>('conta_cuota_aprobacion_estado', { p_company: empresa, p_mes: mes })
  if (!estado.hay_aprobadores) return { ...estado, para: null, paraError: null }
  try {
    return { ...estado, para: await cobro<ParaAprobar>({ accion: 'aprobar_vista', empresa, mes }, 'No se ha podido calcular lo que se aprueba'), paraError: null }
  } catch (e) {
    return { ...estado, para: null, paraError: e instanceof Error ? e.message : String(e) }
  }
}

/** Aprueba con lo que la persona vio y confirmó (n y total): el servidor lo recalcula y no aprueba si no coincide. Devuelve la frase con contenido (regla 8). */
export async function aprobarCuotas(empresa: string, mes: string, n: number, totalCent: number): Promise<string> {
  const r = await cobro<{ frase?: string } | null>({ accion: 'aprobar', empresa, mes, n, total_cent: totalCent }, 'No se ha aprobado nada')
  if (!r?.frase) throw new Error('No se ha aprobado nada: el servidor no ha contestado con lo aprobado.')
  return r.frase
}

export const leerAprobadores = (empresa: string) => rpc<Aprobadores>('conta_cobro_aprobadores', { p_company: empresa })
export async function ponerAprobador(empresa: string, usuario: string): Promise<string> {
  return (await rpc<{ frase: string }>('conta_cobro_aprobador_poner', { p_company: empresa, p_user: usuario })).frase
}
export async function quitarAprobador(empresa: string, usuario: string): Promise<string> {
  return (await rpc<{ frase: string }>('conta_cobro_aprobador_quitar', { p_company: empresa, p_user: usuario })).frase
}

/** El historial de una cuota: lo que ya apuntaba el disparador de siempre, con antes y después. */
export async function leerCambiosDeCuota(cuenta: string, lineaId: string): Promise<CambioCuota[]> {
  const { data, error } = await tabla('conta_gestoria_cambio').select('cuando, quien_name, accion, antes, despues').eq('account_id', cuenta).eq('registro_id', lineaId).order('cuando', { ascending: false }).limit(15)
  if (error) throw new Error(mensaje('No se ha podido leer el historial de cambios', error))
  return ((data ?? []) as Fila[]).map((c) => ({ cuando: String(c.cuando), quien: (c.quien_name as string | null) ?? null, accion: String(c.accion), antes: (c.antes as Fila | null) ?? null, despues: (c.despues as Fila | null) ?? null }))
}
