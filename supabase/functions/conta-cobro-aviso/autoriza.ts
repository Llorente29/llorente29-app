// supabase/functions/conta-cobro-aviso/autoriza.ts
//
// PAU1 (24/12/2026) · Quién autoriza un correo a clientes. Julio, 24/12: «antes de cualquier correo al cliente tengo que autorizar ese envío».
// Lo manda él (administrador de la plataforma), pulsando y confirmando ese envío, como al pausar suscripciones en real. Si no se puede
// comprobar, no sale.

export const SOLO_JULIO = 'No ha salido nada: los avisos de cargo a clientes los autoriza y los manda Julio. Puedes mandarte una prueba.'

// deno-lint-ignore no-explicit-any
export async function puedeAutorizar(admin: any, usuario: string): Promise<boolean> {
  const { data, error } = await admin.from('platform_admins').select('user_id').eq('user_id', usuario).eq('active', true).maybeSingle()
  return !error && !!data
}
