// src/modules/conta/nucleo/ventanas/FondoEscritorio.tsx
//
// 19s · Lo que se ve detrás de las ventanas, abajo a la derecha, como el «Shine Despachos» de ERP10 pero nuestro (maqueta
// 19s, 2.ª vuelta, aprobada por Julio el 05/12; sustituye al dibujo de colores del #998): un dibujo sobrio a dos tintas,
// solo blanco y turquesa, plano y sin contornos (una carpeta con documentos y una hoja del diario con sus columnas Debe y
// Haber y la doble raya del total) y, debajo, el logo de Sumied grande y a todo color (el símbolo en color, el nombre en
// blanco). Las ventanas lo tapan; no se pulsa ni lo lee el lector de pantalla.

import { LogoHorizontal } from '@/marca/PiezasMarca'

function Dibujo() {
  return (
    <svg className="k-fondo-dibujo" viewBox="0 0 420 260" aria-hidden="true" focusable="false">
      <rect x="30" y="246" width="370" height="2" rx="1" fill="#fff" opacity=".22" />
      <path d="M34 70 q0-8 8-8 h58 q5 0 8 4 l9 11 h88 q8 0 8 8 v150 q0 8-8 8 h-163 q-8 0-8-8 z" fill="#fff" opacity=".22" />
      <g transform="rotate(-5 120 120)"><rect x="62" y="56" width="118" height="150" rx="6" fill="#06E6DC" />
      <rect x="78" y="76" width="54" height="7" rx="3.5" fill="#fff" opacity=".85" /><rect x="78" y="94" width="80" height="5" rx="2.5" fill="#fff" opacity=".55" /><rect x="78" y="108" width="70" height="5" rx="2.5" fill="#fff" opacity=".55" /></g>
      <rect x="84" y="72" width="118" height="150" rx="6" fill="#fff" />
      <rect x="100" y="92" width="48" height="7" rx="3.5" fill="#06E6DC" />
      <g fill="#06E6DC" opacity=".45"><rect x="100" y="112" width="86" height="4" rx="2" /><rect x="100" y="124" width="74" height="4" rx="2" /><rect x="100" y="136" width="80" height="4" rx="2" /></g>
      <path d="M34 140 q0-8 8-8 h155 q8 0 8 8 l-6 94 q-.6 8-8.6 8 h-142.8 q-8 0-8.6-8 z" fill="#06E6DC" />
      <rect x="56" y="156" width="60" height="6" rx="3" fill="#fff" />
      <rect x="228" y="34" width="158" height="208" rx="7" fill="#fff" />
      <rect x="228" y="34" width="158" height="34" rx="7" fill="#06E6DC" /><rect x="228" y="58" width="158" height="10" fill="#06E6DC" />
      <rect x="244" y="46" width="70" height="8" rx="4" fill="#fff" />
      <rect x="306" y="80" width="1.6" height="128" fill="#06E6DC" opacity=".6" /><rect x="346" y="80" width="1.6" height="128" fill="#06E6DC" opacity=".6" />
      <g fill="#06E6DC" opacity=".3"><rect x="242" y="98" width="130" height="1.4" /><rect x="242" y="116" width="130" height="1.4" /><rect x="242" y="134" width="130" height="1.4" /><rect x="242" y="152" width="130" height="1.4" /><rect x="242" y="170" width="130" height="1.4" /><rect x="242" y="188" width="130" height="1.4" /></g>
      <g fill="#06E6DC"><rect x="244" y="89" width="46" height="4" rx="2" /><rect x="314" y="89" width="26" height="4" rx="2" /><rect x="244" y="107" width="38" height="4" rx="2" /><rect x="354" y="107" width="26" height="4" rx="2" /><rect x="244" y="125" width="50" height="4" rx="2" /><rect x="314" y="125" width="26" height="4" rx="2" /><rect x="244" y="143" width="34" height="4" rx="2" /><rect x="354" y="143" width="26" height="4" rx="2" /><rect x="244" y="161" width="44" height="4" rx="2" /><rect x="314" y="161" width="26" height="4" rx="2" /><rect x="244" y="179" width="40" height="4" rx="2" /><rect x="354" y="179" width="26" height="4" rx="2" /></g>
      <rect x="306" y="214" width="66" height="2.4" fill="#06E6DC" /><rect x="306" y="219" width="66" height="2.4" fill="#06E6DC" />
      <rect x="244" y="224" width="40" height="5" rx="2.5" fill="#06E6DC" />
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
