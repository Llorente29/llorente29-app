// TE2 · Trabajos extra de un cliente. Lee con RLS y SIEMPRE por account_id (regla 9); escribe SOLO con las funciones de TE1 y TE2
// (conta_trabajo_extra_apuntar / _anular / _aprobar), nunca a mano en la tabla. Nombres comprobados contra pg_class y pg_proc (regla 40):
// conta_cargo_extra, conta_servicio, conta_precio, conta_gestoria_ajustes, party; funciones de las migraciones 20261220T0900 y 20261220T1030.
import { useQuery } from '@tanstack/react-query'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { PlazoFila } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'

type Fila = Record<string, unknown>
const COLS = 'id, party_id, mes, concepto, base_cent, total_cent, plazo, plazos, trabajo_id, servicio_id, pedido_por, estado_aprobacion, pausado_at, anulado_at'

const aPlazo = (x: Fila): PlazoFila => ({
  id: String(x.id), partyId: String(x.party_id), mes: String(x.mes), concepto: String(x.concepto), plazo: Number(x.plazo ?? 1), plazos: Number(x.plazos ?? 1),
  baseCent: Number(x.base_cent), totalCent: Number(x.total_cent), estadoAprobacion: (x.estado_aprobacion ?? 'no_hace_falta') as PlazoFila['estadoAprobacion'],
  pausado: !!x.pausado_at, anulado: !!x.anulado_at, trabajoId: (x.trabajo_id as string | null) ?? null, pedidoPor: (x.pedido_por as string | null) ?? null,
  servicioId: (x.servicio_id as string | null) ?? null,
})

export async function leerTrabajosExtra(cuenta: string, partyId: string): Promise<PlazoFila[]> {
  const r = await tabla('conta_cargo_extra').select(COLS).eq('account_id', cuenta).eq('party_id', partyId).limit(500)
  if (r.error) throw new Error(mensaje('No se han podido leer los trabajos extra', r.error as never))
  return ((r.data ?? []) as Fila[]).map(aPlazo)
}
export const useTrabajosExtra = (cuenta: string, partyId: string) =>
  useQuery({ queryKey: ['ficha-trabajos-extra', cuenta, partyId], queryFn: () => leerTrabajosExtra(cuenta, partyId), staleTime: 30_000 })

export interface ServicioExtra { id: string; nombre: string; precioCent: number | null }
export interface OpcionesExtra { servicios: ServicioExtra[]; ivaPct: number }

/** El catálogo de la empresa y, de cada servicio, su precio «cada vez» vigente (sin cliente) si lo tiene. */
export async function leerOpcionesExtra(cuenta: string, empresa: string): Promise<OpcionesExtra> {
  const [s, p, a] = await Promise.all([
    tabla('conta_servicio').select('id, nombre').eq('account_id', cuenta).eq('company_id', empresa).eq('activo', true).order('nombre').limit(1000),
    tabla('conta_precio').select('servicio_id, importe').eq('account_id', cuenta).eq('company_id', empresa).eq('periodo', 'vez').is('party_id', null).is('hasta', null).limit(1000),
    tabla('conta_gestoria_ajustes').select('iva_pct').eq('account_id', cuenta).eq('company_id', empresa).limit(1),
  ])
  for (const x of [s, p, a]) if (x.error) throw new Error(mensaje('No se han podido leer los servicios', x.error as never))
  const precio = new Map(((p.data ?? []) as Fila[]).map((x) => [String(x.servicio_id), x.importe == null ? null : Math.round(Number(x.importe) * 100)]))
  return {
    servicios: ((s.data ?? []) as Fila[]).map((x) => ({ id: String(x.id), nombre: String(x.nombre), precioCent: precio.get(String(x.id)) ?? null })),
    ivaPct: Number(((a.data ?? []) as Fila[])[0]?.iva_pct ?? 21),
  }
}
export const useOpcionesExtra = (cuenta: string, empresa: string | null) =>
  useQuery({ queryKey: ['ficha-opciones-extra', cuenta, empresa], queryFn: () => leerOpcionesExtra(cuenta, empresa!), enabled: !!empresa, staleTime: 60_000 })

export interface MediosExtra { disponibles: { medio: 'domiciliacion' | 'enlace'; ofrecido: boolean; llega_en?: string }[]; por_defecto: string | null; umbral_visto_bueno_cent: number; hay_aprobadores: boolean }
export const useMediosExtra = (empresa: string | null, partyId: string) =>
  useQuery({ queryKey: ['ficha-medios-extra', empresa, partyId], queryFn: () => rpc<MediosExtra>('conta_trabajo_extra_medios', { p_company: empresa, p_party: partyId }), enabled: !!empresa, staleTime: 60_000 })

export interface DatosApunte { empresa: string; partyId: string; servicioId: string | null; concepto: string; baseCent: number; forma: 'cuota' | 'plazos'; plazos: number; pedidoPor: string; clave: string }
export interface ResultadoApunte { trabajo_id: string; estado_aprobacion: string; frase: string; repetido: boolean }

export const apuntarTrabajoExtra = (d: DatosApunte) => rpc<ResultadoApunte>('conta_trabajo_extra_apuntar', {
  p_company: d.empresa, p_party: d.partyId, p_servicio: d.servicioId, p_concepto: d.concepto, p_base_cent: d.baseCent, p_forma: d.forma,
  p_plazos: d.forma === 'cuota' ? 1 : d.plazos, p_primer_mes: null, p_pedido_por: d.pedidoPor.trim() || null, p_medio: 'domiciliacion', p_clave: d.clave,
})
export const quitarTrabajoExtra = (trabajoId: string, motivo: string | null) => rpc<{ frase: string }>('conta_trabajo_extra_anular', { p_trabajo: trabajoId, p_motivo: motivo })
export const decidirTrabajoExtra = (trabajoId: string, si: boolean, motivo: string | null) => rpc<{ frase: string }>('conta_trabajo_extra_aprobar', { p_trabajo: trabajoId, p_si: si, p_motivo: motivo })

/** La bandeja «Por aprobar»: los plazos pendientes de la cuenta, con el nombre del cliente. */
export async function leerPorAprobar(cuenta: string, empresa: string): Promise<{ filas: PlazoFila[]; clientes: Record<string, string> }> {
  const r = await tabla('conta_cargo_extra').select(COLS).eq('account_id', cuenta).eq('company_id', empresa).eq('estado_aprobacion', 'pendiente').is('anulado_at', null).limit(500)
  if (r.error) throw new Error(mensaje('No se han podido leer los trabajos por aprobar', r.error as never))
  const filas = ((r.data ?? []) as Fila[]).map(aPlazo)
  const ids = [...new Set(filas.map((f) => f.partyId!))]
  const clientes: Record<string, string> = {}
  if (ids.length > 0) {
    const n = await tabla('party').select('id, name').eq('account_id', cuenta).in('id', ids)
    if (n.error) throw new Error(mensaje('No se han podido leer los clientes', n.error as never))
    for (const x of (n.data ?? []) as Fila[]) clientes[String(x.id)] = String(x.name)
  }
  return { filas, clientes }
}
export const usePorAprobar = (cuenta: string, empresa: string | null) =>
  useQuery({ queryKey: ['trabajos-extra-por-aprobar', cuenta, empresa], queryFn: () => leerPorAprobar(cuenta, empresa!), enabled: !!empresa, staleTime: 15_000 })
