// src/modules/conta/nucleo/conciliar/ConciliarSegun.tsx
//
// X29 · Qué pantalla sale en «Conciliar»: en el ordenador, la Gestión de extractos bancarios; en el móvil, la de Bancos.
// Como BancosSegun (E05).

import type { ReactNode } from 'react'
import PantallaConciliar from './PantallaConciliar'
import { NucleoEnCinta } from '@/modules/conta/cinta360/NucleoEnCinta'
import { useNucleoEnCinta } from '@/modules/conta/cinta360/interruptor'

// Paso 3 de Sumied (21/12) · Con la cinta, la del núcleo dentro de NucleoEnCinta (no la de antes).
export default function ConciliarSegun({ hoy }: { hoy: ReactNode }) {
  const enCinta = useNucleoEnCinta()
  return enCinta ? <NucleoEnCinta><PantallaConciliar /></NucleoEnCinta> : <>{hoy}</>
}
