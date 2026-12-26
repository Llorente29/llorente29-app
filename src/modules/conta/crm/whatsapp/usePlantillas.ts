// src/modules/conta/crm/whatsapp/usePlantillas.ts
//
// WAPL · Las plantillas del despacho. Si Meta está revisando alguna (o si se pide), se pregunta a Meta cómo van, como mucho cada 5 minutos.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { leerPlantillas, ponerAlDia } from './api'

export const clavePlantillas = (cuenta: string) => ['crm', cuenta, 'wa-plantillas'] as const

export function usePlantillas(cuenta: string, preguntar = false) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: clavePlantillas(cuenta), queryFn: () => leerPlantillas(cuenta), staleTime: 60_000 })
  const toca = !!q.data?.conectado && (preguntar || q.data.plantillas.some((p) => p.estado === 'en_revision'))
  const meta = useQuery({
    queryKey: ['crm', cuenta, 'wa-plantillas-meta'], enabled: toca, staleTime: 300_000, retry: false, refetchOnWindowFocus: false,
    queryFn: async () => { const n = await ponerAlDia(cuenta); await qc.invalidateQueries({ queryKey: clavePlantillas(cuenta), exact: true }); return n },
  })
  return { q, meta }
}
