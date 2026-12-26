// src/modules/conta/nucleo/conciliar/ConciliarSegun.tsx
//
// X29 · Qué pantalla sale en «Conciliar»: dentro de una pestaña del núcleo, la Gestión de extractos bancarios; fuera
// (el interruptor del núcleo apagado, o en el móvil), la de Bancos de siempre. Como BancosSegun (E05).

import type { ReactNode } from 'react'
import { usePestana } from '@/modules/conta/diseno/plantillas'
import PantallaConciliar from './PantallaConciliar'
import { NucleoEnCinta } from '@/modules/conta/cinta360/NucleoEnCinta'
import { useNucleoEnCinta } from '@/modules/conta/cinta360/interruptor'

// Paso 3 de Sumied (21/12) · Con la cinta, la del núcleo dentro de NucleoEnCinta (no la de antes).
export default function ConciliarSegun({ hoy }: { hoy: ReactNode }) {
  const enPestana = usePestana()
  const enCinta = useNucleoEnCinta()
  if (enPestana) return <PantallaConciliar />
  return enCinta ? <NucleoEnCinta><PantallaConciliar /></NucleoEnCinta> : <>{hoy}</>
}
