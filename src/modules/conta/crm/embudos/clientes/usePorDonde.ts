// src/modules/conta/crm/embudos/clientes/usePorDonde.ts
//
// Por dónde se le puede mandar algo a alguien de la ficha (correo, WhatsApp) y, si no se puede, por qué. Lo usan el presupuesto (EMB5) y
// la firma (EMB7).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { leerDestinoRespuesta } from '@/modules/conta/crm/tareas/api'
import type { ConversacionDeFicha } from './api'
import { dejaWhatsApp } from './modelo'

export type Canal = 'correo' | 'whatsapp'

export function usePorDonde(registro: string, conversaciones: ConversacionDeFicha[] | undefined) {
  const [canales, setCanales] = useState<readonly Canal[] | null>(null)
  const destinoQ = useQuery({ queryKey: ['crm', 'ficha', registro, 'destino-correo'], queryFn: () => leerDestinoRespuesta(registro) })
  const destino = destinoQ.data
  const wa = (conversaciones ?? []).filter((c) => c.canal === 'whatsapp').sort((a, b) => (b.ultima_entrada_at ?? '').localeCompare(a.ultima_entrada_at ?? ''))[0]
  const porque: Record<Canal, string | null> = {
    correo: destino?.contacto ? (destino.puedes ? null : 'Esa conversación la lleva otra persona.') : 'Falta su correo en la ficha.',
    whatsapp: dejaWhatsApp(wa?.ultima_entrada_at, new Date()) ? null : wa?.ultima_entrada_at ? 'Han pasado más de 24 horas desde su último mensaje.' : 'Aún no te ha escrito por WhatsApp.',
  }
  const elegidos = (canales ?? (porque.correo ? (porque.whatsapp ? [] : ['whatsapp']) : ['correo'])) as readonly Canal[]
  return { elegidos, setCanales, porque, listos: destinoQ.isFetched && conversaciones !== undefined, a: { correo: destino?.contacto, whatsapp: wa?.contacto } }
}
