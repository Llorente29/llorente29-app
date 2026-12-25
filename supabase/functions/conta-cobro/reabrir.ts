// supabase/functions/conta-cobro/reabrir.ts
//
// CAN1 (25/12/2026) · VOLVER A COBRAR UNA NOTA CUYO CARGO SE CANCELÓ EN GOCARDLESS. No crea ningún cargo: mira en GoCardless, en vivo, que el cargo de la nota
// está cancelado de verdad (es definitivo: no vuelve atrás) y la base deja la nota por enviar, con un intento más. Se envía después como todas, con sus frenos,
// su candado y su confirmación; el intento va en la clave de repetición (recibo.ts · claveDelCargo), porque con la de antes GoCardless devuelve el cancelado.
// Con cualquier otro estado, o si GoCardless no contesta, no se toca nada.

import { leerCargo } from '../_shared/cobro/gocardless.ts'
import { euros } from '../_shared/tarifa/precio.ts'

type Fila = Record<string, unknown>
export interface ConexionLectura { entorno: 'pruebas' | 'real'; base: string; cabeceras: Record<string, string> }

const EN_PALABRAS: Record<string, string> = {
  pending_customer_approval: 'pendiente de que lo apruebe el cliente', pending_submission: 'pendiente de mandarse al banco', submitted: 'en el banco del cliente',
  confirmed: 'cobrado', paid_out: 'cobrado y abonado', failed: 'devuelto', charged_back: 'reclamado por el cliente', customer_approval_denied: 'rechazado por el cliente',
}

// deno-lint-ignore no-explicit-any
export async function volverACobrar(admin: any, empresa: string, recibo: string, cx: ConexionLectura, quien: string): Promise<{ status: number; body: Fila }> {
  const { data: r, error } = await admin.from('conta_recibo').select('id, numero, estado, entorno, gc_cobro_id').eq('id', recibo).eq('company_id', empresa).maybeSingle()
  if (error) throw new Error(`No se ha podido leer la nota: ${error.message}`)
  if (!r) return { status: 404, body: { error: 'Esa nota no está en esta empresa.' } }
  const numero = String(r.numero ?? 'sin número'), cargo = r.gc_cobro_id ? String(r.gc_cobro_id) : null
  if (r.estado !== 'cancelado' || !cargo) return { status: 409, body: { error: `La nota ${numero} no tiene un cargo cancelado: no hay nada que volver a cobrar. Actualiza la página.` } }
  if (r.entorno !== cx.entorno) return { status: 409, body: { error: `El cargo de la nota ${numero} no es de la cuenta de GoCardless conectada ahora: no se toca.` } }
  const res = await fetch(`${cx.base}/payments/${encodeURIComponent(cargo)}`, { headers: cx.cabeceras })
  const c = leerCargo(res.status, await res.json().catch(() => null), cargo)
  if (!c) return { status: 502, body: { error: `GoCardless no ha dicho cómo está el cargo de la nota ${numero} (contestó ${res.status}): no se ha tocado nada. Vuelve a intentarlo.` } }
  if (c.estado !== 'cancelled') {
    return { status: 409, body: { error: `El cargo de la nota ${numero} no está cancelado en GoCardless (está ${EN_PALABRAS[c.estado] ?? c.estado}): no se vuelve a cobrar.` } }
  }
  const { data, error: e2 } = await admin.rpc('conta_cobro_reabrir_cancelado', { p_recibo: recibo, p_gc_cobro: cargo, p_por_name: quien })
  if (e2) return { status: 409, body: { error: e2.message } }
  const d = data as Fila
  return { status: 200, body: { ok: true, ...d, frase: `La nota ${numero}, de ${euros(Number(d.cobrar_cent))}, vuelve a estar por enviar. Aún no se ha creado ningún cargo: márcala y pulsa «Enviar el cobro».` } }
}
