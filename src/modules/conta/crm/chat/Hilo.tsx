// src/modules/conta/crm/chat/Hilo.tsx
//
// CRM20 · El hilo de un chat (diseño aprobado por Julio el 14/12, «Slack/Teams + CRM»): mensajes con cara, juntos los
// seguidos de la misma persona, raya de cada día y la raya «Nuevos» donde lo dejé; al pasar por encima, reaccionar,
// responder, **crear tarea** con el mensaje, editar y borrar lo mío. Archivos y fichas o tareas enlazadas salen como
// tarjetas que se abren. Abajo, la caja: Intro envía (Mayús+Intro, línea nueva), @ para avisar, adjuntar y enlazar.
// Los mensajes son los comunes del CRM (conta_crm_comentario, objeto 'chat'); se leen cada 5 s mientras está abierto.
// Todo lo que se hace se confirma o falla en pantalla (regla 8).
// CRM21 (fase 2): «Responder en hilo» (las respuestas no llenan el chat: debajo sale «3 respuestas» y se abren al
// lado), «Citar» (la respuesta de antes), «Guardar» con recordatorio, encuestas rápidas y «Programar» el envío.
// CRM22 (fase 3): «Nota de voz» (se graba aquí, con la transcripción del navegador mientras hablas, y sale como un
// mensaje con su reproductor). La raya «Nuevos» se pasa a la página: el resumen con IA empieza ahí.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AtSign, BarChart3, Mic, Bookmark, BookmarkCheck, Building2, CheckSquare, Clock, FileText, Link2, ListPlus, MessageSquare, Paperclip, Pencil, Quote, Search, Send, SmilePlus, Trash2, X } from 'lucide-react'
import * as tareas from '@/modules/conta/crm/tareas/api'
import { candidatas, mencionEnCurso, mencionesVigentes, primeroSinLeer, trozosConMenciones, type Comentario } from '@/modules/conta/crm/tareas/modelo'
import { tamano } from '@/modules/conta/crm/bandejaModelo'
import { buscarFichas } from '@/modules/conta/crm/buscar/api'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { cancelarProgramado, escribir, guardar, leerEncuestas, leerGuardados, leerHilos, programar, quitarGuardado } from '@/modules/conta/crm/chat/api'
import { enElChat, encuestaDe, enPiezas, enlacesDe, etiquetaCuando, hora, tituloDeTarea, type ChatFila, type Enlace } from '@/modules/conta/crm/chat/modelo'
import { ElegirHora, NuevaEncuesta, ProgramadosDelChat, TarjetaEncuesta } from '@/modules/conta/crm/chat/Herramientas'
import { Escuchar, GrabarNota } from '@/modules/conta/crm/chat/Fase3'
import { esAudio, textoDeNota, vozDe } from '@/modules/conta/crm/chat/fase3'

const REACCIONES = ['👍', '✅', '👀', '❤️', '🙏', '😂']

export interface Decir { (texto: string, deshacer?: () => Promise<void>, abrir?: { etiqueta: string; ir: () => void }): void }

export default function Hilo({ cuenta, chat, yo, equipo, nombre, decir, abrirFicha, abrirTarea, abrirHilo, alRaya }: {
  cuenta: string; chat: ChatFila; yo: string | null; equipo: readonly PersonaEquipo[]; nombre: string
  decir: Decir; abrirFicha: (id: string) => void; abrirTarea: (id: string) => void; abrirHilo: (raiz: string) => void
  alRaya?: (desde: string | null) => void
}) {
  const qc = useQueryClient()
  const clave = ['crm', 'comentarios', 'chat', chat.id]
  const q = useQuery({ queryKey: clave, queryFn: () => tareas.leerComentarios('chat', chat.id, undefined), refetchInterval: 5_000 })
  const comentarios = useMemo(() => [...(q.data ?? [])].reverse(), [q.data])
  // Las respuestas en hilo no salen en el chat (salvo «también al chat»): salen debajo de su mensaje, como «3 respuestas».
  const principales = useMemo(() => comentarios.filter(enElChat), [comentarios])
  const piezas = useMemo(() => enPiezas(principales), [principales])
  const hilosQ = useQuery({ queryKey: ['crm', 'chat', 'hilos', chat.id], queryFn: () => leerHilos(chat.id), refetchInterval: 5_000 })
  const hilos = useMemo(() => new Map((hilosQ.data ?? []).map((h) => [h.raiz_id, h])), [hilosQ.data])
  const hayEncuestas = comentarios.some((c) => !!encuestaDe(c.datos))
  const encQ = useQuery({ queryKey: ['crm', 'chat', 'encuestas', chat.id], enabled: hayEncuestas, queryFn: () => leerEncuestas(chat.id), refetchInterval: 5_000 })
  const votosDe = (id: string) => encQ.data?.find((v) => v.comentario_id === id) ?? null
  const guardadosQ = useQuery({ queryKey: ['crm', 'chat', 'guardados', cuenta], queryFn: () => leerGuardados(cuenta), staleTime: 15_000 })
  const guardadoDe = (id: string) => guardadosQ.data?.find((g) => g.comentario_id === id && !g.hecho_at) ?? null
  const persona = (u: string | null) => equipo.find((p) => p.user_id === u) ?? null
  const gente = useMemo(() => chat.gente.map((u) => ({ user_id: u, nombre: persona(u)?.nombre ?? 'Alguien', correo: persona(u)?.correo ?? null })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chat.gente, equipo])
  const nombres = useMemo(() => gente.map((p) => p.nombre), [gente])

  // La raya «Nuevos», fija desde que se abre (si no, se iría al marcarlo leído).
  const [raya, setRaya] = useState<{ chat: string; id: string | null } | null>(null)
  if (q.data && yo && raya?.chat !== chat.id) setRaya({ chat: chat.id, id: primeroSinLeer(q.data, yo) })
  const rayaId = raya?.chat === chat.id ? raya.id : null
  const rayaAt = rayaId ? q.data?.find((c) => c.id === rayaId)?.creado_at ?? null : null
  useEffect(() => { alRaya?.(rayaAt) }, [rayaAt, alRaya])
  const ultimo = comentarios[comentarios.length - 1]?.id
  useEffect(() => {
    if (!ultimo) return
    void tareas.marcarLeido('chat', chat.id).then(() => qc.invalidateQueries({ queryKey: ['crm', 'chats'] })).catch(() => undefined)
  }, [ultimo, chat.id, qc])
  const fondo = useRef<HTMLDivElement>(null)
  useEffect(() => { fondo.current?.scrollTo({ top: fondo.current.scrollHeight }) }, [ultimo, chat.id])

  const [texto, setTexto] = useState('')
  const [cursor, setCursor] = useState(0)
  const [elegidas, setElegidas] = useState<{ user_id: string; nombre: string }[]>([])
  const [respondiendo, setRespondiendo] = useState<Comentario | null>(null)
  const [editando, setEditando] = useState<Comentario | null>(null)
  const [archivos, setArchivos] = useState<File[]>([])
  const [enlaces, setEnlaces] = useState<Enlace[]>([])
  const [enlazando, setEnlazando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState<string | null>(null)
  const [programando, setProgramando] = useState(false)
  const [encuestando, setEncuestando] = useState(false)
  const [grabando, setGrabando] = useState(false)
  const caja = useRef<HTMLTextAreaElement>(null)
  const elegirArchivo = useRef<HTMLInputElement>(null)

  const enCurso = mencionEnCurso(texto, cursor)
  const sugeridas = enCurso ? candidatas(gente.filter((p) => p.user_id !== yo), enCurso.busca) : []
  const mencionar = (p: { user_id: string; nombre: string }) => {
    if (!enCurso) return
    const nuevo = `${texto.slice(0, enCurso.desde)}@${p.nombre} ${texto.slice(cursor)}`
    const pos = enCurso.desde + p.nombre.length + 2
    setTexto(nuevo); setElegidas((e) => [...e.filter((x) => x.user_id !== p.user_id), p])
    requestAnimationFrame(() => { caja.current?.focus(); caja.current?.setSelectionRange(pos, pos); setCursor(pos) })
  }

  const hacer = async (f: () => Promise<void>) => {
    setOcupado(true); setError(null)
    try {
      await f()
      await Promise.all([qc.invalidateQueries({ queryKey: clave }), qc.invalidateQueries({ queryKey: ['crm', 'chats'] })])
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }

  const enviar = () => {
    const t = texto.trim()
    if ((!t && !archivos.length && !enlaces.length) || ocupado) return
    void hacer(async () => {
      if (editando) { await tareas.editarComentario(editando.id, t); setEditando(null) } else {
        const cuerpo = t || (archivos.length ? `📎 ${archivos.map((a) => a.name).join(', ')}` : enlaces.map((e) => e.titulo).join(', '))
        const id = await escribir(cuenta, chat.id, cuerpo, { menciones: mencionesVigentes(cuerpo, elegidas), respuestaA: respondiendo?.id, enlaces })
        for (const a of archivos) await tareas.subirArchivo(cuenta, 'chat', chat.id, a, id)
        setArchivos([]); setRespondiendo(null); setElegidas([]); setEnlaces([])
        await qc.invalidateQueries({ queryKey: ['crm', 'chat', 'espacio', chat.id] })
      }
      setTexto('')
    })
  }

  // «Crear tarea» con un mensaje: la tarea es mía (la cambio luego), cuelga de la ficha del chat si la tiene, y en el
  // chat queda un mensaje con la tarjeta de la tarea, respondiendo al original.
  const crearTarea = (c: Comentario) => void hacer(async () => {
    const titulo = tituloDeTarea(c.texto)
    const id = await tareas.crearTarea(cuenta, {
      titulo, detalle: `${c.autor} en «${nombre}» (${hora(c.creado_at)}):\n${c.texto}`,
      ...(yo ? { responsable_id: yo } : {}), ...(chat.registro_id ? { registro_id: chat.registro_id } : {}),
    })
    await escribir(cuenta, chat.id, `Creé una tarea con este mensaje: «${titulo}»`, { respuestaA: c.id, enlaces: [{ tipo: 'tarea', id, titulo }] })
    decir(`Tarea creada: «${titulo}». Está a tu nombre; ábrela para asignarla o ponerle fecha.`, undefined, { etiqueta: 'Abrir la tarea', ir: () => abrirTarea(id) })
  })

  // «Guardar» un mensaje para luego, con o sin recordatorio (Deshacer lo quita).
  const guardarMensaje = (c: Comentario, at: Date | null) => void hacer(async () => {
    setGuardando(null)
    const t = await guardar(c.id, at)
    await qc.invalidateQueries({ queryKey: ['crm', 'chat', 'guardados'] })
    decir(t, async () => { await quitarGuardado(c.id); await qc.invalidateQueries({ queryKey: ['crm', 'chat', 'guardados'] }) })
  })
  const quitarDeGuardados = (c: Comentario) => void hacer(async () => {
    const antes = guardadoDe(c.id)
    const t = await quitarGuardado(c.id)
    await qc.invalidateQueries({ queryKey: ['crm', 'chat', 'guardados'] })
    decir(t, async () => {
      await guardar(c.id, antes?.recordar_at && new Date(antes.recordar_at).getTime() > Date.now() ? new Date(antes.recordar_at) : null, antes?.nota)
      await qc.invalidateQueries({ queryKey: ['crm', 'chat', 'guardados'] })
    })
  })

  // «Programar»: lo escrito sale a esa hora a tu nombre. Los archivos se envían en el momento (no se programan).
  const programarEnvio = (at: Date) => {
    const t = texto.trim()
    setProgramando(false)
    if (archivos.length) { setError('Los archivos no se pueden programar: quítalos o envíalos ahora.'); return }
    if (!t) { setError('Escribe el mensaje antes de programarlo.'); return }
    void hacer(async () => {
      const id = await programar(chat.id, t, at, {
        menciones: mencionesVigentes(t, elegidas), respuesta_a: respondiendo?.id ?? null, datos: enlaces.length ? { enlaces } : {},
      })
      setTexto(''); setRespondiendo(null); setElegidas([]); setEnlaces([])
      await qc.invalidateQueries({ queryKey: ['crm', 'chat', 'programados'] })
      decir(`Programado: saldrá ${etiquetaCuando(at)}. Hasta entonces solo lo ves tú, encima de la caja.`, async () => {
        await cancelarProgramado(id)
        setTexto(t)
        await qc.invalidateQueries({ queryKey: ['crm', 'chat', 'programados'] })
      })
    })
  }

  // Una nota de voz: el mensaje (lo transcrito o «🎤 Nota de voz · 0:12») y el audio, adjunto a él.
  const enviarNota = (n: { archivo: File; segundos: number; transcrito: string }) => void hacer(async () => {
    const t = textoDeNota(n.transcrito, n.segundos)
    const id = await escribir(cuenta, chat.id, t, { respuestaA: respondiendo?.id, datos: { voz: { segundos: Math.round(n.segundos), transcrita: !!n.transcrito.trim() } } })
    await tareas.subirArchivo(cuenta, 'chat', chat.id, n.archivo, id)
    setGrabando(false); setRespondiendo(null)
    await qc.invalidateQueries({ queryKey: ['crm', 'chat', 'espacio', chat.id] })
    decir(n.transcrito.trim() ? 'Nota de voz enviada, con lo que dijiste escrito debajo.' : 'Nota de voz enviada.')
  })

  // Publicar una encuesta: un mensaje con datos.encuesta.
  const publicarEncuesta = (e: { pregunta: string; opciones: string[]; multiple: boolean }) => void hacer(async () => {
    await escribir(cuenta, chat.id, `📊 ${e.pregunta}`, { datos: { encuesta: { ...e, cerrada_at: null } } })
    setEncuestando(false)
    decir(`Encuesta publicada: «${e.pregunta}». Debajo verás quién falta por votar.`)
  })

  const abrirArchivo = (ruta: string, n: string) => {
    void tareas.enlaceArchivo(ruta, n).then((u) => window.open(u, '_blank', 'noopener')).catch((e: Error) => setError(e.message))
  }

  return (
    <div className="cht-hilo">
      <div className="cht-msgs" ref={fondo} aria-live="polite">
        {q.isPending && <div className="cht-vacio">Cargando…</div>}
        {q.error && <div className="cht-error" role="alert">{(q.error as Error).message}</div>}
        {!q.isPending && !q.error && !comentarios.length && (
          <div className="cht-vacio">
            <strong>{chat.tipo === 'directo' ? `Escribe a ${nombre}` : `Aquí empieza «${nombre}»`}</strong>
            <span>{chat.tipo === 'departamento' ? 'Lo que escribas lo ve toda la gente del departamento.' : chat.tipo === 'directo' ? 'Solo lo leéis vosotros dos.' : 'Lo ve solo la gente del grupo.'}</span>
          </div>
        )}
        {piezas.map(({ c, dia, seguido }) => {
          const autor = persona(c.autor_id)
          const ens = enlacesDe(c.datos)
          const cita = c.respuesta_a && c.datos?.tambien_en_chat !== true ? comentarios.find((x) => x.id === c.respuesta_a) : null
          const enc = encuestaDe(c.datos)
          const h = hilos.get(c.id)
          const g = guardadoDe(c.id)
          return (
            <div key={c.id} style={{ display: 'contents' }}>
              {dia && <div className="cht-dia"><span>{dia}</span></div>}
              {rayaId === c.id && <div className="cht-nuevos" role="separator">Nuevos</div>}
              {c.tipo === 'sistema' ? <div className="cht-sis">{c.texto} · {hora(c.creado_at)}</div> : (
                <article className="cht-m" data-seguido={seguido} data-mio={c.autor_id === yo} tabIndex={0} aria-label={`Mensaje de ${autor?.nombre ?? c.autor}`}>
                  <div className="cht-m-cara">{!seguido ? <Cara persona={autor} nombre={c.autor} tam={34} /> : <time className="cht-m-hora-lado">{hora(c.creado_at)}</time>}</div>
                  <div className="cht-m-cuerpo">
                    {!seguido && <header><strong>{autor?.nombre ?? c.autor}</strong><time dateTime={c.creado_at}>{hora(c.creado_at)}</time>{c.editado_at && !c.borrado_at && <span className="cht-gris">(editado)</span>}</header>}
                    {cita && <blockquote className="cht-cita">{cita.autor}: {cita.texto.slice(0, 140)}</blockquote>}
                    {c.respuesta_a && !cita && c.datos?.tambien_en_chat !== true && <blockquote className="cht-cita">Un mensaje anterior</blockquote>}
                    {g && <small className="cht-marca guardado"><BookmarkCheck size={11} />Guardado{g.recordar_at && !g.avisado_at ? ` · te lo recuerdo ${etiquetaCuando(g.recordar_at)}` : ''}</small>}
                    {c.borrado_at ? <p className="cht-gris">Mensaje borrado.</p> : enc || (vozDe(c.datos) && !vozDe(c.datos)!.transcrita) ? null : (
                      <p className="cht-texto">{trozosConMenciones(c.texto, nombres).map((t, i) => t.mencion ? <mark key={i}>{t.texto}</mark> : <span key={i}>{t.texto}</span>)}</p>
                    )}
                    {c.datos?.tambien_en_chat === true && <small className="cht-gris">Respondió en un hilo · <button type="button" className="cht-enlace" onClick={() => c.respuesta_a && abrirHilo(c.respuesta_a)}>ver el hilo</button></small>}
                    {c.datos?.programado === true && <small className="cht-gris cht-marca"><Clock size={11} />Programado</small>}
                    {!c.borrado_at && enc && <TarjetaEncuesta id={c.id} enc={enc} votos={votosDe(c.id)} yo={yo} autorId={c.autor_id} equipo={equipo} decir={decir}
                      alCambiar={async () => { await Promise.all([qc.invalidateQueries({ queryKey: ['crm', 'chat', 'encuestas', chat.id] }), qc.invalidateQueries({ queryKey: clave })]) }} />}
                    {!c.borrado_at && c.archivos?.map((a) => esAudio(a.tipo_mime, a.nombre) ? (
                      <Escuchar key={a.id} ruta={a.ruta} nombre={a.nombre} segundos={vozDe(c.datos)?.segundos} alError={setError} />
                    ) : (
                      <button key={a.id} type="button" className="cht-arch" onClick={() => abrirArchivo(a.ruta, a.nombre)}>
                        <span className="cht-arch-ico"><FileText size={16} /></span>
                        <span><b>{a.nombre}</b><small>{a.bytes ? `${tamano(a.bytes)} · ` : ''}Abrir</small></span>
                      </button>
                    ))}
                    {!c.borrado_at && ens.map((e) => (
                      <button key={e.tipo + e.id} type="button" className="cht-tarj" data-tipo={e.tipo} onClick={() => (e.tipo === 'tarea' ? abrirTarea(e.id) : abrirFicha(e.id))}>
                        {e.tipo === 'tarea' ? <CheckSquare size={14} /> : <Building2 size={14} />}
                        <span><b>{e.titulo}</b><small>{e.tipo === 'tarea' ? 'Tarea · abrir' : 'Ficha · abrir'}</small></span>
                      </button>
                    ))}
                    {Object.entries(c.reacciones ?? {}).some(([, us]) => us.length) && (
                      <div className="cht-reac">
                        {Object.entries(c.reacciones).filter(([, us]) => us.length).map(([e, us]) => (
                          <button key={e} type="button" data-mia={!!yo && us.includes(yo)} title={us.map((u) => persona(u)?.nombre ?? 'Alguien').join(', ')}
                            onClick={() => void hacer(async () => { await tareas.reaccionar(c.id, e) })}>{e} {us.length}</button>
                        ))}
                      </div>
                    )}
                    {h && (
                      <button type="button" className="cht-hilo-res" data-sin-leer={h.sin_leer > 0} onClick={() => abrirHilo(c.id)}>
                        <span className="cht-hilo-caras">{(h.gente ?? []).slice(0, 3).map((u) => <Cara key={u} persona={persona(u)} nombre={persona(u)?.nombre ?? 'Alguien'} tam={18} />)}</span>
                        <b>{h.respuestas === 1 ? '1 respuesta' : `${h.respuestas} respuestas`}</b>
                        {h.sin_leer > 0 && <span className="cht-globo">{h.sin_leer}</span>}
                        <span className="cht-gris">Última {hora(h.ultimo_at)} · Abrir el hilo</span>
                      </button>
                    )}
                  </div>
                  {!c.borrado_at && (
                    <div className="cht-acc" role="toolbar" aria-label="Acciones del mensaje">
                      <span className="cht-emojis">
                        <button type="button" title="Reaccionar"><SmilePlus size={14} /><span className="cht-acc-et">Reaccionar</span></button>
                        <span className="cht-emojis-menu">{REACCIONES.map((e) => <button key={e} type="button" aria-label={`Reaccionar ${e}`} onClick={() => void hacer(async () => { await tareas.reaccionar(c.id, e) })}>{e}</button>)}</span>
                      </span>
                      <button type="button" onClick={() => abrirHilo(c.id)}><MessageSquare size={14} /><span className="cht-acc-et">Responder en hilo</span></button>
                      <button type="button" title="Responder aquí, con el mensaje citado" onClick={() => { setRespondiendo(c); setEditando(null); caja.current?.focus() }}><Quote size={14} /><span className="cht-acc-et">Citar</span></button>
                      <span className="cht-rel">
                        {g ? <button type="button" onClick={() => quitarDeGuardados(c)} disabled={ocupado}><BookmarkCheck size={14} /><span className="cht-acc-et">Guardado</span></button>
                          : <button type="button" onClick={() => setGuardando(guardando === c.id ? null : c.id)} aria-expanded={guardando === c.id}><Bookmark size={14} /><span className="cht-acc-et">Guardar</span></button>}
                        {guardando === c.id && <ElegirHora titulo="Guardar para luego" sinHora="Sin recordatorio" abajo alCerrar={() => setGuardando(null)} alElegir={(at) => guardarMensaje(c, at)} />}
                      </span>
                      <button type="button" onClick={() => crearTarea(c)} disabled={ocupado}><ListPlus size={14} /><span className="cht-acc-et">Crear tarea</span></button>
                      {c.autor_id === yo && <>
                        <button type="button" onClick={() => { setEditando(c); setRespondiendo(null); setTexto(c.texto); caja.current?.focus() }}><Pencil size={14} /><span className="cht-acc-et">Editar</span></button>
                        <button type="button" onClick={() => { if (window.confirm('¿Borrar este mensaje? Lo verán como «Mensaje borrado».')) void hacer(async () => { await tareas.borrarComentario(c.id) }) }}><Trash2 size={14} /><span className="cht-acc-et">Borrar</span></button>
                      </>}
                    </div>
                  )}
                </article>
              )}
            </div>
          )
        })}
      </div>

      <ProgramadosDelChat cuenta={cuenta} chat={chat.id} decir={decir} />
      <div className="cht-comp">
        {error && <div className="cht-error" role="alert">{error}</div>}
        {grabando && <GrabarNota alCancelar={() => setGrabando(false)} alEnviar={enviarNota} />}
        {encuestando && <NuevaEncuesta ocupado={ocupado} alCerrar={() => setEncuestando(false)} alPublicar={publicarEncuesta} />}
        {programando && <ElegirHora titulo="Programar el envío" alCerrar={() => setProgramando(false)} alElegir={(at) => { if (at) programarEnvio(at) }} />}
        {(respondiendo || editando) && (
          <div className="cht-contexto">
            <span>{editando ? 'Editando tu mensaje' : `Citando a ${respondiendo!.autor}: «${respondiendo!.texto.slice(0, 80)}»`}</span>
            <button type="button" aria-label="Cancelar" onClick={() => { setRespondiendo(null); if (editando) { setEditando(null); setTexto('') } }}><X size={13} /></button>
          </div>
        )}
        {sugeridas.length > 0 && (
          <div className="cht-sugeridas" role="listbox" aria-label="Mencionar a">
            {sugeridas.map((p) => (
              <button key={p.user_id} type="button" role="option" aria-selected="false" onMouseDown={(e) => { e.preventDefault(); mencionar(p) }}>
                <Cara persona={persona(p.user_id)} nombre={p.nombre} tam={20} /><strong>{p.nombre}</strong>
              </button>
            ))}
          </div>
        )}
        {(archivos.length > 0 || enlaces.length > 0) && (
          <div className="cht-adjuntos">
            {archivos.map((a, i) => <span key={`a${i}`} className="cht-adj"><Paperclip size={12} />{a.name}<button type="button" aria-label={`Quitar ${a.name}`} onClick={() => setArchivos((x) => x.filter((_, j) => j !== i))}><X size={12} /></button></span>)}
            {enlaces.map((e) => <span key={e.id} className="cht-adj">{e.tipo === 'tarea' ? <CheckSquare size={12} /> : <Building2 size={12} />}{e.titulo}<button type="button" aria-label={`Quitar ${e.titulo}`} onClick={() => setEnlaces((x) => x.filter((y) => y.id !== e.id))}><X size={12} /></button></span>)}
          </div>
        )}
        {enlazando && <Enlazar cuenta={cuenta} alElegir={(e) => { setEnlaces((x) => [...x.filter((y) => y.id !== e.id), e]); setEnlazando(false); caja.current?.focus() }} alCerrar={() => setEnlazando(false)} />}
        <textarea ref={caja} value={texto} rows={2} aria-label={`Mensaje para ${nombre}`}
          placeholder={chat.archivado_at ? 'Este grupo está archivado.' : `Escribe a ${nombre}… (@ para avisar a alguien)`} disabled={!!chat.archivado_at}
          onChange={(e) => { setTexto(e.target.value); setCursor(e.target.selectionStart ?? e.target.value.length) }}
          onSelect={(e) => setCursor((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
          onKeyDown={(e) => {
            if (sugeridas.length && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); mencionar(sugeridas[0]); return }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviar() }
            if (e.key === 'Escape' && (respondiendo || editando)) { setRespondiendo(null); if (editando) { setEditando(null); setTexto('') } }
          }} />
        <div className="cht-comp-pie">
          <input ref={elegirArchivo} type="file" multiple hidden onChange={(e) => { setArchivos((x) => [...x, ...Array.from(e.target.files ?? [])]); e.target.value = '' }} />
          <button type="button" className="cht-h" disabled={!!editando || !!chat.archivado_at} onClick={() => elegirArchivo.current?.click()}><Paperclip size={14} />Adjuntar</button>
          <button type="button" className="cht-h" disabled={!!editando || !!chat.archivado_at} onClick={() => setEnlazando((v) => !v)}><Link2 size={14} />Enlazar ficha o tarea</button>
          <button type="button" className="cht-h" disabled={!!chat.archivado_at} onClick={() => { const pos = caja.current?.selectionStart ?? texto.length; const n = `${texto.slice(0, pos)}@${texto.slice(pos)}`; setTexto(n); requestAnimationFrame(() => { caja.current?.focus(); caja.current?.setSelectionRange(pos + 1, pos + 1); setCursor(pos + 1) }) }}><AtSign size={14} />Mencionar</button>
          <button type="button" className="cht-h" disabled={!!editando || !!chat.archivado_at} onClick={() => { setEncuestando((v) => !v); setProgramando(false) }}><BarChart3 size={14} />Encuesta</button>
          <button type="button" className="cht-h" disabled={!!editando || !!chat.archivado_at || ocupado} aria-pressed={grabando} onClick={() => { setGrabando((v) => !v); setEncuestando(false); setProgramando(false) }}><Mic size={14} />Nota de voz</button>
          <span className="cht-gris cht-teclas">Intro envía</span>
          {!editando && (
            <button type="button" className="cht-btn" disabled={ocupado || !!chat.archivado_at || !texto.trim()} aria-expanded={programando}
              title="Escribe ahora y que salga a la hora que elijas" onClick={() => { setProgramando((v) => !v); setEncuestando(false) }}>
              <Clock size={14} />Programar
            </button>
          )}
          <button type="button" className="cht-btn pri" disabled={ocupado || !!chat.archivado_at || (!texto.trim() && !archivos.length && !enlaces.length)} onClick={enviar}>
            <Send size={14} />{editando ? 'Guardar' : 'Enviar'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Buscar una ficha o una tarea para enlazarla en el mensaje (las que ve quien escribe). */
function Enlazar({ cuenta, alElegir, alCerrar }: { cuenta: string; alElegir: (e: Enlace) => void; alCerrar: () => void }) {
  const [t, setT] = useState('')
  const listo = t.trim().length >= 2
  const fichas = useQuery({ queryKey: ['crm', 'chat', 'enlazar', 'fichas', cuenta, t], enabled: listo, queryFn: () => buscarFichas(cuenta, t), staleTime: 30_000 })
  const tareasQ = useQuery({
    queryKey: ['crm', 'chat', 'enlazar', 'tareas', cuenta, t], enabled: listo, staleTime: 30_000,
    queryFn: () => tareas.leerTareas(cuenta, 'todas', { texto: t.trim() }, 6),
  })
  return (
    <div className="cht-enlazar" role="dialog" aria-label="Enlazar una ficha o una tarea">
      <label className="cht-buscar"><Search size={14} aria-hidden /><input autoFocus value={t} onChange={(e) => setT(e.target.value)} placeholder="Busca una ficha (nombre, teléfono, NIF) o una tarea" aria-label="Buscar ficha o tarea" onKeyDown={(e) => { if (e.key === 'Escape') alCerrar() }} /></label>
      {!listo && <p className="cht-gris">Escribe al menos 2 letras.</p>}
      {listo && (fichas.isFetching || tareasQ.isFetching) && <p className="cht-gris">Buscando…</p>}
      {fichas.error && <p className="cht-error">{(fichas.error as Error).message}</p>}
      {tareasQ.error && <p className="cht-error">{(tareasQ.error as Error).message}</p>}
      {listo && !fichas.isFetching && !tareasQ.isFetching && !fichas.data?.length && !tareasQ.data?.length && <p className="cht-gris">Nada con «{t.trim()}».</p>}
      {(fichas.data ?? []).map((f) => (
        <button key={f.id} type="button" onClick={() => alElegir({ tipo: 'registro', id: f.id, titulo: f.titulo })}><Building2 size={14} /><span>{f.titulo}</span><small>Ficha</small></button>
      ))}
      {(tareasQ.data ?? []).map((x) => (
        <button key={x.id} type="button" onClick={() => alElegir({ tipo: 'tarea', id: x.id, titulo: x.titulo })}><CheckSquare size={14} /><span>{x.titulo}</span><small>Tarea</small></button>
      ))}
    </div>
  )
}
