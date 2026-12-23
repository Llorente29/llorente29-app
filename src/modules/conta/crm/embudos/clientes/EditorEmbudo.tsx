// src/modules/conta/crm/embudos/clientes/EditorEmbudo.tsx
//
// EMB3 · Crear o cambiar un embudo, a pantalla completa (maqueta «Crear un embudo», aprobada por Julio el 23/12). Arriba, el
// nombre y los pasos en flecha; debajo, lo del paso elegido: cómo es, lo que se hace solo al entrar y lo que pide para salir.
// En los que cierran perdiendo, los motivos. Nada se guarda hasta «Guardar»: va todo junto (conta_crm_guardar_embudo).
import { useMemo, useState, type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Plus, Trash2, X } from 'lucide-react'
import { encenderMensajes, leerAjuste, leerReglas, pausarTodas } from '@/modules/conta/crm/api'
import { fraseDeRegla, type Paso, type Regla } from '@/modules/conta/crm/modelo'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import type { Exige } from '../modelo'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import AutomatizacionPaso from './AutomatizacionPaso'
import {
  anadirPaso, automatizacionNueva, borradorDe, claveNueva, COLORES, embudoNuevo, motivosDe, moverPaso, paraGuardar, pasoDeRegla, problema, quitarPaso, refPaso,
  type Borrador, type Nombres, type PasoBorrador,
} from './editorModelo'
import { frasePuntos } from './listaTarea'
import { colorDePaso, opcionesDe, type Campo, type Fuente } from './modelo'
import { MOTIVO, nombreCampo, pedibles } from './pide'

export interface PasoDeOtro { ref: string; nombre: string }
interface Props {
  cuenta: string; fuente: Fuente | null; objetoId: string; personas: PersonaChat[]
  /** Cuántas fichas hay ahora en cada paso, para saber adónde llevarlas al quitarlo. */
  enPaso: ReadonlyMap<string, number>
  otros: readonly PasoDeOtro[]; hacer: Hacer; ocupado: boolean
  alVolver: () => void; alGuardar: (id: string) => void
}

/** Lo lee todo de nuevo antes de abrir el borrador: guardar habla del embudo entero, y con algo viejo pisaría lo de otro. */
export default function EditorEmbudo(p: Props) {
  const q = useQuery({
    queryKey: ['crm', p.cuenta, 'editor', p.fuente?.id ?? 'nuevo', p.objetoId], staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false,
    queryFn: async () => {
      const [reglas, campos, pasos] = await Promise.all([leerReglas(p.cuenta, p.objetoId), api.leerCampos(p.cuenta, p.objetoId), p.fuente ? api.leerPasos(p.cuenta, p.fuente.id) : []])
      return { reglas, campos, pasos }
    },
  })
  if (q.isError) return <div className="tar crm-cuerpo"><div className="tar-aviso" data-tono="falta" role="alert">{q.error.message}</div><button type="button" className="tar-boton" onClick={p.alVolver}>Volver</button></div>
  if (!q.data) return <p className="tar-gris" style={{ padding: 24 }}>Abriendo el embudo…</p>
  return <Editor {...p} {...q.data} />
}

function Editor({ cuenta, fuente, pasos, campos, personas, enPaso, otros, reglas, hacer, ocupado, alVolver, alGuardar }: Props & { reglas: Regla[]; campos: Campo[]; pasos: Paso[] }) {
  const [inicial] = useState<Borrador>(() => (fuente ? borradorDe(fuente, pasos, reglas, motivosDe(campos), (x, i) => colorDePaso(x, i)) : embudoNuevo(motivosDe(campos))))
  const [b, setB] = useState<Borrador>(inicial)
  const [elegido, setElegido] = useState(inicial.pasos[0].clave)
  const [aviso, setAviso] = useState<string | null>(null)
  const [abierta, setAbierta] = useState<string | null>(null)
  const [quitando, setQuitando] = useState<{ clave: string; a: string } | null>(null)
  const [saliendo, setSaliendo] = useState(false)
  const [borrando, setBorrando] = useState(false)
  const ajusteQ = useQuery({ queryKey: ['crm', cuenta, 'ajuste'], queryFn: () => leerAjuste(cuenta) })
  const listasQ = useQuery({ queryKey: ['crm', cuenta, 'listas-de-tarea'], queryFn: () => api.leerListas(cuenta) })
  const formulariosQ = useQuery({ queryKey: ['crm', cuenta, 'formularios'], queryFn: () => api.leerFormularios(cuenta) })
  const [encendiendo, setEncendiendo] = useState(false)
  const p = b.pasos.find((x) => x.clave === elegido) ?? b.pasos[0]
  const i = b.pasos.indexOf(p)
  const abiertos = b.pasos.filter((x) => !x.cierre)
  const cambiado = b !== inicial
  const cambiar = (n: Borrador) => { setB(n); setAviso(null); setSaliendo(false) }
  const cambiarPaso = (c: Partial<PasoBorrador>) => cambiar({ ...b, pasos: b.pasos.map((x) => (x === p ? { ...x, ...c } : x)) })
  const elegir = (clave: string) => { setElegido(clave); setAbierta(null); setQuitando(null) }

  const nombres: Nombres = useMemo(() => ({
    persona: (u) => personas.find((x) => x.user_id === u)?.nombre ?? 'otra persona',
    paso: (r) => b.pasos.find((x) => refPaso(x) === r)?.nombre ?? otros.find((o) => o.ref === r)?.nombre ?? null,
    campo: (c) => nombreCampo(c, campos),
    valor: (c, v) => opcionesDe(campos, c.replace(/^datos\./, '')).find((o) => o.clave === v)?.nombre ?? (c === 'responsable_id' ? personas.find((x) => x.user_id === v)?.nombre ?? v : v),
    lista: (id) => { const l = listasQ.data?.find((x) => x.id === id); return !l ? null : l.archivado_at ? { texto: 'sin su lista, que está archivada', dias: null } : { texto: `con ${frasePuntos(l)}`, dias: l.dias_vence } },
    formulario: (id) => formulariosQ.data?.find((x) => x.id === id)?.nombre ?? null,
  }), [b.pasos, campos, formulariosQ.data, listasQ.data, otros, personas])
  const crearLista = async (nombre: string, puntos: string[], vistoBueno: boolean): Promise<string | null> => {
    let id = ''
    const ok = await hacer(async () => {
      id = await api.crearLista(cuenta, nombre, puntos, vistoBueno)
      await listasQ.refetch()
      return `Lista «${nombre}» guardada, con ${puntos.length === 1 ? '1 punto' : `${puntos.length} puntos`}. La tienes también en Plantillas.`
    })
    return ok ? id : null
  }
  // EMB8 · Un correo automático no sale si los mensajes de la cuenta están apagados: se dice aquí, donde se pone.
  const mandaCorreo = b.pasos.some((x) => x.reglas.some((r) => r.activa && (r.forma ? r.forma.que === 'mandar_correo' : r.original!.acciones.some((a) => a.tipo === 'mandar_mensaje'))))
  const ponerMensajes = (si: boolean) => void hacer(async () => {
    await encenderMensajes(cuenta, si); await ajusteQ.refetch()
    return si ? 'Los mensajes automáticos están encendidos.' : 'Los mensajes automáticos están apagados: no sale ninguno.'
  }).then(() => setEncendiendo(false))
  const deTodos = reglas.filter((r) => !pasoDeRegla(r))

  const guardar = () => {
    const mal = problema(b)
    if (mal) { if (mal.paso) elegir(mal.paso); setAviso(mal.texto); return }
    let id = ''
    void hacer(async () => {
      id = await api.guardarEmbudo(cuenta, paraGuardar(b, nombres))
      return fuente ? `«${b.nombre.trim()}» guardado, con ${b.pasos.length} pasos.` : `«${b.nombre.trim()}» creado, con ${b.pasos.length} pasos. Ya puedes añadir a quien quieras.`
    }).then((ok) => { if (ok) alGuardar(id) })
  }
  const pedirQuitar = () => {
    if (!p.cierre && abiertos.length === 1) return setAviso('Un embudo necesita al menos un paso abierto.')
    // Lo más parecido: el de antes; si es el primero, el siguiente; un «perdido», otro que también pierda o el primero.
    const a = b.pasos.filter((x) => x !== p && x.cierre === p.cierre), junto = a.filter((x) => b.pasos.indexOf(x) < i).pop() ?? a[0] ?? abiertos[0]
    if (!p.id) { cambiar(quitarPaso(b, p.clave, refPaso(junto))); elegir(junto.clave); return }
    setQuitando({ clave: p.clave, a: refPaso(junto) })
  }
  const anadir = () => { const r = anadirPaso(b); cambiar(r.borrador); elegir(r.clave) }
  const anadirPerdido = () => {
    const clave = claveNueva()
    cambiar({ ...b, pasos: [...b.pasos, { clave, nombre: 'Perdido', color: COLORES[6], dias: '', cierre: 'perdido', exige: [{ campo: MOTIVO, modo: 'obligatorio' }], reglas: [] }] })
    elegir(clave)
  }
  const modoDe = (campo: string): '' | Exige['modo'] => p.exige.find((x) => x.campo === campo)?.modo ?? ''
  const ponerModo = (campo: string, modo: string) => cambiarPaso({ exige: [...p.exige.filter((x) => x.campo !== campo), ...(modo ? [{ campo, modo: modo as Exige['modo'] }] : [])] })
  const fichasAqui = p.id ? enPaso.get(p.id) ?? 0 : 0

  return (
    <div className="ede">
      <header className="cln-cab">
        <div className="cln-cab-linea">
          <button type="button" className="tar-icono tf-cuadro" aria-label="Volver a Embudos" title="Volver a Embudos" onClick={() => (cambiado ? setSaliendo(true) : alVolver())}><ArrowLeft size={17} /></button>
          <input className="ede-nombre" autoFocus={!fuente} value={b.nombre} maxLength={60} aria-label="Nombre del embudo" placeholder="Nombre del embudo, por ejemplo Rentas" onChange={(e) => cambiar({ ...b, nombre: e.target.value })} />
          {fuente && fuente.clave !== 'ventas' && <button type="button" className="tar-boton" onClick={() => setBorrando(true)}><Trash2 size={14} aria-hidden />Quitar el embudo</button>}
          <button type="button" className="tar-boton principal" disabled={ocupado || (!!fuente && !cambiado)} onClick={guardar}>{ocupado ? 'Guardando…' : fuente ? 'Guardar cambios' : 'Crear embudo'}</button>
        </div>
        {saliendo && <div className="tar-aviso" data-tono="duda" role="alert"><span>Hay cambios sin guardar.</span><button type="button" className="tar-boton" onClick={alVolver}>Salir sin guardar</button><button type="button" className="tar-boton" onClick={() => setSaliendo(false)}>Seguir aquí</button></div>}
        {borrando && fuente && <div className="tar-aviso" data-tono="duda" role="alert"><span>Se quita «{fuente.nombre}» con sus automatizaciones. Lo que ya cerró se conserva en cada ficha.</span>
          <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await api.quitarEmbudo(cuenta, fuente.id); return `«${fuente.nombre}» se ha quitado.` }).then((ok) => { setBorrando(false); if (ok) alGuardar('') })}>Sí, quitarlo</button>
          <button type="button" className="tar-boton" onClick={() => setBorrando(false)}>No</button></div>}
        {aviso && <div className="tar-aviso" data-tono="falta" role="alert">{aviso}</div>}
        {ajusteQ.data?.pausadas && <div className="tar-aviso" data-tono="duda" role="status"><span>Las automatizaciones de toda la cuenta están en pausa: no hará nada solo hasta que se quite.</span>
          <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await pausarTodas(cuenta, false); await ajusteQ.refetch(); return 'Las automatizaciones vuelven a funcionar.' })}>Quitar la pausa</button></div>}
        {mandaCorreo && ajusteQ.isSuccess && (ajusteQ.data?.mensajes_encendido ? (
          <div className="tar-aviso" data-tono="accion" role="status"><span>Los mensajes automáticos al cliente están encendidos, hasta {ajusteQ.data.tope_mensajes_hora} por hora.</span><button type="button" className="tar-boton" disabled={ocupado} onClick={() => ponerMensajes(false)}>Apagarlos</button></div>
        ) : encendiendo ? (
          <div className="tar-aviso" data-tono="duda" role="alert"><span>Empezarán a salir solos, también los de las demás automatizaciones de la cuenta que mandan mensajes.</span>
            <button type="button" className="tar-boton" disabled={ocupado} onClick={() => ponerMensajes(true)}>Sí, encenderlos</button><button type="button" className="tar-boton" onClick={() => setEncendiendo(false)}>No</button></div>
        ) : (
          <div className="tar-aviso" data-tono="duda" role="status"><span>Los mensajes automáticos al cliente están apagados en toda la cuenta: este correo no saldrá.</span><button type="button" className="tar-boton" disabled={ocupado} onClick={() => setEncendiendo(true)}>Encenderlos</button></div>
        ))}
      </header>

      <div className="ede-pasos" role="group" aria-label="Pasos del embudo">
        {b.pasos.map((x) => (
          <button key={x.clave} type="button" className="ede-paso" aria-pressed={x === p} style={{ '--paso': colorDePaso({ cierre: x.cierre, color: x.color }, 0) } as CSSProperties} onClick={() => elegir(x.clave)}>
            <b>{x.nombre.trim() || 'Sin nombre'}</b><small>{resumenPaso(x)}</small>
          </button>
        )).flatMap((n, k) => (k === abiertos.length ? [<button key="mas" type="button" className="ede-mas" onClick={anadir}><Plus size={15} aria-hidden />Paso</button>, n] : [n]))}
        {!b.pasos.some((x) => x.cierre === 'perdido') && <button type="button" className="ede-mas" onClick={anadirPerdido}><Plus size={15} aria-hidden />Paso perdido</button>}
      </div>

      <div className="ede-tres">
        <section className="cln-tarjeta" aria-label="Cómo es el paso">
          <h2>El paso «{p.nombre.trim() || 'sin nombre'}»</h2>
          <label className="tn-campo"><span>Nombre</span><input className="tar-input" value={p.nombre} maxLength={60} onChange={(e) => cambiarPaso({ nombre: e.target.value })} /></label>
          {!p.cierre && <label className="tn-campo"><span>Días antes de avisar de que está parado</span><input className="tar-input" inputMode="numeric" value={p.dias} placeholder="Sin aviso" onChange={(e) => cambiarPaso({ dias: e.target.value })} /></label>}
          <div className="tn-campo"><span id="ede-color">Color</span>
            <div className="ede-colores" role="radiogroup" aria-labelledby="ede-color">
              {[...new Set([...COLORES, p.color.toLowerCase()])].map((c, k) => <button key={c} type="button" role="radio" aria-checked={p.color.toLowerCase() === c} aria-label={`Color ${k + 1}`} style={{ background: c }} onClick={() => cambiarPaso({ color: c })} />)}
            </div>
          </div>
          {p.cierre && <p className="tar-gris">{p.cierre === 'ganado' ? 'Quien llega aquí queda cerrado y ganado. Todos los embudos tienen uno.' : 'Quien llega aquí queda cerrado y perdido.'}</p>}
          <div className="ede-mover">
            {!p.cierre && <>
              <button type="button" className="tar-boton" disabled={i === 0} aria-label="Mover el paso a la izquierda" onClick={() => cambiar(moverPaso(b, p.clave, -1))}><ArrowLeft size={14} aria-hidden />Antes</button>
              <button type="button" className="tar-boton" disabled={i === abiertos.length - 1} aria-label="Mover el paso a la derecha" onClick={() => cambiar(moverPaso(b, p.clave, 1))}>Después<ArrowRight size={14} aria-hidden /></button>
            </>}
            {p.cierre !== 'ganado' && !quitando && <button type="button" className="tar-enlace" onClick={pedirQuitar}>Quitar el paso</button>}
          </div>
          {quitando && (
            <div className="tar-aviso ede-quitar" data-tono="duda" role="alert">
              <label><span>{fichasAqui ? `${fichasAqui === 1 ? 'La ficha que hay aquí pasa' : `Las ${fichasAqui} fichas que hay aquí pasan`} a` : 'Lo que haya aquí pasa a'}</span>
                <select className="tar-select" value={quitando.a} onChange={(e) => setQuitando({ ...quitando, a: e.target.value })}>{b.pasos.filter((x) => x !== p).map((x) => <option key={x.clave} value={refPaso(x)}>{x.nombre}</option>)}</select></label>
              {p.reglas.length > 0 && <span>Sus automatizaciones se quitan con él.</span>}
              <button type="button" className="tar-boton" onClick={() => { const a = b.pasos.find((x) => refPaso(x) === quitando.a)!; cambiar(quitarPaso(b, p.clave, quitando.a)); elegir(a.clave) }}>Quitarlo</button>
              <button type="button" className="tar-boton" onClick={() => setQuitando(null)}>No</button>
            </div>
          )}
        </section>

        <section className="cln-tarjeta" aria-label="Automatizaciones del paso">
          <h2>Se hace solo</h2>
          {p.reglas.map((r) => (
            <AutomatizacionPaso key={r.clave} r={r} abierta={abierta === r.clave} aqui={refPaso(p)} nombres={nombres} campos={campos} personas={personas} listas={listasQ.data ?? (listasQ.isError ? 'error' : 'cargando')} crearLista={crearLista} formularios={formulariosQ.data ?? []}
              frase={r.original ? fraseDeRegla(r.original, { paso: (x) => nombres.paso(x) ?? undefined, campo: (c) => nombres.campo(c) ?? undefined, persona: nombres.persona }) : ''}
              destinos={[...b.pasos.filter((x) => x !== p).map((x) => ({ ref: refPaso(x), nombre: x.nombre })), ...otros]}
              alAbrir={() => setAbierta(abierta === r.clave ? null : r.clave)} alCambiar={(n) => cambiarPaso({ reglas: p.reglas.map((x) => (x === r ? n : x)) })}
              alQuitar={() => { cambiar({ ...b, reglasFuera: r.id ? [...b.reglasFuera, r.id] : b.reglasFuera, pasos: b.pasos.map((x) => (x === p ? { ...x, reglas: x.reglas.filter((y) => y !== r) } : x)) }); setAbierta(null) }} />
          ))}
          <button type="button" className="ede-mas" onClick={() => { const clave = claveNueva(); cambiarPaso({ reglas: [...p.reglas, { clave, activa: true, forma: automatizacionNueva() }] }); setAbierta(clave) }}><Plus size={15} aria-hidden />Automatización</button>
          <p className="tar-gris">Vale para quien llegue a «{p.nombre.trim() || 'este paso'}» después de guardar.</p>
        </section>

        <section className="cln-tarjeta" aria-label="Datos que pide el paso">
          {p.cierre === 'perdido' ? <>
            <h2>Por qué se pierde</h2>
            <label className="ede-dato"><span>Preguntar el motivo</span><input type="checkbox" role="switch" className="ede-switch" checked={!!modoDe(MOTIVO)} onChange={(e) => ponerModo(MOTIVO, e.target.checked ? 'obligatorio' : '')} /></label>
            {modoDe(MOTIVO) && <>
              <ul className="ede-motivos" aria-label="Motivos">
                {b.motivos.map((m, k) => (
                  <li key={k}><input className="tar-input" aria-label={`Motivo ${k + 1}`} value={m.nombre} maxLength={60} placeholder="Escribe el motivo" onChange={(e) => cambiar({ ...b, motivos: b.motivos.map((x, j) => (j === k ? { ...x, nombre: e.target.value } : x)) })} />
                    <button type="button" className="tar-icono tf-cuadro" aria-label={`Quitar el motivo ${m.nombre || k + 1}`} onClick={() => cambiar({ ...b, motivos: b.motivos.filter((_, j) => j !== k) })}><X size={15} /></button></li>
                ))}
              </ul>
              <button type="button" className="ede-mas" onClick={() => cambiar({ ...b, motivos: [...b.motivos, { clave: '', nombre: '' }] })}><Plus size={15} aria-hidden />Motivo</button>
              <p className="tar-gris">Los motivos son los mismos en todos tus embudos. No deja descartar a nadie sin elegir uno.</p>
            </>}
          </> : <>
            <h2>{p.cierre ? 'Para entrar aquí' : 'Para salir del paso'}</h2>
            {pedibles(campos).map((x) => (
              <label key={x.campo} className="ede-dato"><span>{x.nombre}</span>
                <select className="tar-select" data-modo={modoDe(x.campo)} aria-label={x.nombre} value={modoDe(x.campo)} onChange={(e) => ponerModo(x.campo, e.target.value)}>
                  <option value="">No se pide</option><option value="avisar">Avisar</option><option value="obligatorio">Obligatorio</option>
                </select></label>
            ))}
            <p className="tar-gris">«Obligatorio» no deja pasar sin él. «Avisar» deja pasar y lo recuerda.</p>
          </>}
        </section>
      </div>

      {deTodos.length > 0 && (
        <section className="ede-todos" aria-label="Automatizaciones de todos los embudos">
          <b>También actúan aquí, porque valen para todos los embudos:</b>
          {deTodos.map((r) => <span key={r.id}>{r.nombre}{r.activa ? '' : ' (apagada)'}: {fraseDeRegla(r, { paso: (x) => nombres.paso(x) ?? undefined, campo: (c) => nombres.campo(c) ?? undefined, persona: nombres.persona })}</span>)}
        </section>
      )}
      {!b.pasos.some((x) => x.cierre === 'perdido') && <p className="tar-gris ede-nota">Sin un paso «perdido», nadie se puede descartar.</p>}
    </div>
  )
}

function resumenPaso(p: PasoBorrador): string {
  const pide = p.exige.filter((x) => x.modo === 'obligatorio').length, n = p.reglas.filter((r) => r.activa).length
  return [n ? (n === 1 ? '1 automática' : `${n} automáticas`) : null, p.cierre === 'perdido' ? (pide ? 'Pide el motivo' : null) : pide ? (pide === 1 ? 'Pide 1 dato' : `Pide ${pide} datos`) : null].filter(Boolean).join(' · ')
    || (p.cierre === 'ganado' ? 'Ganado' : p.cierre === 'perdido' ? 'Perdido' : p.dias.trim() ? `Avisa a los ${p.dias.trim()} días` : 'Sin nada más')
}
