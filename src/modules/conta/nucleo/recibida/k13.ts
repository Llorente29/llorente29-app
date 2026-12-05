// src/modules/conta/nucleo/recibida/k13.ts
//
// K13 · La recibida calcada de ERP10 (maqueta 17b): la lógica de lo que la ficha nueva decide sola, sin pantalla.
//   · el IVA: dos grupos por fila; empieza con dos filas y, cuando se usa el último hueco libre, sale otra vacía;
//   · el código corto de local, marca y plataforma: con Intro, el código exacto elige; la lupa busca por código y nombre.

/** Cuántas filas de IVA enseña la ficha: dos grupos por fila, al menos dos filas, y siempre un hueco libre al final. */
export function filasDeIva(usados: number): number {
  const n = Math.max(0, Math.floor(usados))
  return Math.max(2, Math.floor(n / 2) + 1)
}

const cent = (x: number) => Math.round(x * 100)

/**
 * K13r · Intro en el importe de la única línea (Julio, 05/12, como ERP10): con menos que la base, la línea se queda con lo
 * escrito y sale otra con lo que falta. null si no hay que partir (vacío, cero, la base entera o más).
 */
export function partirEnDosLineas(base: number, escrito: number): [number, number] | null {
  if (!Number.isFinite(escrito) || escrito <= 0) return null
  const falta = cent(base) - cent(escrito)
  if (falta <= 0) return null
  return [cent(escrito) / 100, falta / 100]
}

/** K13r · Intro en el importe de la última línea: lo que falta para la base, o null si ya suman la base (o más, o hay alguna sin leer). */
export function loQueFalta(base: number, importes: readonly (number | null)[]): number | null {
  if (importes.some((x) => x === null || !Number.isFinite(x))) return null
  const falta = cent(base) - importes.reduce<number>((t, x) => t + cent(x ?? 0), 0)
  return falta > 0 ? falta / 100 : null
}

export interface ConCodigo { id: string; nombre: string; codigo: string | null }

/** Lo que elige el código escrito al pulsar Intro: el que tiene ese código exacto (sin mirar mayúsculas), o ninguno. */
export function elegidoPorCodigo<T extends ConCodigo>(lista: readonly T[], escrito: string): T | null {
  const q = escrito.trim().toUpperCase()
  if (!q) return null
  return lista.find((x) => (x.codigo ?? '').toUpperCase() === q) ?? null
}

const sinAcentos = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** La lupa: por código (empieza por) y por nombre (contiene), sin acentos; primero los del código. */
export function buscarPorCodigoYNombre<T extends ConCodigo>(lista: readonly T[], q: string): T[] {
  const t = sinAcentos(q.trim())
  if (!t) return [...lista].sort((a, b) => (a.codigo === null ? 1 : 0) - (b.codigo === null ? 1 : 0) || (a.codigo ?? '').localeCompare(b.codigo ?? ''))
  const porCodigo = lista.filter((x) => sinAcentos(x.codigo ?? '').startsWith(t))
  const porNombre = lista.filter((x) => !porCodigo.includes(x) && sinAcentos(x.nombre).includes(t))
  return [...porCodigo, ...porNombre]
}
