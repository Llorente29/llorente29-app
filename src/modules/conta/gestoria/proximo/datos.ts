// src/modules/conta/gestoria/proximo/datos.ts
//
// PCO1 · Lo que lee «Cobros». SOLO LEE: ni una escritura ni una llamada a conta-cobro. Siempre por account_id y company_id (regla 9).
// Va en tres lecturas para que abra rápido (Julio, 31/12): lo que decide el mes, lo que hace la cifra, y lo que solo acompaña (la aprobación y
// quién cambió cada cuota), que llega después sin parar la pantalla.
// Columnas comprobadas contra las migraciones que las crean (regla 40): conta_gc_cobro, conta_gc_mandato, conta_recibo,
// conta_gestoria_cambio, conta_cobro_gocardless.
import { rpc, tabla } from '@/modules/conta/services/bd'
import { mesAnterior } from '../../../../../supabase/functions/_shared/cobro/recibo'
import type { ClienteGc, Pantalla, SuscripcionGc } from '../cuotas/cuotasDelMes'
import { leerFueraDelMes, type EstadoDeLaAprobacion, type FueraDelMes } from '../cuotas/datos'
import { leerTarifas } from '../g04/datos'
import { leerCobro } from '../g05/datos'
import type { CambioDeCuota, CargoGc, Nota } from './modelo'

type Fila = Record<string, unknown>
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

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

export interface DatosDelMes {
  cobraSumied: boolean; mesPreparado: boolean; leidoAt: string | null
  cargos: CargoGc[]; notas: Nota[]; fuera: FueraDelMes[]
}
export interface LoQueDecideElMes { susc: SuscripcionGc[]; conNotas: { mes: string; mandada: boolean }[] }

/**
 * Las suscripciones que pueden cobrar (activas o en pausa) y los meses con notas de Sumied desde el de hoy: con las suscripciones pausadas,
 * las notas dicen cuál es el próximo cobro. Las ya canceladas no se leen: son miles y lo que cobraron está en los cargos.
 */
export async function leerLoQueDecideElMes(cuenta: string, empresa: string, desde: string): Promise<LoQueDecideElMes> {
  const [susc, notas] = await Promise.all([
    todas((x, y) => tabla('conta_gc_suscripcion').select('gc_id, gc_cliente_id, nombre, proximo_cobro_importe, proximo_cobro_fecha, estado, intervalo, cada, importe, fin').eq('account_id', cuenta).eq('company_id', empresa)
      .in('estado', ['active', 'paused']).order('gc_id').range(x, y), 'las suscripciones de GoCardless'),
    todas((x, y) => tabla('conta_recibo').select('id, mes, gc_cobro_id, estado').eq('account_id', cuenta).eq('company_id', empresa).gte('mes', desde).neq('estado', 'cancelado').order('id').range(x, y), 'los meses con notas'),
  ])
  const num = (v: unknown) => (v == null ? null : Number(v))
  return {
    susc: susc.map((s) => ({ gcId: String(s.gc_id), gcClienteId: String(s.gc_cliente_id), nombre: String(s.nombre ?? ''), importe: num(s.proximo_cobro_importe), fecha: txt(s.proximo_cobro_fecha), estado: String(s.estado),
      intervalo: txt(s.intervalo), cada: num(s.cada), importeBase: num(s.importe), fin: txt(s.fin) })),
    conNotas: notas.map((r) => ({ mes: String(r.mes), mandada: !!txt(r.gc_cobro_id) })),
  }
}

/** La tarifa de cada cliente y los clientes de GoCardless. No depende del mes: al cambiarlo no se vuelve a leer. */
export async function leerTarifasYClientes(cuenta: string, empresa: string): Promise<{ pantalla: Pantalla; gcClientes: ClienteGc[] }> {
  const [pantalla, cli] = await Promise.all([
    leerTarifas(cuenta),
    todas((x, y) => tabla('conta_gc_cliente').select('gc_id, nombre, party_id').eq('account_id', cuenta).eq('company_id', empresa).order('gc_id').range(x, y), 'los clientes de GoCardless'),
  ])
  return { pantalla, gcClientes: cli.map((c) => ({ gcId: String(c.gc_id), nombre: txt(c.nombre), partyId: txt(c.party_id) })) }
}

/** El cliente de GoCardless de cada mandato, solo de los mandatos que tienen un cargo a la vista. */
async function clientesDeLosMandatos(cuenta: string, empresa: string, ids: readonly string[]): Promise<Map<string, string | null>> {
  const trozos = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100))
  const filas = (await Promise.all(trozos.map((t) => todas((x, y) => tabla('conta_gc_mandato').select('gc_id, gc_cliente_id').eq('account_id', cuenta).eq('company_id', empresa).in('gc_id', t).order('gc_id').range(x, y), 'los mandatos de GoCardless')))).flat()
  return new Map(filas.map((x) => [String(x.gc_id), txt(x.gc_cliente_id)]))
}

/** Lo que acompaña: el estado de la aprobación y quién cambió cada cuota. Ni una cifra depende de esto. */
export async function leerLoQueAcompana(cuenta: string, empresa: string, mes: string): Promise<{ aprobacion: EstadoDeLaAprobacion; cambios: CambioDeCuota[] }> {
  const [aprobacion, cambios] = await Promise.all([
    rpc<EstadoDeLaAprobacion>('conta_cuota_aprobacion_estado', { p_company: empresa, p_mes: mes }),
    todas((x, y) => tabla('conta_gestoria_cambio').select('id, antes, despues, cuando, quien_name').eq('account_id', cuenta).eq('tabla', 'conta_linea').eq('accion', 'cambio').eq('despues->>company_id', empresa)
      .gte('cuando', `${mesAnterior(mes)}-01`).order('cuando', { ascending: false }).order('id').range(x, y), 'los cambios de cuota'),
  ])
  return {
    aprobacion,
    // Solo los cambios de precio, del más nuevo al más antiguo.
    cambios: cambios.filter((c) => (c.antes as Fila | null)?.importe_propio !== (c.despues as Fila | null)?.importe_propio)
      .map((c) => { const n = c.despues as Fila; return { partyId: String(n.party_id), suscripcionId: txt(n.suscripcion_gc_id), cuando: String(c.cuando), quien: txt(c.quien_name) } }),
  }
}

export async function leerMes(cuenta: string, empresa: string, mes: string): Promise<DatosDelMes> {
  const antes = mesAnterior(mes)
  const [a, m] = mes.split('-').map(Number)
  const fin = new Date(Date.UTC(a!, m!, 0)).toISOString().slice(0, 10)
  const [cobro, [cargos, clienteDe], notas, conexion, fuera] = await Promise.all([
    leerCobro(cuenta, empresa, mes),
    todas((x, y) => tabla('conta_gc_cobro').select('gc_id, mandato_gc_id, suscripcion_gc_id, fecha, importe, descripcion, estado').eq('account_id', cuenta).eq('company_id', empresa)
      .gte('fecha', `${antes}-01`).lte('fecha', fin).order('gc_id').range(x, y), 'los cargos de GoCardless')
      .then(async (c) => [c, await clientesDeLosMandatos(cuenta, empresa, [...new Set(c.map((f) => txt(f.mandato_gc_id)).filter((m): m is string => !!m))])] as const),
    todas((x, y) => tabla('conta_recibo').select('id, party_id, mes, gc_cobro_id, cobrar_cent, lineas, estado, decision, parado, party(name)').eq('account_id', cuenta).eq('company_id', empresa)
      .in('mes', [antes, mes]).order('id').range(x, y), 'las notas de Sumied'),
    tabla('conta_cobro_gocardless').select('ultima_lectura_at').eq('account_id', cuenta).eq('company_id', empresa).order('ultima_lectura_at', { ascending: false, nullsFirst: false }).limit(1),
    leerFueraDelMes(cuenta, empresa, mes),
  ])
  if (conexion.error) throw new Error(`No se ha podido leer cuándo se leyó GoCardless: ${conexion.error.message}`)
  return {
    cobraSumied: cobro.conexion?.cobro_real === true, mesPreparado: !!cobro.mes?.preparado_at, leidoAt: txt(((conexion.data ?? []) as Fila[])[0]?.ultima_lectura_at),
    cargos: cargos.map((c) => ({ gcId: String(c.gc_id), gcClienteId: clienteDe.get(String(c.mandato_gc_id)) ?? null, suscripcionId: txt(c.suscripcion_gc_id), fecha: String(c.fecha),
      cent: Math.round(Number(c.importe ?? 0) * 100), concepto: String(c.descripcion ?? ''), estado: String(c.estado) })),
    notas: notas.map((r) => ({ partyId: String(r.party_id), cliente: String((r.party as { name?: string } | null)?.name ?? ''), mes: String(r.mes), gcCobroId: txt(r.gc_cobro_id),
      cobrarCent: r.cobrar_cent == null ? null : Number(r.cobrar_cent), estado: String(r.estado ?? ''), decision: String(r.decision ?? ''), parado: Array.isArray(r.parado) ? r.parado.map(String) : [],
      extras: (Array.isArray(r.lineas) ? (r.lineas as Fila[]) : []).filter((l) => l.extraId).map((l) => ({ concepto: txt(l.texto) ?? 'Trabajo extra', cent: Number(l.importeCent ?? 0) })) })),
    fuera,
  }
}
