// src/modules/conta/nucleo/ficha/textos.ts
//
// K04 · Lo que dicen las piezas de una ficha del núcleo: las cifras («1.240,00»)
// y la ayuda de teclas del pie, como la maqueta.

const euros = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })
export const cifra = (n: number | null | undefined): string => (n === null || n === undefined ? '' : euros.format(n))

