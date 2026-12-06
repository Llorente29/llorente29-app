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
  // «Configuración de la aplicación» (06/12): la carpeta, el sobre, la pluma de la firma y los botones redondos y cuadrado
  // con «+» (y «−» del zoom), como los de ERP10.
  carpeta: 'M2 7a2 2 0 0 1 2-2h8l3 3h13a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z',
  sobre: 'M2 7h28v18H2zM4.5 9.5 16 18l11.5-8.5v-.5h-23z',
  firma: 'M21 3l6 6-13 13-7 1 1-7zM5 27h22v3H5z',
  masLleno: 'M16 2a14 14 0 1 1 0 28 14 14 0 0 1 0-28zM14.3 8.5v5.8H8.5v3.4h5.8v5.8h3.4v-5.8h5.8v-3.4h-5.8V8.5z',
  mas: 'M16 2a14 14 0 1 1 0 28 14 14 0 0 1 0-28zm0 2.6a11.4 11.4 0 1 0 0 22.8 11.4 11.4 0 0 0 0-22.8zM14.7 9h2.6v5.7H23v2.6h-5.7V23h-2.6v-5.7H9v-2.6h5.7z',
  menos: 'M16 2a14 14 0 1 1 0 28 14 14 0 0 1 0-28zm0 2.6a11.4 11.4 0 1 0 0 22.8 11.4 11.4 0 0 0 0-22.8zM9 14.7h14v2.6H9z',
  masCuadro: 'M5 3h22a2 2 0 0 1 2 2v22a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14.3 8v6.3H8v3.4h6.3V24h3.4v-6.3H24v-3.4h-6.3V8z',
  modulos: 'M16 2a14 14 0 1 1 0 28 14 14 0 0 1 0-28zm0 3a11 11 0 1 0 0 22 11 11 0 0 0 0-22zM10.5 9h4.5v6h-4.5zM17 9h4.5v6H17zM10.5 17h4.5v6h-4.5zM17 17h4.5v6H17z',
} as const

export type NombreDibujo = keyof typeof DIBUJOS

export function Dibujo({ d, tam = 22 }: { d: NombreDibujo; tam?: number }) {
  return <svg viewBox="0 0 32 32" width={tam} height={tam} fill="currentColor" fillRule="evenodd" aria-hidden="true" focusable="false"><path d={DIBUJOS[d]} /></svg>
}
