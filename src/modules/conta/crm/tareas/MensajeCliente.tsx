// src/modules/conta/crm/tareas/MensajeCliente.tsx
//
// TAUTO · Un mensaje de la conversación con el cliente, como burbuja del chat de una tarea (Julio, 19/12: «¿no debería
// estar el correo en la parte del chat? Se trata de que todo sea cómodo y fácil»). La primera es el mensaje del que nace
// la tarea, entero: de quién, el canal, el asunto, la fecha, el cuerpo y los adjuntos que se pueden abrir.
//   · El cuerpo de un correo se pide a Gmail, como en la Bandeja (lo guardado se corta a 2.000 caracteres): un reenvío
//     sale entero, con lo citado abierto. Si Gmail no contesta, lo guardado y el motivo, a la vista.
//   · Las piezas (texto, marco y adjuntos) son las de la Bandeja (correoPiezas.tsx): no hay otra forma de leer un correo.
//   · Lo que se contestó después, en el mismo hilo: las respuestas del despacho, a la derecha y en el color de la acción.
import { useQuery } from '@tanstack/react-query'
import { Mail, MessageCircle, Paperclip, Sparkles } from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { colorAvatar, horaLarga, iniciales } from '@/modules/conta/crm/bandejaModelo'
import { Adjuntos, MarcoCorreo, TextoPlano } from '@/modules/conta/crm/correoPiezas'
import '@/modules/conta/crm/bandeja.css'

export default function MensajeCliente({ cuenta, conv, m, esOrigen = false }: {
  cuenta: string; conv: canal.Conversacion; m: canal.Mensaje; esOrigen?: boolean
}) {
  const salida = m.direccion === 'salida'
  const deGmail = conv.canal === 'correo' && !!m.buzon_id
  const correoQ = useQuery({
    queryKey: ['crm', 'canal', 'correo', m.id], queryFn: () => canal.leerCorreo(cuenta, m.id),
    enabled: deGmail, staleTime: Infinity, gcTime: 30 * 60_000, retry: false,
  })
  const quien = salida ? (m.nuestra ?? 'Despacho') : (conv.nombre ?? conv.contacto)
  const canalNombre = conv.canal === 'whatsapp' ? 'WhatsApp' : 'Correo'
  const asunto = correoQ.data?.asunto ?? m.asunto
  return (
    <article className="tmc" data-dir={m.direccion} data-origen={esOrigen} aria-label={esOrigen ? 'Mensaje del cliente que originó la tarea' : `${salida ? 'Respuesta al cliente' : 'Mensaje del cliente'} · ${horaLarga(m.momento_at)}`}>
      {esOrigen && <div className="tmc-ceja"><Sparkles size={12} aria-hidden />La tarea nace de este mensaje</div>}
      <header className="tmc-cabeza">
        <span className="tmc-cara" data-c={colorAvatar(salida ? (m.nuestra ?? 'despacho') : conv.contacto)} aria-hidden>
          {iniciales(salida ? m.nuestra : conv.nombre, salida ? (m.nuestra ?? 'despacho') : conv.contacto)}
        </span>
        <span className="tmc-quien">
          <strong>{quien}</strong>
          <span className="tmc-sub">{salida ? `a ${conv.contacto}` : conv.contacto}</span>
        </span>
        <span className="tmc-meta">
          <span className="tmc-canal" data-canal={conv.canal}>{conv.canal === 'whatsapp' ? <MessageCircle size={11} aria-hidden /> : <Mail size={11} aria-hidden />}{canalNombre}</span>
          <time dateTime={m.momento_at}>{horaLarga(m.momento_at)}</time>
        </span>
      </header>
      {asunto && conv.canal === 'correo' && <h4 className="tmc-asunto">{asunto}</h4>}
      {m.error && <div className="bdj-aviso" data-tono="falta">No se ha enviado: {m.error}</div>}
      {salida && !m.error && m.estado === 'pendiente' && <div className="tmc-estado">Saliendo…</div>}
      <div className="tmc-cuerpo">
        {!deGmail ? (
          <TextoPlano texto={m.texto ?? '(sin texto)'} citasAbiertas={esOrigen} />
        ) : correoQ.isPending ? (
          <>
            <TextoPlano texto={m.texto ?? ''} citasAbiertas={esOrigen} />
            <div className="bdj-cargando">Abriendo el correo entero en Gmail…</div>
          </>
        ) : correoQ.error ? (
          <>
            <TextoPlano texto={m.texto ?? ''} citasAbiertas={esOrigen} />
            <div className="bdj-aviso" role="note">Solo se ve lo guardado (el principio): {(correoQ.error as Error).message}</div>
          </>
        ) : correoQ.data ? (
          correoQ.data.html
            ? <div className="tmc-papel"><MarcoCorreo html={correoQ.data.html} citasAbiertas={esOrigen} /></div>
            : <TextoPlano texto={correoQ.data.texto ?? m.texto ?? ''} citasAbiertas={esOrigen} />
        ) : null}
      </div>
      {correoQ.data && correoQ.data.adjuntos.length > 0 && (
        <div className="tmc-adjuntos">
          <div className="tmc-sub"><Paperclip size={11} aria-hidden />{correoQ.data.adjuntos.length === 1 ? '1 adjunto' : `${correoQ.data.adjuntos.length} adjuntos`}</div>
          <Adjuntos cuenta={cuenta} mensaje={m.id} adjuntos={correoQ.data.adjuntos} />
        </div>
      )}
      {!deGmail && m.adjuntos && <div className="tmc-sub"><Paperclip size={11} aria-hidden />Trae adjuntos: se abren en la Bandeja.</div>}
    </article>
  )
}
