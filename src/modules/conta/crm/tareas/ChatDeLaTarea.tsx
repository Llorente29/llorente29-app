// src/modules/conta/crm/tareas/ChatDeLaTarea.tsx
//
// TAUTO · El chat de la ficha de una tarea. Si la tarea nace de un mensaje del cliente, la conversación EMPIEZA con ese
// mensaje (MensajeCliente), lo que se habló después va debajo en el mismo hilo y la caja tiene dos modos: «Nota interna»
// (de entrada) y «Responder al cliente», por correo, con conta_crm_contestar_correo (la misma _conta_crm_mandar_correo de
// la Bandeja, si no ha cambiado la conversación). WhatsApp se enseña, pero desde aquí no se contesta.
// Sin mensaje de origen es el chat de siempre (TAR2).
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/modules/conta/crm/tareas/api'
import Comentarios, { type PersonaChat, type ResponderCliente } from '@/modules/conta/crm/comentarios/Comentarios'
import * as canal from '@/modules/conta/crm/canal'
import { conFirma, firmaDe } from '@/modules/conta/crm/firmaModelo'
import MensajeCliente from '@/modules/conta/crm/tareas/MensajeCliente'

type ComentariosProps = Parameters<typeof Comentarios>[0]

/** El chat de la tarea. Si nace de un mensaje del cliente, empieza con él y deja contestarle por correo. */
export default function ChatDeLaTarea({ cuenta, t, personas, yo, extra }: {
  cuenta: string; t: api.TareaEntera; personas: PersonaChat[]; yo: string | null
  /** Lo de TAR2 que Comentarios ya sabe (pestaña, «Comentar este paso»): pasa tal cual. */
  extra?: Pick<ComentariosProps, 'ver' | 'paso' | 'alQuitarPaso' | 'numerosDePaso'>
}) {
  const qc = useQueryClient()
  const origenId = t.origen_mensaje_id ?? t.auto_mensajes?.[0] ?? null
  const hiloQ = useQuery({
    queryKey: ['crm', 'tareas', 'hilo-origen', origenId], queryFn: () => api.leerHiloOrigen(origenId as string),
    enabled: !!origenId, refetchInterval: 30_000,
  })
  const hilo = hiloQ.data ?? null
  const conv = hilo?.conversacion ?? null
  const fichaCorreo = conv?.canal === 'correo' ? conv.registro_id : null
  // A quién sale una respuesta: lo dice la base, con la misma función que el envío (regla 30), no lo que yo veo.
  const destinoQ = useQuery({
    queryKey: ['crm', 'tareas', 'respuesta-destino', fichaCorreo], queryFn: () => api.leerDestinoRespuesta(fichaCorreo as string),
    enabled: !!fichaCorreo, refetchInterval: 30_000, retry: false,
  })
  const destino = destinoQ.data?.contacto ? destinoQ.data : null
  const porCorreo = !!conv && !!fichaCorreo && !!destino
  const firmaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'firma'], queryFn: () => canal.firma(cuenta), staleTime: 300_000, enabled: porCorreo })

  // «Todo lo que pasó» es el registro del sistema: ahí no va el mensaje del cliente ni la respuesta.
  if (!origenId || extra?.ver === 'todo') return <Comentarios cuenta={cuenta} objeto="tarea" id={t.id} personas={personas} yo={yo} {...extra} />

  const inicio = hilo && conv
    ? <MensajeCliente cuenta={cuenta} conv={conv} m={hilo.origen} esOrigen />
    : hiloQ.isPending ? <div className="cmt-vacio">Cargando el mensaje del cliente…</div>
    : <div className="cmt-error" role="alert">{hiloQ.error ? (hiloQ.error as Error).message : 'El mensaje del que nace esta tarea ya no está o no lo puedes ver.'}</div>
  // Los posteriores, plegados como en la Bandeja: Gmail se pide al abrir cada uno.
  const intercalados = hilo && conv ? hilo.despues.map((m) => ({ id: m.id, at: m.momento_at, nodo: <MensajeCliente cuenta={cuenta} conv={conv} m={m} /> })) : undefined
  // Responder al cliente: solo por correo y con ficha (conta_crm_contestar_correo → la misma _conta_crm_mandar_correo de la Bandeja).
  const cliente: ResponderCliente | undefined = porCorreo && conv && destino ? {
    destino: destino.contacto as string, asunto: destino.asunto, enHilo: destino.en_hilo,
    // Si la base elige otra conversación de la ficha (la más reciente), se dice antes de enviar.
    otra: destino.conversacion_id && destino.conversacion_id !== conv.id
      ? `Sale a ${destino.contacto}, no a ${conv.contacto}: es la conversación más reciente de la ficha.` : null,
    bloqueo: destino.puedes ? null
      : `La conversación con ${destino.contacto} la lleva otra persona y tu rol no te deja escribir en ella. Pide que te la pasen.`,
    enviar: async (texto) => {
      const firma = firmaDe(firmaQ.data)
      let id: string
      // Con la conversación que se confirmó: si en medio ha cambiado, la base no envía y lo dice.
      try { id = await api.contestarCorreo(fichaCorreo as string, conFirma(texto, firma), destino.conversacion_id) } catch (e) {
        throw new Error(`No se ha enviado a ${destino.contacto}: ${e instanceof Error ? e.message : String(e)} Lo que escribiste sigue en la caja.`, { cause: e })
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['crm', 'tareas', 'hilo-origen', origenId] }),
        qc.invalidateQueries({ queryKey: ['crm', 'tareas', 'respuesta-destino', fichaCorreo] }),
        qc.invalidateQueries({ queryKey: ['crm', 'canal', 'mensajes', conv.id] }),
      ])
      // «Enviado a …», con lo que de verdad ha quedado en la cola (no con lo que se enseñó antes).
      const s = await api.leerSalida(id).catch(() => null)
      if (!s) return 'Enviado, pero no se ha podido leer a quién ha salido: míralo en Conversaciones. Sale en unos segundos.'
      const como = s.en_hilo ? `en respuesta a «${s.asunto ?? '(sin asunto)'}», en el mismo hilo` : `como correo nuevo, con el asunto «${s.asunto ?? '(sin asunto)'}»`
      return `Enviado a ${s.contacto} ${como}${firma ? ', con la firma del despacho' : ''}. Sale en unos segundos.`
    },
  } : undefined
  return <Comentarios cuenta={cuenta} objeto="tarea" id={t.id} personas={personas} yo={yo} inicio={inicio} intercalados={intercalados} cliente={cliente} {...extra} />
}
