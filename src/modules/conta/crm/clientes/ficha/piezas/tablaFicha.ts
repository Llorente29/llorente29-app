// FD1 · Lo que decide TablaFicha, sin React: cuántas filas se enseñan y qué dice «Ver las N».
export const LIMITE_FILAS = 8

export function recortar<T>(filas: T[], limite: number, todas: boolean): { visibles: T[]; ocultas: number } {
  if (todas || filas.length <= limite) return { visibles: filas, ocultas: 0 }
  return { visibles: filas.slice(0, limite), ocultas: filas.length - limite }
}

export const textoVerTodas = (n: number): string => `Ver las ${n.toLocaleString('es-ES')}`
