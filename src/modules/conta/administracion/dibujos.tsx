// src/modules/conta/administracion/dibujos.tsx
//
// Los iconos macizos de las ventanas de Administración (maqueta 18a2): guardar, nuevo y documento de la barra, la lupa de
// la lista y los tres de «Configuración de módulos». Rejilla de 32 y rellenos, como los de la cinta (19s); los huecos,
// con evenodd. Propios de estas ventanas: la cinta tiene los suyos (nucleo/iconos), sin estos dibujos.

/** Lo que ERP10 tiene y Sumied aún no: se ve en su sitio, apagado, con esta frase. */
export const AUN_NO = 'Aún no está en Sumied'

const DIBUJOS = {
  guardar: 'M6 3h17l6 6v18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 3.5v8h13v-8zM17.5 5h2.6v5h-2.6zM8.5 17v10.5h16V17z',
  nuevo: 'M8 2h11v8h8v18a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM21 2.6l5.4 5.4H21zM15 14.5h3v4h4v3h-4v4h-3v-4h-4v-3h4z',
  documento: 'M8 2h11v8h8v18a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM21 2.6l5.4 5.4H21z',
  lupa: 'M13 2.5a10.5 10.5 0 1 1 0 21 10.5 10.5 0 0 1 0-21zm0 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM19.8 22.6l2.8-2.8 7 7-2.8 2.8z',
  lista: 'M4 6h24v3.4H4zM4 14.3h24v3.4H4zM4 22.6h24V26H4z',
  copiar: 'M11 3h15a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1.5 3.5v12h12v-12zM4 10h2.5v16.5H23V29H6a2 2 0 0 1-2-2z',
  modulos: 'M5 3h22a2 2 0 0 1 2 2v22a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1.5 3.5v8h8v-8zm11 0v8h8v-8zm-11 11v8h8v-8zm11 0v8h8v-8z',
} as const

export type NombreDibujo = keyof typeof DIBUJOS

export function Dibujo({ d, tam = 22 }: { d: NombreDibujo; tam?: number }) {
  return <svg viewBox="0 0 32 32" width={tam} height={tam} fill="currentColor" fillRule="evenodd" aria-hidden="true" focusable="false"><path d={DIBUJOS[d]} /></svg>
}
