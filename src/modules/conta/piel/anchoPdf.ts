// src/modules/conta/piel/anchoPdf.ts
//
// El ancho del panel del PDF en las fichas, al abrirlas.
// Ajuste de Julio (06/12): algo más ancho que en la maqueta (a 1366, ~420 px en vez de 341) y con separador arrastrable,
// recordado por persona (el de siempre: conta_user_pref.reparto_documento, ConDocumento). Por encima, lo de la maqueta:
// la ficha se queda en su ancho (1116 px) y lo que sobra es del PDF.

export const PDF_MINIMO_1366 = 420
export const FICHA_ANCHO = 1116
/** Lo que el marco quita al ancho del navegador antes de la ventana (módulos 76 + márgenes de la ventana 16 + bordes). */
export const MARCO_LADO = 94

/** El ancho del PDF (px) al abrir, para una ventana del navegador de este ancho, si la persona no ha movido el separador. */
export function anchoPdfAlAbrir(anchoNavegador: number): number {
  const ventana = Math.max(0, anchoNavegador - MARCO_LADO)
  return Math.round(Math.max(PDF_MINIMO_1366, ventana - FICHA_ANCHO))
}

/** Lo mismo como parte (0–1) de la caja de la ficha y el PDF, que es lo que guarda y usa el separador (ConDocumento). */
export function parteDelPdfAlAbrir(anchoNavegador: number): number {
  const ventana = Math.max(1, anchoNavegador - MARCO_LADO)
  return Math.min(0.6, anchoPdfAlAbrir(anchoNavegador) / ventana)
}
