// src/modules/conta/crm/agentes/AgentesPage.tsx
//
// IAN4 · CRM › Agentes, en /conta/crm/agentes (Julio, 22/12: «un área dentro de Sumied donde pueda abrir estas consultas», «que esté dentro
// de Sumied, que no quiero que salga a otro sitio»). Se elige un agente, se le escribe o se le dicta cualquier pregunta o informe, y la
// respuesta sale aquí. CLA1, GIL1, JUS1 y ALM1: Clara, Gil, Justo y Alma enseñan al abrirlos lo que hay para hoy (ParaHoy*.tsx), y Nora lo de todos (NOR1). IAN6: puede dejar tareas y notas preparadas para confirmarlas (Acciones.tsx). IAN5: cada uno con su nombre, su retrato y su tarjeta de presentación. Lee con la sesión de la persona (conta-agentes): lo mismo que ella ve en Sumied. El agente no cambia ni envía nada por su cuenta.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Mic, Plus, SendHorizontal } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useVoice } from '@/lib/useVoice'
import { Cabecera, MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import { leerCaras, leerEstadoAgentes, leerPreguntas, leerTrabajos, pedirTurno, preguntar } from '@/modules/conta/crm/agentes/api'
import { carasDe } from '@/modules/conta/crm/agentes/caras'
import { ModosAgentes, type ConModos } from '@/modules/conta/crm/agentes/modos'
import { Tarjeta } from '@/modules/conta/crm/agentes/Tarjeta'
import { modoDe } from '@/modules/conta/crm/agentes/trabajos'
import { charlasDe, type Charla } from '@/modules/conta/crm/agentes/modelo'
import { Respuesta } from '@/modules/conta/crm/agentes/Respuesta'
import { ParaHoyCobros } from '@/modules/conta/crm/agentes/ParaHoyCobros'
import { ParaHoyClientes } from '@/modules/conta/crm/agentes/ParaHoyClientes'
import { ParaHoyDespacho } from '@/modules/conta/crm/agentes/ParaHoyDespacho'
import { ParaHoyFiscal } from '@/modules/conta/crm/agentes/ParaHoyFiscal'
import { ParaHoyTramites } from '@/modules/conta/crm/agentes/ParaHoyTramites'
import { Acciones } from '@/modules/conta/crm/agentes/Acciones'
import type { Accion } from '../../../../../supabase/functions/_shared/agentes/acciones.ts'
import { AGENTES, agenteDe, type IdAgente } from '../../../../../supabase/functions/_shared/agentes/agentes.ts'
import './agentes.css'

interface Turno { id: string; pregunta: string; respuesta: string | null; mal?: string; acciones?: Accion[]; guardada?: string }

export default function AgentesPage() {
  const { accountId, userId } = useCuentaConta()
  const cache = useQueryClient()
  // «Hoy» abre directamente el agente que tiene algo preparado: ?agente=clientes.
  const [params] = useSearchParams()
  const [agente, setAgente] = useState<IdAgente>(() => agenteDe(params.get('agente') ?? '')?.id ?? 'despacho')
  const [charla, setCharla] = useState<string>(() => crypto.randomUUID())
  const [turnos, setTurnos] = useState<Turno[]>([])
  const [texto, setTexto] = useState('')
  const [paso, setPaso] = useState<string | null>(null)
  const [tarjeta, setTarjeta] = useState<IdAgente | null>(null)
  const caja = useRef<HTMLTextAreaElement>(null), final = useRef<HTMLDivElement>(null)
  const estado = useQuery({ queryKey: ['agentes-estado', accountId], enabled: !!accountId, queryFn: () => leerEstadoAgentes(accountId!) })
  const activo = estado.data?.activo === true
  const antes = useQuery({ queryKey: ['agentes-preguntas', accountId], enabled: !!accountId && activo, queryFn: () => leerPreguntas(accountId!) })
  // Si no se han podido leer los cambios del despacho, salen con la cara de la casa.
  const puestas = useQuery({ queryKey: ['agentes-caras', accountId], enabled: !!accountId && activo, queryFn: () => leerCaras(accountId!) })
  // CFG1: qué hace cada uno solo. Si no se ha podido leer, preguntan todos.
  const trabajos = useQuery({ queryKey: ['agentes-trabajos', accountId], enabled: !!accountId && activo, queryFn: () => leerTrabajos(accountId!) })
  const modos = useMemo<ConModos>(() => ({ modo: (t) => modoDe(trabajos.data?.modos ?? {}, t), turno: (t, parte) => pedirTurno(accountId!, t, parte) }), [trabajos.data, accountId])
  const parte = !turnos.length && !trabajos.isPending
  const caras = carasDe(puestas.data?.caras), yo = caras[agente]
  const voz = useVoice({ onTranscript: (t) => { setTexto((x) => (x.trim() ? `${x.trim()} ${t}` : t)); caja.current?.focus() } })
  const a = agenteDe(agente)!
  const ocupado = paso !== null

  useEffect(() => { if (turnos.length) final.current?.scrollIntoView({ block: 'nearest' }) }, [turnos, paso])

  function nueva(id: IdAgente = agente) {
    if (ocupado) return
    setAgente(id); setCharla(crypto.randomUUID()); setTurnos([]); setTexto('')
    caja.current?.focus()
  }
  function abrir(c: Charla) {
    if (ocupado) return
    setAgente(agenteDe(c.agente)?.id ?? 'despacho'); setCharla(c.id)
    setTurnos(c.preguntas.map((p) => ({ id: p.id, guardada: p.id, acciones: p.acciones, pregunta: p.pregunta, respuesta: p.estado === 'bien' ? p.respuesta : null, mal: p.estado === 'bien' ? undefined : p.respuesta || 'Esta pregunta se quedó sin contestar.' })))
  }

  async function mandar(pregunta: string) {
    const limpia = pregunta.trim()
    if (!limpia || ocupado || !accountId) return
    const id = crypto.randomUUID()
    setTurnos((ts) => [...ts, { id, pregunta: limpia, respuesta: null }]); setTexto(''); setPaso('Pensando…')
    const poner = (x: Partial<Turno>) => setTurnos((ts) => ts.map((t) => (t.id === id ? { ...t, ...x } : t)))
    try { const r = await preguntar({ cuenta: accountId, agente, charla, pregunta: limpia }, setPaso); poner({ respuesta: r.texto, acciones: r.acciones, guardada: r.id ?? undefined }) }
    catch (e) { poner({ mal: e instanceof Error ? e.message : 'El agente no ha podido contestar.' }) }
    finally {
      setPaso(null)
      void cache.invalidateQueries({ queryKey: ['agentes-preguntas', accountId] })
      void cache.invalidateQueries({ queryKey: ['agentes-estado', accountId] })
    }
  }
  const enviar = (e: FormEvent) => { e.preventDefault(); void mandar(texto) }
  const charlas = charlasDe(antes.data ?? [])

  return (
    <MarcoCrm actual="agentes">
      <Cabecera titulo="Agentes" sub="Tu equipo de IA. Pregúntales lo que quieras del despacho y de sus clientes, o pide un informe."
        derecha={turnos.length > 0 && <button type="button" className="agt-boton" disabled={ocupado} onClick={() => nueva()}><Plus size={15} aria-hidden /> Nueva pregunta</button>} />
      <div className="agt">
        {estado.isPending && <p className="agt-nota" role="status">Abriendo los agentes…</p>}
        {estado.error && <p className="agt-aviso agt-mal" role="alert">{estado.error.message}</p>}
        {estado.data && !activo && <Vacio titulo="Los agentes aún no están encendidos en este despacho"><p>Los enciende Sumied, con un tope de gasto al mes.</p></Vacio>}
        {activo && (
          <div className="agt-partes">
            <div className="agt-centro">
              <div className={turnos.length ? 'agt-agentes agt-agentes-fila' : 'agt-agentes'} role="radiogroup" aria-label="Elige un agente">
                {AGENTES.map((x) => (
                  <button key={x.id} type="button" role="radio" aria-checked={x.id === agente} disabled={ocupado} onClick={() => { if (x.id !== agente) nueva(x.id) }}>
                    <img src={caras[x.id].imagen} alt="" /><span><b>{caras[x.id].nombre}</b><small>{x.nombre}</small></span>
                  </button>
                ))}
              </div>

              {!turnos.length && (
                <section className="agt-saludo" aria-live="polite">
                  <p><b>Hola, soy {yo.nombre}.</b> {yo.frase}</p>
                  <button type="button" className="agt-enlace" onClick={() => setTarjeta(agente)}>Ver su tarjeta</button>
                </section>
              )}

              <ModosAgentes.Provider value={modos}>
                {parte && agente === 'despacho' && <ParaHoyDespacho cuenta={accountId!} nombre={yo.nombre} caras={caras} modos={trabajos.data?.modos ?? {}} abrir={nueva} />}
                {parte && agente === 'fiscal' && <ParaHoyFiscal cuenta={accountId!} yo={userId} nombre={yo.nombre} />}
                {parte && agente === 'clientes' && <ParaHoyClientes cuenta={accountId!} yo={userId} nombre={yo.nombre} />}
                {parte && agente === 'tramites' && <ParaHoyTramites cuenta={accountId!} yo={userId} nombre={yo.nombre} />}
                {parte && agente === 'cobros' && <ParaHoyCobros cuenta={accountId!} yo={userId} nombre={yo.nombre} />}
              </ModosAgentes.Provider>

              {turnos.map((t) => (
                <article key={t.id} className="agt-turno">
                  <p className="agt-pregunta">{t.pregunta}</p>
                  <p className="agt-quien"><img src={yo.imagen} alt="" /><b>{yo.nombre}</b> <span>Agente de IA</span></p>
                  {t.respuesta !== null && <div className="agt-respuesta"><Respuesta texto={t.respuesta} titulo={t.pregunta} /></div>}
                  {!!t.acciones?.length && t.guardada && (
                    <Acciones cuenta={accountId!} pregunta={t.guardada} acciones={t.acciones} alCambiar={(n, x) => {
                      setTurnos((ts) => ts.map((y) => (y.id === t.id ? { ...y, acciones: y.acciones!.map((z, k) => (k === n ? x : z)) } : y)))
                      void cache.invalidateQueries({ queryKey: ['agentes-preguntas', accountId] })
                    }} />
                  )}
                  {t.mal && <p className="agt-respuesta agt-aviso agt-mal" role="alert">{t.mal}</p>}
                  {t.respuesta === null && !t.mal && <p className="agt-respuesta agt-pensando" role="status"><span aria-hidden />{paso ?? 'Pensando…'}</p>}
                </article>
              ))}
              <div ref={final} />

              <form className="agt-caja" onSubmit={enviar}>
                <label htmlFor="agt-texto">{turnos.length ? 'Sigue preguntando' : `Pregunta a ${yo.nombre}`}</label>
                <textarea id="agt-texto" ref={caja} rows={3} value={texto} maxLength={4000} onChange={(e) => setTexto(e.target.value)} placeholder={turnos.length ? 'Escribe otra pregunta' : a.ejemplos[0]}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void mandar(texto) } }} />
                <div className="agt-fila">
                  {voz.sttSupported && (
                    <button type="button" className="agt-boton" aria-pressed={voz.isListening} onClick={() => (voz.isListening ? voz.stopListening() : voz.startListening())}>
                      <Mic size={15} aria-hidden /> {voz.isListening ? 'Escuchando… pulsa para acabar' : 'Dictar'}</button>
                  )}
                  <button type="submit" className="agt-boton agt-principal" disabled={ocupado || !texto.trim()}><SendHorizontal size={15} aria-hidden /> Preguntar</button>
                </div>
              </form>

              {!turnos.length && (
                <ul className="agt-ejemplos" aria-label="Ejemplos">
                  {a.ejemplos.map((x) => <li key={x}><button type="button" onClick={() => { setTexto(x); caja.current?.focus() }}>{x}</button></li>)}
                </ul>
              )}
            </div>

            <aside className="agt-antes" aria-label="Historial">
              <h2>Historial</h2>
              {antes.isPending && <p className="agt-nota">Leyendo…</p>}
              {antes.error && <p className="agt-aviso agt-mal" role="alert">{antes.error.message}</p>}
              {antes.data && !charlas.length && <p className="agt-nota">Aquí quedan las tuyas. Solo las ves tú.</p>}
              <ul>
                {charlas.map((c) => (
                  <li key={c.id}><button type="button" disabled={ocupado} aria-current={c.id === charla || undefined} onClick={() => abrir(c)}>
                    <b>{c.titulo}</b><small>{agenteDe(c.agente) && `${caras[agenteDe(c.agente)!.id].nombre} · `} {new Date(c.dia).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' })}</small></button></li>
                ))}
              </ul>
              <p className="agt-nota agt-gasto">Gasto del despacho este mes: {estado.data!.gastado.toLocaleString('es-ES', { minimumFractionDigits: 2 })}{'\u00a0'}$ de {estado.data!.tope.toLocaleString('es-ES')}{'\u00a0'}$.</p>
            </aside>
          </div>
        )}
        {tarjeta && (
          <Tarjeta agente={agenteDe(tarjeta)!} cara={caras[tarjeta]} puesta={puestas.data?.caras.find((x) => x.agente === tarjeta)} puede={puestas.data?.puede === true} trabajos={trabajos.data} cuenta={accountId!}
            cerrar={() => setTarjeta(null)} hablar={(x) => { setTarjeta(null); if (x) setTexto(x); setTimeout(() => caja.current?.focus()) }} />
        )}
      </div>
    </MarcoCrm>
  )
}
