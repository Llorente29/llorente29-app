// supabase/functions/conta-cobro-aviso/repetidos.ts
//
// EP1 (24/12/2026) · No se avisa de una nota si GoCardless ya tiene un cargo suelto que repite la cuota (_shared/cobro/repetido.ts): el correo
// diría «te cargaremos 53 €» y se le cargarían 106. Con la última lectura de GoCardless que hay en la base (el cargo se vuelve a mirar en vivo
// antes de crearlo, conta-cobro). Devuelve, por recibo, por qué no sale. Solo lee.

import { CARGO_VIVO, limitesDelMes } from '../_shared/cobro/frenos.ts'
import { sueltoRepetido } from '../_shared/cobro/repetido.ts'

type Fila = Record<string, unknown>

// deno-lint-ignore no-explicit-any
export async function notasRepetidas(admin: any, empresa: string, mes: string, notas: Fila[]): Promise<Map<string, string>> {
  const fuera = new Map<string, string>()
  const { desde, hasta } = limitesDelMes(mes)
  const leer = async (que: string, q: PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
    const { data, error } = await q
    if (error) throw new Error(`No se han podido leer ${que}: ${error.message}`)
    return (data ?? []) as Fila[]
  }
  const sueltos = await leer('los cargos sueltos de GoCardless', admin.from('conta_gc_cobro').select('gc_id, mandato_gc_id, fecha, importe, descripcion').eq('company_id', empresa)
    .is('suscripcion_gc_id', null).gte('fecha', desde).lte('fecha', hasta).in('estado', [...CARGO_VIVO]))
  if (!sueltos.length) return fuera
  const [mandatos, clientes, deSumied, fichas, subs] = await Promise.all([
    leer('los mandatos', admin.from('conta_gc_mandato').select('gc_id, gc_cliente_id').eq('company_id', empresa).in('gc_id', sueltos.map((s) => String(s.mandato_gc_id ?? '')))),
    leer('los clientes del cobro', admin.from('conta_cobro_cliente').select('party_id, gc_cliente_id').eq('company_id', empresa).in('party_id', notas.map((n) => String(n.party_id)))),
    // El cargo de una nota de Sumied no es un suelto.
    leer('los cargos de las notas', admin.from('conta_recibo').select('gc_cobro_id').eq('company_id', empresa).in('gc_cobro_id', sueltos.map((s) => String(s.gc_id)))),
    // Cómo se llaman el cliente y su cuota: la misma vara que el freno del cargo.
    leer('los clientes', admin.from('party').select('id, name').in('id', notas.map((n) => String(n.party_id)))),
    leer('las suscripciones', admin.from('conta_gc_suscripcion').select('gc_cliente_id, nombre').eq('company_id', empresa).in('estado', ['active', 'paused']).in('mandato_gc_id', sueltos.map((s) => String(s.mandato_gc_id ?? '')))),
  ])
  const nombreDe = new Map(fichas.map((f) => [String(f.id), String(f.name ?? '')]))
  const gcDe = new Map(clientes.map((c) => [String(c.party_id), String(c.gc_cliente_id ?? '')]))
  const clienteDelMandato = new Map(mandatos.map((m) => [String(m.gc_id), String(m.gc_cliente_id)]))
  const suyos = new Set(deSumied.map((r) => String(r.gc_cobro_id)))
  for (const n of notas) {
    const gc = gcDe.get(String(n.party_id))
    if (!gc) continue
    const r = sueltoRepetido({ mes, importeCent: Number(n.cobrar_cent ?? n.total_cent), lineas: Array.isArray(n.lineas) ? n.lineas : [],
      cliente: nombreDe.get(String(n.party_id)), conceptos: subs.filter((s) => String(s.gc_cliente_id) === gc && s.nombre).map((s) => String(s.nombre)) },
      sueltos.filter((s) => !suyos.has(String(s.gc_id)) && clienteDelMandato.get(String(s.mandato_gc_id)) === gc)
        .map((s) => ({ importeCent: Math.round(Number(s.importe) * 100), fecha: (s.fecha as string | null) ?? null, concepto: (s.descripcion as string | null) ?? null })))
    if (r) fuera.set(String(n.id), r.porque)
  }
  return fuera
}
