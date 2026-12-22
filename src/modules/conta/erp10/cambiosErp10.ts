// src/modules/conta/erp10/cambiosErp10.ts
//
// ESP7 · Lo que alguien ha corregido o borrado en ERP10 y Sumied tiene de otra manera: lo que se dice. Puro. Lo prueba tests/conta/erp10/cambiosVista.test.ts.

import { cuantos } from '../../../../supabase/functions/_shared/traer/textos'

export type TipoCambio = 'cambiado' | 'borrado' | 'nuevo'
export interface CambioPorDecidir {
  clave: string; tipo: TipoCambio; fecha: string; numero: string; que: string; motivo: string
  /** En euros; null: en ese lado no está. */
  sumied: number | null; erp10: number | null
  /** ¿Lo puede igualar Sumied? Si no, se arregla a mano o se deja así. */
  sePuede: boolean
  /** Alguien ya ha dicho que se iguale: lo hace la vuelta siguiente. */
  pedido: boolean
}
export interface CambioIgualado { id: string; tipo: TipoCambio; fecha: string; numero: string; que: string; antes: number | null; despues: number | null; hechoEn: string }
export interface CambiosErp10 { encendida: boolean; porDecidir: CambioPorDecidir[]; esperan: number; igualados: CambioIgualado[] }

const num = (x: unknown): number | null => (x === null || x === undefined ? null : Number(x))
const filas = (x: unknown) => (Array.isArray(x) ? x : []) as Record<string, unknown>[]
const tipoDe = (x: unknown): TipoCambio => (x === 'borrado' || x === 'nuevo' ? x : 'cambiado')
/** La base lo escribe para ir detrás de «cambia»: en la tabla, con mayúscula y punto. */
const frase = (x: unknown) => { const t = String(x ?? '').trim(); return t ? `${t[0].toUpperCase()}${t.slice(1).replace(/\.$/, '')}.` : '' }

export function aCambios(r: Record<string, unknown>): CambiosErp10 {
  return {
    encendida: r.encendida === true, esperan: Number(r.esperan ?? 0),
    porDecidir: filas(r.consultar).map((c) => ({
      clave: String(c.clave), tipo: tipoDe(c.tipo), fecha: String(c.fecha), numero: String(c.numero), que: frase(c.que), motivo: String(c.motivo ?? ''),
      sumied: num(c.importe_sumied), erp10: num(c.importe_erp10), sePuede: c.se_puede === true, pedido: c.pedido === true,
    })),
    igualados: filas(r.igualados).map((c) => ({
      id: String(c.id), tipo: tipoDe(c.tipo), fecha: String(c.fecha), numero: String(c.numero), que: frase(c.que), antes: num(c.importe_antes), despues: num(c.importe_despues), hechoEn: String(c.hecho_en),
    })),
  }
}

/** Cuántos y cuánto en cada lado: lo que suman las dos columnas de la lista. */
export function sumaCambios(cs: readonly Pick<CambioPorDecidir, 'sumied' | 'erp10'>[]): { sumied: number; erp10: number } {
  const suma = (k: 'sumied' | 'erp10') => Math.round(cs.reduce((s, c) => s + (c[k] ?? 0) * 100, 0)) / 100
  return { sumied: suma('sumied'), erp10: suma('erp10') }
}

export const tituloPorDecidir = (n: number) => (n === 1 ? '1 documento no está igual en ERP10 y en Sumied' : `${n} documentos no están igual en ERP10 y en Sumied`)

/** Lo que Sumied iguala sin preguntar, y todavía no ha igualado. */
export function fraseEsperan(c: Pick<CambiosErp10, 'esperan' | 'encendida'>): string | null {
  if (!c.esperan) return null
  return c.encendida
    ? `${cuantos(c.esperan, 'cambio más se iguala solo', 'cambios más se igualan solos')} en la próxima vuelta.`
    : `${cuantos(c.esperan, 'cambio más se igualará solo', 'cambios más se igualarán solos')} cuando enciendas en Ajustes que lo de ERP10 entre solo.`
}
