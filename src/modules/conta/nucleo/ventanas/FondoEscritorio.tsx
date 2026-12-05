// src/modules/conta/nucleo/ventanas/FondoEscritorio.tsx
//
// E1 · Lo que se ve detrás de las ventanas, abajo a la derecha, como el «Shine Despachos» de ERP10 pero nuestro (Julio,
// 05/12 22:14 y 22:31: «algo más colorido que le dé alegría», «el logo más grande y los dibujos más alegres»): un dibujo
// plano y amable, con el azul y el turquesa de Sumied y acentos cálidos (amarillo sol, coral, verde claro): una carpeta, un
// libro mayor, una factura con su ✓, una gráfica que sube, una moneda y unos destellos. Debajo, el logo de Sumied a todo
// color y grande. Las ventanas lo tapan; no se pulsa ni lo lee el lector de pantalla.

import { LogoHorizontal } from '@/marca/PiezasMarca'

const AZUL = '#0A5BF0'
const AZUL_CLARO = '#0A8EFF'
const TURQUESA = '#06E6DC'
const AMARILLO = '#FFC93C'
const NARANJA = '#FFB020'
const CORAL = '#FF7A6B'
const VERDE = '#7BE0A0'
const BLANCO = '#FFFFFF'
const TINTA = '#172443'

function Dibujo() {
  return (
    <svg className="k-fondo-dibujo" viewBox="0 0 420 260" width="420" height="260" aria-hidden="true" focusable="false" strokeLinecap="round" strokeLinejoin="round">
      {/* La sombra en el suelo */}
      <ellipse cx="215" cy="240" rx="190" ry="13" fill="rgba(0,0,0,.18)" />
      {/* La carpeta amarilla, detrás */}
      <path d="M40 92 q0 -12 12 -12 h52 l14 14 h76 q12 0 12 12 v118 q0 12 -12 12 h-142 q-12 0 -12 -12 z" fill={AMARILLO} />
      <path d="M40 112 h166 v104 q0 12 -12 12 h-142 q-12 0 -12 -12 z" fill={NARANJA} />
      {/* El libro mayor, abierto, encima de la carpeta */}
      <path d="M86 128 q42 -18 84 0 v92 q-42 -18 -84 0 z" fill={BLANCO} />
      <path d="M170 128 q42 -18 84 0 v92 q-42 -18 -84 0 z" fill="#EAF3FF" />
      <path d="M170 128 v92" stroke={AZUL} strokeWidth="3" />
      <g stroke={AZUL_CLARO} strokeWidth="4">
        <path d="M100 146 h54 M100 162 h54 M100 178 h40 M100 194 h48" />
        <path d="M186 146 h54 M186 162 h40 M186 178 h54 M186 194 h30" />
      </g>
      {/* La gráfica que sube: verde, turquesa y azul */}
      <rect x="18" y="156" width="60" height="74" rx="12" fill={BLANCO} />
      <rect x="28" y="200" width="11" height="20" rx="3" fill={VERDE} />
      <rect x="43" y="186" width="11" height="34" rx="3" fill={TURQUESA} />
      <rect x="58" y="170" width="11" height="50" rx="3" fill={AZUL} />
      {/* La factura, delante, con su total en coral y su ✓ */}
      <path d="M262 50 q0 -12 12 -12 h84 q12 0 12 12 v156 l-12 -8 l-12 8 l-12 -8 l-12 8 l-12 -8 l-12 8 l-12 -8 l-12 8 z" fill={BLANCO} />
      <rect x="278" y="62" width="46" height="10" rx="5" fill={TINTA} />
      <g stroke="#C9D7EA" strokeWidth="6">
        <path d="M278 92 h74 M278 112 h74 M278 132 h56" />
      </g>
      <rect x="278" y="160" width="76" height="22" rx="11" fill={CORAL} />
      <circle cx="368" cy="46" r="30" fill={TURQUESA} />
      <path d="M353 46 l11 11 l19 -22" fill="none" stroke={BLANCO} strokeWidth="7" />
      {/* La moneda, amarilla */}
      <circle cx="232" cy="214" r="24" fill={AMARILLO} stroke={NARANJA} strokeWidth="5" />
      <text x="232" y="224" textAnchor="middle" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="26" fill="#B86E00">€</text>
      {/* Destellos */}
      <path d="M214 26 l5 13 l13 5 l-13 5 l-5 13 l-5 -13 l-13 -5 l13 -5 z" fill={AMARILLO} />
      <path d="M404 120 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z" fill={VERDE} />
      <circle cx="120" cy="60" r="7" fill={CORAL} />
      <circle cx="402" cy="196" r="5" fill={TURQUESA} />
    </svg>
  )
}

export function FondoEscritorio() {
  return (
    <div className="k-fondo" aria-hidden="true">
      <Dibujo />
      <div className="k-fondo-logo"><LogoHorizontal blanco alto={120} /></div>
    </div>
  )
}
