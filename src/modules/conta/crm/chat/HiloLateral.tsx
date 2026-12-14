// src/modules/conta/crm/chat/HiloLateral.tsx
//
// CRM21 · Un hilo de respuestas, abierto al lado del chat (donde va el espacio), como en Slack y Teams: el mensaje de
// arriba y sus respuestas, y una caja para responder con @ para avisar y «Enviar también al chat». Responder en el
// hilo avisa a quien escribió el mensaje y a quien ya respondió (la base, 1606). Se lee cada 5 s mientras está abierto.
// Todo lo que se hace se confirma o falla en pantalla (regla 8).
// CRM22 (fase 3): «Resumir el hilo» (abre el resumen con IA en su lugar) y las notas de voz se escuchan aquí también.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageSquare, Send, SmilePlus, Sparkles, Trash2, X } from 'lucide-react'
import * as tareas from '@/modules/conta/crm/tareas/api'
import { candidatas, mencionEnCurso, mencionesVigentes, trozosConMenciones, type Comentario } from '@/modules/conta/crm/tareas/modelo'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { escribir, leerHilo } from '@/modules/conta/crm/chat/api'
import { etiquetaDia, hora, type ChatFila } from '@/modules/conta/crm/chat/modelo'
import type { Decir } from '@/modules/conta/crm/chat/Hilo'
import { Escuchar } from '@/modules/conta/crm/chat/Fase3'
import { esAudio, vozDe } from '@/modules/conta/crm/chat/fase3'

export default function HiloLateral({ cuenta, chat, raiz, yo, equipo, nombre, decir, alCerrar, alResumir }: {
  cuenta: string; chat: ChatFila; raiz: string; yo: string | null; equipo: readonly PersonaEquipo[]; nombre: string
  decir: Decir; alCerrar: () => void; alResumir?: () => void
}) {
  const qc = useQueryClient()
  const clave = ['crm', 'chat', 'hilo', raiz]
  const q = useQuery({ queryKey: clave, queryFn: () => leerHilo(raiz), refetchInterval: 5_000 })
  const todos = q.data ?? []
  const primero = todos.find((c) => c.id === raiz) ?? null
  const respuestas = todos.filter((c) => c.id !== raiz)
  const persona = (u: string | null) => equipo.find((p) => p.user_id === u) ?? null
  const gente = useMemo(() => chat.gente.map((u) => ({ user_id: u, nombre: persona(u)?.nombre ?? 'Alguien', correo: persona(u)?.correo ?? null })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chat.gente, equipo])
  const nombres = useMemo(() => gente.map((p) => p.nombre), [gente])
  const fondo = useRef<HTMLDivElement>(null)
  const ultimo = respuestas[respuestas.length - 1]?.id
  useEffect(() => { fondo.current?.scrollTo({ top: fondo.current.scrollHeight }) }, [ultimo])
  useEffect(() => {
    if (!ultimo) return
    void tareas.marcarLeido('chat', chat.id).then(() => qc.invalidateQueries({ queryKey: ['crm', 'chats'] })).catch(() => undefined)
  }, [ultimo, chat.id, qc])

  const [texto, setTexto] = useState('')
  const [cursor, setCursor] = useState(0)
  const [elegidas, setElegidas] = useState<{ user_id: string; nombre: string }[]>([])
  const [tambien, setTambien] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const caja = useRef<HTMLTextAreaElement>(null)
  const enCurso = mencionEnCurso(texto, cursor)
  const sugeridas = enCurso ? candidatas(gente.filter((p) => p.user_id !== yo), enCurso.busca) : []
  const mencionar = (p: { user_id: string; nombre: string }) => {
    if (!enCurso) return
    const nuevo = `${texto.slice(0, enCurso.desde)}@${p.nombre} ${texto.slice(cursor)}`
    const pos = enCurso.desde + p.nombre.length + 2
    setTexto(nuevo); setElegidas((e) => [...e.filter((x) => x.user_id !== p.user_id), p])
    requestAnimationFrame(() => { caja.current?.focus(); caja.current?.setSelectionRange(pos, pos); setCursor(pos) })
  }
  const refrescar = () => Promise.all([qc.invalidateQueries({ queryKey: clave }), qc.invalidateQueries({ queryKey: ['crm', 'chat', 'hilos', chat.id] }),
    qc.invalidateQueries({ queryKey: ['crm', 'comentarios', 'chat', chat.id] }), qc.invalidateQueries({ queryKey: ['crm', 'chats'] })])
  const hacer = async (f: () => Promise<void>) => {
    setOcupado(true); setError(null)
    try { await f(); await refrescar() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  const enviar = () => {
    const t = texto.trim()
    if (!t || ocupado) return
    void hacer(async () => {
      await escribir(cuenta, chat.id, t, { menciones: mencionesVigentes(t, elegidas), respuestaA: raiz, datos: { en_hilo: true, ...(tambien ? { tambien_en_chat: true } : {}) } })
      setTexto(''); setElegidas([])
      if (tambien) decir('Respondido en el hilo y también en el chat.')
    })
  }

  const mensaje = (c: Comentario, grande = false) => (
    <article key={c.id} className="cht-m" data-grande={grande}>
      <div className="cht-m-cara"><Cara persona={persona(c.autor_id)} nombre={c.autor} tam={grande ? 34 : 28} /></div>
      <div className="cht-m-cuerpo">
        <header><strong>{persona(c.autor_id)?.nombre ?? c.autor}</strong><time dateTime={c.creado_at}>{etiquetaDia(c.creado_at) === 'Hoy' ? hora(c.creado_at) : `${etiquetaDia(c.creado_at)}, ${hora(c.creado_at)}`}</time></header>
        {c.borrado_at ? <p className="cht-gris">Mensaje borrado.</p>
          : vozDe(c.datos) && !vozDe(c.datos)!.transcrita ? null
          : <p className="cht-texto">{trozosConMenciones(c.texto, nombres).map((t, i) => t.mencion ? <mark key={i}>{t.texto}</mark> : <span key={i}>{t.texto}</span>)}</p>}
        {!c.borrado_at && c.archivos?.filter((a) => esAudio(a.tipo_mime, a.nombre)).map((a) => (
          <Escuchar key={a.id} ruta={a.ruta} nombre={a.nombre} segundos={vozDe(c.datos)?.segundos} alError={(t) => decir(t)} />
        ))}
        {c.datos?.tambien_en_chat === true && <small className="cht-gris">También enviado al chat</small>}
        {Object.entries(c.reacciones ?? {}).some(([, us]) => us.length) && (
          <div className="cht-reac">
            {Object.entries(c.reacciones).filter(([, us]) => us.length).map(([e, us]) => (
              <button key={e} type="button" data-mia={!!yo && us.includes(yo)} title={us.map((u) => persona(u)?.nombre ?? 'Alguien').join(', ')}
                onClick={() => void hacer(async () => { await tareas.reaccionar(c.id, e) })}>{e} {us.length}</button>
            ))}
          </div>
        )}
      </div>
      {!c.borrado_at && !grande && (
        <div className="cht-acc" role="toolbar" aria-label="Acciones de la respuesta">
          <span className="cht-emojis">
            <button type="button" title="Reaccionar"><SmilePlus size={14} /></button>
            <span className="cht-emojis-menu">{['👍', '✅', '👀', '🙏'].map((e) => <button key={e} type="button" aria-label={`Reaccionar ${e}`} onClick={() => void hacer(async () => { await tareas.reaccionar(c.id, e) })}>{e}</button>)}</span>
          </span>
          {c.autor_id === yo && <button type="button" onClick={() => { if (window.confirm('¿Borrar esta respuesta? La verán como «Mensaje borrado».')) void hacer(async () => { await tareas.borrarComentario(c.id) }) }}><Trash2 size={14} /><span className="cht-acc-et">Borrar</span></button>}
        </div>
      )}
    </article>
  )

  return (
    <aside className="cht-esp cht-hl" aria-label="Hilo de respuestas">
      <div className="cht-esp-cab">
        <div><h3><MessageSquare size={14} /> Hilo</h3><p>En «{nombre}»</p></div>
        {alResumir && respuestas.length > 0 && <button type="button" className="cht-btn" title="Resumen con IA del hilo" onClick={alResumir}><Sparkles size={14} />Resumir</button>}
        <button type="button" className="cht-x" aria-label="Cerrar el hilo" onClick={alCerrar}><X size={15} /></button>
      </div>
      <div className="cht-hl-msgs" ref={fondo}>
        {q.isPending && <p className="cht-gris cht-pad">Cargando el hilo…</p>}
        {q.error && <p className="cht-error" role="alert">{(q.error as Error).message}</p>}
        {q.data && !primero && <p className="cht-gris cht-pad">Este mensaje ya no está, o no estás en su chat.</p>}
        {primero && mensaje(primero, true)}
        {primero && <div className="cht-dia"><span>{respuestas.length === 0 ? 'Aún sin respuestas' : respuestas.length === 1 ? '1 respuesta' : `${respuestas.length} respuestas`}</span></div>}
        {respuestas.map((c) => mensaje(c))}
      </div>
      {primero && (
        <div className="cht-comp cht-hl-comp">
          {error && <div className="cht-error" role="alert">{error}</div>}
          {sugeridas.length > 0 && (
            <div className="cht-sugeridas" role="listbox" aria-label="Mencionar a">
              {sugeridas.map((p) => (
                <button key={p.user_id} type="button" role="option" aria-selected="false" onMouseDown={(e) => { e.preventDefault(); mencionar(p) }}>
                  <Cara persona={persona(p.user_id)} nombre={p.nombre} tam={20} /><strong>{p.nombre}</strong>
                </button>
              ))}
            </div>
          )}
          <textarea ref={caja} autoFocus value={texto} rows={2} aria-label="Responder en el hilo" placeholder="Responder en el hilo… (@ para avisar)" disabled={!!chat.archivado_at}
            onChange={(e) => { setTexto(e.target.value); setCursor(e.target.selectionStart ?? e.target.value.length) }}
            onSelect={(e) => setCursor((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
            onKeyDown={(e) => {
              if (sugeridas.length && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); mencionar(sugeridas[0]); return }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviar() }
              if (e.key === 'Escape') alCerrar()
            }} />
          <div className="cht-comp-pie">
            <label className="cht-check"><input type="checkbox" checked={tambien} onChange={(e) => setTambien(e.target.checked)} />Enviar también al chat</label>
            <button type="button" className="cht-btn pri" disabled={ocupado || !texto.trim() || !!chat.archivado_at} onClick={enviar}><Send size={14} />Responder</button>
          </div>
        </div>
      )}
    </aside>
  )
}
