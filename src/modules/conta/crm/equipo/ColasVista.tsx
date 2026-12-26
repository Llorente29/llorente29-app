// src/modules/conta/crm/equipo/ColasVista.tsx
//
// CRM18 · La pestaña «Colas» de «Equipo» (módulo 2 del mapa del CRM, PR 4). Arriba, los totales (colas, quién recibe,
// quién está en pausa, abiertas y sin dueño). A la izquierda, las colas del despacho con qué les llega y cómo reparten;
// a la derecha, la elegida: qué le llega (WhatsApp, correo, fichas nuevas), cómo reparte (por turnos, a quien menos
// lleva o la coge quien llegue), el límite por persona, quién la encarga (recibe lo que nadie puede atender) y su
// gente, cada una con lo que lleva abierto, si recibe y por qué no, y su pausa. Arriba de la gente, a quién le toca lo
// siguiente. La base reparte y cumple qué conversaciones ve cada rol; aquí se monta. Quien no administra el CRM lo ve y
// solo puede pausarse a sí mismo. Todo cambio se deshace.
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Inbox, Mail, MessageCircle, Pause, Play, Plus, Trash2, UserPlus, Users, X, Zap } from 'lucide-react'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import type { Departamento } from '@/modules/conta/crm/equipo/departamentos'
import { borrarCola, guardarCola, leerColas, pausarEnCola } from '@/modules/conta/crm/equipo/api'
import {
  CANALES, datosDe, estaFuera, hayCambios, nombreDeCanal, problemaDeCola, REPARTOS, resumenCola, textoSiguiente, totalesColas,
  type DatosCola, type PersonaCola, type Puede,
} from '@/modules/conta/crm/equipo/colas'
import type { AvisoEquipo } from '@/modules/conta/crm/equipo/DepartamentosVista'
import { Chip, Total, Vacio, type TonoChip } from '@/modules/conta/crm/piel/Piel'

const ICONO_CANAL = { whatsapp: MessageCircle, correo: Mail, fichas: UserPlus } as const
const TONO_CANAL: Record<string, TonoChip> = { whatsapp: 'verde', correo: 'cielo', fichas: 'violeta', llamadas: 'ambar' }

export default function ColasVista({ cuenta, equipo, departamentos, alAbrirPersona, alAviso }: {
  cuenta: string; equipo: readonly PersonaEquipo[]; departamentos: readonly Departamento[]
  alAbrirPersona: (clave: string) => void; alAviso: (a: AvisoEquipo | null) => void
}) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'colas'], staleTime: 30_000, queryFn: () => leerColas(cuenta) })
  const colas = useMemo(() => q.data?.colas ?? [], [q.data?.colas])
  const puedo = q.data?.puede_cambiar === true
  const yo = q.data?.yo ?? null
  const [elegida, setElegida] = useState<string | null>(null)
  const [nueva, setNueva] = useState(false)
  const cola = nueva ? null : colas.find((c) => c.id === elegida) ?? colas[0] ?? null
  const [borrador, setBorrador] = useState<DatosCola>(() => datosDe(null))
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [anadir, setAnadir] = useState('')

  // Al cambiar de cola (o al llegar de la base), el borrador vuelve a lo guardado; por su contenido, no por el objeto.
  const huella = nueva ? 'nueva' : cola ? JSON.stringify(datosDe(cola)) + cola.id : ''
  const [huellaVista, setHuellaVista] = useState('')
  if (huella !== huellaVista) { setHuellaVista(huella); setBorrador(datosDe(cola)); setFallo(null) }

  const personas = useMemo(() => equipo.filter((p) => p.grupo === 'equipo' && p.user_id), [equipo])
  const nombre = (userId: string | null | undefined) => personas.find((p) => p.user_id === userId)?.nombre ?? equipo.find((p) => p.user_id === userId)?.nombre ?? 'alguien sin ficha'
  const totales = totalesColas(colas)

  async function hacer<T>(f: () => Promise<T>, aviso: (r: T) => AvisoEquipo | null) {
    setOcupado(true); setFallo(null)
    try {
      const r = await f()
      await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'colas'] })
      alAviso(aviso(r))
      return r
    } catch (e) { setFallo((e as Error).message); return null } finally { setOcupado(false) }
  }

  if (q.isError) return <p className="eq-error" role="alert">No se han podido leer las colas: {(q.error as Error).message}</p>
  if (q.isLoading) return <p className="eq-nota">Cargando las colas…</p>

  const editable = puedo
  const sucio = nueva || hayCambios(cola, borrador)
  const problema = sucio ? problemaDeCola(borrador, colas, cola?.id ?? null) : null
  const poner = (d: Partial<DatosCola>) => setBorrador((b) => ({ ...b, ...d }))
  const enBorrador = borrador.personas ?? []
  const sinMeter = personas.filter((p) => !enBorrador.some((x) => x.user_id === p.user_id))
  const estado = (userId: string): PersonaCola | undefined => cola?.personas.find((p) => p.user_id === userId)

  const guardar = () => {
    const antes = cola ? datosDe(cola) : null
    void hacer(() => guardarCola(cuenta, cola?.id ?? null, borrador), (r) => ({
      texto: r.texto,
      deshacer: antes && cola
        ? () => void hacer(() => guardarCola(cuenta, cola.id, antes), () => ({ texto: 'Deshecho.' }))
        : () => void hacer(() => borrarCola(cuenta, r.id), () => ({ texto: 'Deshecho: la cola nueva se ha quitado.' })),
    })).then((r) => { if (r) { setNueva(false); setElegida(r.id) } })
  }

  const quitar = () => {
    if (!cola) return
    void hacer(() => borrarCola(cuenta, cola.id), (r) => ({
      texto: r.texto,
      deshacer: () => void hacer(() => guardarCola(cuenta, null, r.copia), (x) => { setElegida(x.id); return { texto: 'Deshecho: la cola ha vuelto con su gente.' } }),
    })).then((r) => { if (r) setElegida(null) })
  }

  const pausa = (p: PersonaCola) => {
    if (!cola) return
    const poner = !p.pausa_at
    void hacer(() => pausarEnCola(cola.id, p.user_id, poner), (r) => ({
      texto: r.texto, deshacer: () => void hacer(() => pausarEnCola(cola.id, p.user_id, !poner), () => ({ texto: 'Deshecho.' })),
    }))
  }

  const ponerPersona = (userId: string, puede: Puede | null) => {
    const resto = enBorrador.filter((x) => x.user_id !== userId)
    poner({ personas: puede ? [...resto, { user_id: userId, puede }] : resto })
  }

  return (
    <>
      {colas.length > 0 && (
        <section className="crm-totales" aria-label="Resumen de las colas">
          <Total icono={Inbox} color="azul" etiqueta="Colas" cifra={totales.colas} sub={`${totales.personas} personas en alguna`} />
          <Total icono={Zap} color="verde" etiqueta="Reciben ahora" cifra={totales.reciben} sub={`${totales.enPausa} en pausa o fuera`} />
          <Total icono={MessageCircle} color="violeta" etiqueta="Abiertas en colas" cifra={totales.abiertas} sub="conversaciones sin cerrar" />
          <Total icono={Users} color="rosa" etiqueta="Sin dueño" cifra={totales.sinDueno} sub="esperan a que alguien las coja" />
        </section>
      )}

      {colas.length === 0 && !nueva && (
        <Vacio icono={Inbox} titulo="Aún no hay colas">
          Una cola recibe WhatsApp, correo o fichas nuevas y los reparte entre su gente: por turnos, a quien menos lleva o
          al primero que lo coja. Sin colas, todo sigue entrando sin dueño, como hasta ahora.
          {puedo && <><br /><button className="eq-boton eq-boton-accion cl-vacio-boton" onClick={() => { setNueva(true); setFallo(null) }}><Plus size={14} aria-hidden />Crear la primera cola</button></>}
        </Vacio>
      )}

      {(colas.length > 0 || nueva) && (
        <div className="eq-rl">
          <section className="crm-tarjeta eq-rl-lista" aria-label="Colas del despacho">
            <header className="eq-rl-cab">
              <div><h2 className="eq-rl-titulo">Colas</h2><p className="eq-nota">Lo nuevo va a la primera de la lista a la que le llega ese canal.</p></div>
              {puedo && !nueva && (
                <button className="eq-boton eq-boton-chico" onClick={() => { setNueva(true); setFallo(null) }}><Plus size={14} aria-hidden />Nueva cola</button>
              )}
            </header>
            <ul className="eq-rl-roles" role="listbox" aria-label="Elige una cola">
              {nueva && (
                <li role="option" aria-selected><button className="eq-rl-rol"><span className="eq-rl-rol-ico" aria-hidden><Plus size={14} /></span>
                  <span className="eq-rl-rol-txt"><b>{borrador.nombre.trim() || 'Cola nueva'}</b><small>Sin guardar</small></span></button></li>
              )}
              {colas.map((c) => (
                <li key={c.id} role="option" aria-selected={!nueva && c.id === cola?.id}>
                  <button className="eq-rl-rol" onClick={() => { setNueva(false); setElegida(c.id); if (window.innerWidth < 960) requestAnimationFrame(() => document.querySelector('.eq-rl-detalle')?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }}>
                    <span className="eq-rl-rol-ico" aria-hidden><Inbox size={14} /></span>
                    <span className="eq-rl-rol-txt"><b>{c.nombre}</b><small>{resumenCola(c)}</small></span>
                    <span className="eq-rl-rol-der">
                      {c.sin_dueno > 0 && <Chip tono="ambar" titulo="Conversaciones abiertas sin dueño">{c.sin_dueno} sin dueño</Chip>}
                      <span className="eq-num" title={`${c.personas.length} personas`}><Users size={12} aria-hidden /> {c.personas.length}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="crm-tarjeta eq-rl-detalle" aria-label={`Cola ${borrador.nombre || 'nueva'}`}>
            <header className="eq-rl-det-cab">
              {editable
                ? <label className="eq-rl-nombre"><span className="eq-sr">Nombre de la cola</span>
                    <input value={borrador.nombre} maxLength={60} placeholder="Por ejemplo: Altas y trámites" autoFocus={nueva} onChange={(e) => poner({ nombre: e.target.value })} aria-label="Nombre de la cola" /></label>
                : <h2 className="eq-rl-nombre-fijo">{cola?.nombre}</h2>}
              <span className="eq-rl-det-chips">
                {(cola?.canales ?? borrador.canales).map((c) => <Chip key={c} tono={TONO_CANAL[c] ?? 'gris'}>{nombreDeCanal(c)}</Chip>)}
              </span>
            </header>
            {editable
              ? <label className="eq-campo eq-rl-que"><span>Para qué es</span>
                  <input value={borrador.descripcion ?? ''} maxLength={200} placeholder="Una línea: qué atiende esta cola" onChange={(e) => poner({ descripcion: e.target.value })} /></label>
              : cola?.descripcion && <p className="eq-rl-que-fijo">{cola.descripcion}</p>}

            {cola && !nueva && (
              <p className="cl-siguiente" role="status"><Zap size={14} aria-hidden />{textoSiguiente(cola, (u) => nombre(u))}</p>
            )}

            <h3 className="eq-rl-sub">Qué le llega</h3>
            <ul className="eq-rl-permisos">
              {CANALES.map((c) => {
                const I = ICONO_CANAL[c.canal]
                return (
                  <li key={c.canal}>
                    <label className="eq-rl-permiso cl-canal">
                      <input type="checkbox" checked={borrador.canales.includes(c.canal)} disabled={!editable || ocupado}
                        onChange={(e) => poner({ canales: e.target.checked ? [...borrador.canales, c.canal] : borrador.canales.filter((x) => x !== c.canal) })} />
                      <span><b><I size={13} aria-hidden /> {c.nombre}</b><small>{c.que}{c.canal === 'whatsapp' && cola && cola.reglas_whatsapp === 0 ? ' Hoy ninguna regla manda aquí.' : ''}</small></span>
                    </label>
                  </li>
                )
              })}
            </ul>
            {borrador.canales.includes('whatsapp') && q.data && !q.data.reparto_whatsapp && (
              <p className="eq-nota">El reparto del número de WhatsApp está apagado: se enciende, con sus reglas, en los ajustes del WhatsApp.</p>
            )}

            <h3 className="eq-rl-sub">Cómo reparte</h3>
            <span className="eq-rl-seg cl-seg" role="radiogroup" aria-label="Cómo reparte">
              {REPARTOS.map((o) => (
                <label key={o.valor} className={`eq-rl-seg-op${o.valor === borrador.reparto ? ' eq-rl-seg-on' : ''}${!editable || ocupado ? ' eq-rl-seg-off' : ''}`} title={o.que}>
                  <input type="radio" name="reparto" value={o.valor} checked={o.valor === borrador.reparto} disabled={!editable || ocupado} onChange={() => poner({ reparto: o.valor })} />
                  {o.nombre}
                </label>
              ))}
            </span>
            <p className="eq-nota">{REPARTOS.find((r) => r.valor === borrador.reparto)?.que} Nunca le llega nada a quien está en pausa, ausente, fuera de horario, sin acceso o al límite.</p>

            <div className="eq-campos-2 cl-campos">
              <label className="eq-campo"><span>Límite por persona</span>
                <input type="number" min={1} max={500} inputMode="numeric" disabled={!editable || ocupado} placeholder="Sin límite"
                  value={borrador.limite ?? ''} onChange={(e) => poner({ limite: e.target.value === '' ? null : Number(e.target.value) })} />
                <small className="eq-nota">Conversaciones abiertas y fichas nuevas de la semana.</small></label>
              <label className="eq-campo"><span>La encarga</span>
                <select className="eq-select" disabled={!editable || ocupado} value={borrador.encargado ?? ''} onChange={(e) => poner({ encargado: e.target.value || null })}>
                  <option value="">Nadie</option>
                  {personas.filter((p) => p.con_acceso).map((p) => <option key={p.user_id!} value={p.user_id!}>{p.nombre}</option>)}
                </select>
                <small className="eq-nota">Recibe lo que nadie puede atender y el aviso de lo que se queda sin contestar.</small></label>
              <label className="eq-campo"><span>Departamento</span>
                <select className="eq-select" disabled={!editable || ocupado} value={borrador.departamento_id ?? ''} onChange={(e) => poner({ departamento_id: e.target.value || null })}>
                  <option value="">De todo el despacho</option>
                  {departamentos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                </select></label>
            </div>

            <h3 className="eq-rl-sub">Quién está <span className="eq-num">{enBorrador.length}</span></h3>
            {enBorrador.length === 0 && <p className="eq-nota">Nadie todavía. {borrador.reparto === 'libre' ? 'Con «la coge quien llegue», lo ve todo el que pueda ver conversaciones sin dueño.' : 'Añade a quien atiende esta cola.'}</p>}
            <ul className="cl-gente">
              {enBorrador.map((x) => {
                const p = personas.find((y) => y.user_id === x.user_id)
                const e = estado(x.user_id)
                const mia = x.user_id === yo
                return (
                  <li key={x.user_id} className={`cl-persona${e?.pausa_at ? ' cl-persona-pausa' : ''}`}>
                    <button className="eq-rl-persona" onClick={() => p && alAbrirPersona(p.clave)} disabled={!p}>
                      <Cara persona={p ?? null} nombre={nombre(x.user_id)} tam={28} /><span>{nombre(x.user_id)}{mia ? ' (tú)' : ''}</span>
                    </button>
                    <span className="cl-persona-estado">
                      {e && (e.recibe ? <Chip tono="verde">Recibe</Chip> : <Chip tono={e.por_que_no === 'En pausa' ? 'ambar' : estaFuera(e) ? 'cielo' : 'gris'} titulo={estaFuera(e) ? 'Se pone sola con su horario y sus ausencias (Equipo › Horarios)' : undefined}>{e.por_que_no}</Chip>)}
                      {!e && <Chip tono="gris">Sin guardar</Chip>}
                      {e && <span className="eq-nota" title="Conversaciones abiertas y fichas nuevas de la semana">{e.carga} {e.carga === 1 ? 'abierta' : 'abiertas'}</span>}
                    </span>
                    {editable
                      ? <select className="eq-select cl-puede" aria-label={`Qué hace ${nombre(x.user_id)} en la cola`} value={x.puede} disabled={ocupado}
                          onChange={(ev) => ponerPersona(x.user_id, ev.target.value as Puede)}>
                          <option value="escribir">Atiende</option>
                          <option value="leer">Solo mira</option>
                        </select>
                      : <span className="eq-nota">{x.puede === 'escribir' ? 'Atiende' : 'Solo mira'}</span>}
                    {e && x.puede === 'escribir' && (editable || mia) && (
                      <button className="eq-boton eq-boton-chico" disabled={ocupado || sucio} onClick={() => pausa(e)} title={sucio ? 'Guarda antes los cambios' : undefined}>
                        {e.pausa_at ? <><Play size={13} aria-hidden />Volver a recibir</> : <><Pause size={13} aria-hidden />Pausar</>}
                      </button>
                    )}
                    {editable && (
                      <button className="eq-panel-cerrar-chico" aria-label={`Sacar a ${nombre(x.user_id)} de la cola`} title="Sacar de la cola" disabled={ocupado}
                        onClick={() => ponerPersona(x.user_id, null)}><X size={14} /></button>
                    )}
                  </li>
                )
              })}
            </ul>
            {editable && sinMeter.length > 0 && (
              <label className="eq-campo cl-anadir"><span>Añadir a la cola</span>
                <select className="eq-select" value={anadir} disabled={ocupado} onChange={(e) => { if (e.target.value) ponerPersona(e.target.value, 'escribir'); setAnadir('') }}>
                  <option value="">Elige una persona…</option>
                  {sinMeter.map((p) => <option key={p.user_id!} value={p.user_id!}>{p.nombre}{p.con_acceso ? '' : ' (sin acceso a Sumied)'}</option>)}
                </select></label>
            )}

            {fallo && <p className="eq-error" role="alert">{fallo}</p>}
            {problema && <p className="eq-error" role="alert">{problema}</p>}

            {editable && (
              <div className="eq-rl-pie">
                {cola && !nueva && !sucio && (
                  <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={quitar}><Trash2 size={13} aria-hidden />Quitar cola</button>
                )}
                {sucio && <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => { if (nueva) setNueva(false); else setBorrador(datosDe(cola)) }}>Descartar</button>}
                {sucio && <button className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado || !!problema} onClick={guardar}><Check size={13} aria-hidden />{ocupado ? 'Guardando…' : nueva ? 'Crear cola' : 'Guardar cambios'}</button>}
              </div>
            )}
            {!puedo && <p className="eq-nota">Solo el administrador de Nexo monta las colas. Tú puedes pausarte en las tuyas.</p>}
          </section>
        </div>
      )}
      {fallo && colas.length === 0 && !nueva && <p className="eq-error" role="alert">{fallo}</p>}
    </>
  )
}

