// src/modules/conta/facturacion/recibos/teDeben.ts
//
// E9d · «Un único dato, estés donde estés» (Julio, 11/12 09:36). Lo que se debe, calculado en UN solo sitio: la pantalla
// «Recibos y cobros» («Devuelto: te deben», en el mes de hoy) y el informe «Situación de cobros» («Te deben hoy») salen de
// aquí, con la misma lectura (conta_impagados al momento, por el motor de impagados) y la misma regla. Puro: no lee nada.
//
// Por qué en vivo y no del recibo guardado (medido en producción el 11/12, QBO): el recibo de diciembre se rehízo a las
// 03:19 UTC y K14f devolvió a «debe» una cuota de noviembre a las 06:11; el recibo no la llevaba y la pantalla decía
// 6.876,90 € con el PDF en 6.973,70 €. Lo que dice si una cuota devuelta está pagada lo cambian, además de la lectura de
// la noche, K14 cada hora (conta-banco-agregador, que no rehace los recibos), K14 desde Bancos, «Cobrado por otra vía» y
// cualquier corrección de datos. Rehacer el recibo en cada uno de esos sitios deja siempre un camino por cubrir; leer en
// vivo no deja ninguno: el recibo guardado da la lista y el número, y lo que se debe lo dice el motor en ese momento.
//
// Reglas de Julio que guarda:
//   · O está pagado o no está pagado: lo cubierto por un cobro sin cuota asignada (por revisar) cuenta como debe.
//   · Solo recibos desde noviembre de 2026 (IMPAGADOS_DESDE).

import { IMPAGADOS_DESDE, type CuotaClasificada } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'

/** El primer mes que cuenta (AAAA-MM). */
export const MES_DESDE = IMPAGADOS_DESDE.slice(0, 7)

/** Si la cuota cuenta para lo que se debe: desde noviembre, devuelta (se deba o se haya pagado ya). */
export const cuentaParaTeDeben = (c: CuotaClasificada) =>
  c.mes >= MES_DESDE && (c.situacion === 'impagado' || c.situacion === 'cubierto' || c.situacion === 'pagado')

/** Lo que se debe de una cuota: lo pendiente y lo cubierto por un cobro sin cuota (por revisar = debe). Pagado, 0. */
export const debeDe = (c: CuotaClasificada) => (cuentaParaTeDeben(c) && c.situacion !== 'pagado' ? c.debeCent + c.cubiertoCent : 0)

export interface TeDeben {
  /** Lo que se debe, en céntimos. */
  cent: number
  /** Cuántos deben: clientes con ficha y pagadores sin ficha (cada uno, uno). */
  clientes: number
  /** Las cuotas que se deben (con ficha y sin ficha). */
  cuotas: number
}

/**
 * «Te deben» hoy: las cuotas del motor (con ficha) y las de los pagadores sin ficha (como cuotas del motor, con partyId
 * «sin-ficha:<pagador>»). Es LA cifra: el PDF la pinta como «Te deben hoy» y la pantalla, en el mes de hoy, como
 * «Devuelto: te deben». Las dos tienen que dar esto.
 */
export function teDebenHoy(cuotas: readonly CuotaClasificada[]): TeDeben {
  const vistas = new Set<string>()
  const clientes = new Set<string>()
  let cent = 0
  let n = 0
  for (const c of cuotas) {
    if (vistas.has(c.gcId)) continue
    vistas.add(c.gcId)
    const d = debeDe(c)
    if (d <= 0) continue
    cent += d
    n += 1
    clientes.add(c.partyId)
  }
  return { cent, clientes: clientes.size, cuotas: n }
}

/** CLI27 · Lo mismo, cliente a cliente (la lista de «Clientes»): la suma es teDebenHoy().cent. Quien no debe nada no sale. */
export function debePorCliente(cuotas: readonly CuotaClasificada[]): Map<string, number> {
  const vistas = new Set<string>()
  const m = new Map<string, number>()
  for (const c of cuotas) {
    if (vistas.has(c.gcId)) continue
    vistas.add(c.gcId)
    const d = debeDe(c)
    if (d > 0) m.set(c.partyId, (m.get(c.partyId) ?? 0) + d)
  }
  return m
}
