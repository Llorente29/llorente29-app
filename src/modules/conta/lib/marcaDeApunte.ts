// src/modules/conta/lib/marcaDeApunte.ts
//
// MFC · LA MARCA DE UN APUNTE (decisión de Julio, 07–08/12: un nombre comercial ES una marca y sus ventas cuentan dentro
// de ella). Una marca puede tener varias subcuentas de ventas y de devoluciones: la principal (la que usa el motor de
// ventas, conta_ventas_marca) y las de sus nombres comerciales (conta_marca_subcuenta). La regla, la misma que la base
// (conta_marca_de_apunte y _conta_informe_apuntes, 20261216T1130):
//
//   la marca que lleva el apunte; si no lleva, la de su subcuenta; si tampoco, ninguna («Sin marca»).
//
// Puro: sin base ni pantalla. Lo usa la pantalla de Definiciones › Analítica («Marcas y sus subcuentas de ventas») y lo
// puede usar quien lea apuntes sueltos en el front (el informe y la analítica ya lo reciben resuelto de la base).

export type PapelSubcuenta = 'ventas' | 'devoluciones'

/** Una subcuenta de una marca, como la da conta_marcas_subcuentas. */
export interface SubcuentaDeMarca {
  cuentaId: string
  cuenta: string
  nombre: string
  papel: PapelSubcuenta
  /** La del motor de ventas (conta_ventas_marca). Las demás son de un nombre comercial. */
  principal: boolean
  nombreComercial: string | null
  /** Lo que ha pasado por ella en el año (validado): cuántos apuntes y cuánto vende (haber − debe). */
  apuntes: number
  importe: number
}

export interface MarcaConSubcuentas { id: string; nombre: string; activa: boolean; subcuentas: SubcuentaDeMarca[] }

/** Una subcuenta del grupo 70 que aún no es de ninguna marca: la que se puede añadir. */
export interface SubcuentaLibre { cuentaId: string; cuenta: string; nombre: string; papel: PapelSubcuenta }

export interface MarcasSubcuentas { desde: string; marcas: MarcaConSubcuentas[]; libres: SubcuentaLibre[]; puede: boolean }

/** De la subcuenta a su marca (todas las marcas, la principal y las adicionales). */
export function mapaSubcuentaMarca(marcas: readonly MarcaConSubcuentas[]): Map<string, string> {
  const m = new Map<string, string>()
  // La principal manda (como en la vista de la base), aunque una adicional dijera otra cosa.
  for (const principal of [true, false]) {
    for (const b of marcas) for (const s of b.subcuentas) if (s.principal === principal && !m.has(s.cuentaId)) m.set(s.cuentaId, b.id)
  }
  return m
}

/** La marca de un apunte: la suya; si no lleva, la de su subcuenta; si tampoco, null. */
export function marcaDeApunte(apunte: { brandId?: string | null; companyAccountId: string }, mapa: ReadonlyMap<string, string>): string | null {
  return apunte.brandId || mapa.get(apunte.companyAccountId) || null
}

/** El papel de una subcuenta por su código: la 708 es de devoluciones; el resto del grupo 70, de ventas. */
export function papelDeCodigo(codigo: string): PapelSubcuenta | null {
  if (!/^70/.test(codigo)) return null
  return /^708/.test(codigo) ? 'devoluciones' : 'ventas'
}

/** Por qué no se puede añadir todavía (null: se puede). La base dice lo mismo, y más (la 70 de otra marca…). */
export function porQueNoSeAnade(cuentaId: string | null, nombreComercial: string): string | null {
  if (!cuentaId) return 'Elige la subcuenta.'
  if (!nombreComercial.trim()) return 'Escribe el nombre comercial con el que se vende por esa subcuenta.'
  if (nombreComercial.trim().length > 120) return 'El nombre comercial es demasiado largo (120 letras como mucho).'
  return null
}

/** Las subcuentas de una marca en su orden: la principal primero, ventas antes que devoluciones, por código. */
export function ordenSubcuentas(xs: readonly SubcuentaDeMarca[]): SubcuentaDeMarca[] {
  return [...xs].sort((a, b) => Number(b.principal) - Number(a.principal) || (a.papel === b.papel ? 0 : a.papel === 'ventas' ? -1 : 1) || a.cuenta.localeCompare(b.cuenta))
}

/** Los nombres comerciales de una marca (sin repetir), para la lista. */
export function nombresComerciales(m: MarcaConSubcuentas): string[] {
  return [...new Set(m.subcuentas.filter((s) => !s.principal && s.nombreComercial).map((s) => s.nombreComercial as string))]
}

/** Lo que vende la marca en el año por todas sus subcuentas (ventas menos devoluciones). */
export function totalMarca(m: MarcaConSubcuentas): number {
  return Math.round(m.subcuentas.reduce((t, s) => t + s.importe, 0) * 100) / 100
}

/** De lo que devuelve la base a los tipos del front. */
export function deLaBase(r: unknown): MarcasSubcuentas {
  const x = (r ?? {}) as Record<string, unknown>
  const lista = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : [])
  return {
    desde: String(x.desde ?? ''),
    puede: x.puede === true,
    marcas: lista(x.marcas).map((b) => ({
      id: String(b.id), nombre: String(b.nombre ?? ''), activa: b.activa !== false,
      subcuentas: ordenSubcuentas(lista(b.subcuentas).map((s) => ({
        cuentaId: String(s.cuenta_id), cuenta: String(s.cuenta ?? ''), nombre: String(s.nombre ?? ''),
        papel: s.papel === 'devoluciones' ? 'devoluciones' : 'ventas', principal: s.principal === true,
        nombreComercial: s.nombre_comercial == null ? null : String(s.nombre_comercial),
        apuntes: Number(s.apuntes ?? 0), importe: Number(s.importe ?? 0),
      }))),
    })),
    libres: lista(x.libres).map((s) => ({ cuentaId: String(s.cuenta_id), cuenta: String(s.cuenta ?? ''), nombre: String(s.nombre ?? ''), papel: s.papel === 'devoluciones' ? 'devoluciones' : 'ventas' })),
  }
}
