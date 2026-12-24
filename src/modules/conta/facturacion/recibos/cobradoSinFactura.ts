// src/modules/conta/facturacion/recibos/cobradoSinFactura.ts
//
// CSF2 (24/12) · «Cobrado sin factura» en «Recibos y cobros»: cada cobro de GoCardless, del banco o con tarjeta que no está en ninguna
// factura, con su porqué. Es la misma lista que mira el control de cada mañana, que avisa por un correo interno. Solo en las empresas
// vigiladas; en las demás, la pantalla no cambia.
// Nombres dentro de cadena (regla 40), de la 20261224T2200_vxkh92_csf2_cobrado_sin_factura: conta_cobrado_sin_factura(p_company).

import { rpc } from '@/modules/conta/services/bd'
import { euros } from './modelo'

export interface CobroSinFactura {
  clave: string
  via: string
  fecha: string
  cent: number
  cliente: string | null
  concepto: string | null
  motivo: string
  /** Una factura suya de esas fechas que no tiene ningún cobro atado: puede ser la de este cobro. */
  puedeSer: string | null
}
export interface ListaSinFactura { aplica: boolean; desde: string | null; filas: CobroSinFactura[] }

type Fila = Record<string, unknown>
const txt = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null)

export function aSinFactura(d: Fila | null | undefined): ListaSinFactura {
  const filas = Array.isArray(d?.filas) ? (d.filas as Fila[]) : []
  return {
    aplica: d?.aplica === true,
    desde: txt(d?.desde),
    filas: filas.map((x) => ({
      clave: String(x.clave), via: String(x.via ?? ''), fecha: String(x.fecha ?? ''), cent: Number(x.cent ?? 0), cliente: txt(x.nombre),
      concepto: txt(x.concepto), motivo: String(x.motivo ?? ''), puedeSer: txt(x.puede_ser),
    })),
  }
}

/** La cifra: la suma de las filas que se ven, nunca otra (regla 9 del proyecto). */
export const totalSinFactura = (filas: readonly CobroSinFactura[]) => filas.reduce((t, f) => t + f.cent, 0)

export const fraseSinFactura = (filas: readonly CobroSinFactura[]) =>
  `${filas.length === 1 ? '1 cobro' : `${filas.length} cobros`} sin factura: ${euros(totalSinFactura(filas))}`

/** El desglose por vía, que suma la cifra: «GoCardless 2 · 50,00 €», «Banco 1 · 20,00 €»… */
export function porVia(filas: readonly CobroSinFactura[]): { via: string; n: number; cent: number }[] {
  const m = new Map<string, { via: string; n: number; cent: number }>()
  for (const f of filas) {
    const v = m.get(f.via) ?? { via: f.via, n: 0, cent: 0 }
    v.n += 1
    v.cent += f.cent
    m.set(f.via, v)
  }
  return [...m.values()].sort((a, b) => b.cent - a.cent || a.via.localeCompare(b.via))
}

/** Quien no es administrador ni encargado, o no lleva esta empresa, no la ve: para esa persona no es un fallo. */
export const noEsParaTi = (fallo: string | null | undefined) => /Solo un administrador o un encargado|No tienes permiso para esta empresa/.test(fallo ?? '')

export const leerSinFactura = async (empresa: string) => aSinFactura(await rpc<Fila>('conta_cobrado_sin_factura', { p_company: empresa }))
