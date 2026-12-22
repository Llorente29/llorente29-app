// src/modules/conta/crm/tareas/TareasPage.tsx
//
// CRM05 · Entrega 2 · «Mis tareas», en /conta/crm/tareas (sin menú aún, como los informes). Lo que tiene Bitrix y lo
// que tienen Asana, Linear y ClickUp, en una pantalla:
//   · VISTAS por mi papel: Lo hago, Ayudo, Encargué, Observo (y Todas, para quien administra). Con su cifra.
//   · TRES FORMAS de verlas: lista agrupada por plazo (Vencidas, Hoy, Esta semana…), tablero por estado (arrastrar
//     una tarjeta la cambia de estado) y calendario del mes (arrastrar una tarea a otro día le cambia la fecha).
//   · En cada tarea: hecha de un clic, prioridad, ficha, etiquetas, progreso de su lista, subtareas, archivos, mensajes
//     sin leer, si está bloqueada por otra y quién la lleva.
//   · Crear: escribir y pulsar Intro (para mí, o para quien elija, con fecha), o desde una plantilla del despacho.
//   · ?tarea=<id> abre esa tarea (lo usan los avisos y la bandeja); ?avisos=1, «Avisos» (lo usa la campana).
// Atajos: n nueva, / buscar, 1-3 cambiar de forma, Esc cerrar. Todo cambio dice en pantalla lo que ha pasado (regla 8).
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type RefObject } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import {
  CalendarDays, ChevronLeft, ChevronRight, Columns3, Flag, List, Lock, MessageSquare, Paperclip,
  Plus, Search, Timer,
} from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import * as canal from '@/modules/conta/crm/canal'
import * as api from '@/modules/conta/crm/tareas/api'
import EnlaceCobranza from '@/modules/conta/crm/cobranza/EnlaceCobranza'
import FichaTarea, { type Decir } from '@/modules/conta/crm/tareas/FichaTarea'
import AvisosCorreo from '@/modules/conta/crm/tareas/AvisosCorreo'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { Cabecera, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import {
  agruparLista, deCampoFecha, diaMadrid, diasDelMes, ESTADOS, estaAbierta, FILAS_POR_GRUPO, moverAlDia, nombreEstado, nombrePrioridad, plazo,
  plazoDeLista, progreso, VISTAS, VISTAS_LISTA, vistaDeDireccion, type EstadoTarea, type TareaFila, type Vista,
} from '@/modules/conta/crm/tareas/modelo'
import './tareas.css'

type Forma = 'lista' | 'tablero' | 'calendario'
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

const fechaCorta = (iso: string | null) => (iso
  ? new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)).replace(/\./g, '')
  : '')

export default function TareasPage() {
  const { accountId: cuenta, userId: yo, esAdmin } = useCuentaConta()
  if (!cuenta) return <p style={{ padding: 24 }}>Cargando la cuenta…</p>
  return <Tareas cuenta={cuenta} yo={yo ?? null} esAdmin={esAdmin} />
}

function Tareas({ cuenta, yo, esAdmin }: { cuenta: string; yo: string | null; esAdmin: boolean }) {
  const qc = useQueryClient()
  const [vista, setVista] = useState<Vista>(() => vistaDeDireccion(window.location.search) ?? 'hago')
  const [forma, setForma] = useState<Forma>('lista')
  const [busca, setBusca] = useState('')
  const [verHechas, setVerHechas] = useState(false)
  const [abierta, setAbierta] = useState<string | null>(() => new URLSearchParams(window.location.search).get('tarea'))
  const [mes, setMes] = useState(() => { const d = diaMadrid(new Date()); return { anio: Number(d.slice(0, 4)), mes: Number(d.slice(5, 7)) } })
  const [tostada, setTostada] = useState<{ ok: boolean; texto: string; deshacer?: () => void } | null>(null)
  const [avisos, setAvisos] = useState(() => (new URLSearchParams(window.location.search).get('avisos') === '1' ? 1 : 0))
  const buscar = useRef<HTMLInputElement>(null)
  const nueva = useRef<HTMLInputElement>(null)
  // CRM14 · «Nueva tarea» desde el buscador (?nueva=1): el cursor ya puesto en el campo de la tarea nueva.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (q.get('nueva') !== '1') return
    nueva.current?.focus()
    q.delete('nueva')
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${q.size ? `?${q}` : ''}`)
  }, [])

  const decir = useCallback<Decir>((ok, texto, deshacer) => setTostada({ ok, texto, deshacer }), [])
  useEffect(() => {
    if (!tostada) return
    const t = window.setTimeout(() => setTostada(null), tostada.ok ? (tostada.deshacer ? 8000 : 4000) : 12000)
    return () => window.clearTimeout(t)
  }, [tostada])

  // Abrir una tarea deja su id en la dirección, para poder pasarla a otro.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (abierta) q.set('tarea', abierta); else q.delete('tarea')
    window.history.replaceState(null, '', `${window.location.pathname}${q.toString() ? `?${q}` : ''}`)
  }, [abierta])

  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], queryFn: () => canal.personas(cuenta), staleTime: 300_000 })
  const personas = useMemo(() => personasQ.data ?? [], [personasQ.data])
  const nombreDe = useCallback((u: string | null) => (u ? personas.find((p) => p.user_id === u)?.nombre ?? '—' : 'Sin responsable'), [personas])

  const rangoMes = useMemo(() => {
    const dias = diasDelMes(mes.anio, mes.mes)
    return { dias, desde: deCampoFecha(`${dias[0].dia}T00:00`)!, hasta: deCampoFecha(`${dias[dias.length - 1].dia}T23:59`)! }
  }, [mes])
  const filtro = useMemo(() => ({
    texto: busca.trim() || undefined,
    hechas: forma === 'calendario' || verHechas || undefined,
    ...(forma === 'calendario' ? { desde: rangoMes.desde, hasta: rangoMes.hasta } : {}),
  }), [busca, verHechas, forma, rangoMes])
  const tareasQ = useQuery({
    queryKey: ['crm', 'tareas', cuenta, vista, filtro],
    queryFn: () => api.leerTareas(cuenta, vista, filtro),
    refetchInterval: 60_000,
  })
  const sinFechaQ = useQuery({
    queryKey: ['crm', 'tareas', cuenta, vista, 'sin-fecha', busca],
    queryFn: async () => (await api.leerTareas(cuenta, vista, { texto: busca.trim() || undefined })).filter((t) => !t.vence_at && !t.empieza_at),
    enabled: forma === 'calendario',
  })
  // La cifra de cada vista: lo abierto de cada una.
  const cifrasQ = useQuery({
    queryKey: ['crm', 'tareas', cuenta, 'cifras'],
    queryFn: async () => {
      const listas = await Promise.all(VISTAS_LISTA.map(async (v) => [v.clave, (await api.leerTareas(cuenta, v.clave, {}, 2000)).filter((t) => estaAbierta(t.estado))] as const))
      const cifras = Object.fromEntries(listas.map(([k, l]) => [k, l.length] as const)) as Record<string, number>
      const todas = listas.find(([k]) => k === 'todas')?.[1] ?? []
      return { cifras, vencidas: todas.filter((t) => plazo(t) === 'vencidas').length }
    },
    staleTime: 30_000,
  })
  const cronoQ = useQuery({ queryKey: ['crm', 'tareas', 'crono', yo], queryFn: () => api.miCronometro(yo!), enabled: !!yo, refetchInterval: 60_000 })
  const plantillasQ = useQuery({ queryKey: ['crm', 'tareas', 'plantillas', cuenta], queryFn: () => api.leerPlantillas(cuenta), staleTime: 300_000 })

  const tareas = useMemo(() => (tareasQ.data ?? []).filter((t) => !t.padre_id || vista !== 'todas'), [tareasQ.data, vista])

  const hacer = useCallback(async (f: () => Promise<string | void>) => {
    try {
      const t = await f()
      if (t) decir(true, t)
    } catch (e) {
      decir(false, e instanceof Error ? e.message : String(e))
    } finally {
      await qc.invalidateQueries({ queryKey: ['crm', 'tareas'] })
    }
  }, [qc, decir])

  const cambiarEstado = useCallback((t: TareaFila, estado: EstadoTarea) => hacer(async () => {
    await api.cambiarTarea(t.id, { estado })
    if (estado === 'hecha' && t.pide_aprobacion && t.creada_por !== yo) return `«${t.titulo}» pasa a revisión de ${nombreDe(t.creada_por)}.`
    return estado === 'hecha' ? `Hecha: «${t.titulo}».` : `«${t.titulo}»: ${nombreEstado(estado)}.`
  }), [hacer, yo, nombreDe])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const escribiendo = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      // CRM14 · Con un panel o el buscador abiertos encima (fuera de esta pantalla), las teclas son suyas.
      if (document.querySelector('.crm-flotante [aria-modal="true"]')) return
      if (e.key === 'Escape') { if (escribiendo) t!.blur(); else if (abierta) setAbierta(null); return }
      if (escribiendo || e.metaKey || e.ctrlKey || e.altKey || abierta) return
      if (e.key === 'n') { e.preventDefault(); nueva.current?.focus() }
      else if (e.key === '/') { e.preventDefault(); buscar.current?.focus() }
      else if (e.key === '1') setForma('lista')
      else if (e.key === '2') setForma('tablero')
      else if (e.key === '3') setForma('calendario')
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [abierta])

  // Una vista que solo se abre por dirección (cola de la bandeja, Ayudo) sigue como pestaña mientras se esté en la pantalla.
  const [vistaDeEntrada] = useState(vista)
  const vistas = [...VISTAS_LISTA, ...VISTAS.filter((v) => v.clave === vistaDeEntrada && !VISTAS_LISTA.some((x) => x.clave === v.clave))]
  const crono = cronoQ.data ?? null
  const cifras = cifrasQ.data?.cifras
  const sinResponsable = cifras?.sin_asignar ?? 0
  // La vista va en la dirección (?vista=), como la tarea abierta.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (vista === 'hago') q.delete('vista'); else q.set('vista', vista)
    window.history.replaceState(null, '', `${window.location.pathname}${q.toString() ? `?${q}` : ''}`)
  }, [vista])
  // El orden en que se ven las tareas de la vista: lo que recorren «anterior» y «siguiente» de la ficha.
  const ordenLista = useMemo(() => agruparLista(tareas).flatMap((g) => g.tareas.map((t) => t.id)), [tareas])

  if (abierta) {
    return (
      <MarcoCrm actual="tareas" cifras={{ tareas: cifras?.hago ?? 0 }}>
        <div className="tar crm-cuerpo tar-ficha-marco">
          <FichaTarea key={abierta} cuenta={cuenta} id={abierta} yo={yo} personas={personas} decir={decir} cronometro={crono} vecinas={ordenLista}
            alCerrar={() => setAbierta(null)} alAbrir={setAbierta} alMisAvisos={() => { setAbierta(null); setAvisos((n) => n + 1) }} />
          {tostada && <Tostada tostada={tostada} cerrar={() => setTostada(null)} />}
        </div>
      </MarcoCrm>
    )
  }

  return (
    <MarcoCrm actual="tareas" cifras={{ tareas: cifras?.hago ?? 0 }}>
    <Cabecera titulo="Tareas" sub={cifrasQ.isSuccess ? `${cifras?.todas ?? 0} abiertas · ${cifrasQ.data.vencidas} vencidas` : 'Lo tuyo y lo que encargas, con su chat.'}
      derecha={(
        <>
          <EnlaceCobranza cuenta={cuenta} />
          <AvisosCorreo key={avisos} cuenta={cuenta} abiertoAlEmpezar={avisos > 0} />
          {crono && (
            <button className="tar-crono" onClick={() => setAbierta(crono.tarea_id)} title="Abrir la tarea que estás contando">
              <Timer size={14} />Contando desde las {fechaCorta(crono.inicio_at).split(', ').pop()}
            </button>
          )}
        </>
      )} />
    <div className="tar crm-cuerpo">
      {sinResponsable > 0 && vista !== 'sin_asignar' && (
        <div className="tar-aviso tar-aviso-reparto" data-tono="duda" data-prueba="aviso-sin-responsable">
          <span><b>{sinResponsable} {sinResponsable === 1 ? 'tarea no tiene responsable' : 'tareas no tienen responsable'}</b>. Hasta que alguien las coja, no avisan a nadie.</span>
          <button className="tar-boton" onClick={() => setVista('sin_asignar')}>Repartirlas</button>
        </div>
      )}

      <div className="tar-barra-vistas" role="tablist" aria-label="Mis tareas">
        {vistas.map((v) => (
          <button key={v.clave} role="tab" aria-selected={vista === v.clave} onClick={() => setVista(v.clave)}>
            {v.nombre}{cifras?.[v.clave] ? <span className="tar-num">{cifras[v.clave]}</span> : null}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <div className="tar-formas" role="group" aria-label="Cómo verlas">
          <button aria-pressed={forma === 'lista'} onClick={() => setForma('lista')} title="Lista (1)"><List size={15} />Lista</button>
          <button aria-pressed={forma === 'tablero'} onClick={() => setForma('tablero')} title="Tablero (2)"><Columns3 size={15} />Tablero</button>
          <button aria-pressed={forma === 'calendario'} onClick={() => setForma('calendario')} title="Calendario (3)"><CalendarDays size={15} />Calendario</button>
        </div>
      </div>

      <div className="tar-herramientas">
        <label className="tar-buscar"><Search size={14} />
          <input ref={buscar} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por título (/)" aria-label="Buscar tareas" />
        </label>
        {forma !== 'calendario' && (
          <label className="tar-check"><input type="checkbox" checked={verHechas} onChange={(e) => setVerHechas(e.target.checked)} />Ver también las cerradas</label>
        )}
        {forma === 'lista' && <span className="tar-gris" style={{ marginLeft: 'auto' }}>Agrupadas por plazo</span>}
      </div>

      {vista === 'cola_bandeja' && (
        <div className="tar-cola">
          <p className="tar-gris">Lo que llegó solo y nadie lleva todavía. Cuando un cliente tenga responsable, sus tareas le llegan solas; o repártelas ahora.</p>
          <button type="button" className="tar-boton" onClick={() => hacer(() => api.repartirCola(cuenta))}>Repartir la cola</button>
        </div>
      )}

      <NuevaTarea cuenta={cuenta} yo={yo} personas={personas} plantillas={plantillasQ.data ?? []} esAdmin={esAdmin} entrada={nueva}
        hacer={hacer} alCrear={(id) => setAbierta(id)} />

      {tareasQ.error && <div className="tar-aviso" data-tono="falta" role="alert">{(tareasQ.error as Error).message}</div>}
      {tareasQ.isPending && <p className="tar-gris">Cargando tareas…</p>}

      {tareasQ.isSuccess && forma === 'lista' && (
        tareas.length ? (
          <ListaTareas tareas={tareas} yo={yo} nombreDe={nombreDe} alAbrir={setAbierta}
            alMarcar={(t) => void cambiarEstado(t, estaAbierta(t.estado) ? 'hecha' : 'pendiente')}
            alCoger={(t) => void hacer(async () => { await api.cambiarTarea(t.id, { responsable_id: yo }); return 'Ahora la llevas tú.' })} />
        ) : <Vacio vista={vista} busca={busca} />
      )}

      {tareasQ.isSuccess && forma === 'tablero' && (
        <Tablero tareas={tareas} nombreDe={nombreDe} alAbrir={setAbierta} alMover={(t, e) => void cambiarEstado(t, e)} />
      )}

      {tareasQ.isSuccess && forma === 'calendario' && (
        <Calendario mes={mes} setMes={setMes} dias={rangoMes.dias} tareas={tareas} sinFecha={sinFechaQ.data ?? []} alAbrir={setAbierta}
          alMover={(t, dia) => void hacer(async () => {
            const vence = moverAlDia(t.vence_at, dia)
            await api.cambiarTarea(t.id, { vence_at: vence })
            return `«${t.titulo}» vence el ${fechaCorta(vence)}.`
          })} />
      )}

      {tostada && <Tostada tostada={tostada} cerrar={() => setTostada(null)} />}
    </div>
    </MarcoCrm>
  )
}

function Tostada({ tostada, cerrar }: { tostada: { ok: boolean; texto: string; deshacer?: () => void }; cerrar: () => void }) {
  return (
    <div className="tar-tostada" data-tono={tostada.ok ? 'ok' : 'falta'} role={tostada.ok ? 'status' : 'alert'}>
      {tostada.texto}
      {tostada.deshacer && <button className="tar-deshacer" onClick={() => { const f = tostada.deshacer; cerrar(); f?.() }}>Deshacer</button>}
      <button onClick={cerrar} aria-label="Cerrar aviso">×</button>
    </div>
  )
}

/** TAR2 · La lista: filas finas por plazo con prioridad y estado, título, cliente, responsable, avance y plazo. «Ver N más» las enseña todas. */
function ListaTareas({ tareas, yo, nombreDe, alAbrir, alMarcar, alCoger }: {
  tareas: TareaFila[]; yo: string | null; nombreDe: (u: string | null) => string
  alAbrir: (id: string) => void; alMarcar: (t: TareaFila) => void; alCoger: (t: TareaFila) => void
}) {
  const [todas, setTodas] = useState<Record<string, boolean>>({})
  return (
    <div className="tl" role="table" aria-label="Tareas">
      <div className="tl-cab" role="row">
        <span /><span role="columnheader">Tarea</span><span role="columnheader">Cliente</span><span role="columnheader">Responsable</span><span role="columnheader">Avance</span><span role="columnheader">Plazo</span>
      </div>
      {agruparLista(tareas).map((g) => {
        const ver = todas[g.clave] ? g.tareas : g.tareas.slice(0, FILAS_POR_GRUPO)
        return (
          <section key={g.clave} className="tl-grupo" data-plazo={g.clave} aria-label={g.nombre}>
            <h2>{g.nombre} <span>{g.tareas.length}</span></h2>
            {ver.map((t) => <FilaLista key={t.id} t={t} yo={yo} nombreDe={nombreDe} alAbrir={() => alAbrir(t.id)} alMarcar={() => alMarcar(t)} alCoger={() => alCoger(t)} />)}
            {g.tareas.length > ver.length && (
              <button className="tl-mas" onClick={() => setTodas({ ...todas, [g.clave]: true })}>Ver {g.tareas.length - ver.length} más</button>
            )}
          </section>
        )
      })}
    </div>
  )
}

function FilaLista({ t, yo, nombreDe, alAbrir, alMarcar, alCoger }: {
  t: TareaFila; yo: string | null; nombreDe: (u: string | null) => string; alAbrir: () => void; alMarcar: () => void; alCoger: () => void
}) {
  const abierta = estaAbierta(t.estado)
  const pr = progreso(t.puntos_hechos, t.puntos_total)
  const vencida = plazo(t) === 'vencidas'
  return (
    <div className="tl-fila" role="row" data-cerrada={!abierta} data-guia={t.puntos_total > 0}>
      <span className="tl-marcas">
        <span className="tl-prio" data-nivel={t.prioridad} title={nombrePrioridad(t.prioridad)}><i /><i /><i /></span>
        <button className="tl-estado" data-estado={t.estado} onClick={alMarcar} title={nombreEstado(t.estado)}
          aria-label={abierta ? `Marcar «${t.titulo}» como hecha` : `Reabrir «${t.titulo}»`} />
      </span>
      <button className="tl-titulo" onClick={alAbrir} role="cell">
        <span>{t.titulo}</span>
        {t.puntos_total > 0 && <span className="tl-guia">Guía</span>}
        {t.bloqueada && <span className="tl-icono" title="Espera a otra tarea"><Lock size={12} /></span>}
        {t.sin_leer > 0 && <span className="tl-icono" data-nuevo title="Mensajes sin leer"><MessageSquare size={12} />{t.sin_leer}</span>}
        {t.archivos > 0 && <span className="tl-icono"><Paperclip size={12} />{t.archivos}</span>}
        {t.prioridad >= 3 && <span className="tl-icono" data-falta><Flag size={12} /></span>}
      </button>
      <span role="cell">{t.registro_titulo ? <span className="tl-cliente">{t.registro_titulo}</span> : <span className="tar-gris">—</span>}</span>
      <span role="cell">
        {t.responsable_id
          ? <span className="tar-persona-cara"><CaraDeUsuario userId={t.responsable_id} nombre={nombreDe(t.responsable_id)} tam={22} />{t.responsable_id === yo ? 'Tú' : nombreDe(t.responsable_id)}</span>
          : abierta ? <button className="tl-coger" onClick={alCoger}>Nadie · <b>Cogerla</b></button> : <span className="tar-gris">Nadie</span>}
      </span>
      <span role="cell" className="tl-avance">{pr.texto && <><span className="tl-barra"><span style={{ width: `${pr.porcentaje}%` }} /></span>{pr.texto}</>}</span>
      <span role="cell" className="tl-plazo" data-vencida={vencida}>{plazoDeLista(t)}</span>
    </div>
  )
}

function Vacio({ vista, busca }: { vista: Vista; busca: string }) {
  if (busca.trim()) return <div className="tar-vacio">Ninguna tarea con «{busca.trim()}» en esta vista.</div>
  const frases: Partial<Record<Vista, string>> = {
    hago: 'No tienes tareas abiertas. Escribe arriba para crear una.',
    ayudo: 'No ayudas en ninguna tarea abierta.',
    encargue: 'No has encargado tareas a nadie que sigan abiertas.',
    observo: 'No observas ninguna tarea abierta. Te añaden al mencionarte en un chat.',
    sin_asignar: 'No hay tareas abiertas sin responsable.',
    cola_bandeja: 'La cola de la bandeja está vacía: todo lo que llegó solo tiene quien lo lleve.',
    todas: 'No hay tareas abiertas en el despacho.',
  }
  return <div className="tar-vacio">{frases[vista] ?? 'Sin tareas.'}</div>
}

function Marcas({ t, nombreDe, conResponsable = true }: { t: TareaFila; nombreDe: (u: string | null) => string; conResponsable?: boolean }) {
  const pr = progreso(t.puntos_hechos, t.puntos_total)
  return (
    <span className="tar-marcas">
      {t.bloqueada && <span className="tar-marca" data-tono="duda" title="Espera a otra tarea"><Lock size={11} />Bloqueada</span>}
      {t.estado === 'revision' && <span className="tar-marca" data-tono="accion">En revisión</span>}
      {t.estado === 'esperando' && <span className="tar-marca" data-tono="duda" title={t.esperando_motivo ?? ''}>Esperando{t.esperando_motivo ? `: ${t.esperando_motivo}` : ''}</span>}
      {t.prioridad >= 3 && <span className="tar-marca" data-tono="falta"><Flag size={11} />{nombrePrioridad(t.prioridad)}</span>}
      {t.registro_titulo && <span className="tar-marca" data-tipo="ficha">{t.registro_titulo}</span>}
      {t.etiquetas.slice(0, 3).map((e) => <span key={e} className="tar-marca" data-tipo="etiqueta">#{e}</span>)}
      {pr.texto && <span className="tar-marca" title="Lista de verificación">☑ {pr.texto}</span>}
      {t.subtareas_total > 0 && <span className="tar-marca" title="Subtareas">↳ {t.subtareas_hechas}/{t.subtareas_total}</span>}
      {t.archivos > 0 && <span className="tar-marca"><Paperclip size={11} />{t.archivos}</span>}
      {t.sin_leer > 0 && <span className="tar-marca" data-tono="nuevo" title="Mensajes sin leer"><MessageSquare size={11} />{t.sin_leer}</span>}
      {conResponsable && t.mi_papel !== 'responsable' && (
        <span className="tar-marca tar-marca-cara">{t.responsable_id && <CaraDeUsuario userId={t.responsable_id} nombre={nombreDe(t.responsable_id)} tam={16} />}{nombreDe(t.responsable_id)}</span>
      )}
    </span>
  )
}

function Tablero({ tareas, nombreDe, alAbrir, alMover }: {
  tareas: TareaFila[]; nombreDe: (u: string | null) => string; alAbrir: (id: string) => void; alMover: (t: TareaFila, e: EstadoTarea) => void
}) {
  const [sobre, setSobre] = useState<EstadoTarea | null>(null)
  const soltar = (e: DragEvent, estado: EstadoTarea) => {
    e.preventDefault(); setSobre(null)
    const t = tareas.find((x) => x.id === e.dataTransfer.getData('text/plain'))
    if (t && t.estado !== estado) alMover(t, estado)
  }
  return (
    <div className="tar-tablero">
      {ESTADOS.map((s) => {
        const col = tareas.filter((t) => t.estado === s.clave)
        return (
          <section key={s.clave} className="tar-columna" data-sobre={sobre === s.clave} aria-label={s.nombre}
            onDragOver={(e) => { e.preventDefault(); setSobre(s.clave) }} onDragLeave={() => setSobre(null)} onDrop={(e) => soltar(e, s.clave)}>
            <h2>{s.nombre} <span className="tar-gris">{col.length}</span></h2>
            {col.map((t) => (
              <button key={t.id} className="tar-tarjeta" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onClick={() => alAbrir(t.id)}>
                <span className="tar-fila-titulo">{t.titulo}</span>
                <Marcas t={t} nombreDe={nombreDe} />
                {t.vence_at && <span className="tar-fecha" data-plazo={plazo(t)}>{fechaCorta(t.vence_at)}</span>}
              </button>
            ))}
          </section>
        )
      })}
    </div>
  )
}

function Calendario({ mes, setMes, dias, tareas, sinFecha, alAbrir, alMover }: {
  mes: { anio: number; mes: number }; setMes: (m: { anio: number; mes: number }) => void; dias: { dia: string; delMes: boolean }[]
  tareas: TareaFila[]; sinFecha: TareaFila[]; alAbrir: (id: string) => void; alMover: (t: TareaFila, dia: string) => void
}) {
  const hoy = diaMadrid(new Date())
  const porDia = useMemo(() => {
    const m = new Map<string, TareaFila[]>()
    for (const t of tareas) {
      const cuando = t.vence_at ?? t.empieza_at
      if (!cuando) continue
      const d = diaMadrid(new Date(cuando))
      m.set(d, [...(m.get(d) ?? []), t])
    }
    return m
  }, [tareas])
  const todas = [...tareas, ...sinFecha]
  const mover = (paso: number) => {
    const total = mes.anio * 12 + (mes.mes - 1) + paso
    setMes({ anio: Math.floor(total / 12), mes: (total % 12) + 1 })
  }
  const soltar = (e: DragEvent, dia: string) => {
    e.preventDefault()
    const t = todas.find((x) => x.id === e.dataTransfer.getData('text/plain'))
    if (t) alMover(t, dia)
  }
  return (
    <div className="tar-calendario-marco">
      <div className="tar-calendario">
        <div className="tar-cal-cabecera">
          <button className="tar-icono" onClick={() => mover(-1)} aria-label="Mes anterior"><ChevronLeft size={16} /></button>
          <h2>{MESES[mes.mes - 1]} de {mes.anio}</h2>
          <button className="tar-icono" onClick={() => mover(1)} aria-label="Mes siguiente"><ChevronRight size={16} /></button>
        </div>
        <div className="tar-cal-rejilla">
          {['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => <div key={d} className="tar-cal-dia-nombre">{d}</div>)}
          {dias.map((d) => (
            <div key={d.dia} className="tar-cal-dia" data-fuera={!d.delMes} data-hoy={d.dia === hoy}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => soltar(e, d.dia)}>
              <span className="tar-cal-num">{Number(d.dia.slice(8))}</span>
              {(porDia.get(d.dia) ?? []).slice(0, 4).map((t) => (
                <button key={t.id} className="tar-cal-tarea" data-cerrada={!estaAbierta(t.estado)} data-plazo={plazo(t)} draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onClick={() => alAbrir(t.id)} title={t.titulo}>{t.titulo}</button>
              ))}
              {(porDia.get(d.dia)?.length ?? 0) > 4 && <span className="tar-gris">y {porDia.get(d.dia)!.length - 4} más</span>}
            </div>
          ))}
        </div>
      </div>
      <aside className="tar-sin-fecha">
        <h2>Sin fecha <span className="tar-gris">{sinFecha.length}</span></h2>
        <p className="tar-gris">Arrástralas a un día para ponerles fecha.</p>
        {sinFecha.map((t) => (
          <button key={t.id} className="tar-cal-tarea" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onClick={() => alAbrir(t.id)}>{t.titulo}</button>
        ))}
      </aside>
    </div>
  )
}

function NuevaTarea({ cuenta, yo, personas, plantillas, esAdmin, entrada, hacer, alCrear }: {
  cuenta: string; yo: string | null; personas: canal.Persona[]; plantillas: { id: string; nombre: string }[]; esAdmin: boolean
  entrada: RefObject<HTMLInputElement | null>; hacer: (f: () => Promise<string | void>) => Promise<void>; alCrear: (id: string) => void
}) {
  const [titulo, setTitulo] = useState('')
  const [para, setPara] = useState<string>('')
  const [vence, setVence] = useState('')
  const responsable = para || yo || undefined
  const crear = () => {
    const t = titulo.trim()
    if (!t) return
    void hacer(async () => {
      await api.crearTarea(cuenta, { titulo: t, responsable_id: responsable, vence_at: deCampoFecha(vence) ?? undefined })
      setTitulo(''); setVence('')
      const quien = !responsable || responsable === yo ? 'para ti' : `para ${personas.find((p) => p.user_id === responsable)?.nombre ?? 'esa persona'} (avisada)`
      return `Tarea creada ${quien}: «${t}».`
    })
  }
  return (
    <div className="tar-nueva">
      <Plus size={16} />
      <input ref={entrada} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Nueva tarea: escribe y pulsa Intro (n)" aria-label="Nueva tarea"
        onKeyDown={(e) => { if (e.key === 'Enter') crear() }} />
      <select className="tar-select" value={para} onChange={(e) => setPara(e.target.value)} aria-label="Para quién">
        <option value="">Para mí</option>
        {personas.filter((p) => p.user_id !== yo).map((p) => <option key={p.user_id} value={p.user_id}>Para {p.nombre}</option>)}
      </select>
      <input type="datetime-local" className="tar-input" value={vence} onChange={(e) => setVence(e.target.value)} aria-label="Vence" style={{ width: 190 }} />
      <button className="tar-boton principal" disabled={!titulo.trim()} onClick={crear}>Crear</button>
      {plantillas.length > 0 ? (<>
        <select className="tar-select" value="" aria-label="Desde una plantilla"
          onChange={(e) => {
            const pl = plantillas.find((x) => x.id === e.target.value)
            if (!pl) return
            void hacer(async () => {
              const id = await api.crearDesdePlantilla(pl.id, { responsable_id: responsable, ...(titulo.trim() ? { titulo: titulo.trim() } : {}) })
              setTitulo('')
              alCrear(id)
              return `Creada desde «${pl.nombre}», con su lista y sus subtareas.`
            })
          }}>
          <option value="">Desde una plantilla…</option>
          {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
        <Link className="tar-boton" to={rutaConta('crm/plantillas')}>Gestionar plantillas</Link>
      </>) : esAdmin ? (<>
        <button className="tar-boton" onClick={() => void hacer(async () => {
          const n = await api.ponerPlantillasDeSerie(cuenta, 'asesoria')
          return n ? `Puestas ${n} plantillas de asesoría (cambio de asesoría, alta de autónomo, constitución de sociedad).` : 'Las plantillas de serie ya estaban.'
        })}>Poner plantillas de asesoría</button>
        <Link className="tar-boton" to={rutaConta('crm/plantillas')}>Gestionar plantillas</Link>
      </>) : null}
    </div>
  )
}
