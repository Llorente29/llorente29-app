// src/modules/conta/gestoria/proximo/datos.ts
//
// PCO1 · Lo que lee «Cobros». SOLO LEE: ni una escritura ni una llamada a conta-cobro. Siempre por account_id y company_id (regla 9).
// Columnas comprobadas contra las migraciones que las crean (regla 40): conta_gc_cobro, conta_gc_mandato, conta_recibo,
// conta_gestoria_cambio, conta_cobro_gocardless.
import { rpc, tabla } from '@/modules/conta/services/bd'
import { mesAnterior } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { leerCuotas, leerFueraDelMes, type DatosCuotas, type EstadoDeLaAprobacion, type FueraDelMes } from '../cuotas/datos'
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
  cargos: CargoGc[]; notas: Nota[]; fuera: FueraDelMes[]; cambios: CambioDeCuota[]; aprobacion: EstadoDeLaAprobacion
}

/** Las tarifas, las cuotas y las suscripciones (no dependen del mes). */
export const leerBase = (cuenta: string, empresa: string): Promise<DatosCuotas> => leerCuotas(cuenta, empresa)

/** Los meses con notas de Sumied desde el de hoy: con las suscripciones pausadas, son los que dicen cuál es el próximo cobro. */
export async function leerMesesConNotas(cuenta: string, empresa: string, desde: string): Promise<{ mes: string; mandada: boolean }[]> {
  const f = await todas((x, y) => tabla('conta_recibo').select('id, mes, gc_cobro_id, estado').eq('account_id', cuenta).eq('company_id', empresa).gte('mes', desde).neq('estado', 'cancelado').order('id').range(x, y), 'los meses con notas')
  return f.map((r) => ({ mes: String(r.mes), mandada: !!txt(r.gc_cobro_id) }))
}

export async function leerMes(cuenta: string, empresa: string, mes: string): Promise<DatosDelMes> {
  const antes = mesAnterior(mes)
  const [a, m] = mes.split('-').map(Number)
  const fin = new Date(Date.UTC(a!, m!, 0)).toISOString().slice(0, 10)
  const [cobro, cargos, mandatos, notas, cambios, conexion, fuera, aprobacion] = await Promise.all([
    leerCobro(cuenta, empresa, mes),
    todas((x, y) => tabla('conta_gc_cobro').select('gc_id, mandato_gc_id, suscripcion_gc_id, fecha, importe, descripcion, estado').eq('account_id', cuenta).eq('company_id', empresa)
      .gte('fecha', `${antes}-01`).lte('fecha', fin).order('gc_id').range(x, y), 'los cargos de GoCardless'),
    todas((x, y) => tabla('conta_gc_mandato').select('gc_id, gc_cliente_id').eq('account_id', cuenta).eq('company_id', empresa).order('gc_id').range(x, y), 'los mandatos de GoCardless'),
    todas((x, y) => tabla('conta_recibo').select('id, party_id, mes, gc_cobro_id, cobrar_cent, lineas, estado, decision, parado, party(name)').eq('account_id', cuenta).eq('company_id', empresa)
      .in('mes', [antes, mes]).order('id').range(x, y), 'las notas de Sumied'),
    todas((x, y) => tabla('conta_gestoria_cambio').select('id, antes, despues, cuando, quien_name').eq('account_id', cuenta).eq('tabla', 'conta_linea').eq('accion', 'cambio')
      .gte('cuando', `${antes}-01`).order('cuando', { ascending: false }).order('id').range(x, y), 'los cambios de cuota'),
    tabla('conta_cobro_gocardless').select('ultima_lectura_at').eq('account_id', cuenta).eq('company_id', empresa).order('ultima_lectura_at', { ascending: false, nullsFirst: false }).limit(1),
    leerFueraDelMes(cuenta, empresa, mes),
    rpc<EstadoDeLaAprobacion>('conta_cuota_aprobacion_estado', { p_company: empresa, p_mes: mes }),
  ])
  if (conexion.error) throw new Error(`No se ha podido leer cuándo se leyó GoCardless: ${conexion.error.message}`)
  const clienteDe = new Map(mandatos.map((x) => [String(x.gc_id), txt(x.gc_cliente_id)]))
  return {
    cobraSumied: cobro.conexion?.cobro_real === true, mesPreparado: !!cobro.mes?.preparado_at, leidoAt: txt(((conexion.data ?? []) as Fila[])[0]?.ultima_lectura_at),
    cargos: cargos.map((c) => ({ gcId: String(c.gc_id), gcClienteId: clienteDe.get(String(c.mandato_gc_id)) ?? null, suscripcionId: txt(c.suscripcion_gc_id), fecha: String(c.fecha),
      cent: Math.round(Number(c.importe ?? 0) * 100), concepto: String(c.descripcion ?? ''), estado: String(c.estado) })),
    notas: notas.map((r) => ({ partyId: String(r.party_id), cliente: String((r.party as { name?: string } | null)?.name ?? ''), mes: String(r.mes), gcCobroId: txt(r.gc_cobro_id),
      cobrarCent: r.cobrar_cent == null ? null : Number(r.cobrar_cent), estado: String(r.estado ?? ''), decision: String(r.decision ?? ''), parado: Array.isArray(r.parado) ? r.parado.map(String) : [],
      extras: (Array.isArray(r.lineas) ? (r.lineas as Fila[]) : []).filter((l) => l.extraId).map((l) => ({ concepto: txt(l.texto) ?? 'Trabajo extra', cent: Number(l.importeCent ?? 0) })) })),
    // Solo los cambios de precio de una cuota de esta empresa, del más nuevo al más antiguo.
    cambios: cambios.filter((c) => { const v = c.antes as Fila | null; const n = c.despues as Fila | null; return n?.company_id === empresa && v?.importe_propio !== n?.importe_propio })
      .map((c) => { const n = c.despues as Fila; return { partyId: String(n.party_id), suscripcionId: txt(n.suscripcion_gc_id), cuando: String(c.cuando), quien: txt(c.quien_name) } }),
    fuera, aprobacion,
  }
}
