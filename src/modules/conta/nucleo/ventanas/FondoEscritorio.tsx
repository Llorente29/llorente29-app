// src/modules/conta/nucleo/ventanas/FondoEscritorio.tsx
//
// E1 · Lo que se ve detrás de las ventanas, abajo a la derecha (Julio, 05/12 22:14: «algo más colorido que le dé
// alegría»): un dibujo nuestro, de línea, con los colores de Sumied (una factura con su ✓, un libro mayor abierto y unos
// documentos), y el logo de Sumied a todo color. Las ventanas lo tapan; no se pulsa ni lo lee el lector de pantalla.

import { LogoHorizontal } from '@/marca/PiezasMarca'

const BLANCO = 'rgba(255,255,255,.92)'
const SUAVE = 'rgba(255,255,255,.55)'
const TURQUESA = '#06E6DC'
const AZUL = '#0A8EFF'

function Dibujo() {
  return (
    <svg className="k-fondo-dibujo" viewBox="0 0 340 210" width="340" height="210" aria-hidden="true" focusable="false"
      fill="none" strokeLinecap="round" strokeLinejoin="round">
      {/* Los documentos de detrás, apilados */}
      <g stroke={SUAVE} strokeWidth="2.5">
        <path d="M24 46 l70 -14 l22 104 l-70 14 z" />
        <path d="M40 30 l70 -10 l15 96" />
      </g>
      {/* El libro mayor, abierto: dos páginas con sus rayas y la columna del debe y el haber */}
      <g stroke={BLANCO} strokeWidth="3">
        <path d="M92 150 q38 -16 76 0 v-92 q-38 -16 -76 0 z" />
        <path d="M168 150 q38 -16 76 0 v-92 q-38 -16 -76 0" />
        <path d="M168 58 v92" />
      </g>
      <g stroke={SUAVE} strokeWidth="2">
        <path d="M104 74 h52 M104 88 h52 M104 102 h52 M104 116 h40 M104 130 h46" />
        <path d="M180 74 h52 M180 88 h52 M180 102 h52 M180 116 h52 M180 130 h34" />
        <path d="M136 66 v72 M212 66 v72" stroke={AZUL} strokeWidth="2" />
      </g>
      {/* La factura, delante, con sus líneas, el total y su ✓ */}
      <g>
        <path d="M232 40 h66 l16 16 v110 l-9 -6 l-9 6 l-9 -6 l-9 6 l-9 -6 l-9 6 l-9 -6 l-9 6 z" fill="rgba(10,91,240,.35)" stroke={BLANCO} strokeWidth="3" />
        <path d="M298 40 v16 h16" stroke={BLANCO} strokeWidth="3" />
        <path d="M246 66 h34 M246 80 h52 M246 94 h52 M246 108 h40" stroke={SUAVE} strokeWidth="2.2" />
        <path d="M270 128 h30" stroke={TURQUESA} strokeWidth="3.2" />
        <circle cx="306" cy="58" r="22" fill="#0A5BF0" stroke={TURQUESA} strokeWidth="3.4" />
        <path d="M295 58 l8 8 l14 -16" stroke="#FFFFFF" strokeWidth="4" />
      </g>
      {/* Un brillo, para que no sea solo línea */}
      <g stroke={TURQUESA} strokeWidth="2.4">
        <path d="M60 176 v12 M54 182 h12" />
        <path d="M330 120 v8 M326 124 h8" />
      </g>
    </svg>
  )
}

export function FondoEscritorio() {
  return (
    <div className="k-fondo" aria-hidden="true">
      <Dibujo />
      <LogoHorizontal blanco alto={54} />
    </div>
  )
}
