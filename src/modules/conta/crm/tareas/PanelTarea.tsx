// src/modules/conta/crm/tareas/PanelTarea.tsx
//
// CRM05 · Entrega 2 · Una tarea abierta, en un panel a la derecha: a la izquierda todo lo de la tarea y a la derecha su
// chat (como Bitrix, pero sin tener que buscar nada):
//   · Título y detalle (se guardan al salir del campo), estado, prioridad, responsable, empieza y vence, etiquetas, si
//     pide aprobación, «esperando a…» y la ficha de la que es.
//   · Si está en revisión y la encargué yo: Aceptar o Devolver (con motivo).
//   · Cronómetro: empezar y parar (uno por persona; empezar en otra para el que hubiera).
//   · Personas: colaboradores (la cambian) y observadores (la leen y comentan).
//   · Lista de verificación con su progreso, subtareas, «no se puede empezar hasta…» y archivos.
//   · CBV1: si es una tarea de cobranza de fin de mes, arriba, su lista viva de clientes con deuda (CobranzaTarea).
//   · TAUTO · Si nace de un mensaje del cliente, el chat EMPIEZA con ese mensaje entero (MensajeCliente), lo que se habló
//     después va debajo en el mismo hilo y la caja tiene dos modos: «Nota interna» (de entrada) y «Responder al cliente»,
//     por correo, con conta_crm_contestar_correo (la misma _conta_crm_mandar_correo de la Bandeja, si no ha cambiado la conversación). WhatsApp se enseña, pero desde aquí no se contesta.
// Cada cambio dice en pantalla lo que ha pasado (regla 8), con el aviso de la página.
import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Ban, Check, CheckCircle2, Circle, ExternalLink, Link2, ListChecks, Lock, Paperclip, Pause, Play, Plus, Trash2, Users, X,
} from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import { enPausaPorImpago } from '@/modules/conta/crm/suspension/motivo'
import '@/modules/conta/crm/suspension/suspension.css'
import Comentarios, { type PersonaChat, type ResponderCliente } from '@/modules/conta/crm/comentarios/Comentarios'
import * as canal from '@/modules/conta/crm/canal'
import { conFirma, firmaDe } from '@/modules/conta/crm/firmaModelo'
import MensajeCliente from '@/modules/conta/crm/tareas/MensajeCliente'
import {
  aCampoFecha, deCampoFecha, ESTADOS, estaAbierta, nombreEstado, PRIORIDADES, progreso, tiempo, type EstadoTarea,
} from '@/modules/conta/crm/tareas/modelo'
import { tamano } from '@/modules/conta/crm/bandejaModelo'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import TareaCreadaSola from '@/modules/conta/crm/tareas/TareaCreadaSola'
import { esAutomatica } from '@/modules/conta/crm/tareas/automatica'
import CobranzaTarea from '@/modules/conta/crm/cobranza/CobranzaTarea'

export type Decir = (ok: boolean, texto: string) => void

export default function PanelTarea(props: {
  cuenta: string; id: string; yo: string | null; personas: PersonaChat[]; alCerrar: () => void; decir: Decir
  alAbrir: (id: string) => void; cronometro: { tarea_id: string; inicio_at: string } | null
}) {
  const { cuenta, id, yo, personas, alCerrar, decir, alAbrir, cronometro } = props
  const qc = useQueryClient()
  const tareaQ = useQuery({ queryKey: ['crm', 'tareas', 'una', id], queryFn: () => api.leerTarea(id) })
  const puntosQ = useQuery({ queryKey: ['crm', 'tareas', 'puntos', id], queryFn: () => api.leerPuntos(id) })
  const gentesQ = useQuery({ queryKey: ['crm', 'tareas', 'personas', id], queryFn: () => api.leerPersonas(id) })
  const depsQ = useQuery({ queryKey: ['crm', 'tareas', 'deps', id], queryFn: () => api.leerDependencias(id) })
  const subQ = useQuery({ queryKey: ['crm', 'tareas', 'sub', id], queryFn: () => api.leerTareas(cuenta, 'subtareas', { padre_id: id }) })
  const archQ = useQuery({ queryKey: ['crm', 'archivos', 'tarea', id], queryFn: () => api.leerArchivos('tarea', id) })
  const [ocupado, setOcupado] = useState(false)

  const nombreDe = (u: string | null) => (u ? personas.find((p) => p.user_id === u)?.nombre ?? 'Alguien' : 'Nadie')

  const hacer = async (f: () => Promise<string | void>) => {
    setOcupado(true)
    try {
      const t = await f()
      if (t) decir(true, t)
      await qc.invalidateQueries({ queryKey: ['crm', 'tareas'] })
      await qc.invalidateQueries({ queryKey: ['crm', 'comentarios', 'tarea', id] })
      await qc.invalidateQueries({ queryKey: ['crm', 'archivos', 'tarea', id] })
    } catch (e) {
      decir(false, e instanceof Error ? e.message : String(e))
    } finally { setOcupado(false) }
  }

  const t = tareaQ.data
  if (tareaQ.isPending) return <Marco alCerrar={alCerrar}><p className="tar-gris">Cargando la tarea…</p></Marco>
  if (tareaQ.error || !t) {
    return <Marco alCerrar={alCerrar}><p role="alert" className="tar-error">{tareaQ.error ? (tareaQ.error as Error).message : 'Esta tarea no existe o no la puedes ver.'}</p></Marco>
  }

  const estado: EstadoTarea = t.estado ?? (t.hecha_at ? 'hecha' : t.archivado_at ? 'cancelada' : 'pendiente')
  const cambiar = (cambios: Parameters<typeof api.cambiarTarea>[1], texto: string) => hacer(async () => { await api.cambiarTarea(id, cambios); return texto })
  const puntos = puntosQ.data ?? []
  const pr = progreso(puntos.filter((p) => p.hecho_at).length, puntos.length)
  const gentes = gentesQ.data ?? []
  const sub = subQ.data ?? []
  const deps = depsQ.data ?? []
  const pendientesDeps = deps.filter((d) => estaAbierta(d.estado))
  const enMarcha = cronometro?.tarea_id === id
  const puedoRevisar = estado === 'revision' && t.creada_por === yo

  return (
    <Marco alCerrar={alCerrar} titulo={
      <input className="tar-titulo-campo" defaultValue={t.titulo} key={`${t.id}-${t.titulo}`} aria-label="Título de la tarea"
        onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.titulo) void cambiar({ titulo: v }, 'Título cambiado.') }} />
    }>
      <div className="tar-panel-cuerpo">
        <div className="tar-panel-datos">
          {pendientesDeps.length > 0 && (
            <div className="tar-aviso" data-tono="duda"><Lock size={14} />No se puede empezar hasta que estén hechas: {pendientesDeps.map((d) => d.titulo).join(', ')}.</div>
          )}
          <CobranzaTarea tareaId={id} cuenta={cuenta} />
          {esAutomatica(t) && <TareaCreadaSola t={t} personas={personas} ocupado={ocupado} abierta={estaAbierta(estado)} hacer={hacer} />}
          {puedoRevisar && (
            <div className="tar-aviso" data-tono="accion">
              <span>{nombreDe(t.responsable_id)} la ha terminado y espera tu visto bueno.</span>
              <button className="tar-boton principal" disabled={ocupado} onClick={() => void hacer(async () => { await api.revisarTarea(id, true); return 'Aceptada: la tarea queda hecha.' })}><Check size={14} />Aceptar</button>
              <button className="tar-boton" disabled={ocupado} onClick={() => {
                const motivo = window.prompt('¿Qué falta? (se lo decimos en el chat de la tarea)')
                if (motivo !== null) void hacer(async () => { await api.revisarTarea(id, false, motivo || undefined); return `Devuelta a ${nombreDe(t.responsable_id)}.` })
              }}>Devolver</button>
            </div>
          )}

          <div className="tar-campos">
            <label>Estado
              <select className="tar-select" aria-label="Estado" value={estado} disabled={ocupado}
                onChange={(e) => {
                  const nuevo = e.target.value as EstadoTarea
                  const texto = nuevo === 'hecha' && t.pide_aprobacion && t.creada_por !== yo
                    ? `Enviada a revisión: ${nombreDe(t.creada_por)} tiene que darle el visto bueno.` : `Estado: ${nombreEstado(nuevo)}.`
                  void cambiar({ estado: nuevo }, texto)
                }}>
                {ESTADOS.map((s) => <option key={s.clave} value={s.clave}>{s.nombre}</option>)}
              </select>
            </label>
            <label><span className="tar-persona-cara">{t.responsable_id && <CaraDeUsuario userId={t.responsable_id} nombre={nombreDe(t.responsable_id)} tam={18} />}Responsable</span>
              <select className="tar-select" aria-label="Responsable" value={t.responsable_id ?? ''} disabled={ocupado}
                onChange={(e) => void cambiar({ responsable_id: e.target.value || null }, e.target.value ? `Ahora la lleva ${nombreDe(e.target.value)} (avisado).` : 'Sin responsable.')}>
                <option value="">Sin responsable</option>
                {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
              </select>
            </label>
            <label>Vence
              <input type="datetime-local" className="tar-input" aria-label="Vence" defaultValue={aCampoFecha(t.vence_at)} key={`v-${t.vence_at}`}
                onBlur={(e) => { const v = deCampoFecha(e.target.value); if (v !== t.vence_at) void cambiar({ vence_at: v }, v ? 'Fecha límite cambiada.' : 'Sin fecha límite.') }} />
            </label>
            <label>Empieza
              <input type="datetime-local" className="tar-input" aria-label="Empieza" defaultValue={aCampoFecha(t.empieza_at)} key={`e-${t.empieza_at}`}
                onBlur={(e) => { const v = deCampoFecha(e.target.value); if (v !== t.empieza_at) void cambiar({ empieza_at: v }, 'Inicio cambiado.') }} />
            </label>
            <label>Prioridad
              <select className="tar-select" aria-label="Prioridad" value={t.prioridad} disabled={ocupado}
                onChange={(e) => void cambiar({ prioridad: Number(e.target.value) }, `Prioridad: ${PRIORIDADES[Number(e.target.value)]}.`)}>
                {PRIORIDADES.map((p, i) => <option key={p} value={i}>{p}</option>)}
              </select>
            </label>
            <label>Etiquetas
              <input className="tar-input" defaultValue={t.etiquetas.join(', ')} key={`t-${t.etiquetas.join()}`} placeholder="renta, urgente…"
                onBlur={(e) => {
                  const v = [...new Set(e.target.value.split(',').map((x) => x.trim()).filter(Boolean))]
                  if (v.join() !== t.etiquetas.join()) void cambiar({ etiquetas: v }, 'Etiquetas guardadas.')
                }} />
            </label>
          </div>
          {enPausaPorImpago({ estado, esperando_motivo: t.esperando_motivo }) && (
            <div className="sus-pausa" role="note" data-prueba="pausa-impago"><Ban size={15} aria-hidden />
              <p><b>En pausa por impago.</b> El cliente está suspendido: la tarea vuelve sola, como estaba, cuando pague todo lo vencido o se levante la suspensión. Si hay que hacerla igual, cámbiale el estado.</p>
            </div>
          )}
          {estado === 'esperando' && (
            <label className="tar-fila-campo">Esperando a…
              <input className="tar-input" defaultValue={t.esperando_motivo ?? ''} key={`m-${t.esperando_motivo}`} placeholder="El cliente manda el certificado"
                onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== t.esperando_motivo) void cambiar({ esperando_motivo: v }, 'Apuntado a qué se espera.') }} />
            </label>
          )}
          <div className="tar-fila-opciones">
            <label className="tar-check"><input type="checkbox" checked={t.pide_aprobacion} disabled={ocupado}
              onChange={(e) => void cambiar({ pide_aprobacion: e.target.checked }, e.target.checked ? 'Al terminarla, pasará a revisión de quien la encargó.' : 'Ya no pide aprobación.')} />
              Pide aprobación al terminar</label>
            {t.registro_id && <a className="tar-enlace" href={`/conta/crm?ficha=${t.registro_id}`}><ExternalLink size={13} />Ver la ficha</a>}
            <span className="tar-gris">Encargada por {nombreDe(t.creada_por)}</span>
            <button className="tar-boton" style={{ marginLeft: 'auto' }} disabled={ocupado}
              onClick={() => void hacer(async () => {
                const m = await api.cronometro(enMarcha ? null : id, enMarcha ? 'parar' : 'empezar')
                return enMarcha ? `Cronómetro parado: ${tiempo(m ?? 0)} apuntados.` : 'Cronómetro en marcha en esta tarea.'
              })}>
              {enMarcha ? <><Pause size={14} />Parar</> : <><Play size={14} />Empezar a contar</>}
            </button>
          </div>

          <textarea className="tar-detalle" defaultValue={t.detalle ?? ''} key={`d-${t.detalle}`} placeholder="Qué hay que hacer, para quién, qué falta…" aria-label="Detalle"
            onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (t.detalle ?? null)) void cambiar({ detalle: v }, 'Detalle guardado.') }} />

          <Seccion icono={<ListChecks size={15} />} titulo="Lista de verificación" extra={pr.texto ? <span className="tar-gris">{pr.texto}</span> : null}>
            {pr.texto && <div className="tar-barra"><span style={{ width: `${pr.porcentaje}%` }} /></div>}
            <ul className="tar-puntos">
              {puntos.map((p) => (
                <li key={p.id} data-hecho={!!p.hecho_at}>
                  <button className="tar-circulo" aria-label={p.hecho_at ? 'Marcar como no hecho' : 'Marcar como hecho'} disabled={ocupado}
                    onClick={() => void hacer(async () => { await api.cambiarPunto(p.id, { hecho_at: p.hecho_at ? null : new Date().toISOString() }) })}>
                    {p.hecho_at ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                  </button>
                  <span>{p.texto}</span>
                  {p.responsable_id && <span className="tar-gris tar-persona-cara"><CaraDeUsuario userId={p.responsable_id} nombre={nombreDe(p.responsable_id)} tam={16} />{nombreDe(p.responsable_id)}</span>}
                  <button className="tar-icono" aria-label="Quitar punto" onClick={() => void hacer(async () => { await api.quitarPunto(p.id) })}><Trash2 size={13} /></button>
                </li>
              ))}
            </ul>
            <Anadir placeholder="Añadir un punto y pulsar Intro" alAnadir={(texto) => hacer(async () => { await api.ponerPunto(cuenta, id, texto, (puntos.at(-1)?.orden ?? 0) + 1) })} />
          </Seccion>

          <Seccion icono={<ListChecks size={15} />} titulo="Subtareas" extra={sub.length ? <span className="tar-gris">{sub.filter((s) => !estaAbierta(s.estado)).length} de {sub.length}</span> : null}>
            <ul className="tar-puntos">
              {sub.map((s) => (
                <li key={s.id} data-hecho={!estaAbierta(s.estado)}>
                  <button className="tar-circulo" aria-label="Hecha o no" disabled={ocupado}
                    onClick={() => void cambiar({ estado: estaAbierta(s.estado) ? 'hecha' : 'pendiente' }, estaAbierta(s.estado) ? `Hecha: ${s.titulo}.` : `Reabierta: ${s.titulo}.`).then(() => qc.invalidateQueries({ queryKey: ['crm', 'tareas', 'sub', id] }))}>
                    {estaAbierta(s.estado) ? <Circle size={16} /> : <CheckCircle2 size={16} />}
                  </button>
                  <button className="tar-enlace" onClick={() => alAbrir(s.id)}>{s.titulo}</button>
                  <span className="tar-gris">{nombreDe(s.responsable_id)}</span>
                </li>
              ))}
            </ul>
            <Anadir placeholder="Añadir una subtarea y pulsar Intro" alAnadir={(texto) => hacer(async () => {
              await api.crearTarea(cuenta, { titulo: texto, padre_id: id, registro_id: t.registro_id ?? undefined, responsable_id: t.responsable_id ?? undefined })
              return `Subtarea creada: ${texto}.`
            })} />
          </Seccion>

          <Seccion icono={<Link2 size={15} />} titulo="No se puede empezar hasta que esté hecha">
            <ul className="tar-puntos">
              {deps.map((d) => (
                <li key={d.depende_de} data-hecho={!estaAbierta(d.estado)}>
                  {estaAbierta(d.estado) ? <Lock size={14} /> : <CheckCircle2 size={14} />}
                  <button className="tar-enlace" onClick={() => alAbrir(d.depende_de)}>{d.titulo}</button>
                  <span className="tar-gris">{nombreEstado(d.estado)}</span>
                  <button className="tar-icono" aria-label="Quitar" onClick={() => void hacer(async () => { await api.quitarDependencia(id, d.depende_de); return 'Dependencia quitada.' })}><X size={13} /></button>
                </li>
              ))}
            </ul>
            <BuscarTarea cuenta={cuenta} excluir={[id, ...deps.map((d) => d.depende_de)]}
              alElegir={(otra) => hacer(async () => { await api.ponerDependencia(cuenta, id, otra.id); return `Ahora espera a «${otra.titulo}».` })} />
          </Seccion>

          <Seccion icono={<Users size={15} />} titulo="Personas">
            <ul className="tar-puntos">
              {gentes.map((g) => (
                <li key={g.user_id}>
                  <span className="tar-persona-cara"><CaraDeUsuario userId={g.user_id} nombre={nombreDe(g.user_id)} tam={20} />{nombreDe(g.user_id)}</span>
                  <span className="tar-gris">{g.papel === 'colaborador' ? 'Ayuda' : 'Observa'}</span>
                  <button className="tar-icono" aria-label="Quitar" onClick={() => void hacer(async () => { await api.quitarPersona(id, g.user_id); return `${nombreDe(g.user_id)} ya no está en la tarea.` })}><X size={13} /></button>
                </li>
              ))}
            </ul>
            <PonerPersona personas={personas.filter((p) => p.user_id !== t.responsable_id && !gentes.some((g) => g.user_id === p.user_id))}
              alPoner={(u, papel) => hacer(async () => { await api.ponerPersona(cuenta, id, u, papel); return `${nombreDe(u)} ${papel === 'colaborador' ? 'ayuda' : 'observa'} en la tarea.` })} />
          </Seccion>

          <Seccion icono={<Paperclip size={15} />} titulo="Archivos" extra={<SubirArchivo alSubir={(fs) => hacer(async () => {
            for (const f of fs) await api.subirArchivo(cuenta, 'tarea', id, f)
            return fs.length === 1 ? `Subido «${fs[0].name}».` : `Subidos ${fs.length} archivos.`
          })} />}>
            <ul className="tar-puntos">
              {(archQ.data ?? []).map((a) => (
                <li key={a.id}>
                  <Paperclip size={13} />
                  <button className="tar-enlace" onClick={() => void api.enlaceArchivo(a.ruta, a.nombre).then((u) => window.open(u, '_blank', 'noopener')).catch((e: Error) => decir(false, e.message))}>{a.nombre}</button>
                  <span className="tar-gris">{a.bytes ? tamano(a.bytes) : ''} · {nombreDe(a.subido_por)}</span>
                  <button className="tar-icono" aria-label="Quitar archivo" onClick={() => void hacer(async () => { await api.borrarArchivo(a.id); return `Quitado «${a.nombre}».` })}><Trash2 size={13} /></button>
                </li>
              ))}
              {!archQ.data?.length && <li className="tar-gris">Sin archivos. Los del chat también salen aquí.</li>}
            </ul>
          </Seccion>
        </div>
        <div className="tar-panel-chat">
          <ChatDeLaTarea cuenta={cuenta} t={t} personas={personas} yo={yo} />
        </div>
      </div>
    </Marco>
  )
}

/** El chat de la tarea. Si nace de un mensaje del cliente, empieza con él y deja contestarle por correo. */
function ChatDeLaTarea({ cuenta, t, personas, yo }: { cuenta: string; t: api.TareaEntera; personas: PersonaChat[]; yo: string | null }) {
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

  if (!origenId) return <Comentarios cuenta={cuenta} objeto="tarea" id={t.id} personas={personas} yo={yo} />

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
      if (!s) return 'Enviado, pero no se ha podido leer a quién ha salido: míralo en la Bandeja. Sale en unos segundos.'
      const como = s.en_hilo ? `en respuesta a «${s.asunto ?? '(sin asunto)'}», en el mismo hilo` : `como correo nuevo, con el asunto «${s.asunto ?? '(sin asunto)'}»`
      return `Enviado a ${s.contacto} ${como}${firma ? ', con la firma del despacho' : ''}. Sale en unos segundos.`
    },
  } : undefined
  return <Comentarios cuenta={cuenta} objeto="tarea" id={t.id} personas={personas} yo={yo} inicio={inicio} intercalados={intercalados} cliente={cliente} />
}

function Marco({ titulo, alCerrar, children }: { titulo?: ReactNode; alCerrar: () => void; children: ReactNode }) {
  return (
    <div className="tar-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <aside className="tar-panel" role="dialog" aria-modal="true" aria-label="Tarea">
        <div className="tar-panel-cabecera">
          <div style={{ flex: 1, minWidth: 0 }}>{titulo}</div>
          <button className="tar-icono" aria-label="Cerrar la tarea" onClick={alCerrar}><X size={18} /></button>
        </div>
        {children}
      </aside>
    </div>
  )
}

function Seccion({ icono, titulo, extra, children }: { icono: ReactNode; titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="tar-seccion">
      <h3>{icono}{titulo}{extra && <span style={{ marginLeft: 'auto' }}>{extra}</span>}</h3>
      {children}
    </section>
  )
}

function Anadir({ placeholder, alAnadir }: { placeholder: string; alAnadir: (texto: string) => Promise<unknown> }) {
  const [v, setV] = useState('')
  return (
    <div className="tar-anadir">
      <Plus size={14} />
      <input className="tar-input" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && v.trim()) { const t = v.trim(); setV(''); void alAnadir(t) } }} />
    </div>
  )
}

function BuscarTarea({ cuenta, excluir, alElegir }: { cuenta: string; excluir: string[]; alElegir: (t: { id: string; titulo: string }) => Promise<unknown> }) {
  const [v, setV] = useState('')
  const q = useQuery({ queryKey: ['crm', 'tareas', 'buscar', cuenta, v], queryFn: () => api.leerTareas(cuenta, 'todas', { texto: v }, 8), enabled: v.trim().length >= 2 })
  const res = (q.data ?? []).filter((x) => !excluir.includes(x.id))
  return (
    <div>
      <div className="tar-anadir"><Plus size={14} /><input className="tar-input" value={v} placeholder="Busca la tarea de la que depende…" onChange={(e) => setV(e.target.value)} /></div>
      {v.trim().length >= 2 && (
        <div className="tar-resultados">
          {res.map((x) => <button key={x.id} onClick={() => { setV(''); void alElegir(x) }}>{x.titulo}<span className="tar-gris"> · {nombreEstado(x.estado)}</span></button>)}
          {q.isSuccess && !res.length && <span className="tar-gris">Ninguna tarea con ese nombre.</span>}
        </div>
      )}
    </div>
  )
}

function PonerPersona({ personas, alPoner }: { personas: PersonaChat[]; alPoner: (u: string, papel: 'colaborador' | 'observador') => Promise<unknown> }) {
  const [u, setU] = useState('')
  const [papel, setPapel] = useState<'colaborador' | 'observador'>('colaborador')
  return (
    <div className="tar-anadir">
      <select className="tar-select" value={u} onChange={(e) => setU(e.target.value)} aria-label="Persona">
        <option value="">Añadir a…</option>
        {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
      </select>
      <select className="tar-select" value={papel} onChange={(e) => setPapel(e.target.value as typeof papel)} aria-label="Cómo está en la tarea">
        <option value="colaborador">ayuda</option>
        <option value="observador">observa</option>
      </select>
      <button className="tar-boton" disabled={!u} onClick={() => { const x = u; setU(''); void alPoner(x, papel) }}>Añadir</button>
    </div>
  )
}

function SubirArchivo({ alSubir }: { alSubir: (fs: File[]) => Promise<unknown> }) {
  return (
    <label className="tar-boton" style={{ cursor: 'pointer' }}>
      <Plus size={13} />Subir
      <input type="file" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; if (fs.length) void alSubir(fs) }} />
    </label>
  )
}
