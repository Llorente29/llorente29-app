// src/modules/conta/crm/agentes/AgentesPage.tsx
//
// IAN4 · CRM › Agentes, en /conta/crm/agentes (Julio, 22/12: «un área dentro de Sumied donde pueda abrir estas consultas», «que esté dentro
// de Sumied, que no quiero que salga a otro sitio»). Se elige un agente, se le escribe o se le dicta cualquier pregunta o informe, y la
// respuesta sale aquí. Lee con la sesión de la persona (conta-agentes): lo mismo que ella ve en Sumied. No cambia ni envía nada.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Contact, ListChecks, Mic, Plus, SendHorizontal, Stamp, Wallet, type LucideIcon } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useVoice } from '@/modules/folvy-ai/hooks/useVoice'
import { Cabecera, Ico, MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import type { ColorCrm } from '@/modules/conta/crm/piel/navegacion'
import { leerEstadoAgentes, leerPreguntas, preguntar } from '@/modules/conta/crm/agentes/api'
import { charlasDe, type Charla } from '@/modules/conta/crm/agentes/modelo'
import { Respuesta } from '@/modules/conta/crm/agentes/Respuesta'
import { AGENTES, agenteDe, type IdAgente } from '../../../../../supabase/functions/_shared/agentes/agentes.ts'
import './agentes.css'

const ASPECTO: Record<IdAgente, { icono: LucideIcon; color: ColorCrm }> = {
  despacho: { icono: Building2, color: 'pino' }, cobros: { icono: Wallet, color: 'indigo' }, clientes: { icono: Contact, color: 'oliva' },
  tramites: { icono: ListChecks, color: 'verde' }, fiscal: { icono: Stamp, color: 'cobre' },
}
interface Turno { id: string; pregunta: string; respuesta: string | null; mal?: string }

export default function AgentesPage() {
  const { accountId } = useCuentaConta()
  const cache = useQueryClient()
  const [agente, setAgente] = useState<IdAgente>('despacho')
  const [charla, setCharla] = useState<string>(() => crypto.randomUUID())
  const [turnos, setTurnos] = useState<Turno[]>([])
  const [texto, setTexto] = useState('')
  const [paso, setPaso] = useState<string | null>(null)
  const caja = useRef<HTMLTextAreaElement>(null), final = useRef<HTMLDivElement>(null)
  const estado = useQuery({ queryKey: ['agentes-estado', accountId], enabled: !!accountId, queryFn: () => leerEstadoAgentes(accountId!) })
  const activo = estado.data?.activo === true
  const antes = useQuery({ queryKey: ['agentes-preguntas', accountId], enabled: !!accountId && activo, queryFn: () => leerPreguntas(accountId!) })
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
    setTurnos(c.preguntas.map((p) => ({ id: p.id, pregunta: p.pregunta, respuesta: p.estado === 'bien' ? p.respuesta : null, mal: p.estado === 'bien' ? undefined : p.respuesta || 'Esta pregunta se quedó sin contestar.' })))
  }

  async function mandar(pregunta: string) {
    const limpia = pregunta.trim()
    if (!limpia || ocupado || !accountId) return
    const id = crypto.randomUUID()
    setTurnos((ts) => [...ts, { id, pregunta: limpia, respuesta: null }]); setTexto(''); setPaso('Pensando…')
    const poner = (x: Partial<Turno>) => setTurnos((ts) => ts.map((t) => (t.id === id ? { ...t, ...x } : t)))
    try { poner({ respuesta: await preguntar({ cuenta: accountId, agente, charla, pregunta: limpia }, setPaso) }) }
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
      <Cabecera titulo="Agentes" sub="Pregunta lo que quieras del despacho y de sus clientes, o pide un informe. Cada persona obtiene lo que puede ver en Sumied."
        derecha={turnos.length > 0 && <button type="button" className="agt-boton" disabled={ocupado} onClick={() => nueva()}><Plus size={15} aria-hidden /> Nueva pregunta</button>} />
      <div className="agt">
        {estado.isPending && <p className="agt-nota" role="status">Abriendo los agentes…</p>}
        {estado.error && <p className="agt-aviso agt-mal" role="alert">{estado.error.message}</p>}
        {estado.data && !activo && <Vacio titulo="Los agentes aún no están encendidos en este despacho"><p>Los enciende Sumied, con un tope de gasto al mes.</p></Vacio>}
        {activo && (
          <div className="agt-partes">
            <div className="agt-centro">
              <div className="agt-agentes" role="radiogroup" aria-label="Elige un agente">
                {AGENTES.map((x) => (
                  <button key={x.id} type="button" role="radio" aria-checked={x.id === agente} disabled={ocupado} onClick={() => { if (x.id !== agente) nueva(x.id) }}>
                    <Ico icono={ASPECTO[x.id].icono} color={ASPECTO[x.id].color} grande /><span><b>{x.nombre}</b><small>{x.que}</small></span>
                  </button>
                ))}
              </div>

              {turnos.map((t) => (
                <article key={t.id} className="agt-turno">
                  <p className="agt-pregunta">{t.pregunta}</p>
                  {t.respuesta !== null && <div className="agt-respuesta"><Respuesta texto={t.respuesta} titulo={t.pregunta} /></div>}
                  {t.mal && <p className="agt-respuesta agt-aviso agt-mal" role="alert">{t.mal}</p>}
                  {t.respuesta === null && !t.mal && <p className="agt-respuesta agt-pensando" role="status"><span aria-hidden />{paso ?? 'Pensando…'}</p>}
                </article>
              ))}
              <div ref={final} />

              <form className="agt-caja" onSubmit={enviar}>
                <label htmlFor="agt-texto">{turnos.length ? 'Sigue preguntando' : agente === 'despacho' ? 'Pregunta lo que quieras' : `Pregunta sobre ${a.nombre.toLowerCase()}`}</label>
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

            <aside className="agt-antes" aria-label="Preguntas de antes">
              <h2>Preguntas de antes</h2>
              {antes.isPending && <p className="agt-nota">Leyendo…</p>}
              {antes.error && <p className="agt-aviso agt-mal" role="alert">{antes.error.message}</p>}
              {antes.data && !charlas.length && <p className="agt-nota">Aquí quedan las tuyas. Solo las ves tú.</p>}
              <ul>
                {charlas.map((c) => (
                  <li key={c.id}><button type="button" disabled={ocupado} aria-current={c.id === charla || undefined} onClick={() => abrir(c)}>
                    <b>{c.titulo}</b><small>{agenteDe(c.agente)?.nombre} · {new Date(c.dia).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' })}</small></button></li>
                ))}
              </ul>
              <p className="agt-nota agt-gasto">Gasto del despacho este mes: {estado.data!.gastado.toLocaleString('es-ES', { minimumFractionDigits: 2 })}{'\u00a0'}$ de {estado.data!.tope.toLocaleString('es-ES')}{'\u00a0'}$.</p>
            </aside>
          </div>
        )}
      </div>
    </MarcoCrm>
  )
}
