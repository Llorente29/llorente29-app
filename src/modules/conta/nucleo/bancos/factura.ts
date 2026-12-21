// src/modules/conta/nucleo/bancos/factura.ts
//
// E05b · «Es otra factura» dentro de la pantalla nueva (respuesta E05 · 3): qué
// facturas se ofrecen y con qué destino se casa. La lista es la de la pantalla de
// hoy (bancos/dialogos.tsx, DialogoFactura: bank_facturas_recibidas_pendientes,
// ordenadas por lo cerca que queda lo pendiente del importe) y el destino, el de
// su elegirFactura (bancos/Movimientos.tsx), tal cual.
//
// E05c (respuesta E05 · 4): también los cobros, con sus facturas emitidas. La lista
// es la que ve el motor (nucleo.cargarContexto: los clientes con saldo en su 430,
// sin las plataformas, y sus emitidas con algo por cobrar) y el destino, el que arma
// el motor para un cobro de cliente (conciliacion.ts, «factura_emitida»: la 430 por
// todo el ingreso y la factura por lo que le queda). Núcleo puro.

import { nombra, type Cliente, type Destino } from '@/modules/conta/lib/conciliacion'
import type { MovimientoBanco } from '@/modules/conta/lib/bancosVista'
import type { FacturaPendiente } from '@/modules/conta/services/bancosPantallas'

const normal = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** K1 (21/12) · Sin nombre en el banco, solo se ofrecen las de importe exacto y fecha a menos de estos días. */
export const DIAS_SIN_NOMBRE = 90

const dias = (a: string, b: string) => Math.abs(Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / 86_400_000

/**
 * Lo común de las dos listas (recibidas y emitidas). K1 (Julio, 21/12): una factura de otro tercero no se ofrece
 * solo porque su importe se parezca (V.NEGOCIOS CRED. con las de ROCCA o CHURUATA). Así:
 *   · las del tercero que nombra el banco, la más cercana al importe primero (como hoy);
 *   · si no nombra a ninguno, solo las de importe EXACTO y fecha a menos de DIAS_SIN_NOMBRE días, con `deOtro`;
 *   · con lo escrito, se busca primero entre las suyas y, si no hay, entre todas (es la persona la que busca).
 */
function ofrecer<F extends { numero: string | null; fecha: string; pendienteCent: number }>(m: MovimientoBanco, facturas: readonly F[], escrito: string,
  nombres: (f: F) => string[]): { lista: F[]; deOtro: boolean } {
  const texto = `${m.contraparte ?? ''} ${m.conceptoLimpio} ${m.conceptoBanco}`
  const suyas = facturas.filter((f) => nombra(texto, nombres(f)))
  const t = normal(escrito.trim())
  const importe = Math.abs(m.importeCent)
  const orden = (xs: F[]) => xs.sort((a, b) => Math.abs(a.pendienteCent - importe) - Math.abs(b.pendienteCent - importe))
  if (t) {
    const lleva = (f: F) => normal(`${nombres(f)[0]} ${f.numero ?? ''}`).includes(t)
    const entreSuyas = suyas.filter(lleva)
    return entreSuyas.length ? { lista: orden(entreSuyas), deOtro: false } : { lista: orden(facturas.filter(lleva)), deOtro: suyas.length > 0 }
  }
  if (suyas.length) return { lista: orden([...suyas]), deOtro: false }
  return { lista: orden(facturas.filter((f) => f.pendienteCent === importe && dias(f.fecha, m.fecha) <= DIAS_SIN_NOMBRE)), deOtro: true }
}

/** Las recibidas que se ofrecen a un pago (ver `ofrecer`). */
export const recibidasOfrecidas = (m: MovimientoBanco, facturas: readonly FacturaPendiente[], escrito: string) => ofrecer(m, facturas, escrito, (f) => [f.proveedor])

/** Las recibidas que se ofrecen a un pago, la lista sola. */
export function facturasQueEncajan(m: MovimientoBanco, facturas: readonly FacturaPendiente[], escrito: string): FacturaPendiente[] {
  return recibidasOfrecidas(m, facturas, escrito).lista
}

/** El destino y los textos del casado con esa factura: los de elegirFactura de hoy. */
export function casadoConFactura(m: MovimientoBanco, f: FacturaPendiente): { destino: Destino; porque: string; concepto: string; importeCent: number } {
  const importe = Math.min(Math.abs(m.importeCent), f.pendienteCent) / 100
  const concepto = `Pago de la factura ${f.numero ?? ''} de ${f.proveedor}`.replace(/\s+/g, ' ')
  const destino: Destino = { tipo: 'factura_recibida', facturas: [{ id: f.id, importe }], cuenta_tercero: f.cuentaTercero ?? '', tercero_id: f.terceroId, concepto }
  return { destino, porque: `Lo dijiste tú: paga la factura ${f.numero ?? ''} de ${f.proveedor}.`, concepto, importeCent: Math.round(importe * 100) }
}

/** Una factura emitida con algo por cobrar, con su cliente y su 430 (lo que ve el motor). */
export interface FacturaEmitidaPendiente {
  id: string; numero: string | null; fecha: string; pendienteCent: number
  cliente: string; alias: string[]; cuenta430: string; terceroId: string | null
}

/** Las facturas de los clientes del motor, una lista. */
export const emitidasDeLosClientes = (clientes: readonly Cliente[]): FacturaEmitidaPendiente[] =>
  clientes.flatMap((c) => (c.facturas ?? []).map((f) => ({ ...f, cliente: c.nombre, alias: c.alias, cuenta430: c.cuenta, terceroId: c.terceroId })))

/** Las emitidas que se ofrecen a un cobro (ver `ofrecer`). */
export const emitidasOfrecidas = (m: MovimientoBanco, facturas: readonly FacturaEmitidaPendiente[], escrito: string) => ofrecer(m, facturas, escrito, (f) => [f.cliente, ...f.alias])

/** Las emitidas que se ofrecen a un cobro, la lista sola. */
export function emitidasQueEncajan(m: MovimientoBanco, facturas: readonly FacturaEmitidaPendiente[], escrito: string): FacturaEmitidaPendiente[] {
  return emitidasOfrecidas(m, facturas, escrito).lista
}

/**
 * El casado del cobro con esa factura: el destino «factura_emitida» del motor. La 430
 * del cliente se lleva todo el ingreso (bank_casar pide que las líneas sumen el
 * movimiento: si paga de más, queda a su favor en la 430); la factura, lo que le queda
 * como mucho (la base no deja pasarse).
 */
export function cobroConFactura(m: MovimientoBanco, f: FacturaEmitidaPendiente): { destino: Destino; porque: string; concepto: string; importeCent: number } {
  const ingreso = Math.abs(m.importeCent)
  const cobra = Math.min(ingreso, f.pendienteCent)
  const concepto = `Cobro de la factura ${f.numero ?? ''} de ${f.cliente}`.replace(/\s+/g, ' ')
  const destino: Destino = { tipo: 'factura_emitida', tercero_id: f.terceroId, concepto,
    lineas: [{ cuenta: f.cuenta430, importe: ingreso / 100 }], facturas: [{ id: f.id, importe: cobra / 100 }] }
  return { destino, porque: `Lo dijiste tú: cobra la factura ${f.numero ?? ''} de ${f.cliente}.`, concepto, importeCent: cobra }
}
