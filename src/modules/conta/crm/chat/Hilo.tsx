// src/modules/conta/crm/chat/Hilo.tsx
//
// CRM20 · El hilo de un chat (diseño aprobado por Julio el 14/12, «Slack/Teams + CRM»): mensajes con cara, juntos los
// seguidos de la misma persona, raya de cada día y la raya «Nuevos» donde lo dejé; al pasar por encima, reaccionar,
// responder, **crear tarea** con el mensaje, editar y borrar lo mío. Archivos y fichas o tareas enlazadas salen como
// tarjetas que se abren. Abajo, la caja: Intro envía (Mayús+Intro, línea nueva), @ para avisar, adjuntar y enlazar.
// Los mensajes son los comunes del CRM (conta_crm_comentario, objeto 'chat'); se leen cada 5 s mientras está abierto.
// Todo lo que se hace se confirma o falla en pantalla (regla 8).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AtSign, Building2, CheckSquare, CornerUpLeft, FileText, Link2, ListPlus, Paperclip, Pencil, Search, Send, SmilePlus, Trash2, X } from 'lucide-react'
import * as tareas from '@/modules/conta/crm/tareas/api'
import { candidatas, mencionEnCurso, mencionesVigentes, primeroSinLeer, trozosConMenciones, type Comentario } from '@/modules/conta/crm/tareas/modelo'
import { tamano } from '@/modules/conta/crm/bandejaModelo'
import { buscarFichas } from '@/modules/conta/crm/buscar/api'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { escribir } from '@/modules/conta/crm/chat/api'
import { enPiezas, enlacesDe, hora, tituloDeTarea, type ChatFila, type Enlace } from '@/modules/conta/crm/chat/modelo'

const REACCIONES = ['👍', '✅', '👀', '❤️', '🙏', '😂']

export interface Decir { (texto: string, deshacer?: () => Promise<void>, abrir?: { etiqueta: string; ir: () => void }): void }

export default function Hilo({ cuenta, chat, yo, equipo, nombre, decir, abrirFicha, abrirTarea }: {
  cuenta: string; chat: ChatFila; yo: string | null; equipo: readonly PersonaEquipo[]; nombre: string
  decir: Decir; abrirFicha: (id: string) => void; abrirTarea: (id: string) => void
}) {
  const qc = useQueryClient()
  const clave = ['crm', 'comentarios', 'chat', chat.id]
  const q = useQuery({ queryKey: clave, queryFn: () => tareas.leerComentarios('chat', chat.id, undefined), refetchInterval: 5_000 })
  const comentarios = useMemo(() => [...(q.data ?? [])].reverse(), [q.data])
  const piezas = useMemo(() => enPiezas(comentarios), [comentarios])
  const persona = (u: string | null) => equipo.find((p) => p.user_id === u) ?? null
  const gente = useMemo(() => chat.gente.map((u) => ({ user_id: u, nombre: persona(u)?.nombre ?? 'Alguien', correo: persona(u)?.correo ?? null })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chat.gente, equipo])
  const nombres = useMemo(() => gente.map((p) => p.nombre), [gente])

  // La raya «Nuevos», fija desde que se abre (si no, se iría al marcarlo leído).
  const [raya, setRaya] = useState<{ chat: string; id: string | null } | null>(null)
  if (q.data && yo && raya?.chat !== chat.id) setRaya({ chat: chat.id, id: primeroSinLeer(q.data, yo) })
  const rayaId = raya?.chat === chat.id ? raya.id : null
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
          const cita = c.respuesta_a ? comentarios.find((x) => x.id === c.respuesta_a) : null
          return (
            <div key={c.id} style={{ display: 'contents' }}>
              {dia && <div className="cht-dia"><span>{dia}</span></div>}
              {rayaId === c.id && <div className="cht-nuevos" role="separator">Nuevos</div>}
              {c.tipo === 'sistema' ? <div className="cht-sis">{c.texto} · {hora(c.creado_at)}</div> : (
                <article className="cht-m" data-seguido={seguido} data-mio={c.autor_id === yo}>
                  <div className="cht-m-cara">{!seguido ? <Cara persona={autor} nombre={c.autor} tam={34} /> : <time className="cht-m-hora-lado">{hora(c.creado_at)}</time>}</div>
                  <div className="cht-m-cuerpo">
                    {!seguido && <header><strong>{autor?.nombre ?? c.autor}</strong><time dateTime={c.creado_at}>{hora(c.creado_at)}</time>{c.editado_at && !c.borrado_at && <span className="cht-gris">(editado)</span>}</header>}
                    {cita && <blockquote className="cht-cita">{cita.autor}: {cita.texto.slice(0, 140)}</blockquote>}
                    {c.respuesta_a && !cita && <blockquote className="cht-cita">Un mensaje anterior</blockquote>}
                    {c.borrado_at ? <p className="cht-gris">Mensaje borrado.</p> : (
                      <p className="cht-texto">{trozosConMenciones(c.texto, nombres).map((t, i) => t.mencion ? <mark key={i}>{t.texto}</mark> : <span key={i}>{t.texto}</span>)}</p>
                    )}
                    {!c.borrado_at && c.archivos?.map((a) => (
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
                  </div>
                  {!c.borrado_at && (
                    <div className="cht-acc" role="toolbar" aria-label="Acciones del mensaje">
                      <span className="cht-emojis">
                        <button type="button" title="Reaccionar"><SmilePlus size={14} /><span className="cht-acc-et">Reaccionar</span></button>
                        <span className="cht-emojis-menu">{REACCIONES.map((e) => <button key={e} type="button" aria-label={`Reaccionar ${e}`} onClick={() => void hacer(async () => { await tareas.reaccionar(c.id, e) })}>{e}</button>)}</span>
                      </span>
                      <button type="button" onClick={() => { setRespondiendo(c); setEditando(null); caja.current?.focus() }}><CornerUpLeft size={14} /><span className="cht-acc-et">Responder</span></button>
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

      <div className="cht-comp">
        {error && <div className="cht-error" role="alert">{error}</div>}
        {(respondiendo || editando) && (
          <div className="cht-contexto">
            <span>{editando ? 'Editando tu mensaje' : `Respondiendo a ${respondiendo!.autor}: «${respondiendo!.texto.slice(0, 80)}»`}</span>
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
          <span className="cht-gris cht-teclas">Intro envía</span>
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
