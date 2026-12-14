// src/modules/conta/crm/chat/Fase3.tsx
//
// CRM22 · Chat interno, fase 3 (herramientas de trabajo): las piezas que usan el hilo, el panel del hilo y la página.
//   · ResumenIA: el resumen con IA de un chat (lo reciente desde la raya «Nuevos», o la semana) o de un hilo. Sale el
//     resumen, lo decidido, lo pendiente (cada cosa, a tarea con un clic) y las preguntas sin contestar. Se guarda: al
//     volver se ve el último con su hora, y «Volver a resumir» lo rehace.
//   · PendienteVista: «Lo pendiente», el repaso con IA de todos mis chats de la última semana (lo que me piden, lo que
//     prometí, lo que me preguntaron sin respuesta), con «Abrir el chat» y «Crear tarea».
//   · AvisosMovil: encender, probar y apagar los avisos en este dispositivo (push web).
//   · GrabarNota: grabar una nota de voz con la transcripción del propio navegador mientras hablas; Escuchar: el
//     reproductor de una nota (o de cualquier audio adjunto).
// Todo lo que se hace se confirma o falla en pantalla (regla 8).
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Bell, BellOff, BellRing, CheckCircle2, ListPlus, ListTodo, Loader2, MessagesSquare, Mic, Pause, Play, RefreshCw, Send, Sparkles, Square, X } from 'lucide-react'
import * as tareas from '@/modules/conta/crm/tareas/api'
import { Vacio } from '@/modules/conta/crm/piel/Piel'
import { etiquetaCuando, horaDeLista } from '@/modules/conta/crm/chat/modelo'
import {
  apagarAvisos, duracion, encenderAvisos, estadoAvisos, formatoDeVoz, nombreDeNota, probarAvisos, resumenVacio, resumir, tareaDePendiente,
  ultimoResumen, type EstadoAvisos, type ModoResumen, type Pendiente, type Resumen,
} from '@/modules/conta/crm/chat/fase3'
import type { Decir } from '@/modules/conta/crm/chat/Hilo'

// ── El resumen (lo comparten el panel y «Lo pendiente») ──────────────────────────────────────────────────────────
function CuerpoResumen({ r, cuenta, yo, registroId, decir, abrirTarea, abrirChat, verChat }: {
  r: Resumen; cuenta: string; yo: string | null; registroId?: string | null; decir: Decir; abrirTarea: (id: string) => void
  abrirChat?: (id: string) => void; verChat?: boolean
}) {
  const [hechas, setHechas] = useState<Record<number, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<number | null>(null)
  const res = r.resultado
  const aTarea = async (p: Pendiente, i: number) => {
    setOcupado(i); setError(null)
    try {
      const { titulo, detalle } = tareaDePendiente(p)
      const id = await tareas.crearTarea(cuenta, { titulo, detalle, ...(yo ? { responsable_id: yo } : {}), ...(registroId ? { registro_id: registroId } : {}) })
      setHechas((h) => ({ ...h, [i]: id }))
      decir(`Tarea creada: «${titulo}». Está a tu nombre; ábrela para asignarla o ponerle fecha.`, undefined, { etiqueta: 'Abrir la tarea', ir: () => abrirTarea(id) })
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(null) }
  }
  return (
    <div className="cht-ia-cuerpo">
      <p className="cht-ia-res">{res.resumen}</p>
      {error && <p className="cht-error" role="alert">{error}</p>}
      {res.pendientes.length > 0 && <>
        <h4><ListTodo size={13} />Pendiente · {res.pendientes.length}</h4>
        <ul className="cht-ia-pend">
          {res.pendientes.map((p, i) => (
            <li key={i} data-mio={p.para_mi}>
              <div><b>{p.que}</b><small>{p.para_mi ? 'Para ti' : p.para}{p.cuando ? ` · ${p.cuando}` : ''}</small></div>
              <span className="cht-ia-acc">
                {verChat && p.chat_id && abrirChat && <button type="button" className="cht-h" onClick={() => abrirChat(p.chat_id!)}><MessagesSquare size={12} />Abrir el chat</button>}
                {hechas[i]
                  ? <button type="button" className="cht-h" onClick={() => abrirTarea(hechas[i])}><CheckCircle2 size={12} />Ver la tarea</button>
                  : <button type="button" className="cht-h" disabled={ocupado !== null} onClick={() => void aTarea(p, i)}>{ocupado === i ? <Loader2 size={12} className="cht-gira" /> : <ListPlus size={12} />}Crear tarea</button>}
              </span>
            </li>
          ))}
        </ul>
      </>}
      {res.decisiones.length > 0 && <><h4><CheckCircle2 size={13} />Decidido</h4><ul className="cht-ia-lista">{res.decisiones.map((d, i) => <li key={i}>{d}</li>)}</ul></>}
      {res.preguntas.length > 0 && <><h4>Preguntas sin contestar</h4><ul className="cht-ia-lista">{res.preguntas.map((d, i) => <li key={i}>{d}</li>)}</ul></>}
      {resumenVacio(res) && <p className="cht-gris">Nada decidido ni pendiente en estos mensajes.</p>}
      <p className="cht-gris cht-ia-pie">
        Hecho {etiquetaCuando(r.creado_at)} con {r.mensajes === 1 ? '1 mensaje' : `${r.mensajes} mensajes`}{r.recortados ? ` (sin los ${r.recortados} más antiguos)` : ''}.
        Lo escribe una IA a partir de los mensajes: compruébalo antes de actuar. Solo lo ves tú.
      </p>
    </div>
  )
}

/** El panel lateral del resumen de un chat o de un hilo. */
export function ResumenIA({ cuenta, yo, chatId, nombre, registroId, raiz, desde, decir, abrirTarea, alCerrar }: {
  cuenta: string; yo: string | null; chatId: string; nombre: string; registroId?: string | null; raiz?: string | null; desde?: string | null
  decir: Decir; abrirTarea: (id: string) => void; alCerrar: () => void
}) {
  const modos: { m: ModoResumen; et: string }[] = raiz ? [{ m: 'hilo', et: 'El hilo' }]
    : [{ m: 'reciente', et: desde ? 'Lo que no habías leído' : 'Lo último' }, { m: 'semana', et: 'La última semana' }]
  const [modo, setModo] = useState<ModoResumen>(modos[0].m)
  const qc = useQueryClient()
  const chatParam = raiz ? null : chatId
  const clave = ['crm', 'chat', 'resumen', cuenta, modo, chatParam, raiz ?? null]
  const ultimo = useQuery({ queryKey: clave, queryFn: () => ultimoResumen(cuenta, modo, raiz ? chatId : chatParam, raiz ?? null), retry: false })
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nuevo, setNuevo] = useState<Resumen | null>(null)
  const pedir = async () => {
    setTrabajando(true); setError(null); setNuevo(null)
    try {
      const r = await resumir(cuenta, modo, { chat: chatParam, raiz: raiz ?? null, desde: modo === 'reciente' ? desde ?? null : null })
      setNuevo(r)
      await qc.invalidateQueries({ queryKey: clave })
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setTrabajando(false) }
  }
  // «Lo que no habías leído» cambia cada vez: se pide solo al abrir. Lo demás se enseña el último y se rehace a mano.
  const pedido = useRef(false)
  useEffect(() => {
    // Lo no leído y el hilo se piden al abrir sin esperar al último guardado; la semana, solo si no hay ninguno.
    if (pedido.current) return
    const siempre = modo === 'reciente' || modo === 'hilo'
    if (!siempre && ultimo.isPending) return
    if (siempre || !ultimo.data) {
      pedido.current = true
      const t = window.setTimeout(() => void pedir(), 0)
      return () => window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ultimo.isPending, modo])
  const r = nuevo ?? (modo === 'semana' ? ultimo.data ?? null : null)
  return (
    <aside className="cht-esp cht-ia" aria-label="Resumen con IA">
      <div className="cht-esp-cab">
        <div><h3><Sparkles size={14} /> Resumen</h3><p>{raiz ? `Un hilo de «${nombre}»` : `«${nombre}»`}</p></div>
        <button type="button" className="cht-x" aria-label="Cerrar el resumen" onClick={alCerrar}><X size={15} /></button>
      </div>
      {modos.length > 1 && (
        <div className="cht-filtros cht-ia-modos" role="radiogroup" aria-label="Qué resumir">
          {modos.map((x) => <button key={x.m} type="button" role="radio" aria-checked={modo === x.m} disabled={trabajando}
            onClick={() => { setModo(x.m); setNuevo(null); pedido.current = false }}>{x.et}</button>)}
        </div>
      )}
      <div className="cht-ia-scroll">
        {trabajando && <p className="cht-ia-trab"><Loader2 size={14} className="cht-gira" />Leyendo los mensajes y resumiendo…</p>}
        {error && <p className="cht-error" role="alert">{error}</p>}
        {ultimo.error && <p className="cht-error" role="alert">{(ultimo.error as Error).message}</p>}
        {!trabajando && r && <CuerpoResumen r={r} cuenta={cuenta} yo={yo} registroId={registroId} decir={decir} abrirTarea={abrirTarea} />}
      </div>
      <div className="cht-ia-pie-acc">
        <button type="button" className="cht-btn" disabled={trabajando} onClick={() => void pedir()}><RefreshCw size={14} />{r ? 'Volver a resumir' : 'Resumir'}</button>
      </div>
    </aside>
  )
}

/** «Lo pendiente»: lo que tengo pendiente en todos mis chats, con IA. */
export function PendienteVista({ cuenta, yo, decir, abrirChat, abrirTarea, alVolver }: {
  cuenta: string; yo: string | null; decir: Decir; abrirChat: (id: string) => void; abrirTarea: (id: string) => void; alVolver: () => void
}) {
  const qc = useQueryClient()
  const clave = ['crm', 'chat', 'resumen', cuenta, 'pendiente', null, null]
  const ultimo = useQuery({ queryKey: clave, queryFn: () => ultimoResumen(cuenta, 'pendiente'), retry: false })
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pedir = async () => {
    setTrabajando(true); setError(null)
    try { const r = await resumir(cuenta, 'pendiente'); qc.setQueryData(clave, r) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setTrabajando(false) }
  }
  const [abiertaAt] = useState(() => Date.now())
  const r = ultimo.data ?? null
  const viejo = !!r && abiertaAt - new Date(r.creado_at).getTime() > 60 * 60_000
  return (
    <div className="cht-lis">
      <header className="cht-cab">
        <button type="button" className="cht-atras" aria-label="Volver a la lista" onClick={alVolver}><ArrowLeft size={16} /></button>
        <span className="cht-cuadro cht-cuadro-ico" aria-hidden><ListTodo size={16} /></span>
        <div className="cht-cab-n"><h2>Lo pendiente</h2><small>Lo que te piden, lo que prometiste y lo que te preguntaron, en tus chats de la última semana. Solo lo ves tú.</small></div>
        <button type="button" className="cht-btn pri" disabled={trabajando} onClick={() => void pedir()}>{trabajando ? <Loader2 size={14} className="cht-gira" /> : <Sparkles size={14} />}{r ? 'Repasar otra vez' : 'Repasar mis chats'}</button>
      </header>
      <div className="cht-lis-cuerpo">
        {ultimo.isPending && <p className="cht-gris cht-pad">Cargando…</p>}
        {ultimo.error && <p className="cht-error" role="alert">{(ultimo.error as Error).message}</p>}
        {error && <p className="cht-error" role="alert">{error}</p>}
        {trabajando && <p className="cht-ia-trab"><Loader2 size={14} className="cht-gira" />Repasando tus chats de la última semana…</p>}
        {!ultimo.isPending && !r && !trabajando && (
          <Vacio icono={ListTodo} titulo="Repasa tus chats con IA">
            Pulsa «Repasar mis chats»: lee tus directos, donde te mencionan y tus hilos de la última semana, y te dice qué tienes pendiente. Cada cosa la puedes pasar a tarea.
          </Vacio>
        )}
        {r && !trabajando && <>
          {viejo && <p className="cht-chip cht-ia-viejo">Este repaso es de {horaDeLista(r.creado_at)}. Pulsa «Repasar otra vez» para ponerlo al día.</p>}
          <CuerpoResumen r={r} cuenta={cuenta} yo={yo} decir={decir} abrirTarea={abrirTarea} abrirChat={abrirChat} verChat />
        </>}
      </div>
    </div>
  )
}

// ── Avisos en el móvil ───────────────────────────────────────────────────────────────────────────────────────────
const TEXTO_ESTADO: Record<EstadoAvisos, string> = {
  sin_soporte: 'Este navegador no admite avisos.',
  necesita_instalar: 'En iPhone y iPad, primero añade Sumied a la pantalla de inicio (Compartir › «Añadir a pantalla de inicio») y ábrelo desde allí.',
  bloqueados: 'Los avisos están bloqueados para este sitio. Permítelos en los ajustes del navegador y vuelve aquí.',
  apagados: 'Te avisa en este dispositivo de las menciones, los mensajes directos, las respuestas en tus hilos y los avisos de tareas, aunque Sumied esté cerrado.',
  encendidos: 'Encendidos en este dispositivo. Los chats que silencies no avisan, salvo si te mencionan.',
}

export function AvisosMovil({ cuenta, decir }: { cuenta: string; decir: Decir }) {
  const [abierto, setAbierto] = useState(false)
  const [estado, setEstado] = useState<EstadoAvisos | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mirar = () => estadoAvisos().catch((): EstadoAvisos => 'sin_soporte').then(setEstado)
  useEffect(() => {
    let vivo = true
    void estadoAvisos().catch((): EstadoAvisos => 'sin_soporte').then((e) => { if (vivo) setEstado(e) })
    return () => { vivo = false }
  }, [])
  const hacer = async (f: () => Promise<string>) => {
    setOcupado(true); setError(null)
    try { decir(await f()) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false); void mirar() }
  }
  const encendidos = estado === 'encendidos'
  return (
    <span className="cht-rel">
      <button type="button" className="cht-btn cht-avisos" data-activo={encendidos} aria-expanded={abierto} title="Avisos en el móvil" onClick={() => setAbierto((v) => !v)}>
        {encendidos ? <BellRing size={14} /> : <Bell size={14} />}<span className="cht-acc-et">Avisos</span>
      </button>
      {abierto && (
        <div className="cht-hora cht-avisos-menu" role="dialog" aria-label="Avisos en el móvil" onKeyDown={(e) => { if (e.key === 'Escape') setAbierto(false) }}>
          <div className="cht-hora-cab"><b>Avisos en este dispositivo</b><button type="button" className="cht-x" aria-label="Cerrar" onClick={() => setAbierto(false)}><X size={13} /></button></div>
          <p className="cht-gris">{estado ? TEXTO_ESTADO[estado] : 'Mirando…'}</p>
          {error && <p className="cht-error" role="alert">{error}</p>}
          {estado === 'apagados' && <button type="button" disabled={ocupado} onClick={() => void hacer(() => encenderAvisos(cuenta))}><Bell size={13} />Encender los avisos aquí</button>}
          {encendidos && <>
            <button type="button" disabled={ocupado} onClick={() => void hacer(() => probarAvisos(cuenta))}><Send size={13} />Mandarme una prueba</button>
            <button type="button" disabled={ocupado} onClick={() => void hacer(apagarAvisos)}><BellOff size={13} />Apagarlos en este dispositivo</button>
          </>}
        </div>
      )}
    </span>
  )
}

// ── Notas de voz ─────────────────────────────────────────────────────────────────────────────────────────────────
interface Reconocedor { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: (() => void) | null; onend: (() => void) | null }
const haySpeech = () => typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)
const reconocedor = (): Reconocedor | null => {
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor }
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition
  return C ? new C() : null
}
const MAX_SEGUNDOS = 300

/** Grabar una nota de voz. Al terminar entrega el archivo, la duración y lo transcrito (si el navegador sabe). */
export function GrabarNota({ alEnviar, alCancelar }: {
  alEnviar: (n: { archivo: File; segundos: number; transcrito: string }) => void; alCancelar: () => void
}) {
  const formato = typeof MediaRecorder !== 'undefined' ? formatoDeVoz((t) => MediaRecorder.isTypeSupported(t)) : null
  const sinGrabadora = !formato || !navigator.mediaDevices?.getUserMedia
  const [fase, setFase] = useState<'pidiendo' | 'grabando' | 'lista' | 'error'>(sinGrabadora ? 'error' : 'pidiendo')
  const [segundos, setSegundos] = useState(0)
  const [transcrito, setTranscrito] = useState('')
  const [provisional, setProvisional] = useState('')
  const [error, setError] = useState<string | null>(sinGrabadora ? 'Este navegador no puede grabar audio.' : null)
  const [url, setUrl] = useState<string | null>(null)
  const grab = useRef<MediaRecorder | null>(null)
  const trozos = useRef<Blob[]>([])
  const rec = useRef<Reconocedor | null>(null)
  const archivo = useRef<File | null>(null)
  const inicio = useRef(0)
  const [transcribe] = useState(haySpeech)

  useEffect(() => {
    let flujo: MediaStream | null = null
    let parado = false
    if (!formato || sinGrabadora) return
    navigator.mediaDevices.getUserMedia({ audio: true }).then((f) => {
      if (parado) { f.getTracks().forEach((t) => t.stop()); return }
      flujo = f
      const m = new MediaRecorder(f, { mimeType: formato.mime })
      grab.current = m
      m.ondataavailable = (e) => { if (e.data.size) trozos.current.push(e.data) }
      m.onstop = () => {
        f.getTracks().forEach((t) => t.stop())
        const tipo = formato.mime.split(';')[0]
        const b = new Blob(trozos.current, { type: tipo })
        archivo.current = new File([b], nombreDeNota(new Date(), formato.ext), { type: tipo })
        setUrl(URL.createObjectURL(b))
        setFase('lista')
      }
      m.start(1000)
      inicio.current = Date.now()
      setFase('grabando')
      const r = reconocedor()
      if (r) {
        r.lang = 'es-ES'; r.continuous = true; r.interimResults = true
        r.onresult = (e) => {
          let fin = ''; let prov = ''
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const x = e.results[i]
            if (x.isFinal) fin += x[0].transcript; else prov += x[0].transcript
          }
          if (fin) setTranscrito((t) => `${t} ${fin}`.trim())
          setProvisional(prov)
        }
        r.onerror = () => undefined
        try { r.start(); rec.current = r } catch { rec.current = null }
      }
    }).catch(() => { setFase('error'); setError('Sin permiso para el micrófono. Permítelo en el navegador para grabar notas de voz.') })
    return () => {
      parado = true
      rec.current?.abort()
      if (grab.current?.state === 'recording') grab.current.stop()
      flujo?.getTracks().forEach((t) => t.stop())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const parar = () => { rec.current?.stop(); setProvisional((p) => { if (p) setTranscrito((t) => `${t} ${p}`.trim()); return '' }); grab.current?.stop() }
  useEffect(() => {
    if (fase !== 'grabando') return
    const t = window.setInterval(() => {
      const s = (Date.now() - inicio.current) / 1000
      setSegundos(s)
      if (s >= MAX_SEGUNDOS) parar()
    }, 250)
    return () => window.clearInterval(t)
  }, [fase])

  return (
    <div className="cht-voz" role="group" aria-label="Nota de voz">
      {fase === 'error' && <p className="cht-error" role="alert">{error}</p>}
      {fase === 'pidiendo' && <p className="cht-gris"><Loader2 size={13} className="cht-gira" /> Pidiendo el micrófono…</p>}
      {fase === 'grabando' && (
        <div className="cht-voz-fila">
          <span className="cht-voz-punto" aria-hidden /><b>Grabando · {duracion(segundos)}</b>
          <span className="cht-gris">(máximo {duracion(MAX_SEGUNDOS)})</span>
          <button type="button" className="cht-btn pri" onClick={parar}><Square size={13} />Parar</button>
        </div>
      )}
      {fase === 'lista' && url && (
        <div className="cht-voz-fila">
          <audio src={url} controls preload="metadata" />
          <b>{duracion(segundos)}</b>
          <button type="button" className="cht-btn pri" onClick={() => archivo.current && alEnviar({ archivo: archivo.current, segundos, transcrito })}><Send size={13} />Enviar la nota</button>
        </div>
      )}
      {(fase === 'grabando' || fase === 'lista') && (
        <p className="cht-voz-txt">{transcrito || provisional ? <>{transcrito} <i className="cht-gris">{provisional}</i></>
          : <span className="cht-gris">{transcribe ? 'Lo que digas saldrá escrito aquí, si tu navegador sabe transcribir (Chrome, Edge y Safari).' : 'Sin transcripción: saldrá como nota de voz.'}</span>}</p>
      )}
      <button type="button" className="cht-x cht-voz-x" aria-label="Descartar la nota" onClick={alCancelar}><X size={14} /></button>
    </div>
  )
}

/** El reproductor de una nota de voz (o de un audio adjunto): pide el enlace al pulsar. */
export function Escuchar({ ruta, nombre, segundos, alError }: { ruta: string; nombre: string; segundos?: number | null; alError: (t: string) => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)
  const [sonando, setSonando] = useState(false)
  const abrir = async () => {
    if (url) { if (audio.current?.paused) void audio.current.play(); else audio.current?.pause(); return }
    setCargando(true)
    try { setUrl(await tareas.enlaceArchivo(ruta)) } catch (e) { alError(e instanceof Error ? e.message : String(e)) } finally { setCargando(false) }
  }
  return (
    <span className="cht-escuchar">
      <button type="button" className="cht-escuchar-btn" aria-label={sonando ? `Pausar ${nombre}` : `Escuchar ${nombre}`} onClick={() => void abrir()}>
        {cargando ? <Loader2 size={15} className="cht-gira" /> : sonando ? <Pause size={15} /> : <Play size={15} />}
      </button>
      {url ? <audio ref={audio} src={url} autoPlay controls preload="auto" onPlay={() => setSonando(true)} onPause={() => setSonando(false)} onEnded={() => setSonando(false)} />
        : <span className="cht-escuchar-et"><Mic size={12} />Nota de voz{segundos ? ` · ${duracion(segundos)}` : ''}</span>}
    </span>
  )
}
