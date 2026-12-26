// src/modules/conta/crm/embudos/clientes/EscribirFicha.tsx
//
// EMB2 · La caja de arriba del historial: una nota, una tarea, lo hablado en una llamada, un WhatsApp o un correo. Nota,
// tarea y llamada se quedan en el despacho; WhatsApp y correo salen al cliente, y por eso dicen antes a quién y el botón es
// «Enviar». Si no sale, dice por qué y lo escrito se queda en la caja (regla 8).
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apuntarNota } from '@/modules/conta/crm/api'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import PonerRespuesta from '@/modules/conta/crm/plantillas/PonerRespuesta'
import { fraseSinEscribir, sinEscribir } from '@/modules/conta/crm/plantillas/respuestas'
import { crearTarea, leerDestinoRespuesta } from '@/modules/conta/crm/tareas/api'
import { entenderRapida, fechaDeFila, opcionesDeFecha, venceElDia } from '@/modules/conta/crm/tareas/modelo'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import { conEnlace } from './formularios'
import { dejaWhatsApp, type TarjetaCliente } from './modelo'
import type { Escribir } from './piezas'
import EscribirPlantilla from '@/modules/conta/crm/whatsapp/EscribirPlantilla'

const QUE: readonly { clave: Escribir; nombre: string; hueco: string; boton: string }[] = [
  { clave: 'nota', nombre: 'Nota', hueco: 'Una nota para el equipo', boton: 'Guardar nota' },
  { clave: 'tarea', nombre: 'Tarea', hueco: 'Por ejemplo: Volver a llamar el lunes', boton: 'Crear tarea' },
  { clave: 'llamada', nombre: 'Llamada', hueco: 'Qué se ha hablado', boton: 'Apuntar llamada' },
  { clave: 'whatsapp', nombre: 'WhatsApp', hueco: 'Escribe al cliente por WhatsApp', boton: 'Enviar WhatsApp' },
  { clave: 'correo', nombre: 'Correo', hueco: 'Escribe al cliente por correo', boton: 'Enviar correo' },
]

export default function EscribirFicha({ cuenta, t, yo, personas, que, poner, conversaciones, hacer }: {
  cuenta: string; t: TarjetaCliente; yo: string | null; personas: PersonaChat[]; que: Escribir; poner: (e: Escribir) => void
  conversaciones: api.ConversacionDeFicha[] | undefined; hacer: Hacer
}) {
  // Lo escrito se guarda por modo: cambiar de nota a WhatsApp no manda al cliente lo que era para el equipo.
  const [textos, setTextos] = useState<Partial<Record<Escribir, string>>>({})
  const [asunto, setAsunto] = useState('')
  const [enviando, setEnviando] = useState(false)
  // CRMP1 · Lo que la respuesta puesta traía por escribir: sin escribirlo no se manda.
  const [trajo, setTrajo] = useState<string[]>([])
  const [aviso, setAviso] = useState<string | null>(null)
  const caja = useRef<HTMLTextAreaElement>(null)
  const modo = QUE.find((q) => q.clave === que)!
  const texto = textos[que] ?? ''
  const wa = (conversaciones ?? []).filter((c) => c.canal === 'whatsapp').sort((a, b) => (b.ultima_entrada_at ?? '').localeCompare(a.ultima_entrada_at ?? ''))[0]
  const destinoQ = useQuery({ queryKey: ['crm', 'ficha', t.id, 'destino-correo'], queryFn: () => leerDestinoRespuesta(t.id), enabled: que === 'correo' })
  const destino = destinoQ.data
  const waCerrado = que === 'whatsapp' && !!conversaciones && !dejaWhatsApp(wa?.ultima_entrada_at, new Date())
  const correoCerrado = que === 'correo' && (!destino?.contacto || !destino.puedes)
  const { titulo, dia, persona } = entenderRapida(texto, personas)
  const manana = opcionesDeFecha()[1].dia!
  const vence = venceElDia(null, dia ?? manana)
  const para = persona?.user_id ?? yo
  // EMB8 · Un formulario va dentro del mensaje, con el enlace de esta ficha: lo que conteste se guarda en ella.
  const alCliente = que === 'correo' || que === 'whatsapp'
  const formulariosQ = useQuery({ queryKey: ['crm', cuenta, 'formularios'], queryFn: () => api.leerFormularios(cuenta), enabled: alCliente })
  const abiertos = (formulariosQ.data ?? []).filter((f) => f.activo)
  const [poniendo, setPoniendo] = useState(false)
  const ponerFormulario = async (id: string) => {
    const f = abiertos.find((x) => x.id === id), modoAhora = que
    if (!f) return
    setPoniendo(true)
    await hacer(async () => {
      const url = `${window.location.origin}${await api.formularioPara(id, t.id)}`
      setTextos((s) => ({ ...s, [modoAhora]: conEnlace(s[modoAhora] ?? '', url) }))
      setAsunto((a) => a || f.titulo)
      return `Enlace de «${f.nombre}» puesto en el mensaje. Aún no se ha mandado.`
    })
    setPoniendo(false)
  }
  const cerrado = waCerrado || correoCerrado || (que === 'whatsapp' && !conversaciones)

  const enviar = async () => {
    const x = texto.trim()
    if (!x || enviando || cerrado) return
    const falta = alCliente ? fraseSinEscribir(sinEscribir(x, trajo)) : null
    if (falta) { setAviso(falta); caja.current?.focus(); return }
    setEnviando(true)
    const ok = await hacer(async () => {
      if (que === 'nota') { await apuntarNota(cuenta, t.id, x); return 'Nota guardada en su historial.' }
      if (que === 'llamada') { await api.apuntarLlamada(cuenta, t.id, x); return 'Llamada apuntada en su historial.' }
      if (que === 'tarea') {
        await crearTarea(cuenta, { titulo, registro_id: t.id, responsable_id: para ?? undefined, vence_at: vence })
        return `Tarea creada ${para === yo ? 'para ti' : `para ${persona?.nombre}`}: «${titulo}», ${fechaDeFila(vence).toLowerCase()}.`
      }
      if (que === 'whatsapp') { await api.mandarWhatsApp(t.id, x); return `WhatsApp en camino a ${t.nombre}.` }
      await api.mandarCorreo(t.id, x, destino!.en_hilo ? null : asunto.trim() || null)
      return `Correo en camino a ${destino!.contacto}.`
    })
    if (ok) { setTextos((s) => ({ ...s, [que]: '' })); setAsunto(''); setTrajo([]) }
    setEnviando(false)
  }

  return (
    <form className="cln-tarjeta cln-escribir" aria-label="Escribir en la ficha" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
      <div className="cln-modos" role="group" aria-label="Qué se escribe">{QUE.map((q) => <button key={q.clave} type="button" aria-pressed={que === q.clave} data-fuera={q.clave === 'whatsapp' || q.clave === 'correo'} onClick={() => poner(q.clave)}>{q.nombre}</button>)}</div>
      {que === 'correo' && destino?.contacto && destino.puedes && (
        <div className="cln-para"><span>Para {destino.contacto}{destino.en_hilo ? `, en el hilo «${destino.asunto}»` : ''}</span>
          {!destino.en_hilo && <input className="tar-input" value={asunto} maxLength={200} onChange={(e) => setAsunto(e.target.value)} placeholder="Asunto" aria-label="Asunto" />}</div>
      )}
      {que === 'whatsapp' && wa && !waCerrado && <div className="cln-para"><span>Para {t.nombre}, al {wa.contacto}</span></div>}
      {waCerrado ? (
        <PlantillaDeFicha cuenta={cuenta} t={t} wa={wa} hacer={hacer} />
      ) : que === 'correo' && destinoQ.isError ? <p className="tar-error" role="alert">{(destinoQ.error as Error).message}</p>
        : que === 'correo' && destinoQ.isSuccess && correoCerrado ? <p className="cln-porque">{destino?.contacto ? 'Esa conversación la lleva otra persona y tu permiso no te deja escribir en ella.' : 'Falta su correo: apúntalo en Datos y podrás escribirle.'}</p> : (
          <div className="cln-escribir-caja">
            <textarea key={que} ref={caja} rows={que === 'correo' ? 5 : 2} value={texto} aria-label={modo.nombre} placeholder={modo.hueco} onChange={(e) => { setTextos((s) => ({ ...s, [que]: e.target.value })); setAviso(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || que === 'tarea')) { e.preventDefault(); void enviar() } }} />
            {aviso && alCliente && <p className="tar-error" role="alert">{aviso}</p>}
            <div>{alCliente && !cerrado && <PonerRespuesta key={`r-${que}`} cuenta={cuenta} nombre={t.nombre} texto={texto} caja={caja} alPoner={(v, por) => { setTextos((s) => ({ ...s, [que]: v })); setTrajo((x) => [...x, ...por]); setAviso(null) }} />}
              {alCliente && !cerrado && abiertos.length > 0 && <select className="tar-select cln-poner" aria-label="Poner un formulario" value="" disabled={poniendo} onChange={(e) => void ponerFormulario(e.target.value)}>
              <option value="" disabled>{poniendo ? 'Poniendo…' : 'Poner un formulario…'}</option>{abiertos.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}</select>}<span className="tar-gris" aria-live="polite">{que === 'tarea' && titulo ? `${fechaDeFila(vence)}, ${para === yo ? 'para ti' : `para ${persona?.nombre}`}` : ''}</span>
              <button type="submit" className="tar-boton principal" disabled={!texto.trim() || enviando || cerrado}>{enviando ? 'Un momento…' : modo.boton}</button></div>
          </div>
        )}
    </form>
  )
}

/** WAPL · Pasadas las 24 horas (o si nunca ha escrito), con una plantilla. */
function PlantillaDeFicha({ cuenta, t, wa, hacer }: { cuenta: string; t: TarjetaCliente; wa: api.ConversacionDeFicha | undefined; hacer: Hacer }) {
  if (!wa && !t.telefono) return <p className="cln-porque">Falta su teléfono: apúntalo en Datos y podrás escribirle.</p>
  return <EscribirPlantilla cuenta={cuenta} destino={wa ? { conversacion: wa.id } : { registro: t.id }} nombre={t.nombre} telefono={wa?.contacto ?? t.telefono} hacer={hacer}
    porque={wa?.ultima_entrada_at ? 'Han pasado más de 24 horas desde su último mensaje.' : 'Aún no te ha escrito por WhatsApp.'} />
}
