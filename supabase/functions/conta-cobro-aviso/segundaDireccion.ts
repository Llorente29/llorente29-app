// supabase/functions/conta-cobro-aviso/segundaDireccion.ts
//
// PAU4 (29/12/2026) · El mes del cambio, GoCardless escribe (la pausa y el próximo pago) a la dirección que tiene ÉL del cliente. Si no es la de
// su ficha, ahí llegarían esos correos sin nuestra explicación. A esa segunda dirección le va el mismo aviso, en un correo aparte: ninguna de
// las dos ve la otra, porque no consta que las lea la misma persona. Solo lee; si no se puede leer, ese aviso no sale.

type Fila = Record<string, unknown>
const CORREO = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/

/** El mismo buzón escrito de otra forma: mayúsculas y, en Gmail, los puntos y lo que va tras «+». */
export function buzonDe(correo: string): string {
  const [usuario, dominio] = correo.trim().toLowerCase().split('@')
  return dominio === 'gmail.com' || dominio === 'googlemail.com' ? `${usuario.split('+')[0].replace(/\./g, '')}@gmail.com` : `${usuario}@${dominio}`
}

/** Las direcciones de GoCardless que valen y son otro buzón que el de la ficha, sin repetir. */
export function otrasDirecciones(ficha: string, gocardless: readonly (string | null | undefined)[]): string[] {
  const otras = new Map<string, string>()
  for (const x of gocardless) {
    const gc = (x ?? '').trim().toLowerCase()
    if (CORREO.test(gc) && buzonDe(gc) !== buzonDe(ficha) && !otras.has(buzonDe(gc))) otras.set(buzonDe(gc), gc)
  }
  return [...otras.values()]
}

/** Las de los clientes de GoCardless de las suscripciones que se le van a pausar: es a quien GoCardless va a escribir. */
// deno-lint-ignore no-explicit-any
export async function segundasDirecciones(admin: any, empresa: string, suscripciones: readonly string[], ficha: string): Promise<string[]> {
  if (!suscripciones.length) return []
  const { data: subs, error: eS } = await admin.from('conta_gc_suscripcion').select('gc_cliente_id').eq('company_id', empresa).in('gc_id', [...suscripciones])
  if (eS) throw new Error(`no se han podido leer sus suscripciones: ${eS.message}`)
  const ids = [...new Set(((subs ?? []) as Fila[]).map((x) => String(x.gc_cliente_id ?? '')).filter(Boolean))]
  if (!ids.length) return []
  const { data: gc, error: eG } = await admin.from('conta_gc_cliente').select('gc_id, correo').eq('company_id', empresa).in('gc_id', ids)
  if (eG) throw new Error(`no se ha podido leer su dirección de GoCardless: ${eG.message}`)
  return otrasDirecciones(ficha, ((gc ?? []) as Fila[]).map((x) => x.correo as string | null))
}
