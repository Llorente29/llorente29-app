// src/modules/conta/nucleo/conciliar/ConciliarSegun.tsx
//
// X29 · Qué pantalla sale en «Conciliar»: dentro de una pestaña del núcleo, la Gestión de extractos bancarios; fuera
// (el interruptor del núcleo apagado, o en el móvil), la de Bancos de siempre. Como BancosSegun (E05).

import type { ReactNode } from 'react'
import { usePestana } from '@/modules/conta/diseno/plantillas'
import PantallaConciliar from './PantallaConciliar'
import { NucleoEnBarra } from '@/modules/conta/barra/NucleoEnBarra'
import { useNucleoEnBarra } from '@/modules/conta/barra/interruptor'

// Paso 3 de Sumied (21/12) · Con la barra clara, la del núcleo dentro de NucleoEnBarra (no la de antes).
export default function ConciliarSegun({ hoy }: { hoy: ReactNode }) {
  const enPestana = usePestana()
  const barra = useNucleoEnBarra()
  if (enPestana) return <PantallaConciliar />
  return barra ? <NucleoEnBarra><PantallaConciliar /></NucleoEnBarra> : <>{hoy}</>
}
