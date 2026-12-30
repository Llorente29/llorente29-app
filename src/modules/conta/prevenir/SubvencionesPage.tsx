// src/modules/conta/prevenir/SubvencionesPage.tsx
//
// SUB2 · Subvenciones (/conta/despacho/subvenciones): las convocatorias públicas abiertas y a qué clientes encajan, por su zona, su actividad y
// para quién son. La fuente es el Sistema Nacional de Publicidad de Subvenciones (BDNS), que se lee cada noche. Aquí se apunta; no se avisa a nadie.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { useIsMobile } from '@/shell/useIsMobile'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { AvisoHecho, Boton, BotonEnlace, Dialogo } from '@/modules/conta/diseno'
import { FiltroBuscar, FiltroSelector, FiltrosLista, PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { fecha } from '@/modules/conta/certificados/modelo'
import { euros } from '@/modules/conta/lib/formato'
import { leerClientes } from '@/modules/conta/certificados/api'
import { leerDeCliente, leerSubvenciones } from './api'
import { paraCuantos, pestanaDe, pestanas, plazo, salen, type Fila, type SinDato } from './subvenciones'
import { PanelSubvencion } from './PanelSubvencion'
import './prevenir.css'

export default function SubvencionesPage() {
  const { accountId: cuenta } = useCuentaConta()
  return cuenta ? <Subvenciones key={cuenta} cuenta={cuenta} /> : <p className="s-lista-vacia">Cargando la cuenta…</p>
}
const Dos = ({ t, d }: { t: string; d?: string }) => <span className="prv-dos"><strong>{t}</strong>{d && <small>{d}</small>}</span>
const Plazo = ({ f, ahora }: { f: Fila; ahora: Date }) => { const p = plazo(f, ahora); return <span className="prv-dos prv-plazo" data-prisa={p.prisa}><strong>{p.texto}</strong><small>{p.detalle}</small></span> }

function Subvenciones({ cuenta }: { cuenta: string }) {
  const qc = useQueryClient(), movil = useIsMobile()
  const [params, setParams] = useSearchParams()
  const [hecho, setHecho] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [sin, setSin] = useState<'cp' | 'actividad' | null>(null)
  const de = params.get('de') ?? ''
  const q = useQuery({ queryKey: ['cyn-subv', cuenta, 'lista'], queryFn: () => leerSubvenciones(cuenta) })
  const suyas = useQuery({ queryKey: ['cyn-subv', cuenta, 'cliente', de], queryFn: () => leerDeCliente(cuenta, de), enabled: !!de })
  const clientes = useQuery({ queryKey: ['cyn-clientes', cuenta], queryFn: () => leerClientes(cuenta), staleTime: 60_000 })
  const mira = de ? suyas : q
  const filas = useMemo<Fila[]>(() => (de ? suyas.data ?? [] : q.data?.filas ?? []), [de, suyas.data, q.data])
  const ahora = useMemo(() => new Date(mira.dataUpdatedAt || 0), [mira.dataUpdatedAt])
  const pestana = pestanaDe(params.get('ver')), texto = params.get('q') ?? ''
  const lista = useMemo(() => salen(filas, pestana, texto), [filas, pestana, texto])
  const abierta = filas.find((f) => f.numero === params.get('n')) ?? null
  const nombre = de ? clientes.data?.find((c) => c.party_id === de)?.nombre ?? 'este cliente' : ''

  const poner = (k: string, v: string | null) => setParams((p) => { const x = new URLSearchParams(p); if (v) x.set(k, v); else x.delete(k); return x }, { replace: true })
  const hacer = async (f: () => Promise<string>): Promise<boolean> => {
    setOcupado(true)
    try { setHecho({ ok: true, texto: await f() }); return true } catch (e) { setHecho({ ok: false, texto: (e as Error).message }); return false } finally {
      setOcupado(false); void qc.invalidateQueries({ queryKey: ['cyn-subv', cuenta] })
    }
  }
  const columnas: ColumnaLista<Fila>[] = [
    { id: 'plazo', titulo: 'Plazo', prioridad: 1, minimo: 160, celda: (f) => <Plazo f={f} ahora={ahora} /> },
    { id: 'que', titulo: 'Convocatoria', prioridad: 1, minimo: 320, celda: (f) => <span className="prv-dos"><span className="prv-titulo">{f.titulo}</span><small>{[f.administracion, f.organo !== f.administracion ? f.organo : null].filter(Boolean).join(' · ')}</small></span> },
    { id: 'quien', titulo: de ? 'Para este cliente' : 'Encaja a', prioridad: 1, minimo: 150, celda: (f) => { const x = paraCuantos(f); return <Dos t={x.texto} d={x.detalle} /> } },
    { id: 'dinero', titulo: 'Presupuesto', cifra: true, prioridad: 2, minimo: 130, celda: (f) => (f.presupuesto ? euros(f.presupuesto) : '—') },
    { id: 'interesa', titulo: 'Interesa', prioridad: 3, minimo: 110, celda: (f) => (f.interesa_a ? `A ${f.interesa_a}` : f.decision === 'interesa' ? 'Sí' : '—') },
  ]
  const d = q.data
  const leida = d?.leida_at ? `leído el ${fecha(d.leida_at)}` : 'todavía sin leer'
  return (
    <div className="s-pagina">
      <EncabezadoPagina titulo="Subvenciones" frase="Las convocatorias públicas abiertas y a qué clientes encajan. No se avisa a nadie: lo decides tú."
        secundarios={<BotonEnlace a={rutaConta('despacho/simulacro')}>Simulacro de inspección</BotonEnlace>} />
      {hecho && <div className="prv-aviso"><AvisoHecho tono={hecho.ok ? 'ok' : 'falta'} cerrar={() => setHecho(null)}>{hecho.texto}</AvisoHecho></div>}
      {(mira.isError || clientes.isError) && <div className="prv-aviso"><AvisoHecho tono="falta">{((mira.error ?? clientes.error) as Error).message}</AvisoHecho></div>}
      <PestanasEstado etiqueta="Qué convocatorias ver" pestanas={pestanas(filas)} actual={pestana} alCambiar={(v) => poner('ver', v === 'abiertas' ? null : v)} sinNumeros={!mira.data} />
      <FiltrosLista>
        <FiltroBuscar etiqueta="Buscar una convocatoria" placeholder="Título, organismo, zona o actividad" valor={texto} alCambiar={(v) => poner('q', v || null)} />
        <FiltroSelector etiqueta="Cliente" valor={de} alCambiar={(v) => poner('de', v || null)} opciones={[{ valor: '', texto: 'Todos' }, ...(clientes.data ?? []).map((c) => ({ valor: c.party_id, texto: c.nombre }))]} />
      </FiltrosLista>
      {!de && d && !!(d.sin_cp.length || d.sin_actividad.length) && (
        <p className="prv-nota prv-aviso">Con más datos saldrían mejor:{' '}
          {!!d.sin_cp.length && <Boton variante="enlace" onClick={() => setSin('cp')}>{d.sin_cp.length === 1 ? '1 cliente sin código postal' : `${d.sin_cp.length.toLocaleString('es-ES')} clientes sin código postal`}</Boton>}
          {!!d.sin_cp.length && !!d.sin_actividad.length && ' y '}
          {!!d.sin_actividad.length && <Boton variante="enlace" onClick={() => setSin('actividad')}>{d.sin_actividad.length === 1 ? '1 sin actividad' : `${d.sin_actividad.length.toLocaleString('es-ES')} sin actividad`}</Boton>}.</p>
      )}
      <TablaLista etiqueta="Convocatorias" columnas={columnas} filas={lista} clave={(f) => f.numero} nombre={(f) => f.titulo} alAbrir={(f) => poner('n', f.numero)} filaActual={params.get('n')} movil={movil}
        tarjeta={(f) => { const x = paraCuantos(f); return <span className="prv-tarjeta"><span>{f.titulo}</span><span className="prv-tarjeta-pie"><Plazo f={f} ahora={ahora} /><Dos t={x.texto} d={f.dudas ? undefined : x.detalle} /></span></span> }}
        vacio={mira.isLoading ? 'Leyendo las convocatorias…' : mira.isError ? 'No se han podido leer.' : filas.length ? 'Ninguna con lo que has elegido.'
          : d && !d.vivas ? <><strong>Todavía no hay convocatorias.</strong> Se leen cada noche del portal oficial.</> : de ? `Ninguna convocatoria abierta encaja con ${nombre}.` : 'Ninguna convocatoria abierta encaja con tus clientes.'} />
      <p className="prv-pie">Fuente: <a href="https://www.infosubvenciones.es" target="_blank" rel="noreferrer">Sistema Nacional de Publicidad de Subvenciones y Ayudas Públicas (BDNS)</a>, {leida}
        {d ? `. ${d.vivas.toLocaleString('es-ES')} convocatorias vivas para empresas y autónomos, cruzadas con ${d.clientes.toLocaleString('es-ES')} clientes${d.por_leer ? `, y ${d.por_leer.toLocaleString('es-ES')} por leer` : ''}` : ''}. Lo que vale es lo que digan las bases.</p>
      {abierta && <PanelSubvencion key={abierta.numero} cuenta={cuenta} f={abierta} de={de ? { party_id: de, nombre } : null} ahora={ahora} hacer={hacer} ocupado={ocupado} aviso={hecho} cerrar={() => poner('n', null)} />}
      {sin && d && <SinDatos que={sin} filas={sin === 'cp' ? d.sin_cp : d.sin_actividad} cerrar={() => setSin(null)} />}
    </div>
  )
}

const SinDatos = ({ que, filas, cerrar }: { que: 'cp' | 'actividad'; filas: SinDato[]; cerrar: () => void }) => (
  <Dialogo lateral titulo={que === 'cp' ? 'Clientes sin código postal' : 'Clientes sin actividad'} alCerrar={cerrar}
    explicacion={que === 'cp' ? 'Sin él no se sabe de qué comunidad son, y las ayudas de una zona salen como «por mirar».' : 'Sin su epígrafe o su CNAE, las ayudas de un sector salen como «por mirar».'}>
    <ul className="prv-lista">{filas.map((f) => <li key={f.party_id}><Link to={rutaConta(`crm/clientes/${f.party_id}?s=datos`)}>{f.cliente}</Link></li>)}</ul>
  </Dialogo>
)
