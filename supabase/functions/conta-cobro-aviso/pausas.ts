// supabase/functions/conta-cobro-aviso/pausas.ts
//
// PAU1 (24/12/2026) · A qué clientes se les van a pausar sus suscripciones de GoCardless justo después de este aviso, para explicárselo en el
// propio aviso (Julio: «un solo correo nuestro»). Los que tienen ahora una suscripción activa de ESTA empresa que cobra este mes. Solo la
// primera vez que Sumied le cobra a ese cliente: los meses siguientes, no. Con la copia de GoCardless que hay en la base, que la pausa de
// Sumied pone al día al momento. Solo lee; si no se puede leer, no sale ningún aviso.

import { gocardlessEnElMes } from '../_shared/cobro/gocardless.ts'

/**
 * PAU2 (29/12) · Lo que debe de antes, para este aviso. En el del cambio de GoCardless, nada: ni deuda, ni recargo, ni en el asunto (Julio:
 * «este es un correo de avisar del cambio de gocardless, ¿qué tiene que ver los recobros?»). Tampoco con un pago a plazos (RS4).
 */
export function deudaDelAviso<P, R>(callar: boolean, pendientes: P[], recargo: R | null): { pendientes: P[]; recargo: R | null } {
  return callar ? { pendientes: [], recargo: null } : { pendientes, recargo }
}

type Fila = Record<string, unknown>
const POR_PAGINA = 1000
const POR_TROZO = 100

/** Una suscripción de la copia de GoCardless (conta_gc_suscripcion). */
export interface SuscripcionDelAviso { estado: string | null; intervalo: string | null; cada: number | null; proximo: string | null; inicio: string | null }

/** ¿Se va a pausar para que este mes cobre Sumied? Solo si está activa; una anual (o de varios meses), solo el mes en que cobra. */
export function sePausaAhora(s: SuscripcionDelAviso, mes: string): boolean {
  if (s.estado !== 'active') return false
  if (s.intervalo === 'weekly') return true
  return (gocardlessEnElMes([{ importeCent: 1, estado: s.estado, intervalo: s.intervalo ?? 'monthly', cada: s.cada ?? 1, proximoCobro: s.proximo, inicio: s.inicio }], mes) ?? 0) > 0
}

/** Por ficha, las suscripciones (SB…) cuya pausa hay que explicarle. Quien no está, no tiene nada que explicar. */
// deno-lint-ignore no-explicit-any
export async function suscripcionesQueSePausan(admin: any, empresa: string, mes: string, parties: readonly string[]): Promise<Map<string, string[]>> {
  const leer = async (que: string, q: PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
    const { data, error } = await q
    if (error) throw new Error(`No se han podido leer ${que}: ${error.message}`)
    return (data ?? []) as Fila[]
  }
  const pausan = new Map<string, string[]>()
  for (let i = 0; ; i += POR_PAGINA) {
    const subs = await leer('las suscripciones de GoCardless', admin.from('conta_gc_suscripcion').select('gc_id, gc_cliente_id, estado, intervalo, cada, proximo_cobro_fecha, inicio')
      .eq('company_id', empresa).eq('estado', 'active').order('gc_id').range(i, i + POR_PAGINA - 1))
    for (const s of subs) {
      if (s.gc_cliente_id && sePausaAhora({ estado: String(s.estado ?? ''), intervalo: (s.intervalo as string | null) ?? null, cada: s.cada == null ? null : Number(s.cada),
        proximo: (s.proximo_cobro_fecha as string | null) ?? null, inicio: (s.inicio as string | null) ?? null }, mes)) {
        const gc = String(s.gc_cliente_id)
        pausan.set(gc, [...(pausan.get(gc) ?? []), String(s.gc_id)])
      }
    }
    if (subs.length < POR_PAGINA) break
  }
  const fuera = new Map<string, string[]>()
  if (!pausan.size) return fuera
  const unicas = [...new Set(parties)]
  for (let i = 0; i < unicas.length; i += POR_TROZO) {
    const trozo = unicas.slice(i, i + POR_TROZO)
    const [cobro, casados, antes] = await Promise.all([
      // La ficha puede tener más de un cliente de GoCardless: el del cobro y los casados con ella.
      leer('los clientes del cobro', admin.from('conta_cobro_cliente').select('party_id, gc_cliente_id').eq('company_id', empresa).in('party_id', trozo)),
      leer('los clientes de GoCardless', admin.from('conta_gc_cliente').select('party_id, gc_cliente_id:gc_id').eq('company_id', empresa).in('party_id', trozo)),
      // A quien Sumied ya le cobró un mes anterior de verdad (una nota numerada con su cargo) no se le cuenta el cambio otra vez.
      leer('los cobros de meses anteriores', admin.from('conta_recibo').select('party_id').eq('company_id', empresa).in('party_id', trozo).lt('mes', mes).eq('entorno', 'real')
        .not('numero', 'is', null).not('gc_cobro_id', 'is', null)),
    ])
    const yaCobrados = new Set(antes.map((r) => String(r.party_id)))
    for (const f of [...cobro, ...casados]) {
      const party = String(f.party_id), suyas = pausan.get(String(f.gc_cliente_id ?? ''))
      if (suyas && !yaCobrados.has(party)) fuera.set(party, [...new Set([...(fuera.get(party) ?? []), ...suyas])])
    }
  }
  return fuera
}
