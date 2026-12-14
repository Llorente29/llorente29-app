// src/modules/conta/crm/chat/Listas.tsx
//
// CRM21 · «Guardados» y «Programados», arriba de la lista de chats (como «Para después» y «Programados» de Slack):
//   · Guardados: lo que guardé para luego, primero lo pendiente con el recordatorio más cercano; lo hecho, abajo y a
//     la vista (regla 7). Abrir el chat, marcar hecho, cambiar el recordatorio o quitar (todo con Deshacer).
//   · Programados: lo que saldrá, lo que no salió (con su motivo), lo enviado y lo cancelado de los últimos 7 días.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Bell, Bookmark, Check, Clock, MessagesSquare, RotateCcw, Send, Trash2, X } from 'lucide-react'
import { Vacio } from '@/modules/conta/crm/piel/Piel'
import {
  cambiarProgramado, cancelarProgramado, enviarYa, guardadoHecho, guardar, leerGuardados, leerProgramados, quitarGuardado,
} from '@/modules/conta/crm/chat/api'
import { etiquetaCuando, horaDeLista, type Guardado, type Programado } from '@/modules/conta/crm/chat/modelo'
import { ElegirHora } from '@/modules/conta/crm/chat/Herramientas'
import type { Decir } from '@/modules/conta/crm/chat/Hilo'

export function GuardadosVista({ cuenta, decir, abrirChat, alVolver }: { cuenta: string; decir: Decir; abrirChat: (id: string) => void; alVolver: () => void }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', 'chat', 'guardados', cuenta], queryFn: () => leerGuardados(cuenta), refetchInterval: 60_000 })
  const [hora, setHora] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lista = q.data ?? []
  const pendientes = lista.filter((g) => !g.hecho_at)
  const hechos = lista.filter((g) => !!g.hecho_at)
  const refrescar = () => qc.invalidateQueries({ queryKey: ['crm', 'chat', 'guardados'] })
  const hacer = async (f: () => Promise<string>, deshacer?: () => Promise<unknown>) => {
    setError(null)
    try { const t = await f(); await refrescar(); decir(t, deshacer ? async () => { await deshacer(); await refrescar() } : undefined) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }
  const volverAGuardar = (g: Guardado) => guardar(g.comentario_id, g.recordar_at && new Date(g.recordar_at).getTime() > Date.now() + 60_000 ? new Date(g.recordar_at) : null, g.nota)
  const fila = (g: Guardado) => {
    const vencido = !g.hecho_at && !!g.avisado_at
    return (
      <div key={g.comentario_id} className="cht-li" data-hecho={!!g.hecho_at}>
        <div className="cht-li-cab">
          <b>{g.chat ?? 'Chat'}</b><span className="cht-gris">· {g.autor ?? 'Alguien'} · {horaDeLista(g.mensaje_at)}</span>
          {g.recordar_at && !g.hecho_at && <span className="cht-chip" data-mal={vencido}><Bell size={11} />{vencido ? `Te lo recordé ${etiquetaCuando(g.recordar_at)}` : `Te lo recuerdo ${etiquetaCuando(g.recordar_at)}`}</span>}
          {g.hecho_at && <span className="cht-chip"><Check size={11} />Hecho</span>}
        </div>
        <p className="cht-li-txt">{g.texto ?? <span className="cht-gris">{g.motivo}</span>}</p>
        {g.nota && <p className="cht-li-nota">Nota: {g.nota}</p>}
        <div className="cht-li-acc">
          {!g.motivo && <button type="button" className="cht-h" onClick={() => abrirChat(g.chat_id)}><MessagesSquare size={12} />Abrir el chat</button>}
          {!g.hecho_at
            ? <button type="button" className="cht-h" onClick={() => void hacer(() => guardadoHecho(g.comentario_id, true), () => guardadoHecho(g.comentario_id, false))}><Check size={12} />Hecho</button>
            : <button type="button" className="cht-h" onClick={() => void hacer(() => guardadoHecho(g.comentario_id, false), () => guardadoHecho(g.comentario_id, true))}><RotateCcw size={12} />Volver a pendiente</button>}
          {!g.hecho_at && !g.motivo && (
            <span className="cht-rel">
              <button type="button" className="cht-h" onClick={() => setHora(hora === g.comentario_id ? null : g.comentario_id)}><Clock size={12} />{g.recordar_at ? 'Cambiar el recordatorio' : 'Recordármelo'}</button>
              {hora === g.comentario_id && <ElegirHora titulo="¿Cuándo te lo recuerdo?" sinHora="Sin recordatorio" abajo alCerrar={() => setHora(null)}
                alElegir={(at) => { setHora(null); void hacer(() => guardar(g.comentario_id, at, g.nota), () => volverAGuardar(g)) }} />}
            </span>
          )}
          <button type="button" className="cht-h" onClick={() => void hacer(() => quitarGuardado(g.comentario_id), () => volverAGuardar(g))}><Trash2 size={12} />Quitar</button>
        </div>
      </div>
    )
  }
  return (
    <div className="cht-lis">
      <header className="cht-cab">
        <button type="button" className="cht-atras" aria-label="Volver a la lista" onClick={alVolver}><ArrowLeft size={16} /></button>
        <span className="cht-cuadro cht-cuadro-ico" aria-hidden><Bookmark size={16} /></span>
        <div className="cht-cab-n"><h2>Guardados</h2><small>Lo que guardaste para luego. Solo lo ves tú.</small></div>
      </header>
      <div className="cht-lis-cuerpo">
        {q.isPending && <p className="cht-gris cht-pad">Cargando…</p>}
        {q.error && <p className="cht-error" role="alert">{(q.error as Error).message}</p>}
        {error && <p className="cht-error" role="alert">{error}</p>}
        {q.data && !lista.length && (
          <Vacio icono={Bookmark} titulo="Aún no has guardado nada">Pasa por encima de un mensaje y pulsa «Guardar». Puedes pedir que te lo recuerde a una hora.</Vacio>
        )}
        {pendientes.length > 0 && <div className="cht-sec-tit"><span>Pendientes · {pendientes.length}</span></div>}
        {pendientes.map(fila)}
        {hechos.length > 0 && <div className="cht-sec-tit"><span>Hechos · {hechos.length}</span></div>}
        {hechos.map(fila)}
      </div>
    </div>
  )
}

const SECCIONES: { estado: Programado['estado']; titulo: string }[] = [
  { estado: 'pendiente', titulo: 'Saldrán' }, { estado: 'fallo', titulo: 'No salieron' },
  { estado: 'enviado', titulo: 'Enviados (últimos 7 días)' }, { estado: 'cancelado', titulo: 'Cancelados (últimos 7 días)' },
]

export function ProgramadosVista({ cuenta, decir, abrirChat, alVolver }: { cuenta: string; decir: Decir; abrirChat: (id: string) => void; alVolver: () => void }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', 'chat', 'programados', cuenta, 'todos'], queryFn: () => leerProgramados(cuenta), refetchInterval: 30_000 })
  const [hora, setHora] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lista = q.data ?? []
  const refrescar = () => qc.invalidateQueries({ queryKey: ['crm', 'chat', 'programados'] })
  const hacer = async (f: () => Promise<string>, deshacer?: () => Promise<unknown>) => {
    setError(null)
    try { const t = await f(); await refrescar(); decir(t, deshacer ? async () => { await deshacer(); await refrescar() } : undefined) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }
  return (
    <div className="cht-lis">
      <header className="cht-cab">
        <button type="button" className="cht-atras" aria-label="Volver a la lista" onClick={alVolver}><ArrowLeft size={16} /></button>
        <span className="cht-cuadro cht-cuadro-ico" aria-hidden><Clock size={16} /></span>
        <div className="cht-cab-n"><h2>Programados</h2><small>Mensajes que saldrán a su hora a tu nombre. Hasta entonces solo los ves tú.</small></div>
      </header>
      <div className="cht-lis-cuerpo">
        {q.isPending && <p className="cht-gris cht-pad">Cargando…</p>}
        {q.error && <p className="cht-error" role="alert">{(q.error as Error).message}</p>}
        {error && <p className="cht-error" role="alert">{error}</p>}
        {q.data && !lista.length && (
          <Vacio icono={Clock} titulo="No tienes nada programado">Escribe en un chat y pulsa «Programar» para que salga a la hora que elijas (mañana a las 9, el lunes…).</Vacio>
        )}
        {SECCIONES.map(({ estado, titulo }) => {
          const filas = lista.filter((p) => p.estado === estado)
          if (!filas.length) return null
          return (
            <div key={estado}>
              <div className="cht-sec-tit"><span>{titulo} · {filas.length}</span></div>
              {filas.map((p) => (
                <div key={p.id} className="cht-li" data-hecho={estado === 'enviado' || estado === 'cancelado'}>
                  <div className="cht-li-cab">
                    <b>{p.chat ?? 'Chat'}</b>
                    <span className="cht-chip" data-mal={estado === 'fallo'}><Clock size={11} />
                      {estado === 'pendiente' ? `Saldrá ${etiquetaCuando(p.enviar_at)}` : estado === 'enviado' ? `Salió ${etiquetaCuando(p.enviado_at!)}`
                        : estado === 'cancelado' ? 'Cancelado' : `No salió ${etiquetaCuando(p.enviar_at)}`}
                    </span>
                  </div>
                  <p className="cht-li-txt">{p.texto}</p>
                  {p.fallo && <p className="cht-li-nota cht-mal">{p.fallo}</p>}
                  <div className="cht-li-acc">
                    <button type="button" className="cht-h" onClick={() => abrirChat(p.chat_id)}><MessagesSquare size={12} />Abrir el chat</button>
                    {(estado === 'pendiente' || estado === 'fallo') && <>
                      <span className="cht-rel">
                        <button type="button" className="cht-h" onClick={() => setHora(hora === p.id ? null : p.id)}><Clock size={12} />Cambiar la hora</button>
                        {hora === p.id && <ElegirHora titulo="¿Cuándo sale?" abajo alCerrar={() => setHora(null)}
                          alElegir={(at) => { setHora(null); if (at) void hacer(() => cambiarProgramado(p.id, { enviarAt: at })) }} />}
                      </span>
                      <button type="button" className="cht-h" onClick={() => void hacer(() => enviarYa(p.id))}><Send size={12} />Enviar ya</button>
                      <button type="button" className="cht-h" onClick={() => void hacer(() => cancelarProgramado(p.id), () => cancelarProgramado(p.id, false))}><X size={12} />Cancelar</button>
                    </>}
                    {estado === 'cancelado' && <button type="button" className="cht-h" onClick={() => void hacer(() => cancelarProgramado(p.id, false), () => cancelarProgramado(p.id))}><RotateCcw size={12} />Volver a programar</button>}
                  </div>
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
