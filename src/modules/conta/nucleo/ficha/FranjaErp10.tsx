// src/modules/conta/nucleo/ficha/FranjaErp10.tsx
//
// 27/12 · La línea de ERP10 (LineaErp10) en las fichas del menú nuevo: una franja fina debajo de la barra. Solo sale en una
// empresa conectada con ERP10 y con su asiento validado: dice si ha salido, si está saliendo o por qué no, con
// «Volver a intentarlo». En el ordenador esa línea se había quedado solo para el lector de pantalla.

import type { ComponentProps } from 'react'
import { LineaErp10 } from './LineaErp10'

export function FranjaErp10(p: ComponentProps<typeof LineaErp10>) {
  if (!p.linea) return null
  return <div className="kf-franja-erp10" data-prueba="franja-erp10"><LineaErp10 {...p} /></div>
}
