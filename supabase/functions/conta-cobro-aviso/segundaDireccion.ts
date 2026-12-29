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

/** La dirección de GoCardless, si vale y es otro buzón que el de la ficha; si no, null. */
export function otraDireccion(ficha: string, gocardless: string | null | undefined): string | null {
  const gc = (gocardless ?? '').trim().toLowerCase()
  return CORREO.test(gc) && buzonDe(gc) !== buzonDe(ficha) ? gc : null
}

// deno-lint-ignore no-explicit-any
export async function segundaDireccion(admin: any, empresa: string, party: string, ficha: string): Promise<string | null> {
  const { data: cc, error: eC } = await admin.from('conta_cobro_cliente').select('gc_cliente_id').eq('company_id', empresa).eq('party_id', party).maybeSingle()
  if (eC) throw new Error(`no se ha podido leer su ficha de cobro: ${eC.message}`)
  const gc = (cc as Fila | null)?.gc_cliente_id
  if (!gc) return null
  const { data: g, error: eG } = await admin.from('conta_gc_cliente').select('correo').eq('company_id', empresa).eq('gc_id', String(gc)).maybeSingle()
  if (eG) throw new Error(`no se ha podido leer su dirección de GoCardless: ${eG.message}`)
  return otraDireccion(ficha, (g as Fila | null)?.correo as string | null)
}
