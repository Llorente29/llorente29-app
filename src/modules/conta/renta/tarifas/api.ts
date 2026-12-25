// src/modules/conta/renta/tarifas/api.ts
//
// REN15 · Lo que lee y escribe de las tarifas y del precio de una renta (20261225T1700_c47bxi_ren15_tarifas.sql). La base comprueba quién lleva Renta.
import { rpc } from '@/modules/conta/services/bd'
import type { Clase, PrecioRenta, Tarifa, TarifaLeida } from './modelo'

export const leerTarifa = (cuenta: string, ejercicio: number) => rpc<TarifaLeida>('conta_renta_tarifa', { p_cuenta: cuenta, p_ejercicio: ejercicio })
/** `antes`: el guardada_at de la que se tenía delante; si alguien la ha cambiado después, no se pisa. */
export const guardarTarifa = (cuenta: string, ejercicio: number, tarifa: Tarifa, antes: string | null) =>
  rpc<TarifaLeida>('conta_renta_tarifa_guardar', { p_cuenta: cuenta, p_ejercicio: ejercicio, p_tarifa: tarifa, p_antes: antes })
export const leerPrecios = (cuenta: string, ejercicio: number) => rpc<PrecioRenta[] | null>('conta_renta_precios', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => x ?? [])
export const leerPrecioDe = (cuenta: string, ejercicio: number, declaracion: string) =>
  rpc<PrecioRenta[] | null>('conta_renta_precios', { p_cuenta: cuenta, p_ejercicio: ejercicio, p_declaracion: declaracion }).then((x) => x?.[0] ?? null)
export const ponerPrecio = (declaracion: string, x: { clase: Clase | null; familia: boolean; fijo: number | null; motivo: string }) =>
  rpc<void>('conta_renta_precio_poner', { p_declaracion: declaracion, p_clase: x.clase, p_familia: x.familia, p_fijo_cents: x.fijo, p_motivo: x.motivo.trim() || null })
