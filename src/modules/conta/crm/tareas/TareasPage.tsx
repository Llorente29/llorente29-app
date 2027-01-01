// src/modules/conta/crm/tareas/TareasPage.tsx
//
// CRM05 · TAR3 · «Tareas», en /conta/crm/tareas (maqueta «Tareas y embudos», aprobada por Julio el 23/12):
//   · VISTAS: Mías, Encargué, Ayudo, Sigo, Sin responsable y Todo el equipo, con su cifra.
//   · SEIS FORMAS: lista (por plazo, por cliente o por persona), tablero por plazos, por estados, calendario, el plan del equipo (TAR5) y el Gantt (GAN1).
//   · ALTA RÁPIDA encima de la lista: «Llamar a Hacienda mañana @Ana» y Intro (TAR5).
//   · TODO SE CAMBIA SIN ABRIR LA TAREA: fecha, persona y estado, con «Deshacer». Se eligen varias y se cambian juntas.
//   · Al pulsar una tarea se abre AL LADO (PanelTarea); «Abrir entera» lleva a la ficha de siempre (FichaTarea).
//   · Filtros: texto (título, cliente o etiqueta), cliente, persona, vencidas, sin leer, esperando, por revisar y cerradas.
//   · ?tarea=<id> abre la ficha entera (lo usan los avisos y la bandeja); ?lado=<id>, al lado; ?vista=; ?avisos=1; ?nueva=1.
// Atajos: n nueva, / buscar, 1-5 cambiar de forma, Esc cerrar. Todo cambio dice en pantalla lo que ha pasado (regla 8).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, CalendarRange, ChartGantt, Clock, Columns3, List, Plus, Search, ListFilter, Timer, X } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import * as canal from '@/modules/conta/crm/canal'
import * as api from '@/modules/conta/crm/tareas/api'
import EnlaceCobranza from '@/modules/conta/crm/cobranza/EnlaceCobranza'
import FichaTarea from '@/modules/conta/crm/tareas/FichaTarea'
import PanelTarea from '@/modules/conta/crm/tareas/PanelTarea'
import NuevaTarea from '@/modules/conta/crm/tareas/NuevaTarea'
import { BotonColumnas, BotonExcel } from '@/modules/conta/crm/listas/BotonesLista'
import { sacarAExcel } from '@/modules/conta/crm/listas/sacar'
import { useColumnas } from '@/modules/conta/crm/listas/useColumnas'
import { CLAVE_COLUMNAS_TAREAS, COLUMNAS_TAREAS, excelDeTareas } from '@/modules/conta/crm/tareas/columnasTareas'
import ListaTareas from '@/modules/conta/crm/tareas/ListaTareas'
import TableroTareas from '@/modules/conta/crm/tareas/TableroTareas'
import PlanEquipo from '@/modules/conta/crm/tareas/PlanEquipo'
import AltaRapida from '@/modules/conta/crm/tareas/AltaRapida'
import VariasTareas from '@/modules/conta/crm/tareas/ia/VariasTareas'
import GanttTareas from '@/modules/conta/crm/tareas/GanttTareas'
import { colocarDetras, correr, ESCALAS, estirar, pegaDelLazo, type Escala } from '@/modules/conta/crm/tareas/gantt'
import CalendarioTareas from '@/modules/conta/crm/tareas/CalendarioTareas'
import MenuCelda, { type MenuAbierto, type OpcionMenu } from '@/modules/conta/crm/tareas/MenuCelda'
import type { AbrirCelda, TareaCorta } from '@/modules/conta/crm/tareas/celdas'
import Tostada from '@/modules/conta/crm/tareas/Tostada'
import { useTostada } from '@/modules/conta/crm/tareas/useTostada'
import AvisosCorreo from '@/modules/conta/crm/tareas/AvisosCorreo'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { Cabecera, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import {
  deCampoFecha, diaCorto, diaMadrid, diasDelMes, ESTADOS, estaAbierta, fechaDeFila, filtrarTareas, gruposDe, moverAlDia, moverEnPlan, NADIE, nombreEstado,
  opcionesDeFecha, quienTarea, sinPartes, venceElDia, TRAMOS, tramoDe, VISTAS, VISTAS_LISTA, type Tramo, vistaDeDireccion, type Agrupar, type EstadoTarea, type FiltroLista, type TareaFila, type Vista,
} from '@/modules/conta/crm/tareas/modelo'
import './tareas.css'
import './lista.css'

type Forma = 'lista' | 'plazos' | 'estados' | 'calendario' | 'plan' | 'gantt'
const FORMAS: { clave: Forma; nombre: string; icono: typeof List }[] = [
  { clave: 'lista', nombre: 'Lista', icono: List },
  { clave: 'plazos', nombre: 'Plazos', icono: Clock },
  { clave: 'estados', nombre: 'Estados', icono: Columns3 },
  { clave: 'calendario', nombre: 'Calendario', icono: CalendarDays },
  { clave: 'plan', nombre: 'Plan', icono: CalendarRange },
  { clave: 'gantt', nombre: 'Gantt', icono: ChartGantt },
]
/** Lo más que devuelve la base de una vez (conta_crm_tareas). Si se llega, se dice. */
const TOPE = 2000
const SIN_FILTRO: FiltroLista = { texto: '', ficha: '', persona: '', vencidas: false, sinLeer: false, cerradas: false, estado: '' }

/** La forma y el grupo que eligió esta persona en este navegador. Sin almacén (o con algo raro), los de fábrica. */
const CLAVE_FORMA = 'sumied.tareas.forma'
const CLAVE_AGRUPAR = 'sumied.tareas.agrupar'
const CLAVE_ESCALA = 'sumied.tareas.gantt.escala'
function guardado<T extends string>(clave: string, validos: readonly T[], fabrica: T): T {
  try { const v = window.localStorage.getItem(clave) as T | null; return v && validos.includes(v) ? v : fabrica } catch { return fabrica }
}
const guardar = (clave: string, valor: string) => { try { window.localStorage.setItem(clave, valor) } catch { /* sin almacén: solo se pierde el recuerdo */ } }

type Cambios = Partial<Pick<TareaFila, 'estado' | 'vence_at' | 'empieza_at' | 'responsable_id'>>
type Resultado = string | { texto: string; deshacer: () => Promise<string> } | void

const cuantas = (ts: readonly TareaCorta[]) => (ts.length === 1 ? `«${ts[0].titulo}»` : `${ts.length} tareas`)
/** «hoy», «mañana» o «el mar 12 ene». */
const cuando = (dia: string) => { const f = fechaDeFila(moverAlDia(null, dia)); return ['Hoy', 'Mañana', 'Ayer'].includes(f) ? f.toLowerCase() : `el ${f}` }

export default function TareasPage() {
  const { accountId: cuenta, userId: yo, esAdmin } = useCuentaConta()
  if (!cuenta) return <p style={{ padding: 24 }}>Cargando la cuenta…</p>
  return <Tareas cuenta={cuenta} yo={yo ?? null} esAdmin={esAdmin} />
}

function Tareas({ cuenta, yo, esAdmin }: { cuenta: string; yo: string | null; esAdmin: boolean }) {
  const qc = useQueryClient()
  const [entrada] = useState(() => new URLSearchParams(window.location.search))
  const [vista, setVista] = useState<Vista>(() => vistaDeDireccion(window.location.search) ?? 'hago')
  const [forma, setForma] = useState<Forma>(() => guardado(CLAVE_FORMA, FORMAS.map((f) => f.clave), 'lista'))
  const [agrupar, setAgrupar] = useState<Agrupar>(() => guardado(CLAVE_AGRUPAR, ['plazo', 'cliente', 'persona'] as const, 'plazo'))
  const [escala, setEscala] = useState<Escala>(() => guardado(CLAVE_ESCALA, ESCALAS.map((e) => e.clave), 'dia'))
  const [filtro, setFiltro] = useState<FiltroLista>(SIN_FILTRO)
  // En el móvil, los filtros que no son «Vencidas» van plegados; el botón dice cuántos hay puestos.
  const [elegido, setTramo] = useState<Tramo | null>(null)
  const [masFiltros, setMasFiltros] = useState(false)
  const otrosFiltros = [filtro.sinLeer, filtro.estado, filtro.cerradas].filter(Boolean).length
  const [entera, setEntera] = useState<string | null>(entrada.get('tarea'))
  const [lado, setLado] = useState<string | null>(entrada.get('lado'))
  const [creando, setCreando] = useState(entrada.get('nueva') === '1')
  const [varias, setVarias] = useState(false)
  const [elegidas, setElegidas] = useState<ReadonlySet<string>>(new Set())
  const [menu, setMenu] = useState<MenuAbierto | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [mes, setMes] = useState(() => { const d = diaMadrid(new Date()); return { anio: Number(d.slice(0, 4)), mes: Number(d.slice(5, 7)) } })
  const { tostada, decir, callar } = useTostada()
  const [avisos, setAvisos] = useState(entrada.get('avisos') === '1' ? 1 : 0)
  const buscar = useRef<HTMLInputElement>(null)

  // La dirección dice lo que se está viendo (vista y tarea abierta), para poder pasarla a otro.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    q.delete('nueva')
    if (entera) q.set('tarea', entera); else q.delete('tarea')
    if (lado && !entera) q.set('lado', lado); else q.delete('lado')
    if (vista === 'hago') q.delete('vista'); else q.set('vista', vista)
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${q.toString() ? `?${q}` : ''}`)
  }, [entera, lado, vista])

  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], queryFn: () => canal.personas(cuenta), staleTime: 300_000 })
  const personas = useMemo(() => personasQ.data ?? [], [personasQ.data])
  const nombreDe = useCallback((u: string | null) => (u ? personas.find((p) => p.user_id === u)?.nombre ?? '—' : 'Sin responsable'), [personas])

  const rangoMes = useMemo(() => {
    const dias = diasDelMes(mes.anio, mes.mes)
    return { dias, desde: deCampoFecha(`${dias[0].dia}T00:00`)!, hasta: deCampoFecha(`${dias[dias.length - 1].dia}T23:59`)! }
  }, [mes])
  // El calendario pide su mes (también lo cerrado); lo demás, la vista entera, y se filtra aquí.
  const pedir = useMemo(() => (forma === 'calendario'
    ? { hechas: true, desde: rangoMes.desde, hasta: rangoMes.hasta } : { hechas: filtro.cerradas || undefined }), [forma, rangoMes, filtro.cerradas])
  const tareasQ = useQuery({
    queryKey: ['crm', 'tareas', cuenta, vista, pedir], queryFn: () => api.leerVista(cuenta, yo, vista, pedir, TOPE), refetchInterval: 60_000,
  })
  const sinFechaQ = useQuery({
    queryKey: ['crm', 'tareas', cuenta, vista, 'sin-fecha'], enabled: forma === 'calendario',
    queryFn: async () => (await api.leerVista(cuenta, yo, vista, {}, TOPE)).filter((t) => !t.vence_at && !t.empieza_at),
  })
  // La cifra de cada vista: lo abierto de cada una, sin las partes que van dentro de su tarea.
  const cifrasQ = useQuery({
    queryKey: ['crm', 'tareas', cuenta, 'cifras'], staleTime: 30_000,
    queryFn: async () => Object.fromEntries(await Promise.all(VISTAS_LISTA.map(async (v) =>
      [v.clave, sinPartes((await api.leerVista(cuenta, yo, v.clave, {}, TOPE)).filter((t) => estaAbierta(t.estado))).length] as const))) as Partial<Record<Vista, number>>,
  })
  const pasosQ = useQuery({ queryKey: ['crm', 'tareas', cuenta, 'pasos'], queryFn: () => api.siguientesPasos(cuenta), refetchInterval: 60_000, retry: 1 })
  const cronoQ = useQuery({ queryKey: ['crm', 'tareas', 'crono', yo], queryFn: () => api.miCronometro(yo!), enabled: !!yo, refetchInterval: 60_000 })

  const lazosQ = useQuery({ queryKey: ['crm', 'tareas', 'lazos', cuenta], queryFn: () => api.leerLazos(cuenta), enabled: forma === 'gantt', refetchInterval: 60_000 })

  const leidas = useMemo(() => (tareasQ.data ?? []).map((t) => ({ ...t, siguiente_paso: pasosQ.data?.[t.id] ?? null })), [tareasQ.data, pasosQ.data])
  const enCalendario = forma === 'calendario'
  // Una parte va dentro de su tarea, salvo que su tarea no esté en la lista. En el Gantt salen debajo de la suya; en el calendario y el plan, por su fecha.
  const conPartes = forma === 'gantt' || ((enCalendario || forma === 'plan') && vista !== 'todas')
  const filtradas = useMemo(() => {
    const ts = filtrarTareas(leidas, enCalendario ? { ...filtro, cerradas: true } : filtro)
    return conPartes ? ts : sinPartes(ts)
  }, [leidas, filtro, enCalendario, conPartes])
  const conTramo = forma === 'lista' || forma === 'estados'
  // De entrada, lo de hoy; si hoy no hay nada, todas.
  const tramo: Tramo = elegido ?? (filtradas.some((t) => estaAbierta(t.estado) && tramoDe(t) === 'hoy') ? 'hoy' : 'todas')
  const visibles = useMemo(() => (!conTramo || tramo === 'todas' ? filtradas : filtradas.filter((t) => !estaAbierta(t.estado) || tramoDe(t) === tramo)), [filtradas, conTramo, tramo])
  const enTramo = (x: Tramo) => filtradas.filter((t) => estaAbierta(t.estado) && (x === 'todas' || tramoDe(t) === x)).length
  const grupos = useMemo(() => gruposDe(visibles, agrupar, nombreDe), [visibles, agrupar, nombreDe])
  // El orden en que se ven: lo que recorren «anterior» y «siguiente» de la ficha.
  const orden = useMemo(() => grupos.flatMap((g) => g.tareas.map((t) => t.id)), [grupos])
  const clientes = useMemo(() => [...new Map(leidas.filter((t) => t.registro_id).map((t) => [t.registro_id!, t.registro_titulo ?? 'Cliente sin nombre'])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'es')), [leidas])
  const abiertas = (conPartes ? leidas : sinPartes(leidas)).filter((t) => estaAbierta(t.estado))
  const enEstado = (e: EstadoTarea) => abiertas.filter((t) => t.estado === e).length
  const conNuevos = abiertas.filter((t) => t.sin_leer > 0).length
  // Solo cuentan las elegidas que se ven: nada se cambia fuera de la vista.
  const elegidasVistas = useMemo(() => visibles.filter((t) => elegidas.has(t.id)), [visibles, elegidas])
  const filtrando = !!(filtro.texto.trim() || filtro.ficha || filtro.persona || filtro.vencidas || filtro.sinLeer || filtro.estado)

  // CRML1 · Las columnas de la lista y el Excel: las elegidas o, si no hay ninguna, lo que se ve y en su orden.
  const columnas = useColumnas(CLAVE_COLUMNAS_TAREAS, COLUMNAS_TAREAS)
  const enOrden = useMemo(() => grupos.flatMap((g) => g.tareas), [grupos])
  const aExcel = elegidasVistas.length ? enOrden.filter((t) => elegidas.has(t.id)) : enOrden

  // Primero se corta lo que se esté leyendo: react-query no repite una PRIMERA lectura a medias, así que una tarea creada
  // antes de que acabara de cargar la lista no salía hasta recargar la página (e2e 51248527812).
  const releer = useCallback(async () => {
    const claves = [['crm', 'tareas'], ['crm', 'comentarios', 'tarea']]
    await Promise.all(claves.map((queryKey) => qc.cancelQueries({ queryKey })))
    await Promise.all(claves.map((queryKey) => qc.invalidateQueries({ queryKey })))
  }, [qc])

  /** Hace algo y lo dice: su frase, o la frase y cómo deshacerlo. Si falla, el porqué. Al acabar, vuelve a leer. */
  const hacer = useCallback(async (f: () => Promise<Resultado>): Promise<void> => {
    const fallo = (e: unknown) => decir(false, e instanceof Error ? e.message : String(e))
    setOcupado(true)
    try {
      const r = await f()
      if (typeof r === 'string') decir(true, r)
      else if (r) decir(true, r.texto, () => void r.deshacer().then((t) => decir(true, t), fallo).then(releer))
    } catch (e) { fallo(e) } finally {
      setOcupado(false)
      await releer()
    }
  }, [decir, releer])

  /** Guarda los cambios de cada tarea: se ven al momento, y devuelve las que han ido bien y por qué no las demás. */
  const escribir = useCallback(async (ts: readonly TareaCorta[], nuevos: ReadonlyMap<string, Cambios>) => {
    await qc.cancelQueries({ queryKey: ['crm', 'tareas', cuenta] })
    qc.setQueriesData<unknown>({ queryKey: ['crm', 'tareas', cuenta] }, (v: unknown) => (Array.isArray(v)
      ? (v as TareaFila[]).map((x) => (nuevos.has(x.id) ? { ...x, ...nuevos.get(x.id) } : x)) : v))
    const bien: TareaCorta[] = []
    const fallos: string[] = []
    // De cinco en cinco: elegir cien no son cien peticiones a la vez.
    for (let i = 0; i < ts.length; i += 5) {
      await Promise.all(ts.slice(i, i + 5).map(async (t) => {
        try { await api.cambiarTarea(t.id, nuevos.get(t.id)!); bien.push(t) } catch (e) { fallos.push(e instanceof Error ? e.message : String(e)) }
      }))
    }
    await releer()
    return { bien, fallos }
  }, [qc, cuenta, releer])

  /**
   * Cambia una o varias tareas y lo dice; «Deshacer» devuelve cada una a como estaba. Si alguna no se puede cambiar, se
   * dice cuántas y por qué, y las demás quedan cambiadas.
   */
  const aplicar = useCallback(async (ts: readonly TareaCorta[], cambios: (t: TareaCorta) => Cambios, texto: string, conDeshacer = true): Promise<void> => {
    if (!ts.length) return
    const nuevos = new Map(ts.map((t) => [t.id, cambios(t)] as const))
    const { bien, fallos } = await escribir(ts, nuevos)
    const comoEstaba = (t: TareaCorta) => Object.fromEntries(Object.keys(nuevos.get(t.id)!).map((k) => [k, t[k as keyof Cambios]])) as Cambios
    const deshacer = conDeshacer && bien.length ? () => void escribir(bien, new Map(bien.map((t) => [t.id, comoEstaba(t)] as const))).then((r) => (r.fallos.length
      ? decir(false, `No se ha podido deshacer del todo: ${[...new Set(r.fallos)].join(' ')}`)
      : decir(true, bien.length === 1 ? `«${bien[0].titulo}» vuelve a como estaba.` : `${bien.length} tareas vuelven a como estaban.`))) : undefined
    if (!fallos.length) { decir(true, texto, deshacer); return }
    const cuales = bien.length ? `${bien.length} de ${ts.length} cambiadas; ${fallos.length} no` : ts.length === 1 ? `«${ts[0].titulo}» no se ha cambiado` : 'No se ha cambiado ninguna'
    decir(false, `${cuales}: ${[...new Set(fallos)].join(' ')}`, deshacer)
  }, [escribir, decir])

  const ponerEstado = useCallback((ts: readonly TareaCorta[], estado: EstadoTarea) => {
    const aRevision = estado === 'hecha' ? ts.filter((t) => t.pide_aprobacion && t.creada_por !== yo) : []
    const texto = ts.length === 1 && aRevision.length ? `«${ts[0].titulo}» pasa a revisión de ${nombreDe(ts[0].creada_por)}.`
      : estado === 'hecha' ? `${ts.length === 1 ? 'Hecha' : 'Hechas'}: ${cuantas(ts)}.${aRevision.length ? ` ${aRevision.length} van antes a revisión de quien las encargó.` : ''}`
        : `${cuantas(ts)}: ${nombreEstado(estado).toLowerCase()}.`
    // Al cerrar una que se repite nace la siguiente: deshacerlo no la quitaría, así que ahí no se ofrece.
    void aplicar(ts, () => ({ estado }), texto, !(estado === 'hecha' && ts.some((t) => t.repetir)))
  }, [aplicar, nombreDe, yo])
  const ponerDia = useCallback((ts: readonly TareaCorta[], dia: string | null) => {
    void aplicar(ts, (t) => ({ vence_at: dia ? venceElDia(t.vence_at, dia) : null }),
      dia ? `${cuantas(ts)}: ${ts.length === 1 ? 'vence' : 'vencen'} ${cuando(dia)}.` : `${cuantas(ts)}: sin fecha.`)
  }, [aplicar])
  const ponerPersona = useCallback((ts: readonly TareaCorta[], u: string | null) => {
    const uno = ts.length === 1
    void aplicar(ts, () => ({ responsable_id: u }), !u ? `${cuantas(ts)}: sin responsable.`
      : u === yo ? (uno ? 'Ahora la llevas tú.' : `Ahora llevas tú ${ts.length} tareas.`) : uno ? `Ahora la lleva ${nombreDe(u)} (avisado).` : `${ts.length} tareas para ${nombreDe(u)} (avisado).`)
  }, [aplicar, nombreDe, yo])
  /** Soltar en el plan: el día y, si es de otra persona, quién la lleva. */
  const moverPlan = (t: TareaFila, dia: string, persona: string | null) => {
    const cambia = persona !== quienTarea(t)
    void aplicar([t], () => ({ ...moverEnPlan(t, dia), ...(cambia ? { responsable_id: persona } : {}) }),
      `«${t.titulo}»: ${t.empieza_at ? 'empieza' : 'vence'} ${cuando(dia)}${!cambia ? '' : !persona ? ', sin responsable' : persona === yo ? ', y la llevas tú' : `, y la lleva ${nombreDe(persona)} (avisado)`}.`)
  }
  /** GAN1 · «A» esperará a «B», y se dice; «Deshacer» lo quita. */
  const enlazar = (t: TareaFila, previa: TareaFila) => {
    const pega = pegaDelLazo(t.id, previa.id, lazosQ.data ?? [])
    if (pega) { decir(false, `«${t.titulo}» no puede esperar a «${previa.titulo}». ${pega}`); return }
    void hacer(async () => {
      await api.ponerDependencia(cuenta, t.id, previa.id)
      return { texto: `«${t.titulo}» espera ahora a «${previa.titulo}».`, deshacer: async () => { await api.quitarDependencia(t.id, previa.id); return `«${t.titulo}» ya no espera a «${previa.titulo}».` } }
    })
  }
  const colocar = () => {
    const nuevos = colocarDetras(visibles, lazosQ.data ?? [])
    const ts = visibles.filter((t) => nuevos.has(t.id))
    void aplicar(ts, (t) => nuevos.get(t.id)!, ts.length === 1 ? `${cuantas(ts)} empieza ahora cuando acaba la que espera.` : `${cuantas(ts)} empiezan ahora cuando acaba la que esperan.`)
  }
  /** Lo que se dice al mover o alargar una barra: sus fechas nuevas. */
  const conFechas = (t: TareaFila, c: Cambios) => {
    const e = c.empieza_at ?? t.empieza_at, v = c.vence_at ?? t.vence_at
    const dia = (iso: string) => cuando(diaMadrid(new Date(iso)))
    void aplicar([t], () => c, `«${t.titulo}»: ${[e && `empieza ${dia(e)}`, v && `vence ${dia(v)}`].filter(Boolean).join(' y ')}.`)
  }
  /** Lo recién creado se tiene que ver: si no cae en lo que se está mirando, se pasa a su tramo. */
  const verLaNueva = (vence_at: string | null) => { const suyo = tramoDe({ estado: 'pendiente', vence_at, creado_at: new Date().toISOString() }); if (tramo !== 'todas' && tramo !== suyo) setTramo(suyo) }
  const crearRapida = async (x: { titulo: string; vence_at: string | null; responsable_id: string | null }): Promise<boolean> => {
    try {
      await api.crearTarea(cuenta, { titulo: x.titulo, vence_at: x.vence_at ?? undefined, responsable_id: x.responsable_id ?? undefined })
    } catch (e) { decir(false, `No se ha creado: ${e instanceof Error ? e.message : String(e)}`); return false }
    decir(true, `Tarea creada ${!x.responsable_id ? 'sin responsable' : x.responsable_id === yo ? 'para ti' : `para ${nombreDe(x.responsable_id)} (avisado)`}: «${x.titulo}»${x.vence_at ? `, ${fechaDeFila(x.vence_at).toLowerCase()}` : ''}.`)
    verLaNueva(x.vence_at)
    await releer()
    return true
  }
  const marcar = useCallback((t: TareaCorta) => ponerEstado([t], estaAbierta(t.estado) ? 'hecha' : 'pendiente'), [ponerEstado])

  const abrirMenu = useCallback((campo: 'fecha' | 'persona' | 'estado', ts: readonly TareaCorta[], ancla: HTMLElement) => {
    if (campo === 'fecha') {
      const fechas = opcionesDeFecha()
      setMenu({
        ancla, titulo: 'Fecha', opciones: fechas.map((f, i) => ({ clave: String(i), nombre: f.nombre, apoyo: f.dia ? diaCorto(moverAlDia(null, f.dia)) : undefined })),
        alElegir: (i) => ponerDia(ts, fechas[Number(i)].dia), alElegirDia: (dia) => ponerDia(ts, dia),
      })
    } else if (campo === 'persona') {
      const opcion = (u: string, nombre: string): OpcionMenu => ({ clave: u, nombre, nodo: <CaraDeUsuario userId={u} nombre={nombreDe(u)} tam={22} /> })
      setMenu({
        ancla, titulo: 'Persona', alElegir: (u) => ponerPersona(ts, u === NADIE ? null : u),
        opciones: [...(yo ? [opcion(yo, 'Yo')] : []), ...personas.filter((p) => p.user_id !== yo).map((p) => opcion(p.user_id, p.nombre)),
          { clave: NADIE, nombre: 'Nadie', nodo: <span className="tl-nadie" aria-hidden>?</span> }],
      })
    } else {
      setMenu({
        ancla, titulo: 'Estado', opciones: ESTADOS.map((e) => ({ clave: e.clave, nombre: e.nombre, nodo: <i className="tl-punto" data-estado={e.clave} /> })),
        alElegir: (e) => ponerEstado(ts, e as EstadoTarea),
      })
    }
  }, [nombreDe, personas, ponerDia, ponerEstado, ponerPersona, yo])
  const abrirCelda = useCallback<AbrirCelda>((campo, t, ancla) => abrirMenu(campo, [t], ancla), [abrirMenu])
  const conElegidas = (f: (ts: TareaFila[]) => void) => { const ts = elegidasVistas; setElegidas(new Set()); f(ts) }

  const elegirForma = useCallback((f: Forma) => { setForma(f); guardar(CLAVE_FORMA, f); if (f === 'estados') setFiltro((x) => ({ ...x, estado: '' })); setElegidas(new Set()) }, [])
  const alternarLado = (id: string) => setLado((l) => (l === id ? null : id))

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const escribiendo = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      // CRM14 · Con un panel o el buscador abiertos encima (fuera de esta pantalla), las teclas son suyas.
      if (menu || creando || varias || document.querySelector('.crm-flotante [aria-modal="true"]')) return
      if (e.key === 'Escape') { if (escribiendo) t!.blur(); else if (entera) setEntera(null); else if (elegidas.size) setElegidas(new Set()); else if (lado) setLado(null); return }
      if (escribiendo || e.metaKey || e.ctrlKey || e.altKey || entera) return
      if (e.key === 'n') { e.preventDefault(); setCreando(true) }
      else if (e.key === '/') { e.preventDefault(); buscar.current?.focus() }
      else if (FORMAS[Number(e.key) - 1]) elegirForma(FORMAS[Number(e.key) - 1].clave)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [menu, creando, varias, entera, elegidas, lado, elegirForma])

  // Una vista que solo se abre por dirección (la cola de la bandeja) sigue como pestaña mientras se esté en la pantalla.
  const [vistaDeEntrada] = useState(vista)
  const vistas = [...VISTAS_LISTA, ...VISTAS.filter((v) => v.clave === vistaDeEntrada && !VISTAS_LISTA.some((x) => x.clave === v.clave))]
  const crono = cronoQ.data ?? null
  const cifras = cifrasQ.data
  const cambiarVista = (v: Vista) => { setVista(v); setTramo(null); setElegidas(new Set()); setFiltro((f) => ({ ...f, persona: '', ficha: '' })) }
  const alta = <AltaRapida personas={personas} yo={yo} sinNadie={vista === 'sin_asignar'} alCrear={crearRapida} alVarias={() => setVarias(true)} />
  const aviso = tostada && <Tostada tostada={tostada} cerrar={callar} />

  if (entera) {
    return (
      <MarcoCrm actual="tareas" cifras={{ tareas: cifras?.hago ?? 0 }}>
        <div className="tar crm-cuerpo tar-ficha-marco">
          <FichaTarea key={entera} cuenta={cuenta} id={entera} yo={yo} personas={personas} decir={decir} cronometro={crono} vecinas={orden}
            alCerrar={() => setEntera(null)} alAbrir={setEntera} alMisAvisos={() => { setEntera(null); setAvisos((n) => n + 1) }} />
          {aviso}
        </div>
      </MarcoCrm>
    )
  }

  return (
    <MarcoCrm actual="tareas" cifras={{ tareas: cifras?.hago ?? 0 }}>
      <div className="tar3 tn27" data-lado={!!lado}>
        <div className="tar3-principal">
          <Cabecera titulo="Tareas" derecha={(
            <>
              <EnlaceCobranza cuenta={cuenta} />
              {crono && (
                <button className="tar-crono" onClick={() => setLado(crono.tarea_id)} title="Abrir la tarea que estás contando">
                  <Timer size={14} />Contando desde las {new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(crono.inicio_at))}
                </button>
              )}
              {(forma === 'lista' || forma === 'plazos' || forma === 'estados') && <BotonExcel cuantas={aExcel.length} elegidas={elegidasVistas.length > 0} clase="tar-boton" alBajar={() => void sacarAExcel(excelDeTareas(`Tareas ${VISTAS.find((v) => v.clave === vista)?.nombre ?? ''}`, aExcel, columnas.visibles, nombreDe), 'tarea', 'tareas').then((x) => decir(true, x), (e) => decir(false, `No se ha podido sacar el Excel: ${e instanceof Error ? e.message : String(e)}`))} />}
              <AvisosCorreo key={avisos} cuenta={cuenta} abiertoAlEmpezar={avisos > 0} />
              <button type="button" className="tar-boton principal tar3-nueva" onClick={() => setCreando(true)} title="Nueva tarea (n)"><Plus size={15} aria-hidden />Nueva tarea</button>
            </>
          )} />
          <div className="tar crm-cuerpo">
            <div className="tar3-arriba">
              <div className="tar-barra-vistas" role="tablist" aria-label="Qué tareas">
                {vistas.map((v) => (
                  <button key={v.clave} role="tab" aria-selected={vista === v.clave} onClick={() => cambiarVista(v.clave)}>
                    {v.nombre}{cifras?.[v.clave] ? <span className="tar-num" data-tono={v.clave === 'sin_asignar' ? 'duda' : undefined}>{cifras[v.clave]}</span> : null}
                  </button>
                ))}
              </div>
              <div className="tar-formas" role="group" aria-label="Cómo verlas">
                {FORMAS.map(({ clave, nombre, icono: Icono }, i) => (
                  <button key={clave} type="button" aria-pressed={forma === clave} onClick={() => elegirForma(clave)} title={`${nombre} (${i + 1})`}><Icono size={15} aria-hidden />{nombre}</button>
                ))}
              </div>
            </div>

            <div className="tar-herramientas" data-todos={masFiltros}>
              {conTramo && <div className="tar-tramos" role="group" aria-label="Cuándo">{TRAMOS.map((x) => (
                <button key={x.clave} type="button" aria-pressed={tramo === x.clave} onClick={() => { setTramo(x.clave); setElegidas(new Set()) }}>{x.nombre}<span>{enTramo(x.clave)}</span></button>))}</div>}
              <span className="tar-hueco" />
              <label className="tar-buscar"><Search size={14} aria-hidden />
                <input ref={buscar} type="search" value={filtro.texto} onChange={(e) => setFiltro({ ...filtro, texto: e.target.value })} placeholder="Buscar tarea o cliente" aria-label="Buscar tareas" />
              </label>
              {vista !== 'hago' && vista !== 'sin_asignar' && vista !== 'cola_bandeja' && (
                <select className="tar-select" aria-label="Persona" value={filtro.persona} onChange={(e) => setFiltro({ ...filtro, persona: e.target.value })}>
                  <option value="">Cualquier persona</option>
                  {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.user_id === yo ? 'Yo' : p.nombre}</option>)}
                  <option value={NADIE}>Sin responsable</option>
                </select>
              )}
              {clientes.length > 0 && (
                <select className="tar-select" aria-label="Cliente" value={filtro.ficha} onChange={(e) => setFiltro({ ...filtro, ficha: e.target.value })}>
                  <option value="">Todos los clientes</option>
                  {clientes.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
                </select>
              )}
              <div className="tar-filtros">
                <button type="button" className="tl-filtro" aria-expanded={masFiltros} data-puesto={otrosFiltros > 0} onClick={() => setMasFiltros((v) => !v)}><ListFilter size={14} aria-hidden />Filtros{otrosFiltros > 0 ? ` (${otrosFiltros})` : ''}</button>
                {masFiltros && (
                  <div className="lst-panel" data-lado="derecha" role="dialog" aria-label="Filtros">
                    <label><input type="checkbox" checked={filtro.sinLeer} onChange={() => setFiltro({ ...filtro, sinLeer: !filtro.sinLeer })} />Con mensajes sin leer<span>{conNuevos}</span></label>
                    {([['esperando', 'Esperando'], ['revision', 'Por revisar']] as const).map(([e, nombre]) => (
                      <label key={e}><input type="checkbox" checked={filtro.estado === e} onChange={() => setFiltro({ ...filtro, estado: filtro.estado === e ? '' : e })} />{nombre}<span>{enEstado(e)}</span></label>))}
                    <label><input type="checkbox" checked={filtro.cerradas} onChange={() => setFiltro({ ...filtro, cerradas: !filtro.cerradas })} />Ver también las cerradas</label>
                  </div>
                )}
              </div>
              {(forma === 'lista' || forma === 'gantt') && (
                <select className="tar-select" aria-label="Agrupar" value={agrupar} onChange={(e) => { const a = e.target.value as Agrupar; setAgrupar(a); guardar(CLAVE_AGRUPAR, a) }}>
                  <option value="plazo">Agrupar: plazo</option>
                  <option value="cliente">Agrupar: cliente</option>
                  <option value="persona">Agrupar: persona</option>
                </select>
              )}
              {forma === 'lista' && <BotonColumnas columnas={columnas} />}
            </div>

            {vista === 'cola_bandeja' && (
              <div className="tar-cola">
                <p className="tar-gris">Lo que llegó solo y nadie lleva todavía. Cuando un cliente tenga responsable, sus tareas le llegan solas; o repártelas ahora.</p>
                <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(() => api.repartirCola(cuenta))}>Repartir la cola</button>
              </div>
            )}
            {(tareasQ.data?.length ?? 0) >= TOPE && <div className="tar-aviso" data-tono="duda">Hay más de {TOPE.toLocaleString('es-ES')} tareas y se ven las primeras. Elige otra vista o quita las cerradas para verlas todas.</div>}
            {tareasQ.error && <div className="tar-aviso" data-tono="falta" role="alert">{(tareasQ.error as Error).message}</div>}
            {tareasQ.isPending && <p className="tar-gris">Cargando tareas…</p>}

            {tareasQ.isSuccess && !visibles.length && forma === 'lista' && <div className="tar-tabla"><div className="tl">{alta}</div></div>}
            {tareasQ.isSuccess && !visibles.length && !enCalendario && !(forma === 'plan' && !filtrando) && (
              <div className="tar-vacio">
                <p>{filtradas.length ? `Nada en «${TRAMOS.find((x) => x.clave === tramo)?.nombre}».` : filtrando ? 'Ninguna tarea con lo que has elegido.' : FRASE_VACIA[vista] ?? 'Sin tareas.'}</p>
                {filtradas.length ? <button type="button" className="tar-boton" onClick={() => setTramo('todas')}>Ver todas</button> : filtrando ? <button type="button" className="tar-boton" onClick={() => setFiltro({ ...SIN_FILTRO, cerradas: filtro.cerradas })}>Quitar los filtros</button>
                  : vista === 'hago' && <button type="button" className="tar-boton" onClick={() => setCreando(true)}>Crear una tarea</button>}
              </div>
            )}
            {tareasQ.isSuccess && visibles.length > 0 && forma === 'lista' && (
              <div className="tar-tabla">
              <ListaTareas alta={alta} grupos={grupos} columnas={columnas.visibles} yo={yo} nombreDe={nombreDe} abierta={lado} elegidas={elegidas} alAbrir={alternarLado} alMarcar={marcar}
                alCoger={(t) => ponerPersona([t], yo)} abrirCelda={abrirCelda}
                alElegir={(ids, poner) => setElegidas((s) => { const n = new Set(s); for (const id of ids) { if (poner) n.add(id); else n.delete(id) } return n })} />
              </div>
            )}
            {tareasQ.isSuccess && visibles.length > 0 && (forma === 'plazos' || forma === 'estados') && (
              <TableroTareas por={forma} tareas={visibles} yo={yo} nombreDe={nombreDe} abierta={lado} alAbrir={alternarLado} abrirCelda={abrirCelda}
                alFechar={(t, dia) => ponerDia([t], dia)} alEstado={(t, e) => ponerEstado([t], e)} />
            )}
            {tareasQ.isSuccess && forma === 'plan' && (visibles.length > 0 || !filtrando) && (
              <PlanEquipo cuenta={cuenta} tareas={visibles} personas={vista === 'todas' && !filtro.persona ? personas : []} nombreDe={nombreDe} abierta={lado} alAbrir={alternarLado}
                alMover={moverPlan} alVerEquipo={vista === 'todas' ? null : () => cambiarVista('todas')} />
            )}
            {tareasQ.isSuccess && forma === 'gantt' && visibles.length > 0 && (
              <>
                {lazosQ.error && <div className="tar-aviso" data-tono="falta" role="alert">Las flechas entre tareas no se ven: {(lazosQ.error as Error).message}</div>}
                <GanttTareas grupos={grupos} tareas={visibles} lazos={lazosQ.data ?? []} escala={escala} alEscala={(e) => { setEscala(e); guardar(CLAVE_ESCALA, e) }}
                  nombreDe={nombreDe} abierta={lado} alAbrir={alternarLado} abrirCelda={abrirCelda} alEnlazar={enlazar} alColocar={colocar}
                  alCorrer={(t, dias) => conFechas(t, correr(t, dias))} alEstirar={(t, punta, dias) => conFechas(t, estirar(t, punta, dias))} />
              </>
            )}
            {tareasQ.isSuccess && enCalendario && (
              <CalendarioTareas mes={mes} setMes={setMes} dias={rangoMes.dias} tareas={visibles} sinFecha={filtrarTareas(sinFechaQ.data ?? [], filtro)}
                alAbrir={alternarLado} alMover={(t, dia) => ponerDia([t], dia)} />
            )}
          </div>
        </div>
        {lado && (
          <PanelTarea key={lado} cuenta={cuenta} id={lado} yo={yo} cartera={leidas.find((t) => t.id === lado)?.cartera_responsable ?? null} personas={personas} nombreDe={nombreDe} ocupado={ocupado} hacer={hacer}
            alMarcar={marcar} abrirCelda={abrirCelda} alAbrirEntera={() => { setEntera(lado); setLado(null) }} alCerrar={() => setLado(null)} />
        )}
      </div>

      <div className="tar tar3-encima">
        {elegidasVistas.length > 0 && (
          <div className="tl-varias" role="toolbar" aria-label="Cambiar las elegidas">
            <span>{elegidasVistas.length} {elegidasVistas.length === 1 ? 'elegida' : 'elegidas'}</span>
            <button type="button" onClick={(e) => { const ts = elegidasVistas; abrirMenu('fecha', ts, e.currentTarget) }}>Fecha</button>
            <button type="button" onClick={(e) => { const ts = elegidasVistas; abrirMenu('persona', ts, e.currentTarget) }}>Persona</button>
            <button type="button" onClick={(e) => { const ts = elegidasVistas; abrirMenu('estado', ts, e.currentTarget) }}>Estado</button>
            <button type="button" onClick={() => conElegidas((ts) => ponerEstado(ts, 'hecha'))}>Hechas</button>
            <button type="button" aria-label="No elegir ninguna" onClick={() => setElegidas(new Set())}><X size={15} /></button>
          </div>
        )}
        {creando && (
          <NuevaTarea cuenta={cuenta} yo={yo} personas={personas} esAdmin={esAdmin} cerrar={() => setCreando(false)}
            alCrear={(texto, abrir) => { setCreando(false); if (abrir) setLado(abrir); setTramo('todas'); decir(true, texto); void releer() }} />
        )}
        {varias && <VariasTareas cuenta={cuenta} yo={yo} personas={personas} cerrar={() => setVarias(false)} alCrear={(texto) => { setVarias(false); setTramo('todas'); decir(true, texto); void releer() }} />}
        {menu && <MenuCelda key={menu.titulo} menu={menu} cerrar={() => setMenu(null)} />}
        {aviso}
      </div>
    </MarcoCrm>
  )
}

const FRASE_VACIA: Partial<Record<Vista, string>> = {
  hago: 'No tienes tareas abiertas.',
  ayudo: 'No ayudas en ninguna tarea abierta.',
  encargue: 'No has encargado tareas a nadie que sigan abiertas.',
  observo: 'No sigues ninguna tarea abierta. Te añaden al mencionarte en un chat.',
  sin_asignar: 'No hay tareas abiertas sin responsable.',
  cola_bandeja: 'La cola de la bandeja está vacía: todo lo que llegó solo tiene quien lo lleve.',
  todas: 'No hay tareas abiertas en el despacho.',
}
