// src/modules/conta/crm/chat/ChatPage.tsx
//
// CRM20 · El chat interno del equipo, en /conta/crm/chat (módulo 2 del mapa del CRM, PR 6). Diseño aprobado por Julio
// el 14/12 («Slack/Teams + CRM», crm_maquetas/modulo2/chat_propuesta.png):
//   · A la izquierda, la lista por secciones (Fijados, Departamentos, Grupos, Directos y, a la vista, Archivados), con
//     lo no leído en negrita y su cifra, el globo de @ si te mencionan y el punto de quién está o está fuera (de
//     Horarios). Buscar personas, grupos y mensajes; filtros «Sin leer» y «Menciones».
//   · En el centro, el hilo (Hilo.tsx). A la derecha, el espacio (Espacio.tsx): personas, tareas y archivos.
//   · «+ Nuevo»: un mensaje directo (elige a alguien) o un grupo (nombre, gente y, si quieres, la ficha de la que va).
//   · El chat de cada departamento nace solo (conta_crm_chat_preparar, al abrir).
// ?chat=<id> abre uno (lo usan los avisos); ?con=<usuario> abre el directo con esa persona (desde Equipo).
// CRM21 (fase 2): arriba de la lista, «Guardados» y «Programados» (?vista=guardados|programados); a la derecha, en
// lugar del espacio, el hilo de respuestas que se abra (HiloLateral.tsx).
// CRM22 (fase 3): «Resumir» (resumen con IA del chat o del hilo, a la derecha), «Lo pendiente» (?vista=pendiente: lo
// que tengo pendiente en todos mis chats, con IA) y «Avisos» (encender los avisos en el móvil).
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, AtSign, Bell, BellOff, Bookmark, Building2, CheckSquare, Clock, ListTodo, MessagesSquare, Sparkles, PanelRight, Pin, PinOff, Plus, Search, Undo2, Users, X } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { leerHorarios } from '@/modules/conta/crm/equipo/api'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { buscarFichas } from '@/modules/conta/crm/buscar/api'
import { MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import { abrirDirecto, buscarEnChats, crearGrupo, leerChats, leerGuardados, leerProgramados, prepararChats, preferencia } from '@/modules/conta/crm/chat/api'
import { cifras, cifrasFase2, horaDeLista, seccionar, vistaPrevia, type ChatFila, type FiltroChat } from '@/modules/conta/crm/chat/modelo'
import HiloLateral from '@/modules/conta/crm/chat/HiloLateral'
import { GuardadosVista, ProgramadosVista } from '@/modules/conta/crm/chat/Listas'
import Hilo, { type Decir } from '@/modules/conta/crm/chat/Hilo'
import Espacio from '@/modules/conta/crm/chat/Espacio'
import { AvisosMovil, PendienteVista, ResumenIA } from '@/modules/conta/crm/chat/Fase3'
import './chat.css'

const PanelFicha = lazy(() => import('@/modules/conta/crm/buscar/PanelFicha'))

interface Aviso { texto: string; deshacer?: () => Promise<void>; abrir?: { etiqueta: string; ir: () => void } }

export default function ChatPage() {
  const { accountId: cuenta, userId: yo } = useCuentaConta()
  const qc = useQueryClient()
  const navegar = useNavigate()
  const eq = useEquipo(cuenta)
  const nombreDe = (u: string) => eq.equipo.find((p) => p.user_id === u)?.nombre ?? null
  const preparado = useQuery({ queryKey: ['crm', 'chats', 'preparar', cuenta], enabled: !!cuenta, staleTime: 10 * 60_000, queryFn: () => prepararChats(cuenta!) })
  const q = useQuery({ queryKey: ['crm', 'chats', cuenta], enabled: !!cuenta && (preparado.isSuccess || preparado.isError), refetchInterval: 15_000, queryFn: () => leerChats(cuenta!) })
  const horariosQ = useQuery({ queryKey: ['crm', cuenta, 'horarios'], enabled: !!cuenta, staleTime: 60_000, refetchInterval: 5 * 60_000, queryFn: () => leerHorarios(cuenta!) })
  const fuera = (u: string) => horariosQ.data?.fuera.find((f) => f.user_id === u) ?? null
  const chats = useMemo(() => q.data ?? [], [q.data])

  const [sel, setSelEstado] = useState<string | null>(() => new URLSearchParams(window.location.search).get('chat'))
  const [vista, setVistaEstado] = useState<null | 'guardados' | 'programados' | 'pendiente'>(() => {
    const v = new URLSearchParams(window.location.search).get('vista')
    return v === 'guardados' || v === 'programados' || v === 'pendiente' ? v : null
  })
  const [hiloRaiz, setHiloRaiz] = useState<string | null>(null)
  const [resumen, setResumen] = useState<null | { raiz: string | null }>(null)
  const [rayaDesde, setRayaDesde] = useState<string | null>(null)
  const ponerUrl = (id: string | null, v: string | null) => {
    const u = new URL(window.location.href)
    if (id) u.searchParams.set('chat', id); else u.searchParams.delete('chat')
    if (v) u.searchParams.set('vista', v); else u.searchParams.delete('vista')
    u.searchParams.delete('con')
    window.history.replaceState(window.history.state, '', u)
  }
  const setSel = (id: string | null) => { setSelEstado(id); setVistaEstado(null); setHiloRaiz(null); setResumen(null); setRayaDesde(null); ponerUrl(id, null) }
  const setVista = (v: null | 'guardados' | 'programados' | 'pendiente') => { setVistaEstado(v); setSelEstado(null); setHiloRaiz(null); setResumen(null); ponerUrl(null, v) }
  const guardadosQ = useQuery({ queryKey: ['crm', 'chat', 'guardados', cuenta], enabled: !!cuenta, refetchInterval: 60_000, queryFn: () => leerGuardados(cuenta!) })
  const programadosQ = useQuery({ queryKey: ['crm', 'chat', 'programados', cuenta, 'todos'], enabled: !!cuenta, refetchInterval: 60_000, queryFn: () => leerProgramados(cuenta!) })
  const fase2 = cifrasFase2(guardadosQ.data ?? [], programadosQ.data ?? [])
  const chat = chats.find((c) => c.id === sel) ?? null
  const [texto, setTexto] = useState('')
  const [filtro, setFiltro] = useState<FiltroChat>('todos')
  const [nuevo, setNuevo] = useState<null | 'directo' | 'grupo'>(null)
  const [verEspacio, setVerEspacio] = useState(true)
  const [ficha, setFicha] = useState<string | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const decir: Decir = (t, deshacer, abrir) => setAviso({ texto: t, deshacer, abrir })
  useEffect(() => { if (!aviso) return; const t = window.setTimeout(() => setAviso(null), 10_000); return () => window.clearTimeout(t) }, [aviso])

  // ?con=<usuario>: abre (o crea) el directo con esa persona.
  const conHecho = useRef(false)
  useEffect(() => {
    const con = new URLSearchParams(window.location.search).get('con')
    if (!cuenta || !con || conHecho.current) return
    conHecho.current = true
    void abrirDirecto(cuenta, con).then(async (id) => { await qc.invalidateQueries({ queryKey: ['crm', 'chats'] }); setSel(id) })
      .catch((e: Error) => decir(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cuenta])

  const secciones = useMemo(() => seccionar(chats, filtro, texto, nombreDe),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chats, filtro, texto, eq.equipo])
  const cuantas = cifras(chats)
  const buscarMensajes = texto.trim().length >= 2
  const encontrados = useQuery({ queryKey: ['crm', 'chats', 'buscar', cuenta, texto.trim()], enabled: !!cuenta && buscarMensajes, staleTime: 15_000, queryFn: () => buscarEnChats(cuenta!, texto) })

  const nombreChat = (c: ChatFila) => c.nombre ?? (c.otro_id ? nombreDe(c.otro_id) : null) ?? 'Chat'
  const abrirTarea = (id: string) => navegar(`/conta/crm/tareas?tarea=${id}`)
  const pref = async (c: ChatFila, p: { fijado?: boolean; silenciado?: boolean }) => {
    try {
      await preferencia(c.id, p)
      await qc.invalidateQueries({ queryKey: ['crm', 'chats'] })
      const t = p.fijado !== undefined ? (p.fijado ? `«${nombreChat(c)}» fijado arriba.` : `«${nombreChat(c)}» ya no está fijado.`)
        : (p.silenciado ? `«${nombreChat(c)}» silenciado: sin avisos, salvo si te mencionan.` : `«${nombreChat(c)}» vuelve a avisarte.`)
      const atras = p.fijado !== undefined ? { fijado: !p.fijado } : { silenciado: !p.silenciado }
      decir(t, async () => { await preferencia(c.id, atras); await qc.invalidateQueries({ queryKey: ['crm', 'chats'] }) })
    } catch (e) { decir(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <MarcoCrm actual="chat" cifras={{ chat: cuantas.mensajes }}>
      <div className="cht" data-abierto={!!chat || !!vista} data-espacio={!!chat && (verEspacio || !!hiloRaiz || !!resumen)}>
        <section className="cht-lista" aria-label="Chats">
          <div className="cht-lista-cab">
            <h1>Chat del equipo</h1>
            <div className="cht-nuevo">
              {cuenta && <AvisosMovil cuenta={cuenta} decir={decir} />}
              <button type="button" className="cht-btn pri" onClick={() => setNuevo(nuevo ? null : 'directo')} aria-expanded={!!nuevo}><Plus size={14} />Nuevo</button>
            </div>
          </div>
          <label className="cht-buscar"><Search size={14} aria-hidden />
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar personas, grupos o mensajes…" aria-label="Buscar en el chat" />
            {texto && <button type="button" aria-label="Borrar la búsqueda" onClick={() => setTexto('')}><X size={13} /></button>}
          </label>
          <div className="cht-filtros" role="radiogroup" aria-label="Qué chats ver">
            {([['todos', 'Todos'], ['sin_leer', `Sin leer · ${cuantas.sinLeer}`], ['menciones', `Menciones · ${cuantas.menciones}`]] as [FiltroChat, string][]).map(([v, et]) => (
              <button key={v} type="button" role="radio" aria-checked={filtro === v} onClick={() => setFiltro(v)}>{et}</button>
            ))}
          </div>
          <div className="cht-lista-cuerpo">
            <div className="cht-atajos">
              <button type="button" className="cht-item cht-atajo" aria-current={vista === 'guardados' ? 'true' : undefined} onClick={() => setVista('guardados')}>
                <Bookmark size={15} /><span className="cht-item-txt"><b>Guardados</b></span>
                {fase2.vencidos > 0 ? <span className="cht-globo at" aria-label={`${fase2.vencidos} recordatorios que ya han llegado`}>{fase2.vencidos}</span>
                  : fase2.guardados > 0 ? <span className="cht-globo" data-silenciado="true">{fase2.guardados}</span> : null}
              </button>
              <button type="button" className="cht-item cht-atajo" aria-current={vista === 'programados' ? 'true' : undefined} onClick={() => setVista('programados')}>
                <Clock size={15} /><span className="cht-item-txt"><b>Programados</b></span>
                {fase2.fallos > 0 ? <span className="cht-globo at" aria-label={`${fase2.fallos} sin salir`}>{fase2.fallos}</span>
                  : fase2.programados > 0 ? <span className="cht-globo" data-silenciado="true">{fase2.programados}</span> : null}
              </button>
              <button type="button" className="cht-item cht-atajo" aria-current={vista === 'pendiente' ? 'true' : undefined} onClick={() => setVista('pendiente')}>
                <ListTodo size={15} /><span className="cht-item-txt"><b>Lo pendiente</b></span><Sparkles size={12} className="cht-gris" aria-label="Con IA" />
              </button>
            </div>
            {(q.isPending || preparado.isPending) && <p className="cht-gris cht-pad">Cargando los chats…</p>}
            {q.error && <p className="cht-error cht-pad" role="alert">{(q.error as Error).message}</p>}
            {preparado.error && <p className="cht-error cht-pad" role="alert">No se pudieron preparar los chats de los departamentos: {(preparado.error as Error).message}</p>}
            {q.data && !secciones.length && (
              <p className="cht-gris cht-pad">{texto ? `Ningún chat con «${texto.trim()}».` : filtro === 'todos' ? 'Aún no tienes chats. Pulsa «Nuevo» para escribir a alguien.' : filtro === 'sin_leer' ? 'Lo tienes todo leído.' : 'Nadie te ha mencionado.'}</p>
            )}
            {secciones.map((s) => (
              <div key={s.clave} className="cht-sec">
                <div className="cht-sec-tit"><span>{s.titulo}</span>
                  {(s.clave === 'grupo' || s.clave === 'directo') && <button type="button" aria-label={s.clave === 'grupo' ? 'Nuevo grupo' : 'Nuevo mensaje directo'} title={s.clave === 'grupo' ? 'Nuevo grupo' : 'Nuevo mensaje directo'} onClick={() => setNuevo(s.clave as 'grupo' | 'directo')}><Plus size={13} /></button>}
                </div>
                {s.chats.map((c) => {
                  const n = nombreChat(c); const otro = c.otro_id ? eq.equipo.find((p) => p.user_id === c.otro_id) ?? null : null
                  const f = c.otro_id ? fuera(c.otro_id) : null
                  return (
                    <button key={c.id} type="button" className="cht-item" aria-current={c.id === sel ? 'true' : undefined} data-sin-leer={c.sin_leer > 0 && !c.silenciado} onClick={() => setSel(c.id)}>
                      <span className="cht-item-cara">
                        {c.tipo === 'directo' ? <Cara persona={otro} nombre={n} tam={34} /> : <span className={`cht-cuadro eq-cara-${colorDe(c.id)}`} aria-hidden>{iniciales(n)}</span>}
                        {c.tipo === 'directo' && <span className="cht-punto" data-fuera={!!f} title={f ? f.texto : 'Disponible'} />}
                      </span>
                      <span className="cht-item-txt">
                        <span className="cht-item-n"><b>{n}</b><time>{horaDeLista(c.ultimo_at)}</time></span>
                        <span className="cht-item-p">
                          {c.tipo === 'directo' && f && f.motivo !== 'horario' ? f.texto : <>{c.registro_titulo && <Building2 size={11} aria-label="Con ficha" />}{c.tarea_titulo && <CheckSquare size={11} aria-label="Con tarea" />}{vistaPrevia(c, yo ?? null, nombreDe)}</>}
                        </span>
                      </span>
                      {c.silenciado && <BellOff size={12} className="cht-gris" aria-label="Silenciado" />}
                      {c.menciones > 0 ? <span className="cht-globo at" aria-label={`${c.menciones} menciones sin leer`}><AtSign size={11} /></span>
                        : c.sin_leer > 0 ? <span className="cht-globo" data-silenciado={c.silenciado} aria-label={`${c.sin_leer} sin leer`}>{c.sin_leer}</span> : null}
                    </button>
                  )
                })}
              </div>
            ))}
            {buscarMensajes && (
              <div className="cht-sec">
                <div className="cht-sec-tit"><span>Mensajes con «{texto.trim()}»</span></div>
                {encontrados.isFetching && <p className="cht-gris cht-pad">Buscando…</p>}
                {encontrados.error && <p className="cht-error cht-pad">{(encontrados.error as Error).message}</p>}
                {encontrados.data && !encontrados.data.length && <p className="cht-gris cht-pad">Ningún mensaje.</p>}
                {encontrados.data?.map((m) => (
                  <button key={m.comentario_id} type="button" className="cht-item cht-encontrado" onClick={() => { setSel(m.chat_id); setTexto('') }}>
                    <span className="cht-item-txt">
                      <span className="cht-item-n"><b>{m.chat}</b><time>{horaDeLista(m.creado_at)}</time></span>
                      <span className="cht-item-p">{(m.autor_id === yo ? 'Tú' : nombreDe(m.autor_id ?? '')?.split(' ')[0] ?? 'Alguien')}: {m.texto}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <main className="cht-centro">
          {vista === 'guardados' && cuenta ? <GuardadosVista cuenta={cuenta} decir={decir} abrirChat={setSel} alVolver={() => setVista(null)} />
          : vista === 'programados' && cuenta ? <ProgramadosVista cuenta={cuenta} decir={decir} abrirChat={setSel} alVolver={() => setVista(null)} />
          : vista === 'pendiente' && cuenta ? <PendienteVista cuenta={cuenta} yo={yo ?? null} decir={decir} abrirChat={setSel} abrirTarea={abrirTarea} alVolver={() => setVista(null)} />
          : !chat ? (
            <Vacio icono={MessagesSquare} titulo="Elige un chat o empieza uno nuevo">
              Los de tu departamento ya están en la lista. Para escribir a alguien, pulsa «Nuevo».
            </Vacio>
          ) : <>
            <header className="cht-cab">
              <button type="button" className="cht-atras" aria-label="Volver a la lista" onClick={() => setSel(null)}><ArrowLeft size={16} /></button>
              {chat.tipo === 'directo'
                ? <Cara persona={eq.equipo.find((p) => p.user_id === chat.otro_id) ?? null} nombre={nombreChat(chat)} tam={36} />
                : <span className={`cht-cuadro eq-cara-${colorDe(chat.id)}`} aria-hidden>{iniciales(nombreChat(chat))}</span>}
              <div className="cht-cab-n">
                <h2>{nombreChat(chat)}</h2>
                <small>
                  {chat.tipo === 'departamento' ? `Departamento · ${chat.gente.length} personas`
                    : chat.tipo === 'grupo' ? `Grupo · ${chat.gente.length} personas${chat.archivado_at ? ' · archivado' : ''}`
                    : (chat.otro_id && fuera(chat.otro_id)?.texto) || (eq.equipo.find((p) => p.user_id === chat.otro_id)?.cargo ?? 'Mensaje directo · solo vosotros dos')}
                  {chat.registro_id && <> · <button type="button" className="cht-enlace" onClick={() => setFicha(chat.registro_id)}><Building2 size={12} />{chat.registro_titulo ?? 'Ficha'}</button></>}
                  {chat.tarea_id && <> · <button type="button" className="cht-enlace" onClick={() => abrirTarea(chat.tarea_id!)}><CheckSquare size={12} />{chat.tarea_titulo ?? 'Tarea'}</button></>}
                </small>
              </div>
              <button type="button" className="cht-btn" aria-pressed={!!resumen && !resumen.raiz} title="Resumen con IA: lo que no habías leído o la última semana" onClick={() => setResumen(resumen && !resumen.raiz ? null : { raiz: null })}><Sparkles size={14} />Resumir</button>
              <button type="button" className="cht-btn" onClick={() => void pref(chat, { fijado: !chat.fijado })}>{chat.fijado ? <PinOff size={14} /> : <Pin size={14} />}{chat.fijado ? 'Quitar de fijados' : 'Fijar'}</button>
              <button type="button" className="cht-btn" data-activo={chat.silenciado} onClick={() => void pref(chat, { silenciado: !chat.silenciado })}>{chat.silenciado ? <Bell size={14} /> : <BellOff size={14} />}{chat.silenciado ? 'Volver a avisarme' : 'Silenciar'}</button>
              <button type="button" className="cht-btn" aria-pressed={verEspacio} onClick={() => setVerEspacio((v) => !v)}><PanelRight size={14} />Espacio</button>
            </header>
            <Hilo key={chat.id} cuenta={cuenta!} chat={chat} yo={yo ?? null} equipo={eq.equipo} nombre={nombreChat(chat)} decir={decir}
              abrirFicha={setFicha} abrirTarea={abrirTarea} abrirHilo={(r) => { setHiloRaiz(r); setResumen(null) }} alRaya={setRayaDesde} />
          </>}
        </main>

        {chat && resumen && cuenta && (
          <ResumenIA key={`${chat.id}-${resumen.raiz ?? 'chat'}`} cuenta={cuenta} yo={yo ?? null} chatId={chat.id} nombre={nombreChat(chat)} registroId={chat.registro_id}
            raiz={resumen.raiz} desde={rayaDesde} decir={decir} abrirTarea={abrirTarea}
            alCerrar={() => setResumen(null)} />
        )}
        {chat && !resumen && hiloRaiz && cuenta && (
          <HiloLateral key={hiloRaiz} cuenta={cuenta} chat={chat} raiz={hiloRaiz} yo={yo ?? null} equipo={eq.equipo} nombre={nombreChat(chat)} decir={decir}
            alCerrar={() => setHiloRaiz(null)} alResumir={() => setResumen({ raiz: hiloRaiz })} />
        )}
        {chat && !resumen && !hiloRaiz && verEspacio && (
          <Espacio key={chat.id} chat={chat} nombre={nombreChat(chat)} yo={yo ?? null} equipo={eq.equipo} fuera={fuera} decir={decir}
            alCerrar={() => setVerEspacio(false)} abrirTarea={abrirTarea} alSalir={() => setSel(null)} />
        )}
      </div>

      {nuevo && cuenta && (
        <Nuevo cuenta={cuenta} yo={yo ?? null} modo={nuevo} cambiarModo={setNuevo} equipo={eq.equipo} chats={chats}
          alCerrar={() => setNuevo(null)}
          alHecho={async (id, t) => { setNuevo(null); await qc.invalidateQueries({ queryKey: ['crm', 'chats'] }); setSel(id); if (t) decir(t) }} />
      )}
      {aviso && (
        <div className="cht-aviso" role="status">
          <span>{aviso.texto}</span>
          {aviso.abrir && <button type="button" onClick={() => { aviso.abrir!.ir(); setAviso(null) }}>{aviso.abrir.etiqueta}</button>}
          {aviso.deshacer && <button type="button" onClick={() => { const d = aviso.deshacer!; setAviso(null); void d().then(() => decir('Deshecho.')).catch((e: Error) => decir(e.message)) }}><Undo2 size={13} />Deshacer</button>}
          <button type="button" aria-label="Cerrar el aviso" onClick={() => setAviso(null)}><X size={13} /></button>
        </div>
      )}
      {ficha && cuenta && (
        <Suspense fallback={null}><PanelFicha cuenta={cuenta} id={ficha} base="/conta" equipo={eq.equipo} alCerrar={() => setFicha(null)} /></Suspense>
      )}
    </MarcoCrm>
  )
}

/** «Nuevo»: un mensaje directo o un grupo. */
function Nuevo({ cuenta, yo, modo, cambiarModo, equipo, chats, alCerrar, alHecho }: {
  cuenta: string; yo: string | null; modo: 'directo' | 'grupo'; cambiarModo: (m: 'directo' | 'grupo') => void
  equipo: ReturnType<typeof useEquipo>['equipo']; chats: ChatFila[]; alCerrar: () => void; alHecho: (id: string, texto?: string) => Promise<void>
}) {
  const [t, setT] = useState('')
  const [nombre, setNombre] = useState('')
  const [gente, setGente] = useState<string[]>([])
  const [ficha, setFicha] = useState<{ id: string; titulo: string } | null>(null)
  const [buscaFicha, setBuscaFicha] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const q = t.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-ES').trim()
  const personas = equipo.filter((p) => p.user_id && p.user_id !== yo && p.con_acceso && p.grupo === 'equipo')
    .filter((p) => !q || [p.nombre, p.cargo, p.departamento, p.correo].some((x) => !!x && x.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-ES').includes(q)))
  const fichas = useQuery({ queryKey: ['crm', 'chat', 'nuevo', 'fichas', cuenta, buscaFicha], enabled: buscaFicha.trim().length >= 2, queryFn: () => buscarFichas(cuenta, buscaFicha) })
  const hacer = async (f: () => Promise<void>) => {
    setOcupado(true); setError(null)
    try { await f() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  return (
    <div className="cht-capa" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <div className="cht-dialogo" role="dialog" aria-modal="true" aria-label={modo === 'directo' ? 'Nuevo mensaje directo' : 'Nuevo grupo'}>
        <header>
          <div className="cht-pestanas" role="tablist">
            <button type="button" role="tab" aria-selected={modo === 'directo'} onClick={() => cambiarModo('directo')}><MessagesSquare size={14} />Mensaje directo</button>
            <button type="button" role="tab" aria-selected={modo === 'grupo'} onClick={() => cambiarModo('grupo')}><Users size={14} />Grupo</button>
          </div>
          <button type="button" className="cht-x" aria-label="Cerrar" onClick={alCerrar}><X size={15} /></button>
        </header>
        {error && <div className="cht-error" role="alert">{error}</div>}
        {modo === 'grupo' && (
          <div className="cht-campos">
            <label>Nombre del grupo<input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} placeholder="Por ejemplo: Campaña de renta 2026" /></label>
            <label>Va de una ficha (si quieres)
              {ficha ? <span className="cht-adj"><Building2 size={12} />{ficha.titulo}<button type="button" aria-label="Quitar la ficha" onClick={() => setFicha(null)}><X size={12} /></button></span>
                : <input value={buscaFicha} onChange={(e) => setBuscaFicha(e.target.value)} placeholder="Busca la ficha por nombre, teléfono o NIF" />}
            </label>
            {!ficha && (fichas.data ?? []).slice(0, 5).map((f) => (
              <button key={f.id} type="button" className="cht-fila cht-fila-boton" onClick={() => { setFicha({ id: f.id, titulo: f.titulo }); setBuscaFicha(''); if (!nombre.trim()) setNombre(f.titulo.slice(0, 80)) }}>
                <Building2 size={14} /><span>{f.titulo}</span>
              </button>
            ))}
          </div>
        )}
        <label className="cht-buscar"><Search size={14} aria-hidden /><input autoFocus={modo === 'directo'} value={t} onChange={(e) => setT(e.target.value)} placeholder="Busca a alguien del equipo" aria-label="Buscar persona" /></label>
        {modo === 'grupo' && gente.length > 0 && (
          <div className="cht-adjuntos">
            {gente.map((u) => { const p = equipo.find((x) => x.user_id === u); return <span key={u} className="cht-adj"><Cara persona={p} tam={16} />{p?.nombre ?? 'Alguien'}<button type="button" aria-label={`Quitar a ${p?.nombre ?? 'alguien'}`} onClick={() => setGente((g) => g.filter((x) => x !== u))}><X size={12} /></button></span> })}
          </div>
        )}
        <div className="cht-dialogo-lista">
          {!personas.length && <p className="cht-gris cht-pad">{q ? `Nadie con «${t.trim()}».` : 'No hay nadie más con entrada en Sumied.'}</p>}
          {personas.map((p) => {
            const ya = modo === 'directo' && chats.some((c) => c.tipo === 'directo' && c.otro_id === p.user_id)
            const dentro = gente.includes(p.user_id!)
            return (
              <button key={p.clave} type="button" className="cht-fila cht-fila-boton" aria-pressed={modo === 'grupo' ? dentro : undefined} disabled={ocupado}
                onClick={() => modo === 'grupo' ? setGente((g) => (dentro ? g.filter((x) => x !== p.user_id) : [...g, p.user_id!]))
                  : void hacer(async () => { const id = await abrirDirecto(cuenta, p.user_id!); await alHecho(id) })}>
                <Cara persona={p} tam={28} />
                <span className="cht-fila-n"><b>{p.nombre}</b><small>{[p.cargo, p.departamento].filter(Boolean).join(' · ') || 'En el equipo'}</small></span>
                {modo === 'directo' ? <small className="cht-gris">{ya ? 'Abrir el chat' : 'Escribir'}</small> : <input type="checkbox" readOnly checked={dentro} tabIndex={-1} aria-hidden />}
              </button>
            )
          })}
        </div>
        {modo === 'grupo' && (
          <footer>
            <span className="cht-gris">{gente.length ? `${gente.length + 1} personas contigo` : 'Elige al menos a una persona'}</span>
            <button type="button" className="cht-btn pri" disabled={ocupado || !nombre.trim() || !gente.length}
              onClick={() => void hacer(async () => {
                const id = await crearGrupo(cuenta, { nombre: nombre.trim(), gente, registro_id: ficha?.id ?? null })
                await alHecho(id, `Grupo «${nombre.trim()}» creado con ${gente.length + 1} personas.`)
              })}><Plus size={14} />Crear el grupo</button>
          </footer>
        )}
      </div>
    </div>
  )
}
