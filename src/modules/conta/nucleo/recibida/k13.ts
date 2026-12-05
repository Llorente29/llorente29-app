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
