// supabase/functions/_shared/noEscribir.ts
//
// NOE1 (29/12/2026) · Quien ha pedido no recibir nada de Sumied no recibe nada. La lista es conta_crm_no_escribir (la base la guarda y,
// para los mensajes del CRM, la hace cumplir con un disparador). Cada función que manda un correo o un WhatsApp a un cliente y no pasa por
// el CRM pregunta aquí antes de salir. Aparte de _shared/puerta.ts a propósito: así un cambio aquí solo toca a quien lo importa.

/** Lo que se dice cuando alguien ha pedido no recibir nada de Sumied. */
export const NO_ESCRIBIR = 'ha pedido no recibir nada de Sumied.'

/** Lo mínimo del cliente de Supabase que hace falta: llamar a una función de la base. */
interface ConRpc {
  // deno-lint-ignore no-explicit-any
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: any; error: { message: string; code?: string } | null }>
}

/**
 * ¿Se le puede escribir a este contacto (correo o teléfono) desde esta cuenta? Falso si está en la lista (la de la cuenta o la de «todas»).
 * Sin contacto, sí (quien llama decide). Antes de que la base tenga la función, sí, como hasta ahora; cualquier otro error, lanza: el envío
 * falla como fallaría sin la pregunta y su reintento de siempre lo repite.
 */
export async function contactoPuedeRecibir(db: ConRpc, accountId: string | null | undefined, contacto: string | null | undefined): Promise<boolean> {
  if (!contacto) return true
  const { data, error } = await db.rpc('conta_puede_escribir', { p_cuenta: accountId ?? null, p_contacto: contacto })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return true
    throw new Error(`No se ha podido preguntar si se le puede escribir: ${error.message}`)
  }
  return data !== false
}
