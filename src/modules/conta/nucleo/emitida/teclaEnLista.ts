// src/modules/conta/nucleo/emitida/teclaEnLista.ts
//
// AUD1 (23/12) · Qué hace una tecla sobre la lista de clientes de una factura. Puro: la pantalla solo lo aplica.
// Las flechas dan la vuelta; Intro elige el marcado o, sin marcar, el único que hay. Con varios y ninguno marcado, Intro no
// elige por su cuenta: facturar al cliente equivocado es peor que una flecha más.

export type EfectoTecla = { marca: number } | { elige: number } | null

export function teclaEnLista({ tecla, marcado, cuantos }: { tecla: string; marcado: number; cuantos: number }): EfectoTecla {
  if (cuantos === 0) return null
  if (tecla === 'ArrowDown') return { marca: marcado >= cuantos - 1 ? 0 : marcado + 1 }
  if (tecla === 'ArrowUp') return { marca: marcado <= 0 ? cuantos - 1 : marcado - 1 }
  if (tecla === 'Enter') return marcado >= 0 && marcado < cuantos ? { elige: marcado } : cuantos === 1 ? { elige: 0 } : null
  return null
}
