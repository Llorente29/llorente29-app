// src/modules/conta/gestoria/cuotas/datos.ts
//
// CUO1 · Lo que lee y hace «Lo que se cobrará en {mes}». Lee la pantalla de Clientes (la misma de G04: tarifa, líneas y fiscal)
// y las suscripciones de GoCardless de la empresa (conta_gc_suscripcion y conta_gc_cliente, siempre por account_id y company_id,
// regla 9). Escribe SOLO por conta_cobro_igualar_cuotas (20261219T2300_…_cuo1): una persona administradora o encargada, con
// lo que ve en pantalla como comprobación. Nombres de la base comprobados contra pg_class y pg_proc (regla 40).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { supabase } from '@/lib/supabase'
import { leerTarifas } from '../g04/datos'
import { resumirMesGc, type CargoSueltoGc, type ClienteGc, type MesAnteriorGc, type Pantalla, type SuscripcionGc } from './cuotasDelMes'
import type { NotaConCargo } from './trasPausa'
import { mesAnterior } from '../../../../../supabase/functions/_shared/cobro/recibo'

type Fila = Record<string, unknown>

export interface DatosCuotas { pantalla: Pantalla; susc: SuscripcionGc[]; gcClientes: ClienteGc[] }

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
    leerTarifas(cuenta), // sin las cifras del cobro ni del banco: aquí no se usan y son lo que más tarda
    todas((a, b) => tabla('conta_gc_suscripcion').select('gc_id, gc_cliente_id, nombre, proximo_cobro_importe, proximo_cobro_fecha, estado, intervalo, cada, importe, fin').eq('account_id', cuenta).eq('company_id', empresa).order('gc_id').range(a, b), 'las suscripciones de GoCardless'),
    todas((a, b) => tabla('conta_gc_cliente').select('gc_id, nombre, party_id').eq('account_id', cuenta).eq('company_id', empresa).order('gc_id').range(a, b), 'los clientes de GoCardless'),
  ])
  return {
    pantalla: d,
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

/** PREV5 · Las notas del mes con su cargo (conta_recibo) y las de los trabajos extra que se cobran aparte (conta_extra_nota con el cargo ese mes). */
export async function leerNotasDelMes(cuenta: string, empresa: string, mes: string): Promise<NotaConCargo[]> {
  const [a, m] = mes.split('-').map(Number)
  const [rs, xs] = await Promise.all([
    todas((x, y) => tabla('conta_recibo').select('id, party_id, numero, gc_cobro_id, cobrar_cent, total_cent, cargo_el, anulada_motivo, party(name)').eq('account_id', cuenta).eq('company_id', empresa).eq('mes', mes).order('id').range(x, y), 'las notas del mes'),
    todas((x, y) => tabla('conta_extra_nota').select('id, party_id, numero, gc_cobro_id, total_cent, cargo_el, anulada_motivo, cargo_extra_id, party(name)').eq('account_id', cuenta).eq('company_id', empresa)
      .gte('cargo_el', `${mes}-01`).lte('cargo_el', new Date(Date.UTC(a!, m!, 0)).toISOString().slice(0, 10)).order('id').range(x, y), 'las notas de los trabajos extra'),
  ])
  return [...rs, ...xs].map((r) => ({ partyId: String(r.party_id), cliente: String((r.party as { name?: string } | null)?.name ?? 'Cliente sin nombre'), numero: (r.numero as string | null) ?? null, gcCobroId: (r.gc_cobro_id as string | null) ?? null,
    cent: Number(r.cobrar_cent ?? r.total_cent ?? 0), cargoEl: (r.cargo_el as string | null) ?? null, anulada: r.anulada_motivo != null, extraId: (r.cargo_extra_id as string | undefined) ?? null }))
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
export interface ClienteParaAprobar { party_id: string; cliente: string; cobrar_cent: number; gc_cent: number | null; pausada: boolean; conceptos: string[]
  /** CUO4 · Sus cargos sueltos (o atrasados) de GoCardless y sus trabajos extra, y el total de todo. */
  sueltos?: { gc_id: string; tipo: string; cent: number; fecha: string | null; concepto: string }[]; extras?: { id: string; concepto: string; cent: number; forma: string }[]; total_cent?: number }
export interface ParteDelTotal { n: number; cent: number }
/** CUO4 · Todo lo que se cobra: cuotas, cargos sueltos y trabajos extra. */
export interface DesgloseDelCobro { cuotas: ParteDelTotal; sueltos: ParteDelTotal; extras: ParteDelTotal }
/** Lo que se aprobaría ahora (conta-cobro). */
export interface ParaAprobar { n: number; n_cuotas: number; total_cent: number; problemas: ProblemaAprobar[]; fuera: ProblemaAprobar[]; pausada: boolean; clientes: ClienteParaAprobar[]
  /** EP1 · Hay que mirarlo antes de aprobar, pero no lo impide: un cargo suelto que repite la cuota (al enviar se para solo ese cliente). */
  avisos?: ProblemaAprobar[]
  /** n: clientes; n_cargos: cuotas + sueltos + extras. Lo mismo que cuenta la cabecera de «Lo previsto del mes» (sin los dejados fuera). */
  n_cargos?: number; comparada?: boolean; desglose?: DesgloseDelCobro; extras_esperan?: number }
export interface CambioTrasAprobar { cuando: string; quien: string | null; origen: string; tabla: string; party_id: string | null; cliente: string | null; motivo: string | null }
/** Lo ya aprobado y quién aprueba (la base). Los estados van por cliente (party_id). */
export interface EstadoDeLaAprobacion {
  /** CUO4 · Aquí no sale nada sin aprobar, haya o no quien apruebe (conta_cobro_exige_aprobacion). */
  exige?: boolean
  mes: string; hay_aprobadores: boolean; soy_aprobador: boolean; aprobadores: string[]
  aprobacion: { id: string; aprobada_at: string; por: string | null; n: number; n_cuotas: number; total_cent: number; desglose?: DesgloseDelCobro | null } | null
  estados: Record<string, EstadoAprobacion>; frenan: number; cambios: CambioTrasAprobar[]
}
/** para: lo que se aprobaría (null si nadie aprueba aún o si no se ha podido calcular; paraError dice por qué). */
export interface VistaAprobacion extends EstadoDeLaAprobacion { para: ParaAprobar | null; paraError: string | null; /** PAP1 · Null si no se ha podido leer (quienError dice por qué) o si la base aún no lo tiene. */ quien?: QuienPrepara | null; quienError?: string | null }
/** PAP1 · Quién ha cambiado lo que se cobra desde la última aprobación, y la petición de aprobarlo (conta_cobro_quien_prepara). */
export interface QuienPrepara {
  cambios: { cuando: string; quien: string | null; mio: boolean; cliente: string | null; que: string; /** BS2 · Dónde se hizo: en la pestaña de Bitrix o en Sumied. */ donde?: 'Bitrix' | 'Sumied' }[]; n: number; mios: number
  peticion: { id: string; por: string | null; mia: boolean; cuando: string; nota: string | null; n: number; total_cent: number } | null
  devuelta: { por: string | null; cuando: string; motivo: string } | null
  aprobada: { misma_persona: boolean; cambios: number; propios: number; pedida_por: string | null } | null
  puedo_pedir: boolean
}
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

/** Lo ya aprobado siempre; lo que se aprobaría, si alguien aprueba en la empresa o si se exige (así se ve qué falta aunque nadie tenga aún el permiso). Si eso falla (p. ej. quien no prepara el cobro), la
 *  pantalla sigue: el fallo se queda en el bloque de aprobar. */
export async function leerAprobacion(empresa: string, mes: string): Promise<VistaAprobacion> {
  const pideQuien = leerQuienPrepara(empresa, mes)
  const base = await rpc<EstadoDeLaAprobacion>('conta_cuota_aprobacion_estado', { p_company: empresa, p_mes: mes })
  const estado = { ...base, ...(await pideQuien) }
  if (!estado.hay_aprobadores && !estado.exige) return { ...estado, para: null, paraError: null }
  try {
    return { ...estado, para: await cobro<ParaAprobar>({ accion: 'aprobar_vista', empresa, mes }, 'No se ha podido calcular lo que se aprueba'), paraError: null }
  } catch (e) {
    return { ...estado, para: null, paraError: e instanceof Error ? e.message : String(e) }
  }
}

/** No para la pantalla: sin esto se aprueba igual. Nunca rechaza. */
async function leerQuienPrepara(empresa: string, mes: string): Promise<{ quien: QuienPrepara | null; quienError: string | null }> {
  try { return { quien: await rpc<QuienPrepara>('conta_cobro_quien_prepara', { p_company: empresa, p_mes: mes }), quienError: null } } catch (e) {
    return { quien: null, quienError: e instanceof Error ? e.message : String(e) }
  }
}
export async function pedirAprobacion(empresa: string, mes: string, n: number, totalCent: number, nota: string): Promise<string> {
  return (await rpc<{ frase: string }>('conta_cobro_pedir', { p_company: empresa, p_mes: mes, p_n: n, p_total_cent: totalCent, p_nota: nota.trim() || null })).frase
}
export async function contestarPeticion(id: string, que: 'devolver' | 'retirar', motivo: string): Promise<string> {
  return (await rpc<{ frase: string }>('conta_cobro_peticion_contestar', { p_id: id, p_que: que, p_motivo: motivo.trim() || null })).frase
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

// ── PREV2 · «Dejar fuera este mes» con motivo ───────────────────────────────────────────────────────────────────────────────────
// Lo apunta conta_cobro_fuera_mes (20261221T2000_p2f9ka_prev2_dejar_fuera), que se escribe SOLO por conta_previsto_dejar_fuera y
// conta_previsto_volver_incluir (persona administradora o encargada). Con recibo del mes (cobro desde Sumied) usa la decisión «este mes no» de CB2;
// en QBO la vuelta sola de la emisión no le emite la factura. GoCardless sigue cobrando salvo que se pause la suscripción. Nombres comprobados
// contra pg_class y pg_proc (regla 40).
export interface FueraDelMes { partyId: string; motivo: string; por: string | null; cuando: string }

/** Los clientes dejados fuera de ese mes en esa empresa (solo las filas vivas, regla 9: por cuenta y empresa). */
export async function leerFueraDelMes(cuenta: string, empresa: string, mes: string): Promise<FueraDelMes[]> {
  const { data, error } = await tabla('conta_cobro_fuera_mes').select('party_id, motivo, por_name, creada_at').eq('account_id', cuenta).eq('company_id', empresa).eq('mes', mes).is('vuelto_at', null)
  if (error) throw new Error(mensaje('No se han podido leer los clientes dejados fuera', error))
  return ((data ?? []) as Fila[]).map((x) => ({ partyId: String(x.party_id), motivo: String(x.motivo), por: (x.por_name as string | null) ?? null, cuando: String(x.creada_at) }))
}

/** Deja fuera a uno o varios clientes con el mismo motivo. Devuelve la frase con contenido (regla 8); si alguno falla, dice cuáles se hicieron y cuál no. */
export async function dejarFueraDelMes(empresa: string, mes: string, clientes: readonly { partyId: string; nombre: string }[], motivo: string): Promise<string> {
  const frases: string[] = []
  for (const c of clientes) {
    try {
      const r = await rpc<{ frase?: string } | null>('conta_previsto_dejar_fuera', { p_company: empresa, p_mes: mes, p_party: c.partyId, p_motivo: motivo })
      frases.push(r?.frase ?? `${c.nombre} se queda fuera de ${mes}: ${motivo}.`)
    } catch (e) {
      const hechos = frases.length ? ` Ya quedaron fuera ${frases.length}: ${clientes.slice(0, frases.length).map((x) => x.nombre).join(', ')}.` : ''
      throw new Error(`No se ha dejado fuera a ${c.nombre}: ${e instanceof Error ? e.message : String(e)}.${hechos}`, { cause: e })
    }
  }
  return clientes.length === 1 ? frases[0] : `${clientes.length} clientes se quedan fuera de ${mes}: ${motivo}. GoCardless sigue cobrando sus suscripciones salvo que las pauses.`
}

export async function volverAIncluirEnElMes(empresa: string, mes: string, partyId: string): Promise<string> {
  const r = await rpc<{ frase?: string } | null>('conta_previsto_volver_incluir', { p_company: empresa, p_mes: mes, p_party: partyId })
  if (!r?.frase) throw new Error('No se ha vuelto a incluir: la base no ha contestado con lo hecho.')
  return r.frase
}
