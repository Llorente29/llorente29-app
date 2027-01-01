// src/modules/conta/crm/tareas/celdas.tsx
//
// TAR3 · Lo que se cambia de una tarea sin abrirla: su fecha, quién la lleva y su estado. Las mismas tres piezas en la
// lista, en las tarjetas de los tableros y en el panel de al lado; cada una abre su menú (MenuCelda).
import { Check } from 'lucide-react'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { columna, diaHora, estaAbierta, fechaDeFila, nombreEstado, quienTarea, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

/** Lo justo de una tarea para pintarla y cambiarla: vale una fila de la lista y la tarea entera del panel. */
export type TareaCorta = Pick<TareaFila, 'id' | 'titulo' | 'estado' | 'vence_at' | 'empieza_at' | 'responsable_id' | 'creada_por' | 'pide_aprobacion' | 'repetir'> & Pick<TareaFila, 'cartera_responsable'>
export type CampoCelda = 'fecha' | 'persona' | 'estado'
export type AbrirCelda = (campo: CampoCelda, t: TareaCorta, ancla: HTMLElement) => void

export function BotonFecha({ t, abrir }: { t: TareaCorta; abrir: AbrirCelda }) {
  return (
    <button type="button" className="tl-celda tl-plazo" data-plazo={columna(t)} aria-haspopup="menu" title={t.vence_at ? diaHora(t.vence_at) : 'Ponerle fecha'}
      aria-label={`Fecha de «${t.titulo}»: ${fechaDeFila(t.vence_at)}`} onClick={(e) => abrir('fecha', t, e.currentTarget)}>{fechaDeFila(t.vence_at)}</button>
  )
}

export function BotonPersona({ t, yo, nombreDe, abrir }: { t: TareaCorta; yo: string | null; nombreDe: (u: string | null) => string; abrir: AbrirCelda }) {
  // Sin responsable puesto, quien lleva al cliente en su cartera: se ve, pero no se le ha asignado nada.
  const u = quienTarea(t)
  const nombre = !u ? 'Nadie' : u === yo ? 'Tú' : nombreDe(u)
  const porCartera = !!u && !t.responsable_id
  return (
    <button type="button" className="tl-celda tl-persona" data-cartera={porCartera || undefined} aria-haspopup="menu"
      aria-label={`Quién lleva «${t.titulo}»: ${nombre}${porCartera ? ', por su cartera' : ''}`} title={porCartera ? `${nombre}, porque lleva a este cliente. La tarea no tiene responsable puesto.` : nombre}
      onClick={(e) => abrir('persona', t, e.currentTarget)}>
      {u ? <CaraDeUsuario userId={u} nombre={nombreDe(u)} tam={24} /> : <span className="tl-nadie" aria-hidden>?</span>}
      <span>{nombre}</span>
    </button>
  )
}

export function BotonEstado({ t, abrir }: { t: TareaCorta; abrir: AbrirCelda }) {
  return (
    <button type="button" className="tl-celda tl-estado" aria-haspopup="menu" aria-label={`Estado de «${t.titulo}»: ${nombreEstado(t.estado)}`}
      onClick={(e) => abrir('estado', t, e.currentTarget)}><i className="tl-punto" data-estado={t.estado} /><span>{nombreEstado(t.estado)}</span></button>
  )
}

export function Circulo({ t, alMarcar }: { t: TareaCorta; alMarcar: () => void }) {
  const abierta = estaAbierta(t.estado)
  return (
    <button type="button" className="tl-circulo" data-hecha={!abierta} onClick={alMarcar}
      aria-label={abierta ? `Marcar «${t.titulo}» como hecha` : `Reabrir «${t.titulo}»`} title={abierta ? 'Marcar hecha' : 'Reabrir'}><Check size={13} strokeWidth={3} aria-hidden /></button>
  )
}
