// src/modules/conta/notificaciones/NotificacionesPage.tsx
//
// NOT1 · El buzón de notificaciones oficiales (/conta/despacho/notificaciones): las de Hacienda, Seguridad Social y demás de todos los
// clientes, por lo que vence antes. Todo lo pendiente sale siempre (regla 7); lo cerrado de hace más de 90 días se dice cuánto es y se
// enseña con un botón. La que se está mirando va en la dirección (?n=…): así la abren los avisos.
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { useIsMobile } from '@/shell/useIsMobile'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { AvisoHecho, Boton, Chip } from '@/modules/conta/diseno'
import { FiltroBuscar, FiltroSelector, FiltrosLista, PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { BotonPulgar, EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { leerClientes } from '@/modules/conta/certificados/api'
import { fecha, TIPOS_NOTIFICACION } from '@/modules/conta/certificados/modelo'
import { personas as leerPersonas } from '@/modules/conta/crm/canal'
import { leerBuzon } from './api'
import { cuantosDocumentos, ESTADO, pestanaDe, pestanas, plazo, salen, type Notificacion } from './modelo'
import { PanelNotificacion } from './PanelNotificacion'
import type { Hacer } from './api'
import { NuevaNotificacion } from './NuevaNotificacion'
import { AjustesBuzon } from './AjustesBuzon'
import { Aplazamientos } from './comprobar/Aplazamientos'
import { EsDeVerdad } from './cliente/EsDeVerdad'
import './buzon.css'

export default function NotificacionesPage() {
  const { accountId: cuenta } = useCuentaConta()
  return cuenta ? <Buzon key={cuenta} cuenta={cuenta} /> : <p className="s-lista-vacia">Cargando la cuenta…</p>
}

const Quien = ({ f }: { f: Notificacion }) => (
  <span className="nbz-dos">{f.cliente ? <strong>{f.cliente}</strong> : <strong className="nbz-falta">¿De quién es?</strong>}<small>{f.cliente ? f.nif : f.notificado ? `Va dirigida a ${f.notificado}` : 'Míralo en el documento'}</small></span>
)
const Queda = ({ f, ahora }: { f: Notificacion; ahora: Date }) => {
  const q = plazo(f, ahora)
  return <span className="nbz-dos nbz-plazo" data-prisa={q.prisa}><strong>{q.texto}</strong><small>{q.detalle}</small></span>
}

function Buzon({ cuenta }: { cuenta: string }) {
  const qc = useQueryClient(), movil = useIsMobile()
  const [params, setParams] = useSearchParams()
  const [todo, setTodo] = useState(false)
  const [hecho, setHecho] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [lado, setLado] = useState<'nueva' | 'ajustes' | 'verdad' | null>(null)
  const q = useQuery({ queryKey: ['cyn-buzon', cuenta, todo], queryFn: () => leerBuzon(cuenta, todo), placeholderData: (antes) => antes })
  const clientes = useQuery({ queryKey: ['cyn-clientes', cuenta], queryFn: () => leerClientes(cuenta), staleTime: 60_000 })
  const personas = useQuery({ queryKey: ['cyn-personas', cuenta], queryFn: () => leerPersonas(cuenta), staleTime: 60_000 })

  const filas = useMemo(() => q.data?.filas ?? [], [q.data])
  // Los días que quedan se cuentan con la hora de la última lectura.
  const ahora = useMemo(() => (q.dataUpdatedAt ? new Date(q.dataUpdatedAt) : new Date()), [q.dataUpdatedAt])
  const pestana = pestanaDe(params.get('ver')), texto = params.get('q') ?? '', quien = params.get('de') ?? ''
  const lista = useMemo(() => salen(filas, pestana, texto, quien), [filas, pestana, texto, quien])
  const abierta = filas.find((f) => f.id === params.get('n')) ?? null
  // Un aviso puede llevar a una cerrada hace tiempo: se busca también entre las antiguas antes de decir que no está.
  const perdida = !!params.get('n') && !!q.data && !abierta
  if (perdida && !todo) setTodo(true)

  const poner = (k: string, v: string | null) => setParams((p) => { const x = new URLSearchParams(p); if (v) x.set(k, v); else x.delete(k); return x }, { replace: true })
  const hacer: Hacer = async (f) => {
    setOcupado(true)
    try { setHecho({ ok: true, texto: await f() }); return true } catch (e) { setHecho({ ok: false, texto: (e as Error).message }); return false } finally {
      setOcupado(false)
      void qc.invalidateQueries({ queryKey: ['cyn-buzon', cuenta] })
      void qc.invalidateQueries({ queryKey: ['crm', cuenta, 'certificados'] })
    }
  }

  const columnas: ColumnaLista<Notificacion>[] = [
    { id: 'plazo', titulo: 'Plazo', prioridad: 1, minimo: 170, celda: (f) => <Queda f={f} ahora={ahora} /> },
    { id: 'cliente', titulo: 'Cliente', prioridad: 1, minimo: 190, celda: (f) => <Quien f={f} /> },
    { id: 'que', titulo: 'Notificación', prioridad: 1, minimo: 240, celda: (f) => <span className="nbz-dos"><span>{f.asunto}</span><small>{f.organismo} · {TIPOS_NOTIFICACION[f.tipo] ?? f.tipo}</small></span> },
    { id: 'estado', titulo: 'Estado', prioridad: 2, minimo: 130, celda: (f) => <Chip tono={ESTADO[f.estado].tono}>{ESTADO[f.estado].nombre}</Chip> },
    { id: 'quien', titulo: 'La lleva', prioridad: 3, minimo: 130, celda: (f) => f.responsable ?? <span className="nbz-falta">Nadie</span> },
    { id: 'puesta', titulo: 'A disposición', prioridad: 4, minimo: 110, celda: (f) => fecha(f.puesta_at) },
    { id: 'documentos', titulo: 'Documentos', prioridad: 5, minimo: 120, celda: (f) => cuantosDocumentos(f.documentos) },
  ]
  const aviso = hecho && <div className="nbz-aviso"><AvisoHecho tono={hecho.ok ? 'ok' : 'falta'} cerrar={() => setHecho(null)}>{hecho.texto}</AvisoHecho></div>
  const comun = { cuenta, clientes: clientes.data ?? [], personas: personas.data ?? [], hacer, ocupado }
  const anteriores = q.data?.anteriores ?? 0
  const apuntar = <Boton variante="principal" onClick={() => setLado('nueva')}>Apuntar una notificación</Boton>

  return (
    <div className="s-pagina">
      <EncabezadoPagina titulo="Notificaciones" frase="Lo que mandan Hacienda, la Seguridad Social y los demás organismos a tus clientes, por lo que vence antes."
        principal={apuntar} derecha={<Aplazamientos cuenta={cuenta} hacer={hacer} ocupado={ocupado} />}
        secundarios={<><Boton onClick={() => setLado('verdad')}>¿Es de verdad?</Boton><Boton onClick={() => setLado('ajustes')}>Avisos</Boton></>}
        masAcciones={[{ titulo: '', acciones: [{ id: 'certificados', etiqueta: 'Certificados y apoderamientos', a: rutaConta('despacho/certificados'), grupo: '' }] }]} />
      {aviso}
      {(q.error || clientes.error || personas.error) && <div className="nbz-aviso"><AvisoHecho tono="falta">{((q.error ?? clientes.error ?? personas.error) as Error).message}</AvisoHecho></div>}
      {perdida && todo && !q.isFetching && <div className="nbz-aviso"><AvisoHecho tono="falta" cerrar={() => poner('n', null)}>Esa notificación ya no está en el buzón, o es de otra cuenta.</AvisoHecho></div>}
      <PestanasEstado etiqueta="Qué notificaciones ver" pestanas={pestanas(filas)} actual={pestana} alCambiar={(v) => poner('ver', v === 'pendientes' ? null : v)} sinNumeros={!q.data} />
      <FiltrosLista>
        <FiltroBuscar etiqueta="Buscar una notificación" placeholder="Cliente, NIF, organismo o asunto" valor={texto} alCambiar={(v) => poner('q', v || null)} />
        <FiltroSelector etiqueta="La lleva" valor={quien} alCambiar={(v) => poner('de', v || null)}
          opciones={[{ valor: '', texto: 'Todos' }, { valor: 'nadie', texto: 'Nadie' }, ...(personas.data ?? []).map((p) => ({ valor: p.user_id, texto: p.nombre }))]} />
      </FiltrosLista>
      <TablaLista etiqueta="Notificaciones" columnas={columnas} filas={lista} clave={(f) => f.id} nombre={(f) => `${f.asunto}, ${f.cliente ?? 'cliente por identificar'}`}
        alAbrir={(f) => { setLado(null); poner('n', f.id) }} filaActual={params.get('n')} movil={movil}
        tarjeta={(f) => <span className="nbz-tarjeta"><Quien f={f} /><span>{f.asunto}</span><span className="nbz-tarjeta-pie"><Queda f={f} ahora={ahora} /><Chip tono={ESTADO[f.estado].tono}>{ESTADO[f.estado].nombre}</Chip></span></span>}
        vacio={q.isLoading ? 'Leyendo el buzón…' : q.isError ? 'No se ha podido leer el buzón.' : texto || quien ? 'Ninguna con lo que has elegido.'
          : pestana === 'pendientes' ? <><strong>Nada pendiente.</strong> Cuando llegue una, apúntala y Sumied avisará antes de que venza.</> : 'Ninguna aquí.'} />
      {pestana === 'cerradas' && anteriores > 0 && <p><Boton variante="enlace" onClick={() => setTodo(true)}>{anteriores === 1 ? 'Ver también 1 cerrada de hace más de 90 días' : `Ver también las ${anteriores.toLocaleString('es-ES')} cerradas de hace más de 90 días`}</Boton></p>}

      {!lado && !abierta && <BotonPulgar>{apuntar}</BotonPulgar>}
      {lado === 'nueva' && <NuevaNotificacion {...comun} cerrar={() => setLado(null)} />}
      {lado === 'ajustes' && <AjustesBuzon cuenta={cuenta} personas={comun.personas} hacer={hacer} ocupado={ocupado} cerrar={() => setLado(null)} />}
      {lado === 'verdad' && <EsDeVerdad cuenta={cuenta} clientes={comun.clientes} hacer={hacer} ocupado={ocupado} cerrar={() => setLado(null)} />}
      {!lado && abierta && <PanelNotificacion key={`${abierta.id}-${abierta.party_id}-${abierta.estado}-${abierta.plazo_hasta}`} {...comun} n={abierta} cerrar={() => poner('n', null)} />}
    </div>
  )
}
