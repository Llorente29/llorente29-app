// src/modules/conta/nucleo/recibida/RecibidaSegun.tsx
//
// K04 · Qué ficha de la factura recibida sale: dentro de una pestaña del núcleo
// (el interruptor conta_nucleo encendido y en ordenador: lo decide el marco,
// MarcoSegun), la nueva; fuera, la de hoy, sin un cambio. Así, con el
// interruptor apagado, todo sigue como hoy.

import type { ReactNode } from 'react'
import { usePestana } from '@/modules/conta/diseno/plantillas'
import FichaRecibida from './FichaRecibida'

import { NucleoEnCinta } from '@/modules/conta/cinta360/NucleoEnCinta'
import { useNucleoEnCinta } from '@/modules/conta/cinta360/interruptor'

// Paso 3 de Sumied (21/12) · Con la cinta, la del núcleo dentro de NucleoEnCinta (no la de antes).
export default function RecibidaSegun({ aMano = false, hoy }: { aMano?: boolean; hoy: ReactNode }) {
  const enPestana = usePestana()
  const enCinta = useNucleoEnCinta()
  if (enPestana) return <FichaRecibida aMano={aMano} />
  return enCinta ? <NucleoEnCinta><FichaRecibida aMano={aMano} /></NucleoEnCinta> : <>{hoy}</>
}
