// supabase/functions/conta-cobro-aviso/pausas.ts
//
// PAU1 (24/12/2026) · A qué clientes se les van a pausar sus suscripciones de GoCardless justo después de este aviso, para explicárselo en el
// propio aviso (Julio: «un solo correo nuestro»). Los que tienen ahora una suscripción activa de ESTA empresa que cobra este mes
// (_shared/cobro/avisoDeCargo.ts, sePausaAhora). Solo el primer mes que Sumied cobra en la empresa: después, nadie. Con la copia de
// GoCardless que hay en la base, que la pausa de Sumied pone al día al momento. Solo lee; si no se puede leer, no sale ningún aviso.

import { sePausaAhora } from '../_shared/cobro/avisoDeCargo.ts'

type Fila = Record<string, unknown>
const POR_PAGINA = 1000
const POR_TROZO = 100

// deno-lint-ignore no-explicit-any
export async function clientesQueSePausan(admin: any, empresa: string, mes: string, parties: readonly string[]): Promise<Set<string>> {
  const leer = async (que: string, q: PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
    const { data, error } = await q
    if (error) throw new Error(`No se han podido leer ${que}: ${error.message}`)
    return (data ?? []) as Fila[]
  }
  // ¿Ya cobró Sumied un mes anterior en esta empresa (una nota numerada con su cargo)? Entonces el cambio ya se explicó.
  const antes = await leer('los cobros de meses anteriores', admin.from('conta_recibo').select('id').eq('company_id', empresa).lt('mes', mes)
    .not('numero', 'is', null).not('gc_cobro_id', 'is', null).limit(1))
  if (antes.length) return new Set()

  const pausan = new Set<string>()
  for (let i = 0; ; i += POR_PAGINA) {
    const subs = await leer('las suscripciones de GoCardless', admin.from('conta_gc_suscripcion').select('gc_cliente_id, estado, intervalo, cada, proximo_cobro_fecha')
      .eq('company_id', empresa).eq('estado', 'active').order('gc_id').range(i, i + POR_PAGINA - 1))
    for (const s of subs) {
      if (s.gc_cliente_id && sePausaAhora({ estado: String(s.estado ?? ''), intervalo: (s.intervalo as string | null) ?? null,
        cada: s.cada == null ? null : Number(s.cada), proximo: (s.proximo_cobro_fecha as string | null) ?? null }, mes)) pausan.add(String(s.gc_cliente_id))
    }
    if (subs.length < POR_PAGINA) break
  }
  const fuera = new Set<string>()
  if (!pausan.size) return fuera
  // La ficha puede tener más de un cliente de GoCardless: el del cobro y los casados con ella.
  const unicas = [...new Set(parties)]
  for (let i = 0; i < unicas.length; i += POR_TROZO) {
    const trozo = unicas.slice(i, i + POR_TROZO)
    const [cobro, casados] = await Promise.all([
      leer('los clientes del cobro', admin.from('conta_cobro_cliente').select('party_id, gc_cliente_id').eq('company_id', empresa).in('party_id', trozo)),
      leer('los clientes de GoCardless', admin.from('conta_gc_cliente').select('party_id, gc_cliente_id:gc_id').eq('company_id', empresa).in('party_id', trozo)),
    ])
    for (const f of [...cobro, ...casados]) if (pausan.has(String(f.gc_cliente_id ?? ''))) fuera.add(String(f.party_id))
  }
  return fuera
}
