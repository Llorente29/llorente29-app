// src/modules/conta/gestoria/g04/dondeSeCambia.ts
//
// R25 · Hasta enero, la ficha de Sumied dice dónde se cambia cada cosa (Julio, 29/11).
// QBO ha decidido que en noviembre y diciembre el dato bueno es GoCardless, y
// Sumied no manda el cobro (el Q09 está parado). Mientras la empresa no tenga
// encendido «Mandar cobros a GoCardless», la cuota, los servicios y el nivel
// se cambian en GoCardless, y los datos fiscales y el contacto, en Bitrix24.
// El alta o baja de un trabajador sigue en Sumied: su nombre sale en la factura.
//
// El interruptor es el ajuste «mandar_cobros_gocardless» de la empresa
// (conta_gestoria_ajustes, en conta_pantalla_clientes). Hoy no existe en la base:
// sin él, apagado. El día que el Q09 lo añada, todo vuelve a funcionar como antes.

/** Lo que se puede querer cambiar desde la ficha o desde «Tarifa y paquetes». */
export type Cambio = 'tarifa' | 'servicio' | 'nivel' | 'trabajador' | 'datos'

export const FRASE_GOCARDLESS = 'Hasta enero, la cuota y los servicios se cambian en GoCardless. Sumied lo verá mañana'
export const FRASE_IMPORTE_TRABAJADOR = 'El importe que se cobra se cambia en GoCardless'
export const FRASE_BITRIX = 'Se cambian en Bitrix24'

/** El interruptor «Mandar cobros a GoCardless» (Q09) de una empresa. Sin el ajuste, apagado. */
export function mandaCobros(ajustes: readonly Record<string, unknown>[], empresa: string | null): boolean {
  if (!empresa) return false
  return ajustes.some((a) => a.company_id === empresa && a.mandar_cobros_gocardless === true)
}

/**
 * Si un cambio se hace en Sumied. Con el interruptor apagado, la tarifa, los servicios y el nivel no: se cambian en
 * GoCardless. El trabajador, siempre (sale en la factura). Los datos fiscales y el contacto, nunca: Sumied los lee de
 * Bitrix24 (ya era así).
 */
export function seCambiaEnSumied(c: Cambio, encendido: boolean): boolean {
  if (c === 'trabajador') return true
  if (c === 'datos') return false
  return encendido
}

/** La ficha del cliente en GoCardless, con su código de cliente (CU…). La empresa de pruebas, en el de pruebas. */
export function enlaceAGocardless(gcCliente: string | null, pruebas: boolean): string | null {
  if (!gcCliente || !/^[A-Z0-9]{4,40}$/i.test(gcCliente)) return null
  return `https://${pruebas ? 'manage-sandbox' : 'manage'}.gocardless.com/customers/${encodeURIComponent(gcCliente)}`
}

/** Las suscripciones de la cuenta en GoCardless («Tarifa y paquetes»: los precios de varios clientes). */
export const suscripcionesEnGocardless = (pruebas: boolean) => `https://${pruebas ? 'manage-sandbox' : 'manage'}.gocardless.com/subscriptions`
