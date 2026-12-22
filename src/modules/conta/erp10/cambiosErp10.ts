// src/modules/conta/erp10/cambiosErp10.ts
//
// ESP7 · Lo que alguien ha corregido o borrado en ERP10 y Sumied tiene de otra manera: lo que se dice. Puro. Lo prueba tests/conta/erp10/cambiosVista.test.ts.

export type TipoCambio = 'cambiado' | 'borrado' | 'nuevo'
export interface CambioPorDecidir {
  clave: string; tipo: TipoCambio; fecha: string; numero: string; que: string; motivo: string
  /** En euros; null: en ese lado no está. */
  sumied: number | null; erp10: number | null
  /** ¿Lo puede igualar Sumied? Solo, o porque un administrador diga que sí (si su única pega es la fecha: 2025, un mes cerrado…). Si no, se arregla a mano o se deja así. */
  sePuede: boolean
  /** Alguien ya ha dicho que se iguale: lo hace la vuelta siguiente. */
  pedido: boolean
}
export interface CambioIgualado { id: string; tipo: TipoCambio; fecha: string; numero: string; que: string; antes: number | null; despues: number | null; hechoEn: string }
/** Uno que se iguala sin preguntar, o que se igualaría si Sumied no estuviera solo mirando. */
export type CambioSolo = Pick<CambioPorDecidir, 'clave' | 'tipo' | 'fecha' | 'numero' | 'que' | 'sumied' | 'erp10'>
export interface CambiosErp10 {
  /** Lo de ERP10 entra solo (Ajustes). Sin eso, tampoco se comparan los cambios. */
  traida: boolean
  /** Los cambios se igualan solos. Si no, solo se miran. */
  encendida: boolean
  porDecidir: CambioPorDecidir[]; esperan: CambioSolo[]; igualados: CambioIgualado[]
}

const num = (x: unknown): number | null => (x === null || x === undefined ? null : Number(x))
const filas = (x: unknown) => (Array.isArray(x) ? x : []) as Record<string, unknown>[]
const tipoDe = (x: unknown): TipoCambio => (x === 'borrado' || x === 'nuevo' ? x : 'cambiado')
/** La base lo escribe para ir detrás de «cambia»: en la tabla, con mayúscula y punto. */
const frase = (x: unknown) => { const t = String(x ?? '').trim(); return t ? `${t[0].toUpperCase()}${t.slice(1).replace(/\.$/, '')}.` : '' }

const aSolo = (c: Record<string, unknown>): CambioSolo => ({
  clave: String(c.clave), tipo: tipoDe(c.tipo), fecha: String(c.fecha), numero: String(c.numero), que: frase(c.que), sumied: num(c.importe_sumied), erp10: num(c.importe_erp10),
})

export function aCambios(r: Record<string, unknown>): CambiosErp10 {
  return {
    traida: r.traida === true, encendida: r.encendida === true, esperan: filas(r.esperan).map(aSolo),
    porDecidir: filas(r.consultar).map((c) => ({ ...aSolo(c), motivo: String(c.motivo ?? ''), sePuede: c.se_puede === true || c.con_permiso === true, pedido: c.pedido === true })),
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

/** El título de lo que se iguala sin preguntar: qué va a pasar con ello. */
export function tituloSolos(c: Pick<CambiosErp10, 'esperan' | 'encendida'>): string {
  const uno = c.esperan.length === 1, n = uno ? '1 cambio de ERP10' : `${c.esperan.length} cambios de ERP10`
  return c.encendida ? `${n} se ${uno ? 'iguala solo' : 'igualan solos'} en la próxima vuelta` : `${n} que se ${uno ? 'igualaría solo' : 'igualarían solos'} si lo enciendes`
}
