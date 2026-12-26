// src/modules/conta/crm/embudos/clientes/piezas.tsx
//
// EMB2 · Lo que repiten el tablero, la lista y la ficha de «Clientes nuevos»: lo siguiente que toca y los tres botones de contacto.
import { telefonoBonito, telefonoParaLlamar } from '@/modules/conta/crm/modelo'
import { Mail, MessageCircle, Phone } from 'lucide-react'
import { fechaDeFila } from '@/modules/conta/crm/tareas/modelo'
import type { TarjetaCliente } from './modelo'

/** Qué se escribe en la ficha al abrirla desde un botón. */
export type Escribir = 'nota' | 'tarea' | 'llamada' | 'whatsapp' | 'correo'
export type AbrirCliente = (id: string, escribir?: Escribir) => void

export function Siguiente({ t, nombreDe }: { t: TarjetaCliente; nombreDe: (u: string | null) => string }) {
  if (t.paso.cierre || t.tarea === undefined) return null
  if (!t.tarea) return <span className="cln-siguiente" data-plazo="nada"><span>Sin nada previsto</span></span>
  const { titulo, plazo, vence, responsableId } = t.tarea
  return (
    <span className="cln-siguiente" data-plazo={plazo} title={`Lo siguiente: ${titulo}. Es de ${responsableId ? nombreDe(responsableId) : 'nadie'}`}>
      <span>{titulo}</span><b>{plazo === 'vencidas' ? `Venció: ${fechaDeFila(vence).toLowerCase()}` : fechaDeFila(vence)}</b>
    </span>
  )
}

/** Llamar marca el número y deja la ficha lista para apuntar lo hablado; WhatsApp y correo se escriben en la ficha. */
export function Contactar({ t, abrir }: { t: TarjetaCliente; abrir: AbrirCliente }) {
  return (
    <span className="cln-contactar">
      {t.telefono
        ? <a href={telefonoParaLlamar(t.telefono)} aria-label={`Llamar a ${t.nombre}`} title={`Llamar al ${telefonoBonito(t.telefono)}`} onClick={() => abrir(t.id, 'llamada')}><Phone size={15} aria-hidden /></a>
        : <button type="button" disabled aria-label={`Llamar a ${t.nombre}`} title="Falta su teléfono"><Phone size={15} aria-hidden /></button>}
      <button type="button" disabled={!t.correo} aria-label={`Escribir un correo a ${t.nombre}`} title={t.correo ? `Correo a ${t.correo}` : 'Falta su correo'} onClick={() => abrir(t.id, 'correo')}><Mail size={15} aria-hidden /></button>
      <button type="button" data-canal="whatsapp" disabled={!t.telefono && !t.sinContestar} aria-label={`WhatsApp a ${t.nombre}`} title={t.telefono ? 'WhatsApp' : 'Falta su teléfono'} onClick={() => abrir(t.id, 'whatsapp')}><MessageCircle size={15} aria-hidden /></button>
    </span>
  )
}
