// src/modules/conta/nucleo/recibida/modificarServicio.ts
//
// X26 · «Modificar» una recibida contabilizada: si se puede (y por qué no) y modificarla. Las dos las decide la base
// (conta_recibida_se_puede_modificar y, desde el X40, conta_recibida_modificar_entera, 1200): el IVA presentado, el
// ejercicio y el mes, Diez o ERP10, un modelo, la cadena de huellas y el permiso; y el mismo asiento, con el mismo número.
//
// X40 · La factura ENTERA (Julio, 06/12): el asiento se saca con la MISMA propuesta que al validarla
// (asientoDeLaModificada), con lo escrito en la ficha encima, y la base lo comprueba, lo guarda con la factura en una
// sola transacción y vuelve a encadenar las huellas.

import { rpc, tabla } from '@/modules/conta/services/bd'
import { asientoDeLaModificada } from '@/modules/conta/services/propuestasLibroService'
import { conAMano, filaModificada, type CambiosEnteros, type LineaAsientoBase } from './modificarEntera'

export interface SePuedeModificar { puede: boolean; porque: string | null; numero: number | null; pagado: number; total: number | null }

export async function sePuedeModificar(invoiceId: string): Promise<SePuedeModificar> {
  const r = await rpc<{ puede: boolean; porque: string | null; numero: number | null; pagado?: number | null; total?: number | null }>('conta_recibida_se_puede_modificar', { p_invoice: invoiceId })
  return { puede: !!r?.puede, porque: r?.porque ?? null, numero: r?.numero ?? null, pagado: Number(r?.pagado ?? 0), total: r?.total === null || r?.total === undefined ? null : Number(r.total) }
}

/** Los campos de la ficha del proveedor que lee la propuesta (los mismos del SELECT de facturasDeProveedor). */
const CAMPOS_PROVEEDOR = 'name, tax_id, expense_category_id, country_code, tax_id_type, tax_id_check_status, vat_regime, default_location_id, default_common'

/**
 * Modifica la factura entera, en el mismo asiento. Devuelve la frase de la base (regla 8). Si el asiento no sale con lo
 * escrito, lo dice y no guarda nada.
 */
export async function modificarRecibidaEntera(o: {
  accountId: string; companyId: string; invoiceId: string; fechaLeida: string; proveedorLeido: string | null
  cambios: CambiosEnteros; aMano: Readonly<Record<string, string>>; localPropuesto: string | null; quien: string | null
}): Promise<string> {
  let proveedor: Record<string, unknown> | null = null
  if (o.cambios.proveedor && o.cambios.proveedor !== o.proveedorLeido) {
    const { data, error } = await tabla('supplier').select(CAMPOS_PROVEEDOR).eq('account_id', o.accountId).eq('id', o.cambios.proveedor).maybeSingle()
    if (error || !data) throw new Error(`No he podido leer la ficha del proveedor nuevo${error ? `: ${error.message}` : ''}`)
    proveedor = data as Record<string, unknown>
  }
  const r = await asientoDeLaModificada(o.accountId, o.companyId, o.invoiceId, o.fechaLeida, (f) => filaModificada(f, o.cambios, proveedor), o.localPropuesto)
  if ('porque' in r) throw new Error(`No sale su asiento con lo escrito: ${r.porque.replace(/\.$/, '')}. No he guardado nada`)
  const e = r.asiento.entrada
  const asiento = {
    fecha: e.fecha, concepto: e.concepto, party_id: e.party_id, documento: e.documento,
    lineas: conAMano(r.asiento.lineas as unknown as LineaAsientoBase[], o.aMano),
  }
  const x = await rpc<{ texto: string }>('conta_recibida_modificar_entera', { p_invoice: o.invoiceId, p_cambios: o.cambios, p_asiento: asiento, p_quien_nombre: o.quien })
  return x.texto
}
