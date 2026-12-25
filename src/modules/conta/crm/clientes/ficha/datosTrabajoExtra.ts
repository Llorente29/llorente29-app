// TE2 · Trabajos extra de un cliente. Lee con RLS y SIEMPRE por account_id (regla 9); escribe SOLO con las funciones de TE1 y TE2
// (conta_trabajo_extra_apuntar / _anular / _aprobar), nunca a mano en la tabla. Nombres comprobados contra pg_class y pg_proc (regla 40):
// conta_cargo_extra, conta_servicio, conta_precio, conta_gestoria_ajustes, conta_cobro_dia_cargo, conta_cobro_mes, conta_cobro_fuera_mes, conta_recibo, conta_cuota_aprobacion, party; funciones de las migraciones 20261220T0900 y 20261220T1030.
import { useQuery } from '@tanstack/react-query'
import { hayBase, mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { supabase } from '@/lib/supabase'
import type { CalendarioCobro, NotaExtra, OperacionesCobro, PlazoFila, Respuesta } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'

type Fila = Record<string, unknown>
const COLS = 'id, party_id, mes, concepto, base_cent, total_cent, plazo, plazos, trabajo_id, servicio_id, pedido_por, estado_aprobacion, pausado_at, anulado_at, forma, medio'

const aPlazo = (x: Fila): PlazoFila => ({
  id: String(x.id), partyId: String(x.party_id), mes: String(x.mes), concepto: String(x.concepto), plazo: Number(x.plazo ?? 1), plazos: Number(x.plazos ?? 1),
  baseCent: Number(x.base_cent), totalCent: Number(x.total_cent), estadoAprobacion: (x.estado_aprobacion ?? 'no_hace_falta') as PlazoFila['estadoAprobacion'],
  pausado: !!x.pausado_at, anulado: !!x.anulado_at, trabajoId: (x.trabajo_id as string | null) ?? null, pedidoPor: (x.pedido_por as string | null) ?? null,
  servicioId: (x.servicio_id as string | null) ?? null,
  forma: (x.forma ?? 'cuota') as PlazoFila['forma'], medio: (x.medio ?? 'domiciliacion') as PlazoFila['medio'],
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

/** De qué depende en qué mes puede entrar: el día de cargo, los meses ya preparados, las notas del cliente, los meses en que está fuera y lo ya aprobado. Desde el mes `desde`. */
export async function leerCalendarioCobro(cuenta: string, empresa: string, partyId: string, desde: string): Promise<CalendarioCobro> {
  const [a, d, m, n, fu, ap] = await Promise.all([
    tabla('conta_gestoria_ajustes').select('dia_cargo').eq('account_id', cuenta).eq('company_id', empresa).limit(1),
    tabla('conta_cobro_dia_cargo').select('dia').eq('account_id', cuenta).eq('company_id', empresa).eq('party_id', partyId).limit(1),
    tabla('conta_cobro_mes').select('mes, cargo_el').eq('account_id', cuenta).eq('company_id', empresa).gte('mes', desde).limit(100),
    tabla('conta_recibo').select('mes, numero, estado, decision').eq('account_id', cuenta).eq('company_id', empresa).eq('party_id', partyId).gte('mes', desde).limit(100),
    tabla('conta_cobro_fuera_mes').select('mes').eq('account_id', cuenta).eq('company_id', empresa).eq('party_id', partyId).is('vuelto_at', null).gte('mes', desde).limit(100),
    tabla('conta_cuota_aprobacion').select('mes').eq('account_id', cuenta).eq('company_id', empresa).eq('estado', 'vigente').gte('mes', desde).limit(100),
  ])
  for (const x of [a, d, m, n, fu, ap]) if (x.error) throw new Error(mensaje('No se ha podido leer en qué meses se puede cobrar', x.error as never))
  const dia = ((d.data ?? []) as Fila[])[0]?.dia
  return {
    diaPropio: dia == null ? null : Number(dia), diaEmpresa: Number(((a.data ?? []) as Fila[])[0]?.dia_cargo ?? 4),
    cargoDelMes: Object.fromEntries(((m.data ?? []) as Fila[]).filter((x) => x.cargo_el).map((x) => [String(x.mes), String(x.cargo_el)])),
    notas: ((n.data ?? []) as Fila[]).map((x) => ({ mes: String(x.mes), numero: (x.numero as string | null) ?? null, estado: String(x.estado), decision: (x.decision as string | null) ?? null })),
    fuera: ((fu.data ?? []) as Fila[]).map((x) => String(x.mes)),
    aprobados: ((ap.data ?? []) as Fila[]).map((x) => String(x.mes)),
  }
}
export const useCalendarioCobro = (cuenta: string, empresa: string | null, partyId: string, desde: string, abierto: boolean) =>
  useQuery({ queryKey: ['ficha-calendario-cobro', cuenta, empresa, partyId, desde], queryFn: () => leerCalendarioCobro(cuenta, empresa!, partyId, desde), enabled: !!empresa && abierto, staleTime: 15_000 })

export interface DatosApunte { empresa: string; partyId: string; servicioId: string | null; concepto: string; baseCent: number; forma: 'cuota' | 'plazos' | 'aparte'; plazos: number; /** AAAA-MM en que entra (el primero, si va en plazos); null en «ahora, aparte». */ primerMes: string | null; pedidoPor: string; clave: string; medio: 'domiciliacion' | 'enlace' }
export interface ResultadoApunte { trabajo_id: string; estado_aprobacion: string; frase: string; repetido: boolean; plazos?: { mes: string; nota?: string | null }[] }

export const apuntarTrabajoExtra = (d: DatosApunte) => rpc<ResultadoApunte>('conta_trabajo_extra_apuntar', {
  p_company: d.empresa, p_party: d.partyId, p_servicio: d.servicioId, p_concepto: d.concepto, p_base_cent: d.baseCent, p_forma: d.forma,
  p_plazos: d.forma === 'plazos' ? d.plazos : 1, p_primer_mes: d.forma === 'aparte' ? null : d.primerMes, p_pedido_por: d.pedidoPor.trim() || null, p_medio: d.medio, p_clave: d.clave,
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

// ── TE3e · La nota propia (conta_extra_notas, conta_extra_nota_emitir y las funciones conta-cobro-aviso / conta-cobro, acciones extra_*) ──
export async function leerNotasExtra(empresa: string, partyId: string): Promise<NotaExtra[]> {
  const filas = await rpc<Fila[]>('conta_extra_notas', { p_company: empresa, p_party: partyId })
  return (filas ?? []).map((x) => ({
    id: String(x.id), numero: (x.numero as string | null) ?? null, concepto: String(x.concepto), totalCent: Number(x.total_cent), medio: x.medio as NotaExtra['medio'],
    cargoEl: (x.cargo_el as string | null) ?? null, estado: x.estado as NotaExtra['estado'], factura: (x.factura as string | null) ?? null,
    ultimo: ((x.ultimo_evento as Fila | null)?.frase as string | undefined) ?? null,
  }))
}
export const useNotasExtra = (empresa: string | null, partyId: string) =>
  useQuery({ queryKey: ['ficha-notas-extra', empresa, partyId], queryFn: () => leerNotasExtra(empresa!, partyId), enabled: !!empresa, staleTime: 15_000 })

async function llamar(funcion: 'conta-cobro' | 'conta-cobro-aviso', cuerpo: Fila): Promise<Respuesta> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke(funcion, { body: cuerpo })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const c = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
    throw new Error(typeof c?.error === 'string' ? c.error : error.message)
  }
  const d = (data ?? {}) as Fila
  return { ok: d.ok === true, texto: String(d.texto ?? d.error ?? 'Sin respuesta.'), salio: Number(d.enviados ?? 0) > 0 }
}

export const probarAvisoExtra = (empresa: string, nota: string) => llamar('conta-cobro-aviso', { accion: 'extra_prueba', empresa, nota })

export const operacionesDeCobro = (empresa: string, nota: NotaExtra): OperacionesCobro => ({
  emitir: async () => {
    const r = await rpc<{ frase: string; cargo_el: string | null }>('conta_extra_nota_emitir', { p_nota: nota.id, p_total_cent: nota.totalCent })
    return { frase: r.frase, cargoEl: r.cargo_el }
  },
  puedeCargar: () => llamar('conta-cobro', { accion: 'extra_puede', empresa }),
  avisar: () => llamar('conta-cobro-aviso', { accion: 'extra_enviar', empresa, nota: nota.id, confirmar: true }),
  cargar: (cargoEl) => llamar('conta-cobro', { accion: 'extra_enviar', empresa, nota: nota.id, confirmar: { cent: nota.totalCent, cargo_el: cargoEl } }),
})

/** Las empresas que le cobran a un cliente (para el botón fuera de la ficha). */
export async function leerEmpresasDeCobro(cuenta: string, partyId: string): Promise<{ id: string; nombre: string }[]> {
  const r = await tabla('conta_cobro_cliente').select('company_id').eq('account_id', cuenta).eq('party_id', partyId).limit(50)
  if (r.error) throw new Error(mensaje('No se ha podido leer quién le cobra', r.error as never))
  const ids = [...new Set(((r.data ?? []) as Fila[]).map((x) => String(x.company_id)))]
  if (ids.length === 0) return []
  const c = await tabla('company').select('id, legal_name, trade_name').eq('account_id', cuenta).in('id', ids)
  if (c.error) throw new Error(mensaje('No se han podido leer las empresas', c.error as never))
  return ((c.data ?? []) as Fila[]).map((x) => ({ id: String(x.id), nombre: String(x.trade_name || x.legal_name) }))
}

/** El cliente de un registro del CRM (el de la tarea). */
export async function leerClienteDeRegistro(cuenta: string, registro: string): Promise<string | null> {
  const r = await tabla('conta_crm_registro').select('party_id').eq('account_id', cuenta).eq('id', registro).maybeSingle()
  if (r.error) throw new Error(mensaje('No se ha podido leer el cliente de la tarea', r.error as never))
  return ((r.data as Fila | null)?.party_id as string | null) ?? null
}
