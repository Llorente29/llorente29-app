// src/modules/conta/crm/embudos/clientes/Envios.tsx
//
// EMB10 · Embudos › Envíos: el mismo correo a muchos clientes, uno a uno y con su nombre. Tres pantallas: los que hay y cómo van; escribir
// uno, viendo a quién llega, a quién no y por qué, y el correo como lo va a recibir el primero; y uno por dentro, cliente a cliente.
// Nada sale hasta «Sí, mandar», que dice cuántos lo reciben (regla 8). Solo lo ve y lo usa un administrador del CRM.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Pause, Play, Plus } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import { COMO, comoVa, conNombre, envioNuevo, faltaEnEnvio, paraMandar, porqueNo, repartir, RITMOS, tarda, type BorradorEnvio, type Como, type Envio, type Publico } from './envios'
import type { PasoDestino } from './Formularios'
import type { EmpresaCobro } from './presupuesto'

interface Props {
  cuenta: string; personas: PersonaChat[]
  /** Todos los pasos de los embudos de Sumied, con los de cierre: también se escribe a quien ya pagó. */
  pasos: readonly (PasoDestino & { cierre: boolean })[]
  /** Las fichas marcadas en el tablero, si se viene de ahí. */
  elegidos: readonly string[] | null
  /** 'lista', 'nuevo' o el id del que se mira. */
  cual: string; abrir: (cual: string | null) => void; hacer: Hacer; ocupado: boolean
}

export default function Envios(p: Props) {
  if (p.cual === 'nuevo') return <Nuevo {...p} />
  return p.cual === 'lista' ? <Lista {...p} /> : <Uno {...p} />
}

const Volver = ({ a, alPulsar }: { a: string; alPulsar: () => void }) => <button type="button" className="tar-icono tf-cuadro" aria-label={`Volver a ${a}`} title={`Volver a ${a}`} onClick={alPulsar}><ArrowLeft size={17} /></button>

function useEnvios(cuenta: string) {
  return useQuery({ queryKey: ['crm', cuenta, 'envios'], queryFn: () => api.leerEnvios(cuenta), refetchInterval: (q) => (q.state.data?.envios.some((e) => e.faltan && e.estado !== 'cancelado') ? 20_000 : false) })
}

function Botones({ e, hacer, ocupado, releer }: { e: Envio; hacer: Hacer; ocupado: boolean; releer: () => Promise<unknown> }) {
  const [cancelando, setCancelando] = useState(false)
  if (e.estado !== 'en_marcha' && e.estado !== 'parado') return null
  const accion = (que: 'parar' | 'seguir' | 'cancelar', frase: string) => void hacer(async () => { await api.accionEnvio(e.id, que); await releer(); return frase }).then(() => setCancelando(false))
  if (cancelando) return <><span>No sale ninguno de los {e.faltan} que faltan.</span><button type="button" className="tar-boton" disabled={ocupado} onClick={() => accion('cancelar', `«${e.nombre}» cancelado. Han salido ${e.enviados}.`)}>Sí, cancelarlo</button><button type="button" className="tar-boton" onClick={() => setCancelando(false)}>No</button></>
  return <>
    {e.estado === 'en_marcha' ? <button type="button" className="tar-boton" disabled={ocupado} onClick={() => accion('parar', `«${e.nombre}» parado. Faltan ${e.faltan}.`)}><Pause size={14} aria-hidden />Parar</button>
      : <button type="button" className="tar-boton" disabled={ocupado} onClick={() => accion('seguir', `«${e.nombre}» sigue. Faltan ${e.faltan}.`)}><Play size={14} aria-hidden />Seguir</button>}
    <button type="button" className="tar-boton" onClick={() => setCancelando(true)}>Cancelar</button>
  </>
}

function Cifras({ e }: { e: Envio }) {
  const l: [string, number, boolean?][] = [['enviados', e.enviados], ['por salir', e.faltan], ['han contestado', e.contestados], ['no han salido', e.fallos, true], ['no quieren más', e.bajas]]
  return <>
    <div className="env-barra" role="img" aria-label={`${e.enviados} enviados de ${e.cuantos}`}><i style={{ width: `${(100 * e.enviados) / e.cuantos}%` }} /></div>
    <dl className="env-cifras">{l.filter(([k, n]) => n > 0 || k === 'enviados').map(([k, n, mal]) => <div key={k} data-mal={mal}><dt>{k}</dt><dd>{n}{k === 'enviados' && <small> de {e.cuantos}</small>}</dd></div>)}</dl>
  </>
}

function Lista({ cuenta, abrir, hacer, ocupado }: Props) {
  const q = useEnvios(cuenta), ahora = new Date()
  return (
    <div className="ede">
      <header className="cln-cab"><div className="cln-cab-linea"><Volver a="Embudos" alPulsar={() => abrir(null)} /><h1 className="for-titulo">Envíos</h1>
        <button type="button" className="tar-boton principal" onClick={() => abrir('nuevo')}><Plus size={15} aria-hidden />Nuevo envío</button></div></header>
      {q.isError && <div className="tar-aviso ede-nota" data-tono="falta" role="alert">{(q.error as Error).message}</div>}
      {q.isPending && <p className="tar-gris ede-nota">Abriendo los envíos…</p>}
      {q.data && !q.data.envios.length && <section className="cln-tarjeta for-vacio"><h2>El mismo correo, a todos los que toca</h2>
        <p>Elige un embudo o unos pasos, escribe una vez y cada cliente recibe el suyo, con su nombre, desde tu correo de siempre. Si contesta, lo ves en su ficha y en la Bandeja.</p>
        <button type="button" className="tar-boton principal" onClick={() => abrir('nuevo')}>Escribir el primero</button></section>}
      <ul className="for-lista">
        {(q.data?.envios ?? []).map((e) => {
          const va = comoVa(e, ahora)
          return (
            <li key={e.id} className="cln-tarjeta">
              <div className="for-cab"><div><h2>{e.nombre}</h2><p className="tar-gris">{e.asunto}</p></div><span className="pre-estado" data-tono={va.tono === 'duda' ? undefined : va.tono}>{va.texto}</span></div>
              {e.porque && <p className="ede-ojo">{e.porque}</p>}
              <Cifras e={e} />
              <div className="for-botones"><button type="button" className="tar-boton" onClick={() => abrir(e.id)}>Ver uno a uno</button><Botones e={e} hacer={hacer} ocupado={ocupado} releer={q.refetch} /></div>
            </li>
          )
        })}
      </ul>
      {!!q.data?.bajas && <p className="tar-gris ede-nota">{q.data.bajas === 1 ? 'Un cliente ha pedido' : `${q.data.bajas} clientes han pedido`} no recibir más envíos. Se respeta solo: no entran en ninguno.</p>}
    </div>
  )
}

function Uno({ cuenta, cual, abrir, hacer, ocupado }: Props) {
  const [solo, setSolo] = useState<Como | 'contesto' | ''>('')
  const listaQ = useEnvios(cuenta), q = useQuery({ queryKey: ['crm', cuenta, 'envios', cual], queryFn: () => api.leerEnvio(cual), refetchInterval: 30_000 })
  const e = listaQ.data?.envios.find((x) => x.id === cual), d = q.data
  const releer = () => Promise.all([listaQ.refetch(), q.refetch()])
  const fallo = q.error ?? listaQ.error
  const grupos = ([['', 'Todos'], ['enviado', 'Enviados'], ['contesto', 'Han contestado'], ['pendiente', 'Por salir'], ['fallo', 'No han salido'], ['saltado', 'No se les ha mandado']] as const)
    .map(([k, n]) => ({ k, n, l: (d?.destinos ?? []).filter((x) => (k === '' ? true : k === 'contesto' ? x.contesto : k === 'pendiente' ? x.como === 'pendiente' || x.como === 'saliendo' : x.como === k)) })).filter((g) => g.k === '' || g.l.length)
  const vistos = grupos.find((g) => g.k === solo) ?? grupos[0]
  return (
    <div className="ede">
      <header className="cln-cab"><div className="cln-cab-linea"><Volver a="Envíos" alPulsar={() => abrir('lista')} /><h1 className="for-titulo">{d?.nombre ?? 'Envío'}</h1>{e && <Botones e={e} hacer={hacer} ocupado={ocupado} releer={releer} />}</div></header>
      {fallo && <div className="tar-aviso ede-nota" data-tono="falta" role="alert">{(fallo as Error).message}</div>}
      {!d && !fallo && <p className="tar-gris ede-nota">Abriendo el envío…</p>}
      {d && e && <div className="doc-dos env-uno">
        <section className="cln-tarjeta" aria-label="Cómo va"><div className="for-cab"><h2>Cómo va</h2><span className="pre-estado" data-tono={comoVa(e, new Date()).tono}>{comoVa(e, new Date()).texto}</span></div>{e.porque && <p className="ede-ojo">{e.porque}</p>}<Cifras e={e} />
          <h2>{d.asunto}</h2><p className="env-correo">{d.texto}</p></section>
        <section className="cln-tarjeta" aria-label="A quién"><div className="cln-modos" role="group" aria-label="Qué se ve">{grupos.map((g) => <button key={g.k} type="button" aria-pressed={vistos.k === g.k} onClick={() => setSolo(g.k)}>{g.n} {g.l.length}</button>)}</div>
          <ul className="env-gente">{vistos.l.map((x) => <li key={x.contacto}><span><b>{x.nombre}</b><small>{x.contacto}{x.motivo ? `. ${x.motivo}` : ''}</small></span>
            <span className="pre-estado" data-tono={x.contesto || x.como === 'enviado' ? 'ok' : x.como === 'fallo' ? 'falta' : 'gris'}>{x.contesto ? 'Ha contestado' : COMO[x.como]}</span></li>)}</ul></section>
      </div>}
    </div>
  )
}

function Nuevo({ cuenta, personas, pasos, elegidos, abrir, hacer, ocupado }: Props) {
  const empresasQ = useQuery({ queryKey: ['crm', cuenta, 'presupuesto-formas'], queryFn: () => api.leerFormas(cuenta), staleTime: 60_000 })
  if (empresasQ.isError) return <div className="tar crm-cuerpo"><div className="tar-aviso" data-tono="falta" role="alert">{(empresasQ.error as Error).message}</div><button type="button" className="tar-boton" onClick={() => abrir('lista')}>Volver</button></div>
  if (!empresasQ.data || !pasos.length) return <p className="tar-gris" style={{ padding: 24 }}>Abriendo…</p>
  const embudo = pasos[0].embudo_id
  const a: Publico = elegidos?.length ? { registros: [...elegidos] } : { embudo_id: embudo, pasos: pasos.filter((x) => x.embudo_id === embudo && !x.cierre).map((x) => x.id), responsable_id: null }
  return <Redactar {...{ cuenta, personas, pasos, abrir, hacer, ocupado }} empresas={empresasQ.data} inicial={envioNuevo(empresasQ.data[0]?.id ?? '', a)} />
}

function Redactar({ cuenta, personas, pasos, abrir, hacer, ocupado, empresas, inicial }: Pick<Props, 'cuenta' | 'personas' | 'pasos' | 'abrir' | 'hacer' | 'ocupado'> & { empresas: EmpresaCobro[]; inicial: BorradorEnvio }) {
  const [b, setB] = useState(inicial)
  const [aviso, setAviso] = useState<string | null>(null)
  const [seguro, setSeguro] = useState(false)
  const [saliendo, setSaliendo] = useState(false)
  const [buscar, setBuscar] = useState('')
  const quienQ = useQuery({ queryKey: ['crm', cuenta, 'envio-a-quien', b.a], queryFn: () => api.aQuienVa(cuenta, b.a), placeholderData: (x) => x })
  const { van, no, porques } = repartir(quienQ.data ?? [], b.quitados)
  const poner = (c: Partial<BorradorEnvio>) => { setB((x) => ({ ...x, ...c })); setAviso(null); setSeguro(false) }
  const embudos = [...new Map(pasos.map((x) => [x.embudo_id, x.embudo]))], a = b.a
  const deEmbudo = 'embudo_id' in a ? a : null, suyos = pasos.filter((x) => x.embudo_id === deEmbudo?.embudo_id)
  const elegirEmbudo = (id: string) => poner({ quitados: [], a: { embudo_id: id, pasos: pasos.filter((x) => x.embudo_id === id && !x.cierre).map((x) => x.id), responsable_id: null } })
  const primero = van[0], cambiado = !!(b.nombre || b.asunto || b.texto !== inicial.texto), cuantos = van.length === 1 ? 'un cliente' : `${van.length} clientes`
  const revisar = () => { const mal = quienQ.isFetching ? 'Espera un momento: se está mirando a quién llega.' : faltaEnEnvio(b, van.length, new Date()); if (mal) setAviso(mal); else setSeguro(true) }
  const mandar = () => void hacer(async () => {
    const r = await api.mandarEnvio(cuenta, paraMandar(b, van.length, window.location.origin))
    return b.cuando ? `«${b.nombre.trim()}» preparado para ${r.van === 1 ? 'un cliente' : `${r.van} clientes`}.` : `«${b.nombre.trim()}» en marcha: ${r.van === 1 ? 'lo recibe un cliente' : `lo reciben ${r.van} clientes`}.`
  }).then((ok) => { if (ok) abrir('lista'); else { setSeguro(false); void quienQ.refetch() } })
  const q = buscar.trim().toLowerCase(), visibles = (quienQ.data ?? []).filter((x) => !q || `${x.nombre} ${x.contacto ?? ''}`.toLowerCase().includes(q))

  return (
    <div className="ede">
      <header className="cln-cab">
        <div className="cln-cab-linea">
          <Volver a="Envíos" alPulsar={() => (cambiado ? setSaliendo(true) : abrir('lista'))} />
          <input className="ede-nombre" autoFocus value={b.nombre} maxLength={80} aria-label="Nombre del envío" placeholder="Nombre del envío, por ejemplo Campaña de renta" onChange={(e) => poner({ nombre: e.target.value })} />
          <button type="button" className="tar-boton principal" disabled={ocupado || seguro} onClick={revisar}>Revisar y mandar</button>
        </div>
        {saliendo && <div className="tar-aviso" data-tono="duda" role="alert"><span>Este correo no se ha mandado y se pierde.</span><button type="button" className="tar-boton" onClick={() => abrir('lista')}>Salir sin mandarlo</button><button type="button" className="tar-boton" onClick={() => setSaliendo(false)}>Seguir aquí</button></div>}
        {aviso && <div className="tar-aviso" data-tono="falta" role="alert">{aviso}</div>}
        {seguro && <div className="tar-aviso" data-tono="accion" role="alert"><span><b>Lo {van.length === 1 ? 'recibe' : 'reciben'} {cuantos}</b>, {b.cuando ? `desde el ${new Date(b.cuando).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : 'desde ahora'}. Tarda {tarda(van.length, b.por_hora)}{b.en_horario ? ', solo de lunes a viernes de 9 a 20' : ''}. Lo puedes parar cuando quieras.</span>
          <button type="button" className="tar-boton principal" disabled={ocupado} onClick={mandar}>{ocupado ? 'Un momento…' : `Sí, mandar a ${van.length}`}</button><button type="button" className="tar-boton" onClick={() => setSeguro(false)}>Todavía no</button></div>}
      </header>

      <div className="ede-tres for-tres">
        <section className="cln-tarjeta" aria-label="A quién">
          <h2>A quién</h2>
          {deEmbudo ? <>
            <label className="tn-campo"><span>Embudo</span><select className="tar-select" value={deEmbudo.embudo_id} onChange={(e) => elegirEmbudo(e.target.value)}>{embudos.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
            <fieldset className="env-pasos"><legend>Que estén en</legend>{suyos.map((x) => <label key={x.id}><input type="checkbox" checked={deEmbudo.pasos.includes(x.id)}
              onChange={(e) => poner({ a: { ...deEmbudo, pasos: e.target.checked ? [...deEmbudo.pasos, x.id] : deEmbudo.pasos.filter((y) => y !== x.id) } })} />{x.nombre}</label>)}</fieldset>
            <label className="tn-campo"><span>Los lleva</span><select className="tar-select" value={deEmbudo.responsable_id ?? ''} onChange={(e) => poner({ a: { ...deEmbudo, responsable_id: e.target.value || null } })}><option value="">Cualquiera</option>{personas.map((x) => <option key={x.user_id} value={x.user_id}>{x.nombre}</option>)}</select></label>
          </> : <p>Los que has marcado en el tablero. <button type="button" className="tar-enlace" onClick={() => elegirEmbudo(pasos[0].embudo_id)}>Elegir por embudo</button></p>}
          {quienQ.isError && <p className="tar-error" role="alert">{(quienQ.error as Error).message}</p>}
          <p aria-live="polite" className="env-van"><b>{quienQ.isPending ? '…' : van.length}</b> {van.length === 1 ? 'lo recibe' : 'lo reciben'}</p>
          {porques.length > 0 && <p className="tar-gris">Se quedan fuera: {porques.join(', ')}.</p>}
          {(van.length + no.length + b.quitados.length) > 0 && <details className="ede-puntos"><summary>Ver quiénes son</summary>
            <input className="tar-input" type="search" aria-label="Buscar entre ellos" placeholder="Buscar" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
            <ul className="env-gente env-corta">{visibles.map((x) => <li key={x.registro_id}><label><input type="checkbox" disabled={!!x.motivo} checked={!x.motivo && !b.quitados.includes(x.registro_id)}
              onChange={(e) => poner({ quitados: e.target.checked ? b.quitados.filter((y) => y !== x.registro_id) : [...b.quitados, x.registro_id] })} /><span><b>{x.nombre}</b><small>{x.motivo ? porqueNo(x.motivo) : x.contacto}</small></span></label></li>)}</ul></details>}
        </section>

        <section className="cln-tarjeta" aria-label="El correo">
          <h2>El correo</h2>
          <label className="tn-campo"><span>Asunto</span><input className="tar-input" value={b.asunto} maxLength={200} onChange={(e) => poner({ asunto: e.target.value })} /></label>
          <label className="tn-campo"><span>Texto</span><textarea className="tar-input" rows={14} maxLength={8000} value={b.texto} onChange={(e) => poner({ texto: e.target.value })} /></label>
          <p className="tar-gris">Donde pongas {'{nombre}'} sale el de cada cliente. Tu correo de respuesta es el de siempre.</p>
          {empresas.length > 1 && <label className="tn-campo"><span>Empresa que escribe</span><select className="tar-select" value={b.empresa_id} onChange={(e) => poner({ empresa_id: e.target.value })}>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label>}
        </section>

        <section className="cln-tarjeta" aria-label="Cuándo y cómo queda">
          <h2>Cuándo</h2>
          <label className="tn-campo"><span>Empieza (vacío, ahora)</span><input className="tar-input" type="datetime-local" value={b.cuando} onChange={(e) => poner({ cuando: e.target.value })} /></label>
          <label className="tn-campo"><span>Ritmo</span><select className="tar-select" value={b.por_hora} onChange={(e) => poner({ por_hora: Number(e.target.value) })}>{RITMOS.map((r) => <option key={r.valor} value={r.valor}>{r.nombre}</option>)}</select></label>
          <label className="ede-visto"><input type="checkbox" checked={b.en_horario} onChange={(e) => poner({ en_horario: e.target.checked })} />Solo de lunes a viernes, de 9 a 20</label>
          <h2>Así lo recibe {primero?.nombre ?? 'cada cliente'}</h2>
          <div className="env-muestra"><b>{conNombre(b.asunto, primero?.nombre ?? '{nombre}') || 'Sin asunto'}</b><p>{conNombre(b.texto, primero?.nombre ?? '{nombre}')}</p>
            <small>{empresas.find((e) => e.id === b.empresa_id)?.nombre}<br />Si no quieres recibir más correos como este: <u>darme de baja</u></small></div>
        </section>
      </div>
    </div>
  )
}
