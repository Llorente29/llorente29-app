// src/modules/conta/services/esperaFacturaService.ts
//
// IVA1 · Leer por qué espera una recibida y contestar lo que pregunta (20261226T1200). Nombres de la base (regla 40):
// conta_factura_espera(p_invoice), conta_iva_dudoso_de(p_company, p_facturas),
// conta_iva_dudoso_responder(p_invoice, p_deduce, p_quien_nombre), conta_recibida_en_euros(p_invoice, p_total, p_quien_nombre) (MON1), conta_proveedor_motivos_al_dia(p_company, p_supplier) y company_account (account_id, company_id, code, id).

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { cambiarCuentaProveedor } from '@/modules/conta/services/cuentasProveedorService'
import { NO_ESPERA, esperaDeLaBase, type EsperaFactura } from '@/modules/conta/lib/esperaFactura'

/** Donde la base aún no tiene la tanda (20261226T1200), la función no está: la pantalla sigue como antes, sin la pregunta. */
const sinLaTanda = (e: unknown) => /could not find the function|function .* does not exist/i.test(e instanceof Error ? e.message : String(e))

export async function leerEspera(invoiceId: string): Promise<EsperaFactura> {
  try { return esperaDeLaBase(await rpc<unknown>('conta_factura_espera', { p_invoice: invoiceId })) } catch (e) {
    if (sinLaTanda(e)) return NO_ESPERA
    throw e
  }
}

/** De esas recibidas, las que tienen sin contestar si su IVA se deduce, con la frase. */
export async function ivaDudosoDe(companyId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const fuera = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 300) {
    const r = await rpc<Record<string, string> | null>('conta_iva_dudoso_de', { p_company: companyId, p_facturas: ids.slice(i, i + 300) })
      .catch((e: unknown) => { if (sinLaTanda(e)) return null; throw e })
    for (const [id, motivo] of Object.entries(r ?? {})) fuera.set(id, motivo)
  }
  return fuera
}

/** Contesta si su IVA se deduce. Devuelve la frase de lo guardado (regla 8). */
export async function responderIvaDudoso(invoiceId: string, deduce: boolean, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_iva_dudoso_responder', { p_invoice: invoiceId, p_deduce: deduce, p_quien_nombre: quien })
  return r.texto
}

/** MON1 · Lo que se cargó en euros por una factura en otra moneda: la factura entera pasa a ese total. Devuelve la frase de lo guardado. */
export async function ponerEuros(invoiceId: string, total: number, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_recibida_en_euros', { p_invoice: invoiceId, p_total: total, p_quien_nombre: quien })
  return r.texto
}

/** Guarda la cuenta de gasto en la ficha del proveedor: esta factura y las siguientes ya la llevan. */
export async function guardarCuentaEnFicha(o: { accountId: string; companyId: string; proveedorId: string; nombre: string; codigo: string; quien: string | null }): Promise<string> {
  const { data, error } = await tabla('company_account').select('id').eq('account_id', o.accountId).eq('company_id', o.companyId).eq('code', o.codigo).maybeSingle()
  if (error) throw new Error(mensaje(`No se ha podido leer la cuenta ${o.codigo}`, error))
  const id = (data as { id?: string } | null)?.id
  if (!id) throw new Error(`La cuenta ${o.codigo} no está en el plan de esta empresa`)
  await cambiarCuentaProveedor(o.companyId, o.proveedorId, 'gasto', id, o.quien)
  // El motivo de las suyas, al día en la lista. Si falla, la cuenta ya está guardada y la pasada lo pone al día.
  await rpc('conta_proveedor_motivos_al_dia', { p_company: o.companyId, p_supplier: o.proveedorId }).catch(() => null)
  return `Guardada la ${o.codigo} en la ficha de ${o.nombre}: sus próximas facturas ya la llevan.`
}
