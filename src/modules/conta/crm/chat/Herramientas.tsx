// src/modules/conta/crm/chat/Herramientas.tsx
//
// CRM21 · Las herramientas de trabajo del chat (fase 2), en piezas que usan el hilo, el panel del hilo y las listas:
//   · ElegirHora: las horas rápidas (en 1 hora, esta tarde, mañana a las 9, el lunes a las 9) y «Elegir día y hora».
//     Lo usan «Guardar» (con «Sin recordatorio») y «Programar». Todo en hora de Madrid.
//   · TarjetaEncuesta: votar, cambiar el voto, ver quién ha votado qué y quién falta; quien la creó la cierra.
//   · NuevaEncuesta: pregunta, de 2 a 10 opciones y «se puede elegir más de una».
//   · ProgramadosDelChat: lo que tengo programado en este chat, encima de la caja (cambiar, enviar ya, cancelar).
// Todo lo que se hace se confirma o falla en pantalla (regla 8), y lo que se puede deshacer, se deshace.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BarChart3, Check, Clock, Lock, Plus, Send, Unlock, X } from 'lucide-react'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { cambiarProgramado, cancelarProgramado, cerrarEncuesta, enviarYa, leerProgramados, votar } from '@/modules/conta/crm/chat/api'
import {
  diasParaElegir, enMadrid, etiquetaCuando, HORAS_DEL_DIA, horasRapidas, opcionesLimpias, recuento, type Encuesta, type Votos,
} from '@/modules/conta/crm/chat/modelo'
import type { Decir } from '@/modules/conta/crm/chat/Hilo'

/** Elegir cuándo: horas rápidas o día y hora a mano. `sinHora` añade «Sin recordatorio» (para guardar). */
export function ElegirHora({ titulo, sinHora, alElegir, alCerrar, abajo }: {
  titulo: string; sinHora?: string; alElegir: (at: Date | null) => void; alCerrar: () => void; abajo?: boolean
}) {
  const [aMano, setAMano] = useState(false)
  const dias = diasParaElegir()
  const [dia, setDia] = useState(dias[1].valor)
  const [horaMin, setHoraMin] = useState('09:00')
  const [abiertoAt] = useState(() => Date.now())
  const elegida = enMadrid(dia, horaMin)
  const pasada = elegida.getTime() < abiertoAt + 60_000
  return (
    <div className="cht-hora" data-abajo={!!abajo} role="dialog" aria-label={titulo} onKeyDown={(e) => { if (e.key === 'Escape') alCerrar() }}>
      <div className="cht-hora-cab"><b>{titulo}</b><button type="button" className="cht-x" aria-label="Cerrar" onClick={alCerrar}><X size={13} /></button></div>
      {!aMano ? <>
        {sinHora && <button type="button" onClick={() => alElegir(null)}>{sinHora}</button>}
        {horasRapidas().map((h) => <button key={h.clave} type="button" onClick={() => alElegir(h.at)}><Clock size={13} />{h.etiqueta}</button>)}
        <button type="button" onClick={() => setAMano(true)}>Elegir día y hora…</button>
      </> : (
        <div className="cht-hora-mano">
          <label>Día<select value={dia} onChange={(e) => setDia(e.target.value)}>{dias.map((d) => <option key={d.valor} value={d.valor}>{d.etiqueta}</option>)}</select></label>
          <label>Hora<select value={horaMin} onChange={(e) => setHoraMin(e.target.value)}>{HORAS_DEL_DIA.map((h) => <option key={h} value={h}>{h}</option>)}</select></label>
          <p className={pasada ? 'cht-error' : 'cht-gris'}>{pasada ? 'Esa hora ya ha pasado.' : `Será ${etiquetaCuando(elegida)} (hora de Madrid).`}</p>
          <div className="cht-hora-pie">
            <button type="button" className="cht-btn" onClick={() => setAMano(false)}>Atrás</button>
            <button type="button" className="cht-btn pri" disabled={pasada} onClick={() => alElegir(elegida)}><Check size={14} />Elegir</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** La encuesta dentro del mensaje. */
export function TarjetaEncuesta({ id, enc, votos, yo, autorId, equipo, decir, alCambiar }: {
  id: string; enc: Encuesta; votos: Votos | null; yo: string | null; autorId: string | null; equipo: readonly PersonaEquipo[]
  decir: Decir; alCambiar: () => Promise<void>
}) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const filas = recuento(enc, votos)
  const mias = votos?.mias ?? []
  const nombre = (u: string) => equipo.find((p) => p.user_id === u)?.nombre ?? 'Alguien'
  const cerrada = !!enc.cerrada_at
  const hacer = async (f: () => Promise<string>, deshacer?: () => Promise<void>) => {
    setOcupado(true); setError(null)
    try { const t = await f(); await alCambiar(); decir(t, deshacer) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  const pulsar = (i: number) => {
    const antes = [...mias]
    const nuevas = enc.multiple ? (mias.includes(i) ? mias.filter((x) => x !== i) : [...mias, i]) : (mias.includes(i) ? [] : [i])
    void hacer(() => votar(id, nuevas), async () => { await votar(id, antes); await alCambiar() })
  }
  const faltan = votos?.faltan ?? []
  return (
    <div className="cht-enc" data-cerrada={cerrada}>
      <div className="cht-enc-cab"><BarChart3 size={14} /><b>{enc.pregunta}</b>{cerrada && <span className="cht-chip"><Lock size={11} />Cerrada</span>}</div>
      <small className="cht-gris">{enc.multiple ? 'Puedes elegir varias.' : 'Elige una.'} {cerrada ? '' : 'Pulsa otra vez para quitar tu voto.'}</small>
      {error && <div className="cht-error" role="alert">{error}</div>}
      <div className="cht-enc-ops">
        {filas.map((f, i) => (
          <button key={i} type="button" className="cht-enc-op" data-mia={f.mia} disabled={ocupado || cerrada} aria-pressed={f.mia} onClick={() => pulsar(i)}
            title={f.gente.length ? f.gente.map(nombre).join(', ') : 'Nadie aún'}>
            <span className="cht-enc-barra" style={{ width: `${Math.round(f.parte * 100)}%` }} aria-hidden />
            <span className="cht-enc-marca" aria-hidden>{f.mia ? <Check size={12} /> : null}</span>
            <span className="cht-enc-txt">{f.opcion}</span>
            <span className="cht-enc-caras">{f.gente.slice(0, 4).map((u) => <Cara key={u} persona={equipo.find((p) => p.user_id === u) ?? null} nombre={nombre(u)} tam={16} />)}</span>
            <b className="cht-enc-n">{f.votos}</b>
          </button>
        ))}
      </div>
      <div className="cht-enc-pie">
        <span>{votos?.votantes ?? 0} {votos?.votantes === 1 ? 'voto' : 'votos'}</span>
        {faltan.length > 0 && <span title={faltan.map(nombre).join(', ')}>· Faltan {faltan.length}: {faltan.slice(0, 3).map((u) => nombre(u).split(' ')[0]).join(', ')}{faltan.length > 3 ? '…' : ''}</span>}
        {faltan.length === 0 && (votos?.votantes ?? 0) > 0 && <span>· Ha votado todo el mundo</span>}
        {autorId === yo && (
          <button type="button" className="cht-h" disabled={ocupado} onClick={() => void hacer(() => cerrarEncuesta(id, !cerrada), async () => { await cerrarEncuesta(id, cerrada); await alCambiar() })}>
            {cerrada ? <><Unlock size={12} />Reabrir</> : <><Lock size={12} />Cerrar la encuesta</>}
          </button>
        )}
      </div>
    </div>
  )
}

/** Crear una encuesta: devuelve la pregunta, las opciones limpias y si se pueden elegir varias. */
export function NuevaEncuesta({ alPublicar, alCerrar, ocupado }: {
  alPublicar: (e: { pregunta: string; opciones: string[]; multiple: boolean }) => void; alCerrar: () => void; ocupado: boolean
}) {
  const [pregunta, setPregunta] = useState('')
  const [opciones, setOpciones] = useState(['', ''])
  const [multiple, setMultiple] = useState(false)
  const limpias = opcionesLimpias(opciones)
  const vale = pregunta.trim().length > 0 && limpias.length >= 2
  return (
    <div className="cht-nueva-enc" role="dialog" aria-label="Nueva encuesta">
      <div className="cht-hora-cab"><b><BarChart3 size={14} /> Nueva encuesta</b><button type="button" className="cht-x" aria-label="Cerrar" onClick={alCerrar}><X size={13} /></button></div>
      <label>Pregunta<input autoFocus value={pregunta} maxLength={200} onChange={(e) => setPregunta(e.target.value)} placeholder="Por ejemplo: ¿Qué día cerramos el trimestre?" /></label>
      {opciones.map((o, i) => (
        <div key={i} className="cht-nueva-op">
          <input value={o} maxLength={120} aria-label={`Opción ${i + 1}`} placeholder={`Opción ${i + 1}`} onChange={(e) => setOpciones((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />
          {opciones.length > 2 && <button type="button" className="cht-x" aria-label={`Quitar la opción ${i + 1}`} onClick={() => setOpciones((x) => x.filter((_, j) => j !== i))}><X size={13} /></button>}
        </div>
      ))}
      {opciones.length < 10 && <button type="button" className="cht-h" onClick={() => setOpciones((x) => [...x, ''])}><Plus size={12} />Añadir opción</button>}
      <label className="cht-check"><input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} />Se puede elegir más de una</label>
      <div className="cht-hora-pie">
        <span className="cht-gris">{limpias.length < 2 ? 'Escribe al menos dos opciones distintas.' : `${limpias.length} opciones`}</span>
        <button type="button" className="cht-btn" onClick={alCerrar}>Cancelar</button>
        <button type="button" className="cht-btn pri" disabled={!vale || ocupado} onClick={() => alPublicar({ pregunta: pregunta.trim(), opciones: limpias, multiple })}><Send size={14} />Publicar</button>
      </div>
    </div>
  )
}

/** Lo que tengo programado en este chat (encima de la caja): pendiente y lo que falló, siempre a la vista. */
export function ProgramadosDelChat({ cuenta, chat, decir }: { cuenta: string; chat: string; decir: Decir }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', 'chat', 'programados', cuenta, chat], queryFn: () => leerProgramados(cuenta, chat), refetchInterval: 30_000 })
  const [abierto, setAbierto] = useState(false)
  const [hora, setHora] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const vivos = (q.data ?? []).filter((p) => p.estado === 'pendiente' || p.estado === 'fallo')
  if (!vivos.length) return null
  const refrescar = () => Promise.all([qc.invalidateQueries({ queryKey: ['crm', 'chat', 'programados'] }), qc.invalidateQueries({ queryKey: ['crm', 'comentarios', 'chat', chat] })])
  const hacer = async (f: () => Promise<string>, deshacer?: () => Promise<void>) => {
    setError(null)
    try { const t = await f(); await refrescar(); decir(t, deshacer ? async () => { await deshacer(); await refrescar() } : undefined) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }
  const fallos = vivos.filter((p) => p.estado === 'fallo').length
  return (
    <div className="cht-prog">
      <button type="button" className="cht-prog-cab" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        <Clock size={13} />
        {vivos.length === 1 ? `Tienes 1 mensaje programado aquí (${etiquetaCuando(vivos[0].enviar_at)})` : `Tienes ${vivos.length} mensajes programados aquí`}
        {fallos > 0 && <span className="cht-chip" data-mal="true">{fallos} sin salir</span>}
        <span className="cht-prog-ver">{abierto ? 'Ocultar' : 'Ver'}</span>
      </button>
      {abierto && <>
        {error && <div className="cht-error" role="alert">{error}</div>}
        {vivos.map((p) => (
          <div key={p.id} className="cht-prog-fila">
            <div className="cht-prog-txt">
              <span>{p.texto}</span>
              <small className={p.fallo ? 'cht-mal' : 'cht-gris'}>{p.fallo ? `No salió: ${p.fallo}` : `Saldrá ${etiquetaCuando(p.enviar_at)}`}</small>
            </div>
            <div className="cht-prog-acc">
              <span className="cht-rel">
                <button type="button" className="cht-h" onClick={() => setHora(hora === p.id ? null : p.id)}><Clock size={12} />Cambiar la hora</button>
                {hora === p.id && <ElegirHora titulo="¿Cuándo sale?" alCerrar={() => setHora(null)} alElegir={(at) => { setHora(null); if (at) void hacer(() => cambiarProgramado(p.id, { enviarAt: at })) }} />}
              </span>
              <button type="button" className="cht-h" onClick={() => void hacer(() => enviarYa(p.id))}><Send size={12} />Enviar ya</button>
              <button type="button" className="cht-h" onClick={() => void hacer(() => cancelarProgramado(p.id), async () => { await cancelarProgramado(p.id, false) })}><X size={12} />Cancelar</button>
            </div>
          </div>
        ))}
      </>}
    </div>
  )
}
