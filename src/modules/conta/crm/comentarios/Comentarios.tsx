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
// TAUTO · Una tarea que nace de un mensaje del cliente (Julio, 19/12): `inicio` es ese mensaje, la primera burbuja;
// `intercalados`, lo que se habló después con el cliente, en su sitio por la hora; y `cliente`, el segundo modo de la
// caja, «Responder al cliente», que confirma con el destinatario a la vista antes de enviar y dice después a quién ha
// salido o por qué no. De entrada, siempre «Nota interna»: nadie escribe al cliente sin querer.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, CornerUpLeft, Mail, Paperclip, Pencil, Send, SmilePlus, StickyNote, Trash2, X } from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import {
  candidatas, mencionEnCurso, mencionesVigentes, primeroSinLeer, trozosConMenciones, type Comentario, type Objeto,
} from '@/modules/conta/crm/tareas/modelo'
import { horaLarga, tamano } from '@/modules/conta/crm/bandejaModelo'
import './comentarios.css'

export interface PersonaChat { user_id: string; nombre: string; correo?: string | null }
export interface ResponderCliente {
  /** A quién y con qué asunto: lo que devuelve la base (conta_crm_respuesta_destino), la misma vara que el envío. */
  destino: string; asunto: string
  /** Si irá en el hilo del último correo (solo entonces se dice «en el mismo hilo»). */
  enHilo: boolean
  /** Si sale a otra conversación de la ficha que la del mensaje de origen, la frase que lo dice. */
  otra: string | null
  /** Si no se puede enviar (la conversación la lleva otra persona), el motivo: el botón de enviar no se ofrece. */
  bloqueo: string | null
  /** Envía y contesta con la frase de lo que ha pasado («Enviado a …»); si falla, lanza el motivo. */
  enviar: (texto: string) => Promise<string>
}
type Fila = { tipo: 'comentario'; c: Comentario; at: number } | { tipo: 'otro'; id: string; at: number; nodo: ReactNode }

const REACCIONES = ['👍', '✅', '👀', '❤️', '🙏']

export default function Comentarios(props: {
  cuenta: string; objeto: Objeto; id: string; personas: PersonaChat[]; yo: string | null
  /** «nota»: el color de las notas internas de la bandeja (amarillo, como Front); «chat»: el de una tarea. */
  variante?: 'chat' | 'nota'
  placeholder?: string
  /** Solo la caja de escribir: la bandeja pinta las notas dentro del hilo, entre los correos. */
  sinLista?: boolean
  /** Lo primero del chat, antes de cualquier mensaje (el mensaje del cliente del que nace una tarea). */
  inicio?: ReactNode
  /** Otras burbujas, cada una en su sitio por la hora (lo que se habló después con el cliente). */
  intercalados?: { id: string; at: string; nodo: ReactNode }[]
  /** El modo «Responder al cliente»: a quién sale, con qué asunto y cómo (la función de envío de la Bandeja). */
  cliente?: ResponderCliente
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
  const { intercalados } = props
  const filas = useMemo<Fila[]>(() => [
    ...comentarios.map((c): Fila => ({ tipo: 'comentario', c, at: Date.parse(c.creado_at) })),
    ...(intercalados ?? []).map((x): Fila => ({ tipo: 'otro', id: x.id, at: Date.parse(x.at), nodo: x.nodo })),
  ].sort((a, b) => a.at - b.at), [comentarios, intercalados])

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
  // Con `inicio` (el mensaje del cliente de una tarea), el chat abre ARRIBA, con su cabecera a la vista, salvo que haya
  // algo sin leer; después, cada mensaje nuevo lleva al final, como siempre.
  const abierto = useRef(false)
  const hayInicio = !!props.inicio
  useEffect(() => {
    if (!q.data) return
    if (!abierto.current) {
      abierto.current = true
      if (hayInicio && !rayaId) { fondo.current?.scrollTo({ top: 0 }); return }
    }
    fondo.current?.scrollTo({ top: fondo.current.scrollHeight })
  }, [ultimo, q.data, hayInicio, rayaId])

  // Dos borradores: lo que se escribe al equipo y lo que se escribe al cliente no se mezclan al cambiar de modo.
  const [textoNota, setTextoNota] = useState('')
  const [textoCliente, setTextoCliente] = useState('')
  const [cursor, setCursor] = useState(0)
  const [elegidas, setElegidas] = useState<PersonaChat[]>([])
  const [respondiendo, setRespondiendo] = useState<Comentario | null>(null)
  const [editando, setEditando] = useState<Comentario | null>(null)
  const [archivos, setArchivos] = useState<File[]>([])
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [modo, setModo] = useState<'nota' | 'cliente'>('nota')
  const [confirmando, setConfirmando] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const cliente = props.cliente
  const alCliente = !!cliente && modo === 'cliente'
  const texto = alCliente ? textoCliente : textoNota
  const setTexto = alCliente ? setTextoCliente : setTextoNota
  // Cerrojo del envío al cliente: dos clics (o dos teclas) antes de que React pinte «Enviando…» no mandan dos correos.
  const enviandoAlCliente = useRef(false)
  const caja = useRef<HTMLTextAreaElement>(null)
  const elegirArchivo = useRef<HTMLInputElement>(null)

  const enCurso = mencionEnCurso(texto, cursor)
  const sugeridas = enCurso && !alCliente ? candidatas(personas.filter((p) => p.user_id !== yo), enCurso.busca) : []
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
    setOcupado(true); setError(null); setHecho(null)
    try {
      await f()
      await qc.invalidateQueries({ queryKey: clave })
      await qc.invalidateQueries({ queryKey: ['crm', 'tareas'] })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally { setOcupado(false) }
  }

  // Al cliente: primero la confirmación con el destinatario a la vista; solo el clic en ella envía.
  const enviarAlCliente = async () => {
    const t = textoCliente.trim()
    if (!cliente || !t || ocupado || cliente.bloqueo || enviandoAlCliente.current) return
    enviandoAlCliente.current = true
    setOcupado(true); setError(null); setHecho(null)
    try {
      const frase = await cliente.enviar(t)
      setTextoCliente(''); setConfirmando(false); setModo('nota'); setHecho(frase)
    } catch (e) {
      setConfirmando(false)
      setError(e instanceof Error ? e.message : String(e))
    } finally { setOcupado(false); enviandoAlCliente.current = false }
  }
  const cambiarModo = (m: 'nota' | 'cliente') => {
    setModo(m); setConfirmando(false); setError(null); setHecho(null)
    if (m === 'cliente') { setRespondiendo(null); setEditando(null); setElegidas([]) }
    requestAnimationFrame(() => caja.current?.focus())
  }
  // Responder o editar una nota es del equipo: si la caja estaba en «Responder al cliente», vuelve antes a «Nota interna».
  const aNota = () => { if (modo !== 'nota') cambiarModo('nota') }

  const enviar = () => {
    const t = texto.trim()
    if (alCliente) { if (t && !ocupado) setConfirmando(true); return }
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
      setTextoNota('')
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
        {props.inicio}
        {!q.isPending && !q.error && !comentarios.length && !props.inicio && (
          <div className="cmt-vacio">
            {variante === 'nota' ? 'Sin notas internas. Lo que escribas aquí lo ve el equipo, nunca el cliente.' : 'Aún no hay mensajes. Escribe @ para avisar a alguien.'}
          </div>
        )}
        {filas.map((f) => f.tipo === 'otro' ? <div key={`x-${f.id}`} style={{ display: 'contents' }}>{f.nodo}</div> : ((c) => (
          <div key={c.id} style={{ display: 'contents' }}>
            {rayaId === c.id && <div className="cmt-raya"><span>Nuevos</span></div>}
            {c.tipo === 'sistema' ? (
              <div className="cmt-sistema">{c.texto} · {horaLarga(c.creado_at)}</div>
            ) : (
              <article className="cmt-msg" data-mio={c.autor_id === yo}>
                {c.autor_id && <span className="cmt-cara"><CaraDeUsuario userId={c.autor_id} nombre={c.autor} tam={30} /></span>}
                <header>
                  <strong>{c.autor}</strong>
                  <time dateTime={c.creado_at}>{horaLarga(c.creado_at)}</time>
                  {typeof c.datos?.punto_id === 'string' && props.numerosDePaso?.[c.datos.punto_id] && <span className="cmt-paso">Paso {props.numerosDePaso[c.datos.punto_id]}</span>}
                  {!!c.datos?.resultado && <span className="cmt-paso">Resultado</span>}
                  {!!c.datos?.bitrix_id && <span className="cmt-gris">traído de Bitrix24</span>}
                  {c.editado_at && !c.borrado_at && <span className="cmt-gris">(editado)</span>}
                  {!c.borrado_at && (
                    <span className="cmt-acciones">
                      <button type="button" title="Responder" aria-label="Responder" onClick={() => { aNota(); setRespondiendo(c); setEditando(null); caja.current?.focus() }}><CornerUpLeft size={13} /></button>
                      <span className="cmt-emojis">
                        <button type="button" title="Reaccionar" aria-label="Reaccionar"><SmilePlus size={13} /></button>
                        <span className="cmt-emojis-menu">
                          {REACCIONES.map((e) => <button key={e} type="button" onClick={() => void hacer(async () => { await api.reaccionar(c.id, e) })}>{e}</button>)}
                        </span>
                      </span>
                      {c.autor_id === yo && <>
                        <button type="button" title="Editar" aria-label="Editar" onClick={() => { aNota(); setEditando(c); setRespondiendo(null); setTextoNota(c.texto); caja.current?.focus() }}><Pencil size={13} /></button>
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
        ))(f.c))}
      </div>}

      <div className="cmt-escribir" data-modo={alCliente ? 'cliente' : 'nota'}>
        {cliente && (
          <div className="cmt-modos" role="tablist" aria-label="Qué escribes">
            <button type="button" role="tab" aria-selected={!alCliente} onClick={() => cambiarModo('nota')}>
              <StickyNote size={13} aria-hidden />Nota interna
            </button>
            {/* Si no se puede escribir al cliente (la conversación la lleva otra persona), se dice ANTES de escribir. */}
            <button type="button" role="tab" aria-selected={alCliente} disabled={!!cliente.bloqueo} title={cliente.bloqueo ?? undefined}
              onClick={() => cambiarModo('cliente')}>
              <Mail size={13} aria-hidden />Responder al cliente
            </button>
            <span className="cmt-modos-ayuda">{cliente.bloqueo ?? (alCliente ? `Lo lee ${cliente.destino}` : 'Solo el equipo · @ para avisar')}</span>
          </div>
        )}
        {hecho && <div className="cmt-hecho" role="status"><CheckCircle2 size={14} aria-hidden />{hecho}</div>}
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
            <button type="button" aria-label="Cancelar" onClick={() => { setRespondiendo(null); if (editando) { setEditando(null); setTextoNota('') } }}><X size={13} /></button>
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
        {!alCliente && archivos.length > 0 && (
          <div className="cmt-archivos">
            {archivos.map((a, i) => (
              <span key={i} className="cmt-archivo"><Paperclip size={12} />{a.name}
                <button type="button" aria-label={`Quitar ${a.name}`} onClick={() => setArchivos((x) => x.filter((_, j) => j !== i))}><X size={12} /></button>
              </span>
            ))}
          </div>
        )}
        <textarea ref={caja} value={texto} rows={alCliente ? 4 : 2} readOnly={confirmando}
          aria-label={alCliente ? 'Respuesta al cliente' : cliente ? 'Nota interna' : variante === 'nota' ? 'Nota interna' : 'Mensaje'}
          placeholder={alCliente ? `Escribe a ${cliente!.destino}. Lo leerá el cliente…`
            : props.placeholder ?? (variante === 'nota' || cliente ? 'Nota interna para el equipo (@ para avisar)…' : 'Escribe un mensaje (@ para avisar a alguien)…')}
          onChange={(e) => { setTexto(e.target.value); setCursor(e.target.selectionStart ?? e.target.value.length); if (hecho) setHecho(null) }}
          onSelect={(e) => setCursor((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
          onKeyDown={(e) => {
            // Una tecla mantenida (Ctrl+Intro que se repite) no vale: ni abre la confirmación ni la pasa.
            if (e.repeat) return
            if (sugeridas.length && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); mencionar(sugeridas[0]); return }
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar() }
          }} />
        {alCliente && confirmando ? (
          <div className="cmt-confirmar" role="alertdialog" aria-label="Confirmar el envío al cliente"
            onKeyDownCapture={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.preventDefault() }}>
            <p><Mail size={14} aria-hidden /><span>Se enviará a <strong>{cliente!.destino}</strong> {cliente!.enHilo ? 'en respuesta a' : 'como correo nuevo, con el asunto'} «{cliente!.asunto}».</span></p>
            {cliente!.otra && <p className="cmt-confirmar-aviso" role="note">{cliente!.otra}</p>}
            {cliente!.bloqueo && <p className="cmt-confirmar-aviso" role="note">{cliente!.bloqueo}</p>}
            <div className="cmt-pie">
              {/* El foco va a «Seguir escribiendo»: un Ctrl+Intro de más no envía. Enviar solo con el clic. */}
              <button type="button" className="cmt-boton" disabled={ocupado} autoFocus onClick={() => { setConfirmando(false); caja.current?.focus() }}>Seguir escribiendo</button>
              {!cliente!.bloqueo && (
                <button type="button" className="cmt-boton principal" disabled={ocupado} onClick={() => void enviarAlCliente()}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}>
                  <Send size={14} />{ocupado ? 'Enviando…' : `Enviar a ${cliente!.destino}`}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="cmt-pie">
            <input ref={elegirArchivo} type="file" multiple hidden onChange={(e) => { setArchivos((x) => [...x, ...Array.from(e.target.files ?? [])]); e.target.value = '' }} />
            {!alCliente && <button type="button" className="cmt-boton" disabled={!!editando} onClick={() => elegirArchivo.current?.click()}><Paperclip size={14} />Adjuntar</button>}
            {alCliente && <span className="cmt-gris">{cliente!.enHilo ? 'Sale por correo, en el mismo hilo' : 'Sale por correo, como correo nuevo'}, con la firma del despacho si la hay.</span>}
            <span className="cmt-gris" style={{ marginLeft: 'auto' }}>Ctrl ↵</span>
            <button type="button" className="cmt-boton principal" disabled={ocupado || (!texto.trim() && (alCliente || !archivos.length))} onClick={enviar}>
              <Send size={14} />{alCliente ? 'Revisar y enviar' : editando ? 'Guardar' : variante === 'nota' || cliente ? 'Añadir nota' : 'Enviar'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
