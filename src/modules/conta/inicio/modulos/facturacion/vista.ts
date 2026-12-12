// src/modules/conta/inicio/modulos/facturacion/vista.ts
//
// D5 · El Inicio de Facturación, sin React ni base. NO calcula nada nuevo: ordena lo que ya calculan sus pantallas.
//   · Emitido del mes: las facturas emitidas con fecha de este mes, sin borradores ni anuladas, como suma «Facturas
//     emitidas» (totalDelFiltro: sin anuladas ni los tiques que van dentro de un resumen del TPV).
//   · Cobros: las cifras de Ventas › Cobros (cifrasCobros, de conta_cobros_lista): cobrado este mes, por cobrar, vencido
//     y la próxima remesa.
//   · Pendiente de facturar: los borradores sin emitir y las de plataforma que esperan su liquidación (cifrasFacturas).
// Lo prueba tests/unit/modules/conta/d5inicio.

import { cifrasFacturas, totalDelFiltro, type FacturaVenta } from '@/modules/conta/lib/facturasVenta'
import { cifrasCobros, type FilaCobro } from '@/modules/conta/lib/cobros'
import type { Catalogo, DefTarjeta } from '../../marco/configInicio'

export type IdTarjetaFacturacion = 'emitido' | 'cobros' | 'pendiente'

export const TARJETAS_FACTURACION: readonly DefTarjeta<IdTarjetaFacturacion>[] = [
  { id: 'emitido', titulo: 'Emitido del mes', dice: 'Lo facturado este mes: cuántas facturas y por cuánto', fuente: 'Facturación › Facturas emitidas: las de Sumied y las del libro de expedidas, sin anuladas' },
  { id: 'cobros', titulo: 'Cobrado y por cobrar', dice: 'Lo cobrado este mes, lo pendiente, lo vencido y la próxima remesa', fuente: 'Ventas › Cobros: las facturas emitidas y sus cobros' },
  { id: 'pendiente', titulo: 'Pendiente de facturar', dice: 'Borradores sin emitir y facturas de plataforma sin su liquidación', fuente: 'Facturación › Facturas emitidas: los borradores y las de plataforma' },
]

export const CATALOGO_FACTURACION: Catalogo<IdTarjetaFacturacion> = {
  tarjetas: TARJETAS_FACTURACION,
  estandar: { version: 1, tarjetas: [{ id: 'emitido', tamano: 'estrecho' }, { id: 'cobros', tamano: 'estrecho' }, { id: 'pendiente', tamano: 'estrecho' }] },
}

export interface Emitido { total: number; n: number; deSumied: { total: number; n: number }; delLibro: { total: number; n: number }; mes: string }

/** Lo emitido con fecha del mes de hoy (sin borradores; sin anuladas ni tiques dentro de un resumen, como suma la lista). */
export function emitidoDelMes(fs: readonly FacturaVenta[], hoy: string): Emitido {
  const mes = hoy.slice(0, 7)
  const delMes = fs.filter((f) => f.fecha.startsWith(mes) && f.guardado !== 'borrador')
  const cuentan = (xs: readonly FacturaVenta[]) => xs.filter((f) => f.guardado !== 'anulada' && !f.tpv?.dentro)
  const parte = (xs: readonly FacturaVenta[]) => ({ total: totalDelFiltro(xs), n: cuentan(xs).length })
  return { ...parte(delMes), deSumied: parte(delMes.filter((f) => f.fuente === 'sumied')), delLibro: parte(delMes.filter((f) => f.fuente === 'libro')), mes }
}

export const cobrosDelInicio = (filas: readonly FilaCobro[], cobradoMes: number, cobradasMes: number, hoy: string) => cifrasCobros(filas, cobradoMes, cobradasMes, hoy)

/** Pendiente de facturar: los borradores y las de plataforma que esperan su liquidación (las mismas cifras que la lista). */
export function pendienteDeFacturar(fs: readonly FacturaVenta[], cobros: readonly { fecha: string; importe: number }[], hoy: string) {
  const c = cifrasFacturas(fs, cobros, hoy)
  return { borradores: c.borradores, faltaLiquidacion: c.faltaLiquidacion, esperando: c.porCobrar.esperando }
}
