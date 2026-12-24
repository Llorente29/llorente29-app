// src/modules/conta/crm/embudos/clientes/Citas.tsx
//
// EMB11 · Embudos › Citas, en tres pestañas: la semana del despacho (se pulsa un hueco y se pone; se pulsa una y se cambia), las agendas que
// se reservan desde un enlace, y mi calendario: ver mis citas en Google, Outlook o el iPhone, y que Sumied sepa cuándo estoy ocupado.
// Las agendas las cambia un administrador del CRM; el enlace lo copia cualquiera, y el calendario de cada uno es solo suyo.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ChevronLeft, ChevronRight, Copy, ExternalLink, Plus, Trash2, X } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import { diaMadrid } from '@/modules/conta/crm/tareas/modelo'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import {
  agendaDe, agendaNueva, cabenEnLaSemana, DIAS, diaDeSemana, faltaEnAgenda, horaMadrid, lunesDe, momento, nombreSemana, paraGuardarAgenda, semana, semanaMas, SITIOS, urlAgenda, type Agenda, type BorradorAgenda, type Cita, type Sitio, type Tramo,
} from './citas'
import type { PasoDestino } from './Formularios'
import PonerCita from './PonerCita'
import type { EmpresaCobro } from './presupuesto'

interface Props {
  cuenta: string; esAdmin: boolean; yo: string | null; personas: PersonaChat[]; pasos: readonly PasoDestino[]
  /** 'semana', 'agendas', 'calendario', 'nueva' o el id de la agenda que se edita. */
  cual: string; abrir: (cual: string | null) => void; hacer: Hacer; ocupado: boolean; abrirFicha: (id: string) => void
}
const PESTANAS = [['semana', 'Semana'], ['agendas', 'Agendas para reservar'], ['calendario', 'Mi calendario']] as const

export default function Citas(p: Props) {
  const { cuenta, cual, abrir } = p
  const agendasQ = useQuery({ queryKey: ['crm', cuenta, 'agendas'], queryFn: () => api.leerAgendas(cuenta) })
  const agenda = agendasQ.data?.find((x) => x.id === cual) ?? null
  const releer = async () => { await agendasQ.refetch() }
  if (p.esAdmin && (cual === 'nueva' || agenda)) return <EditorAgenda key={cual} {...p} g={agenda} releer={releer} />
  const pestana = PESTANAS.find(([k]) => k === cual)?.[0] ?? 'semana'
  return (
    <div className="ede">
      <header className="cln-cab"><div className="cln-cab-linea">
        <button type="button" className="tar-icono tf-cuadro" aria-label="Volver a Embudos" title="Volver a Embudos" onClick={() => abrir(null)}><ArrowLeft size={17} /></button><h1 className="for-titulo">Citas</h1>
        {pestana === 'agendas' && p.esAdmin && <button type="button" className="tar-boton principal" disabled={!p.pasos.length} onClick={() => abrir('nueva')}><Plus size={15} aria-hidden />Nueva agenda</button>}
      </div>
      <div className="cln-modos" role="tablist" aria-label="Qué se ve de las citas">{PESTANAS.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={pestana === k} aria-pressed={pestana === k} onClick={() => abrir(k)}>{n}</button>)}</div></header>
      {pestana === 'semana' && <Semana {...p} />}
      {pestana === 'agendas' && <Agendas {...p} agendas={agendasQ.data} error={agendasQ.error} releer={releer} />}
      {pestana === 'calendario' && <MiCalendario {...p} />}
    </div>
  )
}

const ALTO_HORA = 56

function Semana({ cuenta, yo, personas, hacer, ocupado, abrirFicha }: Props) {
  const hoy = diaMadrid(new Date())
  const [lunes, setLunes] = useState(() => lunesDe(hoy))
  const [quien, setQuien] = useState('')
  const [poner, setPoner] = useState<{ dia: string; hora: string } | { cita: Cita } | null>(null)
  const q = useQuery({ queryKey: ['crm', cuenta, 'citas', lunes], queryFn: () => api.leerCitas(cuenta, momento(lunes, '00:00'), momento(semanaMas(lunes, 1), '00:00')), placeholderData: (x) => x, refetchInterval: 60_000 })
  const citas = (q.data ?? []).filter((c) => !quien || c.user_id === quien), { dias, primera, ultima } = semana(lunes, citas), anuladas = citas.filter((c) => c.anulada_at)
  const horas = Array.from({ length: ultima - primera }, (_, i) => primera + i), nombre = (u: string) => (u === yo ? 'conmigo' : `con ${personas.find((x) => x.user_id === u)?.nombre ?? 'otra persona'}`)
  return <>
    <div className="cit-mandos">
      <button type="button" className="tar-icono tf-cuadro" aria-label="Semana anterior" onClick={() => setLunes(semanaMas(lunes, -1))}><ChevronLeft size={16} /></button>
      <button type="button" className="tar-icono tf-cuadro" aria-label="Semana siguiente" onClick={() => setLunes(semanaMas(lunes, 1))}><ChevronRight size={16} /></button>
      <h2>{nombreSemana(lunes)}</h2>
      {lunes !== lunesDe(hoy) && <button type="button" className="tar-boton" onClick={() => setLunes(lunesDe(hoy))}>Hoy</button>}
      <select className="tar-select" aria-label="De quién" value={quien} onChange={(e) => setQuien(e.target.value)}><option value="">Todo el equipo</option>{yo && <option value={yo}>Solo las mías</option>}{personas.filter((x) => x.user_id !== yo).map((x) => <option key={x.user_id} value={x.user_id}>{x.nombre}</option>)}</select>
      <button type="button" className="tar-boton principal" onClick={() => setPoner({ dia: hoy >= lunes && hoy < semanaMas(lunes, 1) ? hoy : lunes, hora: '10:00' })}><Plus size={15} aria-hidden />Poner una cita</button>
    </div>
    {q.isError && <div className="tar-aviso ede-nota" data-tono="falta" role="alert">{(q.error as Error).message}</div>}
    <div className="cit-semana" style={{ '--dias': dias.length, '--horas': horas.length } as React.CSSProperties}>
      <div className="cit-horas" aria-hidden>{horas.map((h) => <span key={h}>{h}:00</span>)}</div>
      {dias.map((d) => (
        <section key={d.dia} className="cit-dia" aria-label={`${DIAS[diaDeSemana(d.dia) - 1]} ${Number(d.dia.slice(8))}`} data-hoy={d.dia === hoy}>
          <h3>{DIAS[diaDeSemana(d.dia) - 1]} <b>{Number(d.dia.slice(8))}</b></h3>
          <div>
            {horas.map((h) => <button key={h} type="button" className="cit-hueco" disabled={d.dia < hoy} aria-label={`Poner una cita el ${DIAS[diaDeSemana(d.dia) - 1]} a las ${h}:00`} onClick={() => setPoner({ dia: d.dia, hora: `${String(h).padStart(2, '0')}:00` })} />)}
            {d.citas.map((x) => <button key={x.cita.id} type="button" className="cit-una" data-corta={x.alto < 50} data-pasada={new Date(x.cita.hasta) < new Date()} data-origen={x.cita.origen} title={`${x.cita.titulo}, ${horaMadrid(x.cita.desde)}, ${nombre(x.cita.user_id)}`}
              style={{ top: ((x.arriba - primera * 60) * ALTO_HORA) / 60, height: Math.max((x.alto * ALTO_HORA) / 60, 26) - 2, left: `${(100 * x.columna) / x.columnas}%`, width: `calc(${100 / x.columnas}% - 3px)` }} onClick={() => setPoner({ cita: x.cita })}>
              <b>{x.cita.titulo}</b><span>{horaMadrid(x.cita.desde)}, {nombre(x.cita.user_id)}</span></button>)}
          </div>
        </section>
      ))}
    </div>
    {q.isSuccess && !citas.length && <p className="tar-gris ede-nota">Ninguna cita esta semana. Pulsa un hueco para poner una, o manda el enlace de una agenda para que el cliente elija.</p>}
    {anuladas.length > 0 && <p className="tar-gris ede-nota">Anuladas esta semana: {anuladas.map((c) => `${c.titulo} (${DIAS[diaDeSemana(diaMadrid(new Date(c.desde))) - 1]} ${horaMadrid(c.desde)}${c.anulada_por === 'cliente' ? ', el cliente' : ''})`).join(', ')}.</p>}
    {poner && <PonerCita key={'cita' in poner ? poner.cita.id : `${poner.dia}${poner.hora}`} cuenta={cuenta} yo={yo} personas={personas} hacer={hacer} ocupado={ocupado} cerrar={() => setPoner(null)} alAcabar={() => q.refetch()} abrirFicha={abrirFicha} {...poner} />}
  </>
}

const copiarCon = (hacer: Hacer) => (texto: string, dicho: string) => void hacer(async () => {
  try { await navigator.clipboard.writeText(texto) } catch { throw new Error('El navegador no ha dejado copiarlo. Ábrelo y copia la dirección.') }
  return dicho
})

function Agendas({ cuenta, esAdmin, personas, pasos, abrir, hacer, ocupado, agendas, error, releer }: Props & { agendas: Agenda[] | undefined; error: Error | null; releer: () => Promise<void> }) {
  const copiar = copiarCon(hacer)
  if (error) return <div className="tar-aviso ede-nota" data-tono="falta" role="alert">{error.message}</div>
  if (!agendas) return <p className="tar-gris ede-nota">Abriendo las agendas…</p>
  if (!agendas.length) return <section className="cln-tarjeta for-vacio"><h2>Que el cliente elija la hora</h2><p>Dices cuánto dura, con quién y qué horas. El cliente abre el enlace, ve los huecos libres de verdad y se apunta. Tú lo ves aquí, en tu calendario y en su ficha.</p>
    {esAdmin ? <button type="button" className="tar-boton principal" disabled={!pasos.length} onClick={() => abrir('nueva')}>Crear la primera</button> : <p className="tar-gris">Las crea un administrador del despacho.</p>}</section>
  return <ul className="for-lista">{agendas.map((g) => {
    const url = urlAgenda(window.location.origin, g.token), con = g.personas.map((u) => personas.find((x) => x.user_id === u)?.nombre).filter(Boolean)
    return (
      <li key={g.id} className="cln-tarjeta" data-apagada={!g.activa}>
        <div className="for-cab"><div><h2>{g.nombre}</h2><p className="tar-gris">{g.minutos} minutos, {SITIOS.find((s) => s.clave === g.sitio)!.nombre.toLowerCase()} · {g.citas === 1 ? '1 cita' : `${g.citas} citas`}</p></div>
          {esAdmin && <input type="checkbox" role="switch" className="ede-switch" aria-label={`${g.nombre}: abierta`} title={g.activa ? 'Abierta' : 'Cerrada'} checked={g.activa} disabled={ocupado} onChange={(e) => { const activa = e.target.checked; void hacer(async () => {
            await api.guardarAgenda(cuenta, paraGuardarAgenda({ ...agendaDe(g), activa }, () => g.embudo_id, window.location.origin)); await releer(); return activa ? `«${g.nombre}» vuelve a estar abierta.` : `«${g.nombre}» está cerrada: nadie puede reservar. Las citas puestas siguen.` }) }} />}</div>
        <p>{con.length ? `Con ${con.join(', ')}.` : <span className="ede-ojo">Ya no está ninguna de sus personas. Edítala.</span>}</p>
        <div className="for-botones"><button type="button" className="tar-boton" disabled={!g.activa} onClick={() => copiar(url, `Enlace de «${g.nombre}» copiado.`)}><Copy size={14} aria-hidden />Copiar enlace</button>
          <a className="tar-boton" href={url} target="_blank" rel="noopener"><ExternalLink size={14} aria-hidden />Verla</a>{esAdmin && <button type="button" className="tar-boton" onClick={() => abrir(g.id)}>Editar</button>}</div>
      </li>
    )
  })}</ul>
}

function EditorAgenda(p: Props & { g: Agenda | null; releer: () => Promise<void> }) {
  const empresasQ = useQuery({ queryKey: ['crm', p.cuenta, 'presupuesto-formas'], queryFn: () => api.leerFormas(p.cuenta), staleTime: 60_000 })
  if (empresasQ.isError) return <div className="tar crm-cuerpo"><div className="tar-aviso" data-tono="falta" role="alert">{(empresasQ.error as Error).message}</div><button type="button" className="tar-boton" onClick={() => p.abrir('agendas')}>Volver</button></div>
  if (!empresasQ.data || !p.pasos.length) return <p className="tar-gris" style={{ padding: 24 }}>Abriendo…</p>
  return <FormAgenda {...p} empresas={empresasQ.data} />
}

function FormAgenda({ cuenta, yo, personas, pasos, abrir, hacer, ocupado, g, releer, empresas }: Props & { g: Agenda | null; releer: () => Promise<void>; empresas: EmpresaCobro[] }) {
  const [inicial] = useState<BorradorAgenda>(() => (g ? agendaDe(g) : agendaNueva(empresas[0]?.id ?? '', pasos[0].id, yo)))
  const [b, setB] = useState(inicial)
  const [aviso, setAviso] = useState<string | null>(null)
  const [saliendo, setSaliendo] = useState(false)
  const [quitando, setQuitando] = useState(false)
  const poner = (c: Partial<BorradorAgenda>) => { setB({ ...b, ...c }); setAviso(null); setSaliendo(false) }
  const tramo = (t: Tramo, c: Partial<Tramo> | null) => poner({ horario: c ? b.horario.map((x) => (x === t ? { ...x, ...c } : x)) : b.horario.filter((x) => x !== t) })
  const cambiado = b !== inicial, embudos = [...new Map(pasos.map((x) => [x.embudo_id, x.embudo]))], sitio = SITIOS.find((s) => s.clave === b.sitio)!, caben = cabenEnLaSemana(b)
  const guardar = () => {
    const mal = faltaEnAgenda(b)
    if (mal) return setAviso(mal)
    void hacer(async () => {
      await api.guardarAgenda(cuenta, paraGuardarAgenda(b, (x) => pasos.find((y) => y.id === x)?.embudo_id ?? null, window.location.origin)); await releer()
      return g ? `«${b.nombre.trim()}» guardada.` : `«${b.nombre.trim()}» creada. Ya puedes copiar su enlace.`
    }).then((ok) => { if (ok) abrir('agendas') })
  }
  const quitar = () => void hacer(async () => { await api.guardarAgenda(cuenta, { id: g!.id, quitar: true }); await releer(); return `«${g!.nombre}» se ha quitado. Las citas puestas siguen.` }).then((ok) => { if (ok) abrir('agendas'); else setQuitando(false) })
  const num = (nombre: string, valor: number, opciones: [number, string][], alCambiar: (n: number) => void) => <label className="tn-campo"><span>{nombre}</span><select className="tar-select" value={valor} onChange={(e) => alCambiar(Number(e.target.value))}>
    {(opciones.some(([n]) => n === valor) ? opciones : [...opciones, [valor, String(valor)] as [number, string]]).map(([n, t]) => <option key={n} value={n}>{t}</option>)}</select></label>
  return (
    <div className="ede">
      <header className="cln-cab"><div className="cln-cab-linea">
        <button type="button" className="tar-icono tf-cuadro" aria-label="Volver a las agendas" title="Volver a las agendas" onClick={() => (cambiado ? setSaliendo(true) : abrir('agendas'))}><ArrowLeft size={17} /></button>
        <input className="ede-nombre" autoFocus={!g} value={b.nombre} maxLength={80} aria-label="Nombre de la agenda" placeholder="Nombre de la agenda, por ejemplo Primera consulta" onChange={(e) => poner({ nombre: e.target.value })} />
        {g && <button type="button" className="tar-boton" onClick={() => setQuitando(true)}><Trash2 size={14} aria-hidden />Quitar la agenda</button>}
        <button type="button" className="tar-boton principal" disabled={ocupado || (!!g && !cambiado)} onClick={guardar}>{ocupado ? 'Guardando…' : g ? 'Guardar cambios' : 'Crear agenda'}</button></div>
        {saliendo && <div className="tar-aviso" data-tono="duda" role="alert"><span>Hay cambios sin guardar.</span><button type="button" className="tar-boton" onClick={() => abrir('agendas')}>Salir sin guardar</button><button type="button" className="tar-boton" onClick={() => setSaliendo(false)}>Seguir aquí</button></div>}
        {quitando && g && <div className="tar-aviso" data-tono="duda" role="alert"><span>El enlace de «{g.nombre}» deja de valer. Las citas puestas siguen.</span><button type="button" className="tar-boton" disabled={ocupado} onClick={quitar}>Sí, quitarla</button><button type="button" className="tar-boton" onClick={() => setQuitando(false)}>No</button></div>}
        {aviso && <div className="tar-aviso" data-tono="falta" role="alert">{aviso}</div>}</header>
      <div className="ede-tres for-tres">
        <section className="cln-tarjeta" aria-label="Lo que ve el cliente"><h2>Lo que ve el cliente</h2>
          <label className="tn-campo"><span>Título</span><input className="tar-input" value={b.titulo} maxLength={120} placeholder="Por ejemplo, Reserva tu consulta" onChange={(e) => poner({ titulo: e.target.value })} /></label>
          <label className="tn-campo"><span>Texto de arriba</span><textarea className="tar-input" rows={3} maxLength={1000} value={b.texto} placeholder="Si quieres explicar para qué es" onChange={(e) => poner({ texto: e.target.value })} /></label>
          <label className="tn-campo"><span>Cómo es</span><select className="tar-select" value={b.sitio} onChange={(e) => poner({ sitio: e.target.value as Sitio })}>{SITIOS.map((s) => <option key={s.clave} value={s.clave}>{s.nombre}</option>)}</select></label>
          {sitio.donde && <label className="tn-campo"><span>{sitio.donde}</span><input className="tar-input" value={b.donde} maxLength={300} onChange={(e) => poner({ donde: e.target.value })} /></label>}
          {empresas.length > 1 && <label className="tn-campo"><span>Empresa que recibe</span><select className="tar-select" value={b.empresa_id} onChange={(e) => poner({ empresa_id: e.target.value })}>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label>}
        </section>
        <section className="cln-tarjeta" aria-label="Cuándo"><h2>Cuándo se puede</h2>
          <div className="tn-dos">{num('Dura', b.minutos, [[15, '15 minutos'], [20, '20 minutos'], [30, '30 minutos'], [45, '45 minutos'], [60, '1 hora'], [90, 'Hora y media']], (minutos) => poner({ minutos }))}
            {num('Descanso entre citas', b.margen, [[0, 'Ninguno'], [5, '5 minutos'], [10, '10 minutos'], [15, '15 minutos'], [30, '30 minutos']], (margen) => poner({ margen }))}</div>
          <ul className="cit-horario">{DIAS.map((n, i) => {
            const suyos = b.horario.filter((t) => t.dia === i + 1)
            return <li key={n}><b>{n}</b><div>{suyos.map((t, j) => <span key={j}><input className="tar-input" type="time" step={300} aria-label={`${n}, desde`} value={t.desde} onChange={(e) => tramo(t, { desde: e.target.value })} /> a <input className="tar-input" type="time" step={300} aria-label={`${n}, hasta`} value={t.hasta} onChange={(e) => tramo(t, { hasta: e.target.value })} />
              <button type="button" className="tar-icono" aria-label={`Quitar ese rato del ${n}`} title="Quitar" onClick={() => tramo(t, null)}><X size={14} /></button></span>)}
              {suyos.length < 3 && <button type="button" className="tar-enlace" onClick={() => poner({ horario: [...b.horario, suyos.length ? { dia: i + 1, desde: '16:00', hasta: '18:00' } : { dia: i + 1, desde: '09:30', hasta: '14:00' }] })}>{suyos.length ? 'Otro rato' : 'Abrir'}</button>}</div></li>
          })}</ul>
          <p className="tar-gris">Caben {caben} a la semana con cada persona. Los festivos, las vacaciones y lo que ya esté ocupado se quitan solos.</p>
          <div className="tn-dos">{num('Avisando con', b.antelacion_horas, [[0, 'Sin esperar'], [2, '2 horas'], [12, '12 horas'], [24, '1 día'], [48, '2 días']], (antelacion_horas) => poner({ antelacion_horas }))}
            {num('Hasta dentro de', b.dias_vista, [[7, 'Una semana'], [15, '15 días'], [30, '30 días'], [60, '60 días'], [90, '90 días']], (dias_vista) => poner({ dias_vista }))}</div>
        </section>
        <section className="cln-tarjeta" aria-label="Con quién y qué pasa"><h2>Con quién</h2>
          <fieldset className="env-pasos"><legend>Se reparten entre los que estén libres</legend>{personas.map((x) => <label key={x.user_id}><input type="checkbox" checked={b.personas.includes(x.user_id)} onChange={(e) => poner({ personas: e.target.checked ? [...b.personas, x.user_id] : b.personas.filter((u) => u !== x.user_id) })} />{x.nombre}</label>)}</fieldset>
          <h2>Cuando reserva</h2>
          <label className="tn-campo"><span>La ficha va a</span><select className="tar-select" value={pasos.some((x) => x.id === b.paso_id) ? b.paso_id : ''} onChange={(e) => poner({ paso_id: e.target.value })}><option value="" disabled>Elegir paso</option>
            {embudos.map(([id, n]) => <optgroup key={id} label={n}>{pasos.filter((x) => x.embudo_id === id).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</optgroup>)}</select></label>
          <label className="ede-visto"><input type="checkbox" checked={b.confirmar} onChange={(e) => poner({ confirmar: e.target.checked })} />Mandarle un correo con su cita</label>
          <label className="ede-visto"><input type="checkbox" checked={b.recordar} onChange={(e) => poner({ recordar: e.target.checked })} />Recordársela el día antes</label>
          <ul className="for-pasa"><li>Si ya tiene ficha, la cita va a la suya, y la atiende quien ya lo lleva si está libre.</li><li>Si no, se crea.</li><li>Desde su correo puede cambiarla o anularla, y te avisa.</li></ul>
        </section>
      </div>
    </div>
  )
}

const COMO_COPIAR: readonly { de: string; pasos: string }[] = [
  { de: 'Google', pasos: 'En Google Calendar, desde el ordenador: Configuración, tu calendario, «Integrar el calendario», y copia la «Dirección secreta en formato iCal».' },
  { de: 'Outlook', pasos: 'En Outlook, desde la web: Configuración, Calendario, «Calendarios compartidos», publica el tuyo con «Puede ver cuándo estoy ocupado» y copia el enlace ICS.' },
  { de: 'iPhone', pasos: 'En la app Calendario: pulsa la «i» de tu calendario, activa «Calendario público» y copia el enlace.' },
]

function MiCalendario({ cuenta, hacer, ocupado }: Props) {
  const q = useQuery({ queryKey: ['crm', cuenta, 'mi-calendario'], queryFn: () => api.miCalendario(cuenta), refetchInterval: (x) => (x.state.data?.de && !x.state.data.leido_at && !x.state.data.error ? 5_000 : false) })
  const [url, setUrl] = useState('')
  const [cambiando, setCambiando] = useState(false)
  const copiar = copiarCon(hacer), c = q.data
  if (q.isError) return <div className="tar-aviso ede-nota" data-tono="falta" role="alert">{(q.error as Error).message}</div>
  if (!c) return <p className="tar-gris ede-nota">Abriendo tu calendario…</p>
  const mio = `${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/conta-crm-calendario?t=${c.token}`
  const pedir = (x: Parameters<typeof api.miCalendario>[1], frase: string) => hacer(async () => { await api.miCalendario(cuenta, x); await q.refetch(); return frase })
  return (
    <div className="doc-dos">
      <section className="cln-tarjeta" aria-label="Mis citas, en mi calendario"><h2>Ver mis citas en mi calendario</h2>
        <p>Tus citas de Sumied salen en tu Google, tu Outlook o tu iPhone, y se ponen al día solas. Google puede tardar unas horas en refrescarlas.</p>
        <div className="for-botones"><a className="tar-boton" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(mio.replace(/^https?:/, 'webcal:'))}`} target="_blank" rel="noopener noreferrer">Añadir a Google</a>
          <a className="tar-boton" href={`https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(mio)}&name=${encodeURIComponent('Citas de Sumied')}`} target="_blank" rel="noopener noreferrer">Añadir a Outlook</a>
          <a className="tar-boton" href={mio.replace(/^https?:/, 'webcal:')}>Añadir al iPhone o al Mac</a>
          <button type="button" className="tar-boton" onClick={() => copiar(mio, 'Tu enlace está copiado. No lo compartas: quien lo tenga ve tus citas.')}><Copy size={14} aria-hidden />Copiar el enlace</button></div>
        {cambiando ? <div className="tar-aviso" data-tono="duda" role="alert"><span>El enlace de ahora deja de valer y tendrás que añadirlo otra vez.</span><button type="button" className="tar-boton" disabled={ocupado} onClick={() => void pedir({ enlace_nuevo: true }, 'Enlace nuevo. El de antes ya no vale.').then(() => setCambiando(false))}>Sí, cambiarlo</button><button type="button" className="tar-boton" onClick={() => setCambiando(false)}>No</button></div>
          : <p className="tar-gris">El enlace es solo tuyo. <button type="button" className="tar-enlace" onClick={() => setCambiando(true)}>Cambiarlo por otro</button></p>}
      </section>
      <section className="cln-tarjeta" aria-label="Cuándo estoy ocupado"><h2>Que nadie reserve cuando estoy ocupado</h2>
        {c.de ? <>
          <p role="status">{c.error ? <span className="ede-ojo">{c.error}</span> : c.leido_at ? `Conectado con ${c.de}. ${c.ocupado === 1 ? 'Un rato ocupado' : `${c.ocupado} ratos ocupados`} en los próximos tres meses. Leído a las ${horaMadrid(c.leido_at)}, y cada cuarto de hora.` : `Leyendo tu calendario de ${c.de}…`}</p>
          <p className="tar-gris">Sumied solo guarda las horas: ni qué es, ni con quién.</p>
          <button type="button" className="tar-boton" style={{ justifySelf: 'start' }} disabled={ocupado} onClick={() => void pedir({ quitar: true }, `Tu ${c.de} ya no está conectado. Sus horas dejan de contar.`)}>Desconectarlo</button>
        </> : <>
          <p>Pega el enlace secreto de tu calendario y esas horas dejan de ofrecerse. Sumied solo mira cuándo estás ocupado, no en qué.</p>
          <form className="cit-pegar" onSubmit={(e) => { e.preventDefault(); if (url.trim()) void pedir({ url: url.trim() }, 'Enlace guardado. Lo leemos ahora mismo.').then((ok) => { if (ok) setUrl('') }) }}>
            <input className="tar-input" type="url" aria-label="Enlace de tu calendario" placeholder="https://calendar.google.com/calendar/ical/…" value={url} onChange={(e) => setUrl(e.target.value)} /><button type="submit" className="tar-boton principal" disabled={ocupado || !url.trim()}>Conectar</button></form>
          <dl className="cit-como">{COMO_COPIAR.map((x) => <div key={x.de}><dt>{x.de}</dt><dd>{x.pasos}</dd></div>)}</dl>
        </>}
      </section>
    </div>
  )
}
