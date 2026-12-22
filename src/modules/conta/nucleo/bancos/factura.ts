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
import { eurosExactos } from '@/modules/conta/lib/formato'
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

/**
 * K7 (Julio, 21/12) · Un pago con VARIAS facturas del mismo proveedor: el destino que ya arma el motor para «Un pago con
 * varias facturas» (conciliacion.ts: «factura_recibida» con todas, su 400 y «Pago a <proveedor>»), sin inventar otro.
 * bank_casar hace con él lo de siempre: una línea al 400 por la suma y cada factura con lo suyo. Con una sola, el de
 * `casadoConFactura` tal cual. Cada factura paga todo lo que le queda; la suma tiene que ser el pago (`porQueNo`).
 */
export function casadoConFacturas(m: MovimientoBanco, fs: readonly FacturaPendiente[]): { destino: Destino; porque: string; concepto: string; importeCent: number } {
  if (fs.length === 1) return casadoConFactura(m, fs[0])
  const prov = fs[0].proveedor
  const concepto = `Pago a ${prov}`
  const numeros = fs.map((f) => f.numero ?? 'sin número').join(', ')
  const destino: Destino = { tipo: 'factura_recibida', facturas: fs.map((f) => ({ id: f.id, importe: f.pendienteCent / 100 })), cuenta_tercero: fs[0].cuentaTercero ?? '', tercero_id: fs[0].terceroId, concepto }
  return { destino, porque: `Lo dijiste tú: paga ${fs.length} facturas de ${prov} (${numeros}).`, concepto, importeCent: fs.reduce((t, f) => t + f.pendienteCent, 0) }
}

/**
 * K7 · Un cobro con varias emitidas del mismo cliente: el destino del motor para un cobro de cliente (la 430 por todo el
 * ingreso, «Cobro de <cliente>», y cada factura con lo que le queda). Con una sola, `cobroConFactura` tal cual.
 */
export function cobroConFacturas(m: MovimientoBanco, fs: readonly FacturaEmitidaPendiente[]): { destino: Destino; porque: string; concepto: string; importeCent: number } {
  if (fs.length === 1) return cobroConFactura(m, fs[0])
  const c = fs[0]
  const concepto = `Cobro de ${c.cliente}`
  const numeros = fs.map((f) => f.numero ?? 'sin número').join(', ')
  const destino: Destino = { tipo: 'factura_emitida', tercero_id: c.terceroId, concepto,
    lineas: [{ cuenta: c.cuenta430, importe: Math.abs(m.importeCent) / 100 }], facturas: fs.map((f) => ({ id: f.id, importe: f.pendienteCent / 100 })) }
  return { destino, porque: `Lo dijiste tú: cobra ${fs.length} facturas de ${c.cliente} (${numeros}).`, concepto, importeCent: fs.reduce((t, f) => t + f.pendienteCent, 0) }
}

/** El tercero de una factura, para no mezclar dos en un mismo casado. */
const terceroDe = (f: FacturaPendiente | FacturaEmitidaPendiente): string => ('proveedor' in f ? f.cuentaTercero ?? f.proveedor : f.cuenta430)

/**
 * K7 · Por qué no se pueden casar juntas las marcadas, en una frase; null si se puede. Las reglas son las de bank_casar
 * (para no llevar a la base lo que va a rechazar): del mismo tercero; un pago, por la suma justa de lo que les queda; un
 * cobro, por lo que les queda o más (lo que sobra queda a favor del cliente en su 430).
 */
export function porQueNo(m: MovimientoBanco, fs: readonly (FacturaPendiente | FacturaEmitidaPendiente)[]): string | null {
  if (fs.length < 2) return null
  if (new Set(fs.map(terceroDe)).size > 1) return `Son de ${'proveedor' in fs[0] ? 'proveedores' : 'clientes'} distintos: un ${m.importeCent > 0 ? 'cobro' : 'pago'} se casa con las de uno solo.`
  const suma = fs.reduce((t, f) => t + f.pendienteCent, 0)
  const mov = Math.abs(m.importeCent)
  if (m.importeCent < 0 && suma !== mov) return `Las ${fs.length} facturas suman ${eurosVista(suma)} y el pago es de ${eurosVista(mov)}: tienen que sumar lo mismo.`
  if (m.importeCent > 0 && suma > mov) return `Las ${fs.length} facturas suman ${eurosVista(suma)} y el cobro es de ${eurosVista(mov)}: con varias, el cobro tiene que llegar para todas.`
  return null
}

const eurosVista = (cent: number) => eurosExactos(cent / 100)
