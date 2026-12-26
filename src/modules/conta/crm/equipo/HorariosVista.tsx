// src/modules/conta/crm/equipo/HorariosVista.tsx
//
// CRM19 · La pestaña «Horarios» de «Equipo» (módulo 2 del mapa del CRM, PR 5). Arriba, los totales (quién está fuera
// ahora, ausencias que vienen, el horario del despacho y quién tiene uno propio). A la izquierda, quién está fuera y
// las ausencias (ahora, las que vienen y las pasadas, ninguna escondida), con «Nueva ausencia»: quién, qué, de qué día a
// qué día y quién le cubre. A la derecha, el horario de la semana del despacho o de una persona, por tramos (jornada
// partida = dos tramos). La base hace el resto: quien está fuera no recibe nada de las colas (la pausa se pone sola), y
// lo suyo le llega también a su suplente, que ve lo de quien cubre mientras dura la ausencia. Quien no administra el
// CRM lo ve todo y cambia solo lo suyo. Todo se deshace.
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, CalendarOff, CalendarPlus, Check, Clock, Moon, Plus, Trash2, UserCheck, Users, X } from 'lucide-react'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { guardarAusencia, guardarHorario, leerHorarios, quitarAusencia, volverAusencia } from '@/modules/conta/crm/equipo/api'
import {
  DIAS, JORNADA_DE_SERIE, TIPOS, dias, hora, horasSemana, nombreDeTipo, normalHora, ordenFuera, periodo, porCuando, problemaDeAusencia,
  problemaDeHorario, resumenHorario, tonoDeTipo, type Ausencia, type DatosAusencia, type Tramo,
} from '@/modules/conta/crm/equipo/horarios'
import type { AvisoEquipo } from '@/modules/conta/crm/equipo/DepartamentosVista'
import { Chip, Total, Vacio } from '@/modules/conta/crm/piel/Piel'

const ZONAS = [{ zona: 'Europe/Madrid', nombre: 'Península y Baleares' }, { zona: 'Atlantic/Canary', nombre: 'Canarias' }]

export default function HorariosVista({ cuenta, equipo, alAbrirPersona, alAviso }: {
  cuenta: string; equipo: readonly PersonaEquipo[]
  alAbrirPersona: (clave: string) => void; alAviso: (a: AvisoEquipo | null) => void
}) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'horarios'], staleTime: 30_000, refetchInterval: 5 * 60_000, queryFn: () => leerHorarios(cuenta) })
  const h = q.data
  const puedo = h?.puede_cambiar === true
  const yo = h?.yo ?? null
  const hoy = h?.hoy ?? new Date().toISOString().slice(0, 10)
  const personas = useMemo(() => equipo.filter((p) => p.grupo === 'equipo' && p.user_id && p.con_acceso), [equipo])
  const persona = (u: string | null | undefined) => personas.find((p) => p.user_id === u) ?? equipo.find((p) => p.user_id === u) ?? null
  const nombre = (u: string | null | undefined) => persona(u)?.nombre ?? 'alguien sin ficha'
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  // La ausencia que se está escribiendo (null = ninguna; id null = nueva).
  const [aus, setAus] = useState<{ id: string | null; d: DatosAusencia } | null>(null)
  // De quién es el horario que se ve a la derecha ('' = el despacho) y su borrador.
  const [de, setDe] = useState('')
  const guardado: Tramo[] = useMemo(() => (de ? h?.propios[de] : h?.despacho) ?? [], [de, h])
  const [borrador, setBorrador] = useState<Tramo[] | null>(null)
  const [zona, setZona] = useState<string | null>(null)
  const tramos = borrador ?? guardado

  async function hacer<T>(f: () => Promise<T>, aviso: (r: T) => AvisoEquipo | null) {
    setOcupado(true); setFallo(null)
    try {
      const r = await f()
      await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'horarios'] })
      void qc.invalidateQueries({ queryKey: ['crm', cuenta, 'colas'] })
      alAviso(aviso(r))
      return r
    } catch (e) { setFallo((e as Error).message); return null } finally { setOcupado(false) }
  }

  if (q.isError) return <p className="eq-error" role="alert">No se han podido leer los horarios: {(q.error as Error).message}</p>
  if (q.isLoading || !h) return <p className="eq-nota">Cargando los horarios…</p>

  const fuera = ordenFuera(h.fuera)
  const ausentes = fuera.filter((f) => f.motivo !== 'horario')
  const bloques = porCuando(h.ausencias, hoy)
  const proximas = bloques.vienen.filter((a) => a.desde <= sumarDias(hoy, 30))
  const conPropio = Object.keys(h.propios).length
  const puedoEste = puedo || (!!de && de === yo)
  const sucio = borrador !== null || (zona !== null && zona !== h.zona)
  const problemaH = borrador ? problemaDeHorario(borrador) : null

  const nuevaAusencia = (userId: string | null) => {
    setFallo(null)
    setAus({ id: null, d: { user_id: userId, tipo: userId === null ? 'festivo' : 'vacaciones', desde: hoy, hasta: hoy, suplente: null, nota: null } })
  }
  const guardarAus = () => {
    if (!aus) return
    const { id, d } = aus
    void hacer(() => guardarAusencia(cuenta, id, { ...d, hasta: d.hasta || d.desde }), (r) => ({
      texto: r.texto,
      deshacer: r.antes
        ? () => void hacer(() => guardarAusencia(cuenta, r.id, r.antes!), () => ({ texto: 'Deshecho: la ausencia vuelve a como estaba.' }))
        : () => void hacer(() => quitarAusencia(cuenta, r.id), () => ({ texto: 'Deshecho: la ausencia nueva se ha quitado.' })),
    })).then((r) => { if (r) setAus(null) })
  }
  const quitarAus = (a: Ausencia) => void hacer(() => quitarAusencia(cuenta, a.id), (r) => ({
    texto: r.texto, deshacer: () => void hacer(() => volverAusencia(cuenta, a.id), (x) => ({ texto: x.texto })),
  })).then((r) => { if (r) setAus(null) })

  const guardarH = (lista: Tramo[]) => {
    const antes = guardado; const zonaAntes = h.zona
    void hacer(() => guardarHorario(cuenta, de || null, lista, de ? null : zona), (r) => ({
      texto: r.texto,
      deshacer: () => void hacer(() => guardarHorario(cuenta, de || null, antes, de ? null : zonaAntes), () => ({ texto: 'Deshecho: el horario vuelve a como estaba.' })),
    })).then((r) => { if (r) { setBorrador(null); setZona(null) } })
  }
  const elegirDe = (u: string) => { setDe(u); setBorrador(null); setZona(null); setFallo(null) }
  const ponerTramo = (i: number, t: Partial<Tramo>) => setBorrador(tramos.map((x, j) => (j === i ? { ...x, ...t } : x)))
  const quitarTramo = (i: number) => setBorrador(tramos.filter((_, j) => j !== i))
  const anadirTramo = (dia: number) => {
    const del = tramos.filter((t) => t.dia === dia).sort((a, b) => a.hasta.localeCompare(b.hasta))
    const ult = del[del.length - 1]
    setBorrador([...tramos, ult ? { dia, desde: ult.hasta === '14:00' ? '15:00' : ult.hasta, hasta: '18:00' } : { dia, desde: '09:00', hasta: '14:00' }])
  }
  const sinHorario = (de ? !h.propios[de] : h.despacho.length === 0) && borrador === null
  const editando = puedoEste && borrador !== null

  return (
    <>
      <section className="crm-totales" aria-label="Resumen de horarios y ausencias">
        <Total icono={CalendarOff} color="rosa" etiqueta="Fuera ahora" cifra={fuera.length}
          sub={`${ausentes.length} ${ausentes.length === 1 ? 'ausente' : 'ausentes'} · ${fuera.length - ausentes.length} fuera de horario`} />
        <Total icono={CalendarClock} color="violeta" etiqueta="Ausencias que vienen" cifra={proximas.length} sub="en los próximos 30 días" />
        <Total icono={Clock} color="azul" etiqueta="Horario del despacho" cifra={h.despacho.length ? `${horasSemana(h.despacho)} h` : '—'}
          sub={h.despacho.length ? 'a la semana' : 'sin horario: siempre en horario'} alAbrir={() => elegirDe('')} />
        <Total icono={Users} color="verde" etiqueta="Con horario propio" cifra={conPropio} sub="el resto sigue el del despacho" />
      </section>

      <div className="eq-rl hr">
        <section className="crm-tarjeta eq-rl-lista hr-izq" aria-label="Ausencias">
          <header className="eq-rl-cab">
            <div><h2 className="eq-rl-titulo">Quién está fuera</h2>
              <p className="eq-nota">Quien está fuera no recibe nada de las colas. Lo suyo le llega también a su suplente.</p></div>
            {!aus && (puedo || yo) && (
              <button className="eq-boton eq-boton-chico eq-boton-accion" onClick={() => nuevaAusencia(puedo ? '' : yo)}><CalendarPlus size={14} aria-hidden />Nueva ausencia</button>
            )}
          </header>

          {aus && (
            <EditorAusencia aus={aus} poner={(d) => setAus({ ...aus, d: { ...aus.d, ...d } })} puedo={puedo} yo={yo} personas={personas}
              problema={aus.d.user_id === '' ? 'Elige quién falta.' : problemaDeAusencia(aus.d, h.ausencias, aus.id)} ocupado={ocupado} fallo={fallo}
              alGuardar={guardarAus} alCancelar={() => { setAus(null); setFallo(null) }}
              alQuitar={aus.id ? () => { const a = h.ausencias.find((x) => x.id === aus.id); if (a) quitarAus(a) } : undefined} />
          )}

          {fuera.length === 0 && <p className="hr-todos"><UserCheck size={15} aria-hidden />Ahora mismo está todo el equipo.</p>}
          {fuera.length > 0 && (
            <ul className="hr-fuera">
              {fuera.map((f) => {
                const p = persona(f.user_id)
                return (
                  <li key={f.user_id}>
                    <button className="eq-rl-persona" onClick={() => p && alAbrirPersona(p.clave)} disabled={!p}>
                      <Cara persona={p} nombre={nombre(f.user_id)} tam={28} /><span>{nombre(f.user_id)}{f.user_id === yo ? ' (tú)' : ''}</span>
                    </button>
                    <span className="hr-fuera-que">
                      {f.motivo === 'horario'
                        ? <Chip tono="gris" icono={Moon}>Fuera de horario</Chip>
                        : <Chip tono={f.tipo ? tonoDeTipo(f.tipo) : 'ambar'}>{f.texto}</Chip>}
                      {f.cubre && <span className="eq-nota">le cubre {nombre(f.cubre)}</span>}
                      {f.motivo === 'ausencia' && !f.cubre && <span className="eq-nota">sin suplente</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          {(['ahora', 'vienen', 'pasadas'] as const).map((b) => {
            const lista = bloques[b]
            if (lista.length === 0 && b !== 'vienen') return null
            return (
              <div key={b} className="hr-bloque">
                <h3 className="eq-rl-sub">{b === 'ahora' ? 'Ahora' : b === 'vienen' ? 'Las que vienen' : 'Pasadas (últimos 30 días)'} <span className="eq-num">{lista.length}</span></h3>
                {lista.length === 0 && <p className="eq-nota">No hay ninguna apuntada.</p>}
                <ul className="hr-ausencias">
                  {lista.map((a) => {
                    const mia = a.user_id === yo
                    const toca = puedo || mia
                    return (
                      <li key={a.id} className={b === 'pasadas' ? 'hr-pasada' : undefined}>
                        <button className="hr-ausencia" disabled={!toca || ocupado} title={toca ? 'Cambiar o quitar' : undefined}
                          onClick={() => { setFallo(null); setAus({ id: a.id, d: { user_id: a.user_id, tipo: a.tipo, desde: a.desde, hasta: a.hasta, suplente: a.suplente, nota: a.nota } }) }}>
                          {a.user_id ? <Cara persona={persona(a.user_id)} nombre={nombre(a.user_id)} tam={28} /> : <span className="hr-cerrado" aria-hidden><CalendarOff size={14} /></span>}
                          <span className="hr-ausencia-txt">
                            <b>{a.user_id ? nombre(a.user_id) : 'Todo el despacho'}{mia ? ' (tú)' : ''}</b>
                            <small>{periodo(a.desde, a.hasta, hoy)} · {dias(a.desde, a.hasta)} {dias(a.desde, a.hasta) === 1 ? 'día' : 'días'}
                              {a.suplente ? ` · le cubre ${nombre(a.suplente)}` : ''}{a.nota ? ` · ${a.nota}` : ''}</small>
                          </span>
                          <Chip tono={tonoDeTipo(a.tipo)}>{nombreDeTipo(a.tipo)}</Chip>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
          {puedo && !aus && <button className="eq-boton eq-boton-chico hr-cerrar" onClick={() => nuevaAusencia(null)}><CalendarOff size={13} aria-hidden />Cerrar el despacho un día (festivo)</button>}
          {fallo && !aus && <p className="eq-error" role="alert">{fallo}</p>}
        </section>

        <section className="crm-tarjeta eq-rl-detalle hr-der" aria-label="Horario de la semana">
          <header className="eq-rl-det-cab">
            <h2 className="eq-rl-nombre-fijo">Horario</h2>
            <label className="hr-de"><span className="eq-sr">De quién es el horario</span>
              <select className="eq-select" value={de} onChange={(e) => elegirDe(e.target.value)} aria-label="De quién es el horario">
                <option value="">Del despacho</option>
                {personas.map((p) => <option key={p.user_id!} value={p.user_id!}>{p.nombre}{h.propios[p.user_id!] ? ' · propio' : ''}{p.user_id === yo ? ' (tú)' : ''}</option>)}
              </select></label>
          </header>
          <p className="eq-nota">
            {de
              ? (h.propios[de] ? `${nombre(de)} tiene horario propio, que manda sobre el del despacho.` : `${nombre(de)} sigue el del despacho (${resumenHorario(h.despacho)}).`)
              : 'Fuera de este horario nadie recibe nada de las colas, salvo quien tenga uno propio. Si no hay nadie en horario (de noche), se reparte igual y lo ven al empezar.'}
          </p>

          {sinHorario && (
            <Vacio icono={Clock} titulo={de ? 'Sin horario propio' : 'El despacho no tiene horario'}>
              {de ? 'Le vale el del despacho. Ponle uno propio si trabaja otras horas (media jornada, turno de tarde).' : 'Sin horario, todos cuentan siempre como en horario, como hasta ahora.'}
              {puedoEste && <><br /><button className="eq-boton eq-boton-accion cl-vacio-boton" onClick={() => setBorrador([...(de && h.despacho.length ? h.despacho : JORNADA_DE_SERIE)])}>
                <Plus size={14} aria-hidden />{de ? 'Ponerle horario propio' : 'Poner horario (L–V, 9 a 14 y 15 a 18)'}</button></>}
            </Vacio>
          )}

          {!sinHorario && (
            <ul className="hr-semana">
              {DIAS.map((d) => {
                const del = tramos.map((t, i) => ({ t, i })).filter((x) => x.t.dia === d.dia).sort((a, b) => a.t.desde.localeCompare(b.t.desde))
                return (
                  <li key={d.dia} className={`hr-dia${del.length ? '' : ' hr-dia-libre'}`}>
                    <span className="hr-dia-nombre">{d.largo}</span>
                    <span className="hr-tramos">
                      {del.length === 0 && <span className="eq-nota">Libre</span>}
                      {del.map(({ t, i }) => editando
                        ? (
                          <span key={i} className="hr-tramo">
                            <Hora valor={t.desde} etiqueta={`${d.largo}, desde`} ocupado={ocupado} alCambiar={(v) => ponerTramo(i, { desde: v })} />
                            <span aria-hidden>–</span>
                            <Hora valor={t.hasta} etiqueta={`${d.largo}, hasta`} ocupado={ocupado} alCambiar={(v) => ponerTramo(i, { hasta: v })} />
                            <button className="eq-panel-cerrar-chico" aria-label={`Quitar el tramo de ${d.largo} de ${hora(t.desde)} a ${hora(t.hasta)}`} title="Quitar este tramo" disabled={ocupado} onClick={() => quitarTramo(i)}><X size={13} /></button>
                          </span>
                        )
                        : <Chip key={i} tono="azul">{hora(t.desde)}–{hora(t.hasta)}</Chip>)}
                    </span>
                    {editando && del.length < 3 && (
                      <button className="eq-boton eq-boton-chico hr-anadir" disabled={ocupado} onClick={() => anadirTramo(d.dia)}>
                        <Plus size={13} aria-hidden />{del.length ? 'Otro tramo' : 'Trabaja'}</button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          {!sinHorario && <p className="hr-resumen"><Clock size={14} aria-hidden />{resumenHorario(tramos)}</p>}

          {!de && editando && (
            <label className="eq-campo hr-zona"><span>Zona horaria</span>
              <select className="eq-select" value={zona ?? h.zona} disabled={ocupado} onChange={(e) => setZona(e.target.value)}>
                {ZONAS.some((z) => z.zona === h.zona) ? null : <option value={h.zona}>{h.zona}</option>}
                {ZONAS.map((z) => <option key={z.zona} value={z.zona}>{z.nombre}</option>)}
              </select></label>
          )}

          {fallo && !aus && <p className="eq-error" role="alert">{fallo}</p>}
          {problemaH && <p className="eq-error" role="alert">{problemaH}</p>}
          {puedoEste && (
            <div className="eq-rl-pie">
              {!sucio && !sinHorario && <button className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado} onClick={() => setBorrador([...guardado])}><Clock size={13} aria-hidden />Cambiar horario</button>}
              {!sucio && de && h.propios[de] && <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => guardarH([])}><Trash2 size={13} aria-hidden />Volver al del despacho</button>}
              {!sucio && !de && h.despacho.length > 0 && <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => guardarH([])}><Trash2 size={13} aria-hidden />Quitar el horario</button>}
              {sucio && <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => { setBorrador(null); setZona(null); setFallo(null) }}>Descartar</button>}
              {sucio && <button className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado || !!problemaH} onClick={() => guardarH(tramos)}><Check size={13} aria-hidden />{ocupado ? 'Guardando…' : 'Guardar horario'}</button>}
            </div>
          )}
          {!puedo && <p className="eq-nota">El administrador de Nexo pone el horario del despacho y el de los demás. El tuyo y tus ausencias, los cambias tú.</p>}
        </section>
      </div>
    </>
  )
}

function EditorAusencia({ aus, poner, puedo, yo, personas, problema, ocupado, fallo, alGuardar, alCancelar, alQuitar }: {
  aus: { id: string | null; d: DatosAusencia }; poner: (d: Partial<DatosAusencia>) => void; puedo: boolean; yo: string | null
  personas: readonly PersonaEquipo[]; problema: string | null; ocupado: boolean; fallo: string | null
  alGuardar: () => void; alCancelar: () => void; alQuitar?: () => void
}) {
  const { d } = aus
  const despacho = d.user_id === null
  const DESPACHO = '__despacho'
  return (
    <div className="hr-editor" role="group" aria-label={aus.id ? 'Cambiar la ausencia' : 'Nueva ausencia'}>
      <div className="eq-campos-2">
        <label className="eq-campo"><span>Quién</span>
          <select className="eq-select" value={d.user_id ?? DESPACHO} disabled={!puedo || ocupado}
            onChange={(e) => { const u = e.target.value === DESPACHO ? null : e.target.value; poner({ user_id: u, tipo: u === null ? 'festivo' : (d.tipo === 'festivo' ? 'vacaciones' : d.tipo), suplente: u ? d.suplente : null }) }}>
            {d.user_id === '' && <option value="">Elige una persona…</option>}
            {puedo && <option value={DESPACHO}>Todo el despacho (cerrado)</option>}
            {personas.filter((p) => puedo || p.user_id === yo).map((p) => <option key={p.user_id!} value={p.user_id!}>{p.nombre}{p.user_id === yo ? ' (tú)' : ''}</option>)}
          </select></label>
        {!despacho && (
          <label className="eq-campo"><span>Le cubre</span>
            <select className="eq-select" value={d.suplente ?? ''} disabled={ocupado} onChange={(e) => poner({ suplente: e.target.value || null })}>
              <option value="">Nadie (sus avisos le esperan)</option>
              {personas.filter((p) => p.user_id !== d.user_id).map((p) => <option key={p.user_id!} value={p.user_id!}>{p.nombre}</option>)}
            </select></label>
        )}
      </div>
      {!despacho && (
        <span className="eq-rl-seg" role="radiogroup" aria-label="Tipo de ausencia">
          {TIPOS.filter((t) => t.tipo !== 'festivo').map((t) => (
            <label key={t.tipo} className={`eq-rl-seg-op${t.tipo === d.tipo ? ' eq-rl-seg-on' : ''}`}>
              <input type="radio" name="tipo-ausencia" checked={t.tipo === d.tipo} disabled={ocupado} onChange={() => poner({ tipo: t.tipo })} />{t.nombre}
            </label>
          ))}
        </span>
      )}
      <div className="eq-campos-2">
        <label className="eq-campo"><span>Desde</span>
          <input type="date" value={d.desde} disabled={ocupado} onChange={(e) => poner({ desde: e.target.value, hasta: d.hasta && d.hasta < e.target.value ? e.target.value : d.hasta })} /></label>
        <label className="eq-campo"><span>Hasta (incluido)</span>
          <input type="date" value={d.hasta} min={d.desde} disabled={ocupado} onChange={(e) => poner({ hasta: e.target.value })} /></label>
      </div>
      <label className="eq-campo"><span>{despacho ? 'Por qué cierra' : 'Nota'}</span>
        <input value={d.nota ?? ''} maxLength={200} disabled={ocupado} placeholder={despacho ? 'Por ejemplo: Navidad' : 'Opcional: lo que deba saber quien le cubre'} onChange={(e) => poner({ nota: e.target.value || null })} /></label>
      {!despacho && d.suplente && <p className="eq-nota">Mientras dure, a quien le cubre le llegan sus avisos y ve sus fichas, tareas y conversaciones.</p>}
      {despacho && <p className="eq-nota">Con el despacho cerrado nadie recibe nada de las colas; lo que entre va a quien encarga cada cola.</p>}
      {(fallo || (problema && d.user_id !== '')) && <p className="eq-error" role="alert">{fallo ?? problema}</p>}
      <div className="eq-rl-pie">
        {alQuitar && <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={alQuitar}><Trash2 size={13} aria-hidden />Quitar ausencia</button>}
        <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={alCancelar}>Cancelar</button>
        <button className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado || !!problema} onClick={alGuardar}><Check size={13} aria-hidden />{ocupado ? 'Guardando…' : aus.id ? 'Guardar cambios' : 'Apuntar ausencia'}</button>
      </div>
    </div>
  )
}

// Las horas, de cuarto en cuarto (y 23:59 para «hasta el final del día»), en 24 h: igual en todos los navegadores.
const HORAS = [...Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`), '23:59']

function Hora({ valor, etiqueta, ocupado, alCambiar }: { valor: string; etiqueta: string; ocupado: boolean; alCambiar: (v: string) => void }) {
  const v = normalHora(valor) ?? valor
  return (
    <select className="hr-hora" value={v} disabled={ocupado} aria-label={etiqueta} onChange={(e) => alCambiar(e.target.value)}>
      {!HORAS.includes(v) && <option value={v}>{hora(v)}</option>}
      {HORAS.map((x) => <option key={x} value={x}>{hora(x)}</option>)}
    </select>
  )
}

function sumarDias(f: string, n: number): string {
  const d = new Date(`${f}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}
