// src/modules/conta/nucleo/asiento/AsientoSegun.tsx
//
// N08 · Qué pantalla del asiento se pinta: con `conta_nucleo` encendido y en el ordenador, la del núcleo; si no, la de
// hoy, tal cual (reglas comunes: «Apagado, la pantalla de hoy byte a byte. Encendido en el móvil, también la de hoy»).
// La misma regla que el marco (cualMarco).
// K12 · La del núcleo es el asiento general como ERP10 (AsientoGeneral, maqueta nucleo_19): sustituye a la ficha del
// N08, que se quita (no conviven dos). La del móvil y la del interruptor apagado se quedan (Julio, 22/11).

import { useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { useIsMobile } from '@/shell/useIsMobile'
import { cualMarco, useNucleoEncendido } from '@/modules/conta/nucleo/interruptor'
import { AsientoGeneral } from './AsientoGeneral'
import { NucleoEnCinta } from '@/modules/conta/cinta360/NucleoEnCinta'
import { useNucleoEnCinta } from '@/modules/conta/cinta360/interruptor'

export function AsientoSegun({ hoy, nuevo = false }: { hoy: ReactNode; nuevo?: boolean }) {
  const movil = useIsMobile()
  const encendido = useNucleoEncendido()
  const { entryId } = useParams()
  const enCinta = useNucleoEnCinta()
  // 27/12 · «La ficha completa» (la de antes), como en las facturas: corregir, descartar una propuesta, su contraasiento, Diez.
  const [completaDe, setCompletaDe] = useState<string | null>(null)
  const alCompleta = !nuevo && entryId ? () => setCompletaDe(entryId) : undefined
  if (enCinta && alCompleta && completaDe === entryId) {
    return <><p className="kf-aviso" data-tono="ok"><button type="button" className="kf-enlace" onClick={() => setCompletaDe(null)}>‹ Volver a la ficha nueva</button></p>{hoy}</>
  }
  // Paso 3 de Sumied (21/12) · Con la cinta, la del núcleo dentro de NucleoEnCinta (no la de antes).
  if (enCinta) return <NucleoEnCinta><AsientoGeneral key={nuevo ? 'nuevo' : entryId} entryId={nuevo ? undefined : entryId} alCompleta={alCompleta} /></NucleoEnCinta>
  if (cualMarco({ encendido, movil }) !== 'nucleo') return <>{hoy}</>
  return <AsientoGeneral key={nuevo ? 'nuevo' : entryId} entryId={nuevo ? undefined : entryId} />
}
