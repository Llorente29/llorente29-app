// src/modules/conta/nucleo/recibida/RecibidaSegun.tsx
//
// K04 · Qué ficha de la factura recibida sale: dentro de una pestaña del núcleo
// (el interruptor conta_nucleo encendido y en ordenador: lo decide el marco,
// MarcoSegun), la nueva; fuera, la de hoy, sin un cambio. Así, con el
// interruptor apagado, todo sigue como hoy.

import type { ReactNode } from 'react'
import { usePestana } from '@/modules/conta/diseno/plantillas'
import FichaRecibida from './FichaRecibida'

import { NucleoEnBarra } from '@/modules/conta/barra/NucleoEnBarra'
import { useNucleoEnBarra } from '@/modules/conta/barra/interruptor'

// Paso 3 de Sumied (21/12) · Con la barra clara, la del núcleo dentro de NucleoEnBarra (no la de antes).
export default function RecibidaSegun({ aMano = false, hoy }: { aMano?: boolean; hoy: ReactNode }) {
  const enPestana = usePestana()
  const barra = useNucleoEnBarra()
  if (enPestana) return <FichaRecibida aMano={aMano} />
  return barra ? <NucleoEnBarra><FichaRecibida aMano={aMano} /></NucleoEnBarra> : <>{hoy}</>
}
