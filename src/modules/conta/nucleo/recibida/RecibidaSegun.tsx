// src/modules/conta/nucleo/recibida/RecibidaSegun.tsx
//
// K04 · Qué ficha de la factura recibida sale: en el ordenador, la nueva; en el móvil, la suya.

import type { ReactNode } from 'react'
import FichaRecibida from './FichaRecibida'

import { NucleoEnCinta } from '@/modules/conta/cinta360/NucleoEnCinta'
import { useNucleoEnCinta } from '@/modules/conta/cinta360/interruptor'

// Paso 3 de Sumied (21/12) · Con la cinta, la del núcleo dentro de NucleoEnCinta (no la de antes).
export default function RecibidaSegun({ aMano = false, hoy }: { aMano?: boolean; hoy: ReactNode }) {
  const enCinta = useNucleoEnCinta()
  return enCinta ? <NucleoEnCinta><FichaRecibida aMano={aMano} /></NucleoEnCinta> : <>{hoy}</>
}
