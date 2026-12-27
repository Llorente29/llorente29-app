// src/modules/conta/piel/tituloSiSeCorta.ts
//
// 27/12 · Una casilla estrecha corta un nombre largo («K05A-1-1-Cliente de Prueba…»): al pasar el ratón, se lee entero.
// Va en el `onMouseOver` de la ficha y vale para todas sus casillas. Una que ya dice algo al pasar el ratón (la suya o la
// de su caja) se deja como está.

import type { MouseEvent } from 'react'

export function tituloSiSeCorta(e: MouseEvent<HTMLElement>): void {
  const c = e.target
  if (!(c instanceof HTMLInputElement)) return
  const puesto = c.dataset.tituloSolo === 'si'
  if (!puesto && c.closest('[title]')) return
  const texto = c.value || c.placeholder
  if (texto && c.scrollWidth > c.clientWidth) {
    c.title = texto
    c.dataset.tituloSolo = 'si'
  } else if (puesto) {
    c.removeAttribute('title')
    delete c.dataset.tituloSolo
  }
}
