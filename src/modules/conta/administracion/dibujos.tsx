// src/modules/conta/administracion/dibujos.tsx
//
// Los iconos macizos de las ventanas de Administración (maqueta 18a2): guardar, nuevo y documento de la barra, la lupa de
// la lista y los tres de «Configuración de módulos». Rejilla de 32 y rellenos, como los de la cinta (19s); los huecos,
// con evenodd. Propios de estas ventanas: la cinta tiene los suyos (nucleo/iconos), sin estos dibujos.

/** Lo que ERP10 tiene y Sumied aún no: se ve en su sitio, apagado, con esta frase. */
export const AUN_NO = 'Aún no está en Sumied'

const DIBUJOS = {
  // A01c · Calcados de los de ERP10 (captura de Julio, 06/12): el disquete con su ranura y su círculo, la hoja con «+»,
  // las dos hojas; y en «Configuración de módulos», la lista con sus flechas, el árbol y el círculo con la rejilla.
  guardar: 'M7 3h16l6 6v16a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM9 6.5v6.5h12V6.5zM16 16a4.6 4.6 0 1 1 0 9.2 4.6 4.6 0 0 1 0-9.2z',
  nuevo: 'M8 2h11v8h8v18a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM21 2.6l5.4 5.4H21zM15 14.5h3v4h4v3h-4v4h-3v-4h-4v-3h4z',
  documento: 'M12 2h9.5L29 9.5V25a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM22.5 3.2v5.3h5.3zM4 7h4v20.5a.5.5 0 0 0 .5.5H24v2H6a2 2 0 0 1-2-2z',
  lupa: 'M13 2.5a10.5 10.5 0 1 1 0 21 10.5 10.5 0 0 1 0-21zm0 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM19.8 22.6l2.8-2.8 7 7-2.8 2.8z',
  lista: 'M3 5l4 3-4 3zM11 6.5h18v3H11zM3 13l4 3-4 3zM11 14.5h18v3H11zM3 21l4 3-4 3zM11 22.5h18v3H11z',
  copiar: 'M3 4h9v8H3zM20 4h9v8h-9zM20 20h9v8h-9zM12 7h8v2h-8zM15 9h2v14h3v2h-5z',
  modulos: 'M16 2a14 14 0 1 1 0 28 14 14 0 0 1 0-28zm0 3a11 11 0 1 0 0 22 11 11 0 0 0 0-22zM10.5 9h4.5v6h-4.5zM17 9h4.5v6H17zM10.5 17h4.5v6h-4.5zM17 17h4.5v6H17z',
} as const

export type NombreDibujo = keyof typeof DIBUJOS

export function Dibujo({ d, tam = 22 }: { d: NombreDibujo; tam?: number }) {
  return <svg viewBox="0 0 32 32" width={tam} height={tam} fill="currentColor" fillRule="evenodd" aria-hidden="true" focusable="false"><path d={DIBUJOS[d]} /></svg>
}
