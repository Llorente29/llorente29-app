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
