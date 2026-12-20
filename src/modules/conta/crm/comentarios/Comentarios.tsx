// src/modules/conta/crm/comentarios/Comentarios.tsx
//
// CRM05 · Entrega 2 · El chat interno, una sola pieza para las tres cosas que lo tienen: una TAREA (su chat, como el de
// Bitrix), una CONVERSACIÓN de la bandeja (las notas internas, que el cliente nunca ve, como en Front) y una FICHA.
//   · Del más viejo al más nuevo, con la raya «Nuevos» donde lo dejé y las líneas de sistema («Ana cambió el estado a
//     En curso») en gris, entre los mensajes.
//   · @menciones: al escribir «@» salen las personas del despacho; la mencionada pasa a observar y recibe aviso.
//   · Responder a un mensaje (cita), reacciones (👍 ✅ 👀 ❤️ 🙏), editar y borrar lo mío, archivos adjuntos.
//   · Al abrirlo queda leído (las cifras de «sin leer» bajan). Ctrl+Intro envía.
// Cada envío o fallo se dice en pantalla (regla 8): el mensaje aparece en el chat o sale el error encima de la caja.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CornerUpLeft, Paperclip, Pencil, Send, SmilePlus, Trash2, X } from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import {
  candidatas, mencionEnCurso, mencionesVigentes, primeroSinLeer, trozosConMenciones, type Comentario, type Objeto,
} from '@/modules/conta/crm/tareas/modelo'
import { horaLarga, tamano } from '@/modules/conta/crm/bandejaModelo'
import './comentarios.css'

export interface PersonaChat { user_id: string; nombre: string; correo?: string | null }

const REACCIONES = ['👍', '✅', '👀', '❤️', '🙏']

export default function Comentarios(props: {
  cuenta: string; objeto: Objeto; id: string; personas: PersonaChat[]; yo: string | null
  /** «nota»: el color de las notas internas de la bandeja (amarillo, como Front); «chat»: el de una tarea. */
  variante?: 'chat' | 'nota'
  placeholder?: string
  /** Solo la caja de escribir: la bandeja pinta las notas dentro del hilo, entre los correos. */
  sinLista?: boolean
  /** TAR2 · «Comentar este paso»: el mensaje que se envíe queda atado a ese paso (datos.punto_id) y sale con su chip. */
  paso?: { id: string; numero: number } | null
  alQuitarPaso?: () => void
  /** TAR2 · número de cada paso por su id, para el chip «Paso N» de los mensajes atados a uno. */
  numerosDePaso?: Record<string, number>
  /** TAR2 · «conversacion»: mensajes y pasos hechos; «todo»: todas las líneas de sistema («Todo lo que pasó»). */
  ver?: 'conversacion' | 'todo'
}) {
  const { cuenta, objeto, id, personas, yo, variante = 'chat' } = props
  const qc = useQueryClient()
  const clave = ['crm', 'comentarios', objeto, id]
  const q = useQuery({ queryKey: clave, queryFn: () => api.leerComentarios(objeto, id), refetchInterval: 20_000 })
  const todos = useMemo(() => [...(q.data ?? [])].reverse(), [q.data])
  const comentarios = useMemo(() => (props.ver === 'todo' ? todos.filter((c) => c.tipo === 'sistema')
    : props.ver === 'conversacion' ? todos.filter((c) => c.tipo === 'mensaje' || c.datos?.accion === 'paso') : todos), [todos, props.ver])

  // La raya «Nuevos» se fija al abrir (si no, desaparecería al marcarlo leído).
  // Se calcula en el render la primera vez que llegan los datos de esta cosa (patrón de React para estado derivado).
  const cosa = `${objeto}:${id}`
  const [raya, setRaya] = useState<{ cosa: string; id: string | null } | null>(null)
  if (q.data && yo && raya?.cosa !== cosa) setRaya({ cosa, id: primeroSinLeer(q.data, yo) })
  const rayaId = raya?.cosa === cosa ? raya.id : null
  const leido = useRef<string | null>(null)
  useEffect(() => {
    if (!q.data || leido.current === cosa) return
    leido.current = cosa
    void api.marcarLeido(objeto, id)
      .then(() => Promise.all([qc.invalidateQueries({ queryKey: ['crm', 'sin-leer'] }), qc.invalidateQueries({ queryKey: ['crm', 'tareas'] })]))
      .catch(() => undefined)
  }, [q.data, cosa, objeto, id, qc])

  const fondo = useRef<HTMLDivElement>(null)
  const ultimo = comentarios[comentarios.length - 1]?.id
  useEffect(() => { fondo.current?.scrollTo({ top: fondo.current.scrollHeight }) }, [ultimo])

  const [texto, setTexto] = useState('')
  const [cursor, setCursor] = useState(0)
  const [elegidas, setElegidas] = useState<PersonaChat[]>([])
  const [respondiendo, setRespondiendo] = useState<Comentario | null>(null)
  const [editando, setEditando] = useState<Comentario | null>(null)
  const [archivos, setArchivos] = useState<File[]>([])
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const caja = useRef<HTMLTextAreaElement>(null)
  const elegirArchivo = useRef<HTMLInputElement>(null)

  const enCurso = mencionEnCurso(texto, cursor)
  const sugeridas = enCurso ? candidatas(personas.filter((p) => p.user_id !== yo), enCurso.busca) : []
  const nombres = useMemo(() => personas.map((p) => p.nombre), [personas])
  const nombreDe = (u: string | null) => personas.find((p) => p.user_id === u)?.nombre ?? null

  const mencionar = (p: PersonaChat) => {
    if (!enCurso) return
    const nuevo = `${texto.slice(0, enCurso.desde)}@${p.nombre} ${texto.slice(cursor)}`
    const pos = enCurso.desde + p.nombre.length + 2
    setTexto(nuevo)
    setElegidas((e) => [...e.filter((x) => x.user_id !== p.user_id), p])
    requestAnimationFrame(() => { caja.current?.focus(); caja.current?.setSelectionRange(pos, pos); setCursor(pos) })
  }

  const hacer = async (f: () => Promise<void>) => {
    setOcupado(true); setError(null)
    try {
      await f()
      await qc.invalidateQueries({ queryKey: clave })
      await qc.invalidateQueries({ queryKey: ['crm', 'tareas'] })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally { setOcupado(false) }
  }

  const enviar = () => {
    const t = texto.trim()
    if ((!t && !archivos.length) || ocupado) return
    void hacer(async () => {
      if (editando) {
        await api.editarComentario(editando.id, t)
        setEditando(null)
      } else {
        const cuerpo = t || `Adjunto: ${archivos.map((a) => a.name).join(', ')}`
        const nuevo = await api.comentar(cuenta, objeto, id, cuerpo, {
          menciones: mencionesVigentes(cuerpo, elegidas), respuestaA: respondiendo?.id,
          datos: props.paso ? { punto_id: props.paso.id } : undefined,
        })
        props.alQuitarPaso?.()
        for (const a of archivos) await api.subirArchivo(cuenta, objeto, id, a, nuevo)
        setArchivos([]); setRespondiendo(null); setElegidas([])
        await qc.invalidateQueries({ queryKey: ['crm', 'archivos', objeto, id] })
      }
      setTexto('')
      await api.marcarLeido(objeto, id).catch(() => undefined)
    })
  }

  const abrir = (ruta: string, nombre: string) => {
    void api.enlaceArchivo(ruta, nombre).then((u) => window.open(u, '_blank', 'noopener')).catch((e: Error) => setError(e.message))
  }

  return (
    <div className="cmt" data-variante={variante}>
      {!props.sinLista && <div className="cmt-lista" ref={fondo} aria-live="polite">
        {q.isPending && <div className="cmt-vacio">Cargando…</div>}
        {q.error && <div className="cmt-error" role="alert">{(q.error as Error).message}</div>}
        {!q.isPending && !q.error && !comentarios.length && (
          <div className="cmt-vacio">
            {variante === 'nota' ? 'Sin notas internas. Lo que escribas aquí lo ve el equipo, nunca el cliente.' : 'Aún no hay mensajes. Escribe @ para avisar a alguien.'}
          </div>
        )}
        {comentarios.map((c) => (
          <div key={c.id} style={{ display: 'contents' }}>
            {rayaId === c.id && <div className="cmt-raya"><span>Nuevos</span></div>}
            {c.tipo === 'sistema' ? (
              <div className="cmt-sistema">{c.texto} · {horaLarga(c.creado_at)}</div>
            ) : (
              <article className="cmt-msg" data-mio={c.autor_id === yo}>
                <header>
                  <strong>{c.autor}</strong>
                  <time dateTime={c.creado_at}>{horaLarga(c.creado_at)}</time>
                  {typeof c.datos?.punto_id === 'string' && props.numerosDePaso?.[c.datos.punto_id] && <span className="cmt-paso">Paso {props.numerosDePaso[c.datos.punto_id]}</span>}
                  {c.editado_at && !c.borrado_at && <span className="cmt-gris">(editado)</span>}
                  {!c.borrado_at && (
                    <span className="cmt-acciones">
                      <button type="button" title="Responder" aria-label="Responder" onClick={() => { setRespondiendo(c); setEditando(null); caja.current?.focus() }}><CornerUpLeft size={13} /></button>
                      <span className="cmt-emojis">
                        <button type="button" title="Reaccionar" aria-label="Reaccionar"><SmilePlus size={13} /></button>
                        <span className="cmt-emojis-menu">
                          {REACCIONES.map((e) => <button key={e} type="button" onClick={() => void hacer(async () => { await api.reaccionar(c.id, e) })}>{e}</button>)}
                        </span>
                      </span>
                      {c.autor_id === yo && <>
                        <button type="button" title="Editar" aria-label="Editar" onClick={() => { setEditando(c); setRespondiendo(null); setTexto(c.texto); caja.current?.focus() }}><Pencil size={13} /></button>
                        <button type="button" title="Borrar" aria-label="Borrar" onClick={() => { if (window.confirm('¿Borrar este mensaje?')) void hacer(async () => { await api.borrarComentario(c.id) }) }}><Trash2 size={13} /></button>
                      </>}
                    </span>
                  )}
                </header>
                {c.respuesta_a && (() => {
                  const r = comentarios.find((x) => x.id === c.respuesta_a)
                  return <blockquote className="cmt-cita">{r ? `${r.autor}: ${r.texto.slice(0, 140)}` : 'Un mensaje anterior'}</blockquote>
                })()}
                {c.borrado_at ? <p className="cmt-gris">Mensaje borrado.</p> : (
                  <p className="cmt-texto">
                    {trozosConMenciones(c.texto, nombres).map((t, i) => t.mencion ? <mark key={i}>{t.texto}</mark> : <span key={i}>{t.texto}</span>)}
                  </p>
                )}
                {!c.borrado_at && c.archivos?.length > 0 && (
                  <div className="cmt-archivos">
                    {c.archivos.map((a) => (
                      <button key={a.id} type="button" className="cmt-archivo" onClick={() => abrir(a.ruta, a.nombre)}>
                        <Paperclip size={12} />{a.nombre}{a.bytes ? <span className="cmt-gris"> · {tamano(a.bytes)}</span> : null}
                      </button>
                    ))}
                  </div>
                )}
                {Object.keys(c.reacciones ?? {}).length > 0 && (
                  <div className="cmt-reacciones">
                    {Object.entries(c.reacciones).filter(([, us]) => us.length).map(([e, us]) => (
                      <button key={e} type="button" data-mia={!!yo && us.includes(yo)} title={us.map((u) => nombreDe(u) ?? 'Alguien').join(', ')}
                        onClick={() => void hacer(async () => { await api.reaccionar(c.id, e) })}>{e} {us.length}</button>
                    ))}
                  </div>
                )}
              </article>
            )}
          </div>
        ))}
      </div>}

      <div className="cmt-escribir">
        {error && <div className="cmt-error" role="alert">{error}</div>}
        {props.paso && (
          <div className="cmt-contexto" data-prueba="comentar-paso">
            <span>Comentando el paso {props.paso.numero}</span>
            <button type="button" aria-label="Quitar el paso" onClick={() => props.alQuitarPaso?.()}><X size={13} /></button>
          </div>
        )}
        {(respondiendo || editando) && (
          <div className="cmt-contexto">
            <span>{editando ? 'Editando tu mensaje' : `Respondiendo a ${respondiendo!.autor}: «${respondiendo!.texto.slice(0, 80)}»`}</span>
            <button type="button" aria-label="Cancelar" onClick={() => { setRespondiendo(null); if (editando) { setEditando(null); setTexto('') } }}><X size={13} /></button>
          </div>
        )}
        {sugeridas.length > 0 && (
          <div className="cmt-sugeridas" role="listbox" aria-label="Mencionar a">
            {sugeridas.map((p) => (
              <button key={p.user_id} type="button" role="option" aria-selected="false" onMouseDown={(e) => { e.preventDefault(); mencionar(p) }}>
                <strong>{p.nombre}</strong>{p.correo ? <span className="cmt-gris"> {p.correo}</span> : null}
              </button>
            ))}
          </div>
        )}
        {archivos.length > 0 && (
          <div className="cmt-archivos">
            {archivos.map((a, i) => (
              <span key={i} className="cmt-archivo"><Paperclip size={12} />{a.name}
                <button type="button" aria-label={`Quitar ${a.name}`} onClick={() => setArchivos((x) => x.filter((_, j) => j !== i))}><X size={12} /></button>
              </span>
            ))}
          </div>
        )}
        <textarea ref={caja} value={texto} rows={2} aria-label={variante === 'nota' ? 'Nota interna' : 'Mensaje'}
          placeholder={props.placeholder ?? (variante === 'nota' ? 'Nota interna para el equipo (@ para avisar)…' : 'Escribe un mensaje (@ para avisar a alguien)…')}
          onChange={(e) => { setTexto(e.target.value); setCursor(e.target.selectionStart ?? e.target.value.length) }}
          onSelect={(e) => setCursor((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
          onKeyDown={(e) => {
            if (sugeridas.length && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); mencionar(sugeridas[0]); return }
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar() }
          }} />
        <div className="cmt-pie">
          <input ref={elegirArchivo} type="file" multiple hidden onChange={(e) => { setArchivos((x) => [...x, ...Array.from(e.target.files ?? [])]); e.target.value = '' }} />
          <button type="button" className="cmt-boton" disabled={!!editando} onClick={() => elegirArchivo.current?.click()}><Paperclip size={14} />Adjuntar</button>
          <span className="cmt-gris" style={{ marginLeft: 'auto' }}>Ctrl ↵</span>
          <button type="button" className="cmt-boton principal" disabled={ocupado || (!texto.trim() && !archivos.length)} onClick={enviar}>
            <Send size={14} />{editando ? 'Guardar' : variante === 'nota' ? 'Añadir nota' : 'Enviar'}
          </button>
        </div>
      </div>
    </div>
  )
}
