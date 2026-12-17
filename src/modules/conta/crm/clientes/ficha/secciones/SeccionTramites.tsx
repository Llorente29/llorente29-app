// FD11 · Sección «Trámites» (§4.10), SOLO LECTURA. Los trámites de Bitrix24 del cliente (sus fichas de proceso «tNNNN») con
// barra de pasos y un panel lateral al pulsar. No mueve pasos, no crea trámites y no escribe en Bitrix24: la pantalla dice qué
// se ve y qué no (regla 5), y nunca esconde filas por un umbral (regla 7): «Abiertos / Hechos / Todos» solo ordenan la vista.
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, X } from 'lucide-react'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import * as canal from '@/modules/conta/crm/canal'
import { Esqueleto, Tarjeta, VacioConAccion } from '@/modules/conta/crm/clientes/ficha/piezas'
import { leerPasosTramites } from '@/modules/conta/crm/clientes/ficha/apiTramites'
import { diaMadrid } from '@/modules/conta/crm/clientes/ficha/modeloLado'
import { haceCuanto } from '@/modules/conta/crm/clientes/ficha/modelo'
import {
  contarTramites, filtrarTramites, fraseTramites, lineaParado, lineaPaso, tramitesDe, type FiltroTramite, type Tramite,
} from '@/modules/conta/crm/clientes/ficha/modeloTramites'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/tramites.css'

const VISIBLES_HECHOS = 5
const TONO = { abierto: 'azul', hecho: 'verde', perdido: 'rojo' } as const
const ETIQUETA = { abierto: 'Abierto', hecho: 'Hecho', perdido: 'Perdido' } as const

function BarraPasos({ t }: { t: Tramite }) {
  if (t.pasos.length) {
    return (
      <div className="ftr-barra" role="img" aria-label={lineaPaso(t)}>
        {t.pasos.map((p) => <i key={p.num} className={p.actual ? (t.parado ? 'ftr-actual-parado' : 'ftr-actual') : p.hecho || t.estado === 'hecho' ? 'ftr-hecho' : undefined} />)}
      </div>
    )
  }
  return null
}

function Fila({ t, ahora, activo, alAbrir }: { t: Tramite; ahora: Date; activo: boolean; alAbrir: () => void }) {
  const parado = lineaParado(t)
  return (
    <li>
      <button className="ftr-fila" aria-pressed={activo} aria-label={`Abrir el trámite ${t.titulo}`} onClick={alAbrir}>
        <span className="ftr-cab">
          <span className="ftr-nombre">{t.titulo}</span>
          <Chip tono="violeta">{t.embudo}</Chip>
          <Chip tono={TONO[t.estado]}>{ETIQUETA[t.estado]}</Chip>
          <span className="ftr-fecha">{t.desde ? `${t.estado === 'abierto' ? 'En este paso desde ' : 'Último paso el '}${diaMadrid(t.desde)}` : 'Sin fecha de paso'}</span>
        </span>
        <BarraPasos t={t} />
        <span className="ftr-linea">
          <span>{lineaPaso(t)}</span>
          {parado && <span className={t.parado ? 'ftr-parado' : undefined}>{parado}</span>}
          {t.desde && t.estado === 'abierto' && <span>{haceCuanto(t.desde, ahora)}</span>}
        </span>
      </button>
    </li>
  )
}

function Panel({ t, responsable, alCerrar }: { t: Tramite; responsable: string | null; alCerrar: () => void }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar() }
    document.addEventListener('keydown', f)
    return () => document.removeEventListener('keydown', f)
  }, [alCerrar])
  return (
    <>
      <div className="ftr-velo" onClick={alCerrar} aria-hidden />
      <aside className="ftr-panel" role="dialog" aria-modal="true" aria-label={`Trámite ${t.titulo}`}>
        <header className="ftr-panel-cab">
          <div>
            <h3>{t.titulo}</h3>
            <div className="ftr-linea"><Chip tono="violeta">{t.embudo}</Chip><Chip tono={TONO[t.estado]}>{ETIQUETA[t.estado]}</Chip><Chip tono="turquesa">Bitrix24 · solo lectura</Chip></div>
          </div>
          <button className="eq-boton eq-boton-chico ftr-panel-cerrar" onClick={alCerrar} aria-label="Cerrar el panel"><X size={14} aria-hidden /></button>
        </header>
        <div className="ftr-panel-cuerpo">
          {t.pasos.length > 0 ? (
            <ol className="ftr-pasos" aria-label="Pasos del embudo">
              {t.pasos.map((p) => (
                <li key={p.num} className={`ftr-paso${p.actual ? ' ftr-paso-actual' : p.hecho || t.estado === 'hecho' ? ' ftr-paso-hecho' : ''}`} aria-current={p.actual ? 'step' : undefined}>
                  <span className="ftr-paso-punto" aria-hidden /><span>{p.num}. {p.nombre}{p.cierre ? ` · cierra como ${p.cierre}` : ''}</span>
                </li>
              ))}
            </ol>
          ) : <p className="ftr-nota">No se han podido leer los pasos de este embudo; se ve solo el paso actual: {t.paso ?? 'sin paso'}.</p>}
          <dl className="ftr-datos">
            <dt>Paso</dt><dd>{lineaPaso(t)}</dd>
            <dt>Desde</dt><dd>{t.desde ? `${diaMadrid(t.desde)} · ${t.estado === 'abierto' ? `${t.dias} ${t.dias === 1 ? 'día' : 'días'}` : 'cerrado'}` : 'Sin fecha'}</dd>
            {t.estado === 'abierto' && <><dt>Plazo del paso</dt><dd>{lineaParado(t)}</dd></>}
            <dt>Responsable</dt><dd>{responsable ?? 'Bitrix24 no lo trae en esta copia'}</dd>
            <dt>Importe</dt><dd>{t.importe != null ? t.importe.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }) : 'Sin importe'}</dd>
            <dt>En Bitrix24</dt><dd>{t.tipo} · nº {t.externoId}</dd>
          </dl>
          {t.url && <a className="eq-boton eq-boton-chico" href={t.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={12} aria-hidden />Abrir en Bitrix24</a>}
          <p className="ftr-nota">Solo lectura: Sumied copia este trámite de Bitrix24 cada 10 minutos y no lo cambia. Para moverlo de paso, hazlo allí.</p>
        </div>
      </aside>
    </>
  )
}

export default function SeccionTramites({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, datos: d, ahora } = ctx
  const [filtro, setFiltro] = useState<FiltroTramite>('abiertos')
  const [verTodos, setVerTodos] = useState(false)
  const [abierto, setAbierto] = useState<string | null>(null)
  const ids = useMemo(() => d.registros.filter((r) => /^t\d+:/.test(r.externo_id ?? '')).map((r) => r.id), [d.registros])
  const pasosQ = useQuery({ queryKey: ['crm', cuenta, 'tramites', ids], enabled: ids.length > 0, staleTime: 300_000, queryFn: () => leerPasosTramites(cuenta, ids) })
  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], staleTime: 300_000, queryFn: () => canal.personas(cuenta) })
  const nombres = useMemo(() => new Map((personasQ.data ?? []).map((p) => [p.user_id, p.nombre])), [personasQ.data])
  const todos = useMemo(() => tramitesDe(d.registros, pasosQ.data?.extra ?? [], pasosQ.data?.pasos ?? [], ahora), [d.registros, pasosQ.data, ahora])
  const cuantos = contarTramites(todos)
  const lista = filtrarTramites(todos, filtro)
  const recorte = filtro !== 'abiertos' && !verTodos && lista.length > 10 ? VISIBLES_HECHOS : null
  const pintadas = recorte ? lista.slice(0, recorte) : lista
  const sel = todos.find((t) => t.id === abierto) ?? null

  if (ids.length > 0 && pasosQ.isLoading) return <Tarjeta titulo="Por embudo"><Esqueleto filas={3} /></Tarjeta>
  if (!todos.length) {
    return (
      <Tarjeta titulo="Por embudo" sub="Bitrix24 · solo lectura">
        <VacioConAccion texto="Sin trámites: este cliente no tiene procesos en Bitrix24. Crear trámites desde Sumied llega con las obligaciones." />
      </Tarjeta>
    )
  }
  return (
    <Tarjeta titulo="Por embudo" sub={fraseTramites(todos, ahora)}
      derecha={<Chip tono="turquesa">Bitrix24 · solo lectura</Chip>} sinCuerpo
      pie={<span>{cuantos.parados > 0 ? `${cuantos.parados} parado${cuantos.parados === 1 ? '' : 's'} por encima del límite de días de su paso` : 'Ninguno parado por encima del límite de días de su paso'}</span>}>
      <div className="cl-filtros" role="tablist" aria-label="Qué trámites ver" style={{ padding: '10px 14px 0' }}>
        {([['abiertos', 'Abiertos', cuantos.abiertos], ['hechos', 'Hechos', cuantos.hechos], ['todos', 'Todos', cuantos.todos]] as const).map(([id, et, n]) => (
          <button key={id} role="tab" className="eq-pestana" aria-selected={filtro === id} onClick={() => { setFiltro(id); setVerTodos(false) }}>{et} <span className="eq-num">{n}</span></button>
        ))}
      </div>
      {pintadas.length === 0 ? (
        <div style={{ padding: 14 }}><VacioConAccion texto={filtro === 'abiertos' ? 'Ningún trámite abierto. Mira «Hechos» o «Todos».' : 'Ningún trámite hecho todavía.'} /></div>
      ) : (
        <ul className="ftr-lista" aria-label="Trámites del cliente">
          {pintadas.map((t) => <Fila key={t.id} t={t} ahora={ahora} activo={abierto === t.id} alAbrir={() => setAbierto(t.id)} />)}
        </ul>
      )}
      {recorte && <button className="fc-ver-todas" onClick={() => setVerTodos(true)}>Ver los {lista.length}</button>}
      {pasosQ.isError && <div className="ftr-aviso" role="status">No se han podido leer los pasos de los embudos: se ve el paso actual de cada trámite, sin «Paso N de M».</div>}
      {todos.some((t) => t.pasoNum == null) && !pasosQ.isError && <div className="ftr-aviso">Algún trámite no tiene su embudo copiado todavía: se muestra su paso sin «Paso N de M» ni plazo.</div>}
      {sel && <Panel t={sel} responsable={sel.responsableId ? (nombres.get(sel.responsableId) ?? null) : null} alCerrar={() => setAbierto(null)} />}
    </Tarjeta>
  )
}
