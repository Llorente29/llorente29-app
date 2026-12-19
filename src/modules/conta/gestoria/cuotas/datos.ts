// src/modules/conta/gestoria/cuotas/datos.ts
//
// CUO1 · Lo que lee y hace «Lo que se cobrará en {mes}». Lee la pantalla de Clientes (la misma de G04: tarifa, líneas y fiscal)
// y las suscripciones de GoCardless de la empresa (conta_gc_suscripcion y conta_gc_cliente, siempre por account_id y company_id,
// regla 9). Escribe SOLO por conta_cobro_igualar_cuotas (20261219T2300_…_cuo1): una persona administradora o encargada, con
// lo que ve en pantalla como comprobación. Nombres de la base comprobados contra pg_class y pg_proc (regla 40).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { leerClientes, type DatosClientes } from '../g04/datos'
import type { ClienteGc, Pantalla, SuscripcionGc } from './cuotasDelMes'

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
    todas((a, b) => tabla('conta_gc_suscripcion').select('gc_id, gc_cliente_id, nombre, proximo_cobro_importe, proximo_cobro_fecha, estado').eq('account_id', cuenta).eq('company_id', empresa).order('gc_id').range(a, b), 'las suscripciones de GoCardless'),
    todas((a, b) => tabla('conta_gc_cliente').select('gc_id, nombre, party_id').eq('account_id', cuenta).eq('company_id', empresa).order('gc_id').range(a, b), 'los clientes de GoCardless'),
  ])
  return {
    pantalla: aPantalla(d),
    susc: susc.map((s) => ({ gcId: String(s.gc_id), gcClienteId: String(s.gc_cliente_id), nombre: String(s.nombre ?? ''), importe: s.proximo_cobro_importe == null ? null : Number(s.proximo_cobro_importe),
      fecha: (s.proximo_cobro_fecha as string | null) ?? null, estado: String(s.estado) })),
    gcClientes: cli.map((c) => ({ gcId: String(c.gc_id), nombre: (c.nombre as string | null) ?? null, partyId: (c.party_id as string | null) ?? null })),
  }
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

// ── CUO2 · Aprobar las cuotas del mes con candado ──────────────────────────────────────────────────────────────────────────────
// Lee y escribe SOLO por funciones (supabase/migrations/20261220T0010_iptorq_cuo2_aprobar_cuotas.sql): conta_cuota_aprobar_vista,
// conta_cuota_aprobar, conta_cobro_aprobadores, conta_cobro_aprobador_poner y _quitar. El historial lee conta_gestoria_cambio
// (columnas: registro_id, accion, antes, despues, quien_name, cuando; regla 40, comprobadas contra la migración g01).
export type EstadoAprobacion = 'aprobada' | 'cambiada' | 'sin_aprobar'
export interface ProblemaAprobar { linea_id: string | null; cliente: string | null; concepto: string | null; motivo: string }
export interface VistaAprobacion {
  mes: string; n: number; total_cent: number; problemas: ProblemaAprobar[]; aprobable: boolean
  hay_aprobadores: boolean; soy_aprobador: boolean; aprobadores: string[]
  aprobacion: { id: string; aprobada_at: string; por: string | null; n: number; total_cent: number } | null
  estados: Record<string, EstadoAprobacion>; cambiadas: number
}
export interface Aprobadores {
  soy_admin: boolean
  aprobadores: { user_id: string; nombre: string; desde: string; por: string | null }[]
  candidatos: { user_id: string; nombre: string; rol: string }[]
}
export interface CambioCuota { cuando: string; quien: string | null; accion: string; antes: Fila | null; despues: Fila | null }

export const leerAprobacion = (empresa: string, mes: string) => rpc<VistaAprobacion>('conta_cuota_aprobar_vista', { p_company: empresa, p_mes: mes })

/** Aprueba con lo que la persona vio y confirmó (n y total): el servidor lo recomputa y no aprueba si no coincide. Devuelve la frase con contenido (regla 8). */
export async function aprobarCuotas(empresa: string, mes: string, n: number, totalCent: number): Promise<string> {
  const r = await rpc<{ frase?: string } | null>('conta_cuota_aprobar', { p_company: empresa, p_mes: mes, p_n: n, p_total_cent: totalCent })
  if (!r?.frase) throw new Error(mensaje('No se han podido aprobar las cuotas', null))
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
