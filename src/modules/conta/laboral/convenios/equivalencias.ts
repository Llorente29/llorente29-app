// src/modules/conta/laboral/convenios/equivalencias.ts
//
// Cegid llama «208» a lo que el boletín llama «III C». Aquí, lo puro: qué categorías de Cegid no están en una tabla, cuál
// es la de cada una y cuál propone Sumied. Sumied solo propone; la decide una persona.

import type { Categoria } from './convenios'

/** Una pareja ya decidida y guardada. */
export interface Equivalencia { categoria: string; categoria_nueva: string }

export interface Propuesta {
  /** La que se propone, o null si no hay una sola. */
  categoria: string | null
  /** Coinciden el sueldo base y la clase de local: se puede marcar en bloque. */
  clara: boolean
  motivo: string
  /** Con varias posibles, cuáles son. */
  posibles: string[]
}

export interface FilaPareja {
  categoria: string
  nombre: string
  base: Categoria['base']
  /** La guardada, o null. */
  pareja: Categoria | null
  propuesta: Propuesta
  personas: number
}

/** La clase de local que Cegid escribe entre paréntesis en el nombre, con la letra que le pone el boletín de hostelería. */
export function claseDeLocal(nombre: string): 'A' | 'B' | 'C' | 'D' | null {
  const i = nombre.lastIndexOf('(')
  if (i < 0) return null
  const t = nombre.slice(i + 1).toUpperCase().trim()
  if (t.startsWith('CATERING')) return 'D'
  // Solo cuando habla de restaurantes o tenedores: un «GRUPO 3» o un «3 MESES» no es una clase de local.
  const m = /^(RE?ST?\.?\s*)?(5\s*Y\s*4|3|2\s*Y\s*1)\s*(TE[A-Z]*)?\.?\s*\)?$/.exec(t)
  if (!m || (!m[1] && !m[3])) return null
  return m[2].startsWith('5') ? 'A' : m[2].startsWith('2') ? 'C' : 'B'
}

const letra = (categoria: string) => /(?:^|\s)([A-D])$/.exec(categoria.trim())?.[1] ?? null

export function proponer(de: Pick<Categoria, 'nombre' | 'base'>, destino: readonly Categoria[]): Propuesta {
  const sueldo = de.base?.importe
  const iguales = sueldo == null ? [] : destino.filter((c) => c.base?.importe === sueldo && c.base.unidad === de.base!.unidad)
  if (iguales.length === 0) return { categoria: null, clara: false, motivo: 'Ninguna tiene el mismo sueldo base.', posibles: [] }
  const clase = claseDeLocal(de.nombre)
  const deClase = clase ? iguales.filter((c) => letra(c.categoria) === clase) : []
  if (deClase.length === 1) return { categoria: deClase[0].categoria, clara: true, motivo: 'Mismo sueldo base y misma clase de local.', posibles: [] }
  if (iguales.length === 1) {
    return { categoria: iguales[0].categoria, clara: false, motivo: clase ? 'Mismo sueldo base, pero no cuadra la clase de local.' : 'Mismo sueldo base. El nombre no dice la clase de local.', posibles: [] }
  }
  return { categoria: null, clara: false, motivo: `${iguales.length} tienen el mismo sueldo base.`, posibles: iguales.map((c) => c.categoria) }
}

/** Las categorías de Cegid que la tabla no tiene con su nombre: a cada una, su pareja y la propuesta. Primero las de gente. */
export function filasDeParejas(cegid: readonly Categoria[], destino: readonly Categoria[], pares: readonly Equivalencia[], personas: ReadonlyMap<string, number>): FilaPareja[] {
  const suyas = new Map(destino.map((c) => [c.categoria, c]))
  // Puede tener una por cada forma de llamarla: aquí vale la que esta tabla tiene.
  const guardada = new Map(pares.filter((p) => suyas.has(p.categoria_nueva)).map((p) => [p.categoria, p.categoria_nueva]))
  return cegid.filter((c) => !suyas.has(c.categoria)).map((c): FilaPareja => ({
    categoria: c.categoria, nombre: c.nombre, base: c.base, pareja: suyas.get(guardada.get(c.categoria) ?? '') ?? null,
    propuesta: proponer(c, destino), personas: personas.get(c.categoria) ?? 0,
  })).sort((a, b) => b.personas - a.personas)
}

/** La cuenta, con sus partes a la vista. */
export function fraseParejas(fs: readonly FilaPareja[]): string {
  const hechas = fs.filter((f) => f.pareja).length
  const claras = fs.filter((f) => !f.pareja && f.propuesta.clara).length
  const n = (x: number) => x.toLocaleString('es-ES')
  return `${n(fs.length)} categorías de Cegid que esta tabla llama de otra manera: ${n(hechas)} ${hechas === 1 ? 'emparejada' : 'emparejadas'} y ${n(fs.length - hechas)} sin emparejar`
    + (fs.length > hechas ? ` (${n(claras)} con propuesta clara y ${n(fs.length - hechas - claras)} que hay que mirar).` : '.')
}
