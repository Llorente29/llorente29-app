// C7b3 · Lectura de la conversación del cobro de un cliente. SOLO select, con RLS y SIEMPRE account_id (regla 9).
// Tablas y columnas (regla 40; migraciones g05_cobro_base, c1_nota_de_cargo, recobro y c5_factura_al_cobrar):
// conta_recibo(id, mes, numero, invoice_id, party_id), conta_recibo_control(id, mes, party_id), conta_recibo_evento(id, recibo_id, tipo, texto, quien_name, cuando),
// conta_recobro_aviso(id, recibo_id, n, para, asunto, estado, quien_nombre, creado_at), conta_recobro_suspension(id, recibo_id, para, asunto, estado,
// quien_nombre, creado_at), conta_factura_envio(id, invoice_id, para, asunto, estado, quien_nombre, creado_at), customer_invoice(id, number_text).
import { useQuery } from '@tanstack/react-query'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import { EVENTOS_EN_CONVERSACION, momentosDeCobro, type DatosConversacionCobro } from '@/modules/conta/crm/clientes/ficha/modeloConversacionCobro'
import type { Momento } from '@/modules/conta/crm/clientes/ficha/modelo'

type Fila = Record<string, unknown>
const s = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
function ok(r: { data: unknown; error: unknown }, que: string): Fila[] {
  if (r.error) throw new Error(mensaje(`No se ha podido leer ${que}`, r.error as never))
  return (r.data ?? []) as Fila[]
}

export async function leerConversacionCobro(cuenta: string, partyId: string): Promise<Momento[]> {
  const rs = ok(await tabla('conta_recibo').select('id, mes, numero, invoice_id').eq('account_id', cuenta).eq('party_id', partyId).limit(500), 'las notas del cliente')
  if (rs.length === 0) return []
  const ids = rs.map((r) => String(r.id))
  // El recobro cuelga de conta_recibo_control (un renglón por cliente y mes): se casa con la nota del mismo mes.
  const cs = ok(await tabla('conta_recibo_control').select('id, mes').eq('account_id', cuenta).eq('party_id', partyId).limit(500), 'su control de cobros')
  const idsControl = cs.map((c) => String(c.id))
  const notaDelMes = new Map(rs.map((r) => [String(r.mes), s(r.numero)]))
  const invoiceIds = [...new Set(rs.map((r) => s(r.invoice_id)).filter((x): x is string => !!x))]
  const [ev, av, su, fe, fa] = await Promise.all([
    tabla('conta_recibo_evento').select('id, recibo_id, tipo, texto, quien_name, cuando').eq('account_id', cuenta).in('recibo_id', ids).in('tipo', [...EVENTOS_EN_CONVERSACION]).limit(500),
    tabla('conta_recobro_aviso').select('id, recibo_id, n, para, asunto, estado, quien_nombre, creado_at').eq('account_id', cuenta).in('recibo_id', idsControl).limit(500),
    tabla('conta_recobro_suspension').select('id, recibo_id, para, asunto, estado, quien_nombre, creado_at').eq('account_id', cuenta).in('recibo_id', idsControl).limit(500),
    invoiceIds.length ? tabla('conta_factura_envio').select('id, invoice_id, para, asunto, quien_nombre, creado_at').eq('account_id', cuenta).in('invoice_id', invoiceIds).in('estado', ['enviada', 'entregada', 'retrasada']).limit(500) : Promise.resolve({ data: [], error: null }),
    invoiceIds.length ? tabla('customer_invoice').select('id, number_text').eq('account_id', cuenta).in('id', invoiceIds) : Promise.resolve({ data: [], error: null }),
  ])
  const d: DatosConversacionCobro = {
    notas: new Map<string, string | null>([...rs.map((r) => [String(r.id), s(r.numero)] as [string, string | null]), ...cs.map((c) => [String(c.id), notaDelMes.get(String(c.mes)) ?? null] as [string, string | null])]),
    facturas: new Map(ok(fa, 'sus facturas').map((f) => [String(f.id), s(f.number_text) ?? ''] as [string, string]).filter(([, n]) => n)),
    eventos: ok(ev, 'los hechos de sus notas').map((e) => ({ id: String(e.id), reciboId: String(e.recibo_id), tipo: String(e.tipo), texto: String(e.texto ?? ''), cuando: String(e.cuando), quien: s(e.quien_name) })),
    avisos: ok(av, 'sus avisos de impagado').map((a) => ({ id: String(a.id), reciboId: String(a.recibo_id), n: Number(a.n), para: s(a.para), asunto: s(a.asunto), estado: String(a.estado), creadoAt: String(a.creado_at), quien: s(a.quien_nombre) })),
    suspensiones: ok(su, 'sus avisos de suspensión').map((a) => ({ id: String(a.id), reciboId: String(a.recibo_id), para: s(a.para), asunto: s(a.asunto), estado: String(a.estado), creadoAt: String(a.creado_at), quien: s(a.quien_nombre) })),
    enviadas: ok(fe, 'sus facturas enviadas').map((a) => ({ id: String(a.id), invoiceId: String(a.invoice_id), para: s(a.para), asunto: s(a.asunto), creadoAt: String(a.creado_at), quien: s(a.quien_nombre) })),
  }
  return momentosDeCobro(d)
}

export const useConversacionCobro = (cuenta: string, partyId: string) =>
  useQuery({ queryKey: ['ficha-conversacion-cobro', cuenta, partyId], queryFn: () => leerConversacionCobro(cuenta, partyId), staleTime: 30_000 })
