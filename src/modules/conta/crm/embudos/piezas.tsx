// src/modules/conta/crm/embudos/piezas.tsx
//
// EMB1 · Las piezas que repiten la tarjeta, la lista y el panel de un embudo: quién la lleva y cuánto lleva ahí.
import { CircleAlert, CircleCheck } from 'lucide-react'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { fechaDeFila } from '@/modules/conta/crm/tareas/modelo'
import { tiempoAqui, type TarjetaEmbudo } from './modelo'

export type AbrirPersona = (t: TarjetaEmbudo, ancla: HTMLElement) => void

export function BotonQuien({ t, yo, nombreDe, abrir }: { t: TarjetaEmbudo; yo: string | null; nombreDe: (u: string | null) => string; abrir: AbrirPersona }) {
  const nombre = !t.responsableId ? 'Nadie' : t.responsableId === yo ? 'Tú' : nombreDe(t.responsableId)
  return (
    <button type="button" className="tl-celda tl-persona" aria-haspopup="menu" aria-label={`Quién lleva «${t.nombre}»: ${nombre}`} title={nombre} onClick={(e) => abrir(t, e.currentTarget)}>
      {t.responsableId ? <CaraDeUsuario userId={t.responsableId} nombre={nombreDe(t.responsableId)} tam={24} /> : <span className="tl-nadie" aria-hidden>?</span>}
      <span>{nombre}</span>
    </button>
  )
}

/** Su próxima tarea y cuándo vence (en rojo si va tarde); si pide una y no la tiene, se dice («a la vista»: hay quien solo ve las de su equipo). */
export function Proxima({ t, nombreDe }: { t: TarjetaEmbudo; nombreDe: (u: string | null) => string }) {
  if (t.paso.cierre || t.tarea === undefined || (!t.tarea && !t.pideTarea)) return null
  if (!t.tarea) return <span className="emb-proxima" data-sin="true"><CircleAlert size={13} aria-hidden /><span>Sin tareas a la vista</span></span>
  const { titulo, plazo, vence, responsableId } = t.tarea
  return (
    <span className="emb-proxima" title={`Próxima tarea: ${titulo}. La lleva ${responsableId ? nombreDe(responsableId) : 'nadie'}`}>
      <CircleCheck size={13} aria-hidden /><span>{titulo}</span>
      <span className="tl-plazo" data-plazo={plazo}>{plazo === 'vencidas' ? `Venció: ${fechaDeFila(vence).toLowerCase()}` : fechaDeFila(vence)}</span>
    </span>
  )
}

export function Tiempo({ t }: { t: TarjetaEmbudo }) {
  if (t.paso.cierre) return <span className="tar-gris">{t.paso.nombre}</span>
  return <span className={t.parada ? 'emb-parada' : 'tar-gris'} title={t.parada ? `Lo normal en este paso: ${t.paso.dias_max} días como mucho` : undefined}>{tiempoAqui(t)}</span>
}
