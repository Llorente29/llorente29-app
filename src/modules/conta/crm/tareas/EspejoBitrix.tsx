// src/modules/conta/crm/tareas/EspejoBitrix.tsx
//
// ESPJ · La franja de una tarea que va igual en Sumied y en Bitrix24: cuándo se copió por última vez, por qué no se está
// copiando si algo falla, abrirla allí, y pararla o seguir. BTAR: si el despacho lleva toda tarea nueva a los dos sitios, dice lo
// que le falta a esta para ir y deja marcarla «Solo en Sumied». En las demás tareas no sale nada.
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, RefreshCw } from 'lucide-react'
import { diaHora } from '@/modules/conta/crm/tareas/modelo'
import { ponerEspejo, ponerSoloSumied, verEspejo, verPendiente } from '@/modules/conta/crm/tareas/apiEspejo'
import { fraseDelEspejo, fraseDeLoQueFalta, type EspejoPendiente } from '@/modules/conta/crm/tareas/espejo'

export default function EspejoBitrix({ tarea, ocupado, hacer }: { tarea: string; ocupado: boolean; hacer: (f: () => Promise<string | void>) => Promise<void> }) {
  const q = useQuery({
    queryKey: ['crm', 'tareas', 'espejo', tarea],
    queryFn: async () => { const e = await verEspejo(tarea); return { e, falta: e ? null : await verPendiente(tarea) } },
    refetchInterval: (x) => (x.state.data?.e ? 60_000 : x.state.data?.falta?.porque === 'va' ? 30_000 : false),
  })
  if (q.error) return <div className="tar-aviso" data-tono="duda" role="alert">{(q.error as Error).message}</div>
  if (!q.data) return null
  const { e, falta } = q.data
  if (!e) return falta ? <Pendiente tarea={tarea} p={falta} ocupado={ocupado} hacer={hacer} /> : null
  const f = fraseDelEspejo(e, diaHora)
  return (
    <div className="tar-aviso" data-tono={f.bien ? undefined : 'duda'} role={f.bien ? 'note' : 'alert'} data-prueba="espejo-bitrix">
      <RefreshCw size={14} aria-hidden />
      <span>{f.texto}</span>
      {e.url && <a className="tar-enlace" href={e.url} target="_blank" rel="noopener noreferrer">Abrir en Bitrix24 <ExternalLink size={12} aria-hidden /></a>}
      {e.puedo && <button className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => {
        await ponerEspejo(tarea, !e.encendido)
        return e.encendido ? 'Copia parada: lo que se escriba en un sitio ya no llega al otro.' : 'Copia puesta: en un minuto o dos se pone al día con lo que falte en cada lado.'
      })}>{e.encendido ? 'Parar la copia' : 'Seguir copiando'}</button>}
    </div>
  )
}

function Pendiente({ tarea, p, ocupado, hacer }: { tarea: string; p: EspejoPendiente; ocupado: boolean; hacer: (f: () => Promise<string | void>) => Promise<void> }) {
  const solo = p.porque === 'solo_sumied'
  return (
    <div className="tar-aviso" data-tono={p.porque === 'responsable_sin_bitrix' ? 'duda' : undefined} role="note" data-prueba="espejo-pendiente">
      <RefreshCw size={14} aria-hidden />
      <span>{fraseDeLoQueFalta(p.porque)}</span>
      {p.puedo && <button className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => {
        await ponerSoloSumied(tarea, !solo)
        return solo ? 'Esta tarea irá también a Bitrix24.' : 'Esta tarea se queda solo en Sumied.'
      })}>{solo ? 'Llevarla también a Bitrix24' : 'Solo en Sumied'}</button>}
    </div>
  )
}
