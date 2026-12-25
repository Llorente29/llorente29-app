// src/modules/conta/crm/listas/columnas.ts
//
// CRML1 · Las columnas de una lista del CRM: cuáles se ven y en qué orden, a gusto de quien mira. Núcleo puro: se prueba
// sin navegador (tests/unit/modules/conta/crm/listas/columnas.test.ts).

export interface Columna<K extends string = string> { clave: K; nombre: string; /** Sale apagada hasta que se elige. */ apagada?: boolean }
export interface ColumnaElegida<K extends string = string> { clave: K; nombre: string; visible: boolean }
/** Lo que se guarda. */
export interface Eleccion { orden: string[]; ocultas: string[] }

/**
 * Las columnas con la elección aplicada. Una columna nueva (que no estaba cuando se eligió) sale al final, como venga de
 * fábrica; una que ya no existe se olvida.
 */
export function aplicar<K extends string>(defs: readonly Columna<K>[], e: Eleccion | null): ColumnaElegida<K>[] {
  const puesto = (c: Columna<K>) => { const i = e?.orden.indexOf(c.clave) ?? -1; return i < 0 ? Infinity : i }
  return defs
    .map((c, i) => ({ c, i }))
    .sort((a, b) => { const pa = puesto(a.c), pb = puesto(b.c); return pa === pb ? a.i - b.i : pa - pb })
    .map(({ c }) => ({ clave: c.clave, nombre: c.nombre, visible: e?.orden.includes(c.clave) ? !e.ocultas.includes(c.clave) : !c.apagada }))
}

export const aGuardar = (cols: readonly ColumnaElegida[]): Eleccion => ({ orden: cols.map((c) => c.clave), ocultas: cols.filter((c) => !c.visible).map((c) => c.clave) })

export const alternar = <K extends string>(cols: readonly ColumnaElegida<K>[], clave: K): ColumnaElegida<K>[] =>
  cols.map((c) => (c.clave === clave ? { ...c, visible: !c.visible } : c))

/** Lleva una columna al sitio de otra. */
export function llevar<K extends string>(cols: readonly ColumnaElegida<K>[], clave: K, a: number): ColumnaElegida<K>[] {
  const de = cols.findIndex((c) => c.clave === clave)
  if (de < 0) return [...cols]
  const sin = cols.filter((_, i) => i !== de)
  const hasta = Math.max(0, Math.min(sin.length, a))
  return [...sin.slice(0, hasta), cols[de], ...sin.slice(hasta)]
}

/** Lo guardado, si se entiende; null si no hay nada o está roto. */
export function leer(texto: string | null): Eleccion | null {
  try {
    const x = JSON.parse(texto ?? 'null') as Partial<Eleccion> | null
    const textos = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string')
    return x && textos(x.orden) && textos(x.ocultas) ? { orden: x.orden, ocultas: x.ocultas } : null
  } catch { return null }
}
