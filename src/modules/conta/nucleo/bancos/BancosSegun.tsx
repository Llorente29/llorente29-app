// src/modules/conta/nucleo/bancos/BancosSegun.tsx
//
// E05 · Qué pantalla de Bancos sale: en el ordenador, la nueva; en el móvil, la suya. Como RecibidaSegun (K04).
// X28 · La nueva es Tesorería como ERP10 («Introducción de asientos por tesorería»):
// sustituye a la de E05 y R08 (marcar varios y «Conciliar los N» se quitan).

import type { ReactNode } from 'react'
import PantallaTesoreria from '../tesoreria/PantallaTesoreria'
import { NucleoEnCinta } from '@/modules/conta/cinta360/NucleoEnCinta'
import { useNucleoEnCinta } from '@/modules/conta/cinta360/interruptor'

// Paso 3 de Sumied (21/12) · Con la cinta, la del núcleo dentro de NucleoEnCinta (no la de antes).
export default function BancosSegun({ hoy }: { hoy: ReactNode }) {
  const enCinta = useNucleoEnCinta()
  return enCinta ? <NucleoEnCinta><PantallaTesoreria /></NucleoEnCinta> : <>{hoy}</>
}
