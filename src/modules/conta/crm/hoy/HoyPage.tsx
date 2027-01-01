// src/modules/conta/crm/hoy/HoyPage.tsx
//
// CRM12 · «Hoy», la pantalla de entrada (mapa del CRM aprobado por Julio el 12/12).
// HOY4 (Julio, 1/01/2027, con la imagen de «Tareas» de referencia: «perdemos mucha profesionalidad e imagen de CRM») ·
//   · Una tabla con lo de hoy: notificaciones que acaban o pueden estar vencidas, mensajes que esperan respuesta y tareas (pendiente.ts). Las mismas cuentas que en
//     «Notificaciones», «Mensajes» y «Tareas» (regla 9); lo antiguo se repasa en Tareas › Antiguas.
//   · Al lado, los paneles: el equipo con lo que no tiene responsable, los cobros, los agentes y lo de cada puesto (Paneles.tsx, Bloques.tsx).
//   · Siempre se abre en «Lo mío». Dirección puede ver todo el despacho o a una persona (?de=todos, ?de=<usuario>, ?de=nadie) y repartir.
// Teclas: ↑ ↓ (o j k) moverse, E hecha, Intro abrir o contestar. Nada se esconde (regla 7) y todo lo que se hace lo dice en pantalla (regla 8).
// CRM19 · Quién está fuera hoy y a quién cubres tú (FueraHoy).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import * as canal from '@/modules/conta/crm/canal'
import { conFirma, firmaDe } from '@/modules/conta/crm/firmaModelo'
import { leerBorradorEntero, quitarBorrador, type Almacen } from '@/modules/conta/crm/borradorModelo'
import { leerGrupos } from '@/modules/conta/crm/mensajesGrupo'
import { AvisoEnvio } from '@/modules/conta/crm/envioDeshacer'
import { useEnvioConDeshacer, type Pendiente } from '@/modules/conta/crm/envioDeshacerHook'
import { partirDirecciones, textoCopias } from '@/modules/conta/crm/copiasModelo'
import * as tareasApi from '@/modules/conta/crm/tareas/api'
import MenuCelda, { type MenuAbierto } from '@/modules/conta/crm/tareas/MenuCelda'
import { quienTarea } from '@/modules/conta/crm/tareas/modelo'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { AREAS, NOMBRE_AREA, type Area } from '@/modules/conta/crm/equipo/organigrama'
import { enOrden, usePapeles } from '@/modules/conta/crm/equipo/papeles'
import { Cabecera, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import { leerAreas, leerFichasHoy, leerTareasHoy } from '@/modules/conta/crm/hoy/api'
import { Bloques } from '@/modules/conta/crm/hoy/Bloques'
import { Detalle } from '@/modules/conta/crm/hoy/Detalle'
import FueraHoy from '@/modules/conta/crm/hoy/FueraHoy'
import { bloquesDe } from '@/modules/conta/crm/hoy/secciones'
import { filaDeFicha, mananaALasNueve, type FichasHoy, type FilaHoy } from '@/modules/conta/crm/hoy/modelo'
import { carga, CLASES, pendientes, type ClasePendiente, type Pendiente as FilaPendiente } from '@/modules/conta/crm/hoy/pendiente'
import { Agentes, CobrosMes, Equipo, Proximos } from '@/modules/conta/crm/hoy/Paneles'
import { Tabla } from '@/modules/conta/crm/hoy/Tabla'
import { asignar, leerBuzon } from '@/modules/conta/notificaciones/api'
import { rutaConta } from '@/config/navegacion'
import '@/modules/conta/crm/tareas/tareas.css'
import '@/modules/conta/crm/tareas/lista.css'
import './hoy.css'

const escribiendo = () => {
  const a = document.activeElement
  // CRM14 · Con un panel o el buscador abiertos encima, las teclas son suyas, no de la lista de debajo.
  if (document.querySelector('[aria-modal="true"]')) return true
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || (a as HTMLElement).isContentEditable)
}

export default function HoyPage() {
  const { accountId: cuenta, userId: yo } = useCuentaConta()
  if (!cuenta) return <MarcoCrm actual="hoy"><p style={{ padding: 32 }}>Cargando la cuenta…</p></MarcoCrm>
  return <Hoy cuenta={cuenta} yo={yo ?? null} />
}

type Tostada = { ok: boolean; texto: string; deshacer?: () => Promise<void> }

function Hoy({ cuenta, yo }: { cuenta: string; yo: string | null }) {
  const qc = useQueryClient()
  const ir = useNavigate()
  const { equipo, persona } = useEquipo(cuenta)

  // ── De quién y qué se ve, en la dirección: al volver atrás se vuelve a lo de antes.
  const [params, setParams] = useSearchParams()
  const papelesQ = usePapeles(cuenta)
  const misPapeles = useMemo(() => enOrden(papelesQ.data?.find((p) => p.user_id === yo)), [papelesQ.data, yo])
  const dirige = misPapeles.includes('direccion')
  const pedido = params.get('de')
  // Solo dirección mira lo de los demás; a otra persona, la dirección escrita a mano le abre lo suyo.
  const de: string = pedido && dirige ? pedido : 'yo'
  const ver = (u: string) => {
    setParams((antes) => { const p = new URLSearchParams(antes); p.delete('ver'); if (u === 'yo') p.delete('de'); else p.set('de', u); return p })
    setSel(null); setAbierta(null); setArea(null)
  }

  // ── Los datos: tareas y mensajes con lo de siempre; las fichas, con la función de Hoy, y las de todos solo si se piden.
  const tareasQ = useQuery({ queryKey: ['crm', cuenta, 'hoy', 'tareas'], queryFn: () => leerTareasHoy(cuenta), refetchInterval: 60_000, retry: 1 })
  const bandejaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'bandeja2'], queryFn: () => canal.bandeja(cuenta), refetchInterval: 30_000, retry: 1 })
  const externasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'wa-externas'], queryFn: () => canal.externasWa(cuenta), refetchInterval: 60_000, retry: false })
  const deFichas = de === 'todos' ? 'todos' : 'yo'
  const fichasQ = useInfiniteQuery({
    queryKey: ['crm', cuenta, 'hoy', 'fichas', deFichas],
    queryFn: ({ pageParam }: { pageParam: number }) => leerFichasHoy(cuenta, deFichas, pageParam),
    initialPageParam: 0,
    getNextPageParam: (ultima: FichasHoy, todas: FichasHoy[]) => {
      const llevo = todas.reduce((n, p) => n + p.filas.length, 0)
      return llevo < ultima.parados ? llevo : undefined
    },
    // Las de otra persona no se piden: la función solo da las de quien mira o las de todos.
    enabled: de === 'yo' || de === 'todos', refetchInterval: 120_000, retry: 1,
  })

  const notisQ = useQuery({ queryKey: ['crm', cuenta, 'hoy', 'notificaciones'], queryFn: () => leerBuzon(cuenta, false), staleTime: 120_000, refetchInterval: 300_000, retry: 1 })
  const gruposQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'grupos'], queryFn: () => leerGrupos(cuenta), refetchInterval: 60_000, retry: 1 })
  const [clase, setClase] = useState<ClasePendiente | null>(null), [busca, setBusca] = useState('')

  const mensajes = useMemo(() => canal.conExternas(bandejaQ.data ?? [], externasQ.data ?? []), [bandejaQ.data, externasQ.data])

  const fichas = useMemo((): FichasHoy | null => {
    const pags = de === 'yo' || de === 'todos' ? fichasQ.data?.pages : undefined
    return pags?.length ? { ...pags[0], filas: pags.flatMap((p) => p.filas) } : null
  }, [fichasQ.data, de])

  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => { const t = window.setInterval(() => setAhora(new Date()), 60_000); return () => window.clearInterval(t) }, [])

  const tareas = useMemo(() => tareasQ.data ?? [], [tareasQ.data])
  const misTareas = useMemo(() => tareas.filter((t) => !!yo && quienTarea(t) === yo), [tareas, yo])
  const parados = useMemo(() => (fichas?.filas ?? []).map((f) => filaDeFicha(f, ahora)), [fichas, ahora])
  // Cada trozo cuenta como leído cuando contesta, bien o mal: si uno falla, se enseña lo demás y se dice cuál falta (CRM13).
  const contesto = (q: { isSuccess: boolean; isError: boolean }) => q.isSuccess || q.isError
  const cargado = contesto(tareasQ) && contesto(bandejaQ) && contesto(externasQ) && contesto(gruposQ) && contesto(notisQ)

  // ── Quien lleva varias áreas puede ver una sola.
  const misAreas = useMemo(() => AREAS.filter((a) => (misPapeles as readonly string[]).includes(a)), [misPapeles])
  const conAreas = de === 'yo' && misAreas.length > 1
  const todo = useMemo(() => pendientes({ tareas, mensajes, grupos: gruposQ.data, notificaciones: notisQ.data?.filas ?? [] }, ahora), [tareas, mensajes, gruposQ.data, notisQ.data, ahora])
  const mias = useMemo(() => todo.filter((f) => !!yo && f.usuario === yo), [todo, yo])
  const cargas = useMemo(() => carga(todo), [todo])
  const tareasDeLaLista = useMemo(() => mias.flatMap((f) => (f.tarea ? [f.tarea] : [])), [mias])
  const areasQ = useQuery({
    queryKey: ['crm', cuenta, 'hoy', 'areas', yo, tareasDeLaLista.map((x) => x.id).join()], enabled: conAreas && !!yo && tareasDeLaLista.length > 0, staleTime: 300_000, retry: 1,
    queryFn: () => leerAreas(cuenta, yo!, tareasDeLaLista), placeholderData: (antes) => antes,
  })
  const areaDe = (f: FilaHoy): Area | null => (conAreas && f.tarea ? areasQ.data?.get(f.tarea.id) ?? null : null)
  const [area, setArea] = useState<Area | 'sin' | null>(null)
  const llano = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const base = de === 'yo' ? mias : de === 'todos' ? todo : todo.filter((f) => (f.usuario ?? 'nadie') === de)
  const buscadas = base.filter((f) => (!busca.trim() || llano(`${f.titulo} ${f.cliente ?? ''}`).includes(llano(busca.trim()))) && (!area || !conAreas || (f.fila ? areaDe(f.fila) ?? 'sin' : 'sin') === area))
  const visibles = clase ? buscadas.filter((f) => f.clase === clase) : buscadas

  // ── La fila elegida, la que está abierta y las teclas.
  const [sel, setSel] = useState<string | null>(null)
  const [abierta, setAbierta] = useState<string | null>(null)
  const elegida = visibles.find((f) => f.clave === sel) ?? null
  const paso = useRef<HTMLInputElement>(null)
  const respuesta = useRef<HTMLTextAreaElement>(null)

  // ── Lo que se hace, siempre con su aviso (y su «Deshacer» cuando se puede).
  const [tostada, setTostada] = useState<Tostada | null>(null)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    if (!tostada) return
    const x = window.setTimeout(() => setTostada(null), tostada.ok ? (tostada.deshacer ? 12000 : 5000) : 20000)
    return () => window.clearTimeout(x)
  }, [tostada])
  const refrescar = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['crm', cuenta, 'hoy'] }),
      qc.invalidateQueries({ queryKey: ['crm', cuenta, 'canal'] }),
      qc.invalidateQueries({ queryKey: ['crm', 'tareas'] }),
    ])
  }
  const hacer = async (f: () => Promise<Tostada>): Promise<boolean> => {
    setOcupado(true)
    let ok = true
    try { setTostada(await f()) } catch (e) {
      ok = false
      setTostada({ ok: false, texto: e instanceof Error ? e.message : String(e) })
    }
    setOcupado(false)
    if (ok) await refrescar()
    return ok
  }

  // CRM P4 · «Deshacer envío», el mismo que en la bandeja (envioDeshacer.tsx), y el mismo borrador por conversación.
  const almacen = useMemo<Almacen | null>(() => { try { return window.localStorage } catch { return null } }, [])
  const [restaurar, setRestaurar] = useState(0)
  const envio = useEnvioConDeshacer({
    almacen, cuenta,
    ejecutar: (salir) => hacer(async () => ({ ok: true, texto: await salir() })),
    alVolverABorrador: useCallback(() => setRestaurar((n) => n + 1), []),
    alDeshacer: useCallback((p: Pendiente) => setTostada({ ok: true, texto: `Envío deshecho: lo que escribiste a ${p.nombre} vuelve a la caja.` }), [setTostada]),
  })

  const hecha = (f: FilaHoy) => {
    if (f.clase !== 'tarea' || ocupado) return
    void hacer(async () => {
      await tareasApi.cambiarTarea(f.id, { estado: 'hecha' })
      return {
        ok: true, texto: `Hecha: «${f.titulo}».`,
        deshacer: async () => { await tareasApi.cambiarTarea(f.id, { estado: f.tarea?.estado ?? 'pendiente' }) },
      }
    })
  }

  const ponerPaso = (f: FilaHoy, texto: string) => {
    const titulo = texto.trim()
    if (f.clase !== 'parado' || !titulo || ocupado) return Promise.resolve(false)
    return hacer(async () => {
      const id = await tareasApi.crearTarea(cuenta, {
        titulo, registro_id: f.id, vence_at: mananaALasNueve(new Date()), responsable_id: f.responsableId ?? yo ?? undefined,
      })
      return {
        ok: true, texto: `Siguiente paso puesto a ${f.nombre}: «${titulo}», mañana a las 9:00. Está en Tareas.`,
        deshacer: async () => { await tareasApi.cambiarTarea(id, { estado: 'cancelada' }) },
      }
    })
  }

  const contestar = (f: FilaHoy, texto: string) => {
    const c = f.conversacion
    const t2 = texto.trim()
    if (!c || !t2 || ocupado) return Promise.resolve(false)
    // Las copias que traiga el borrador de esa conversación (se ponen en la bandeja) salen también desde aquí.
    const escritas = leerBorradorEntero(almacen, cuenta, c.id)
    const copias = c.canal === 'correo' ? { cc: partirDirecciones(escritas.cc), cco: partirDirecciones(escritas.cco) } : { cc: [], cco: [] }
    setTostada(null)
    envio.programar({
      conversacion: c.id, nombre: c.nombre ?? c.contacto, texto, copias: { cc: escritas.cc, cco: escritas.cco },
      salir: async () => {
        // CRM P2 · El correo sale con la firma del despacho (la misma que en la bandeja).
        const firma = c.canal === 'correo'
          ? firmaDe(await qc.fetchQuery({ queryKey: ['crm', cuenta, 'canal', 'firma'], queryFn: () => canal.firma(cuenta), staleTime: 300_000 }))
          : null
        try { await canal.contestar(c, conFirma(t2, firma), copias) } catch (e) {
          throw new Error(`No se ha enviado a ${c.contacto}: ${e instanceof Error ? e.message : String(e)} Lo que escribiste sigue en la caja.`, { cause: e })
        }
        return c.canal === 'correo'
          ? `Enviado a ${c.contacto}${textoCopias(copias.cc, copias.cco)}, en el mismo hilo${firma ? ', con la firma del despacho' : ''}. Sale en unos segundos.`
          : `Enviado por WhatsApp a ${c.contacto}.`
      },
    })
    quitarBorrador(almacen, cuenta, c.id)
    return Promise.resolve(true)
  }

  const abrirConversacion = (f: FilaHoy) => ir(`/conta/crm?conversacion=${f.conversacion?.id ?? f.id}`)
  const desplegar = (f: FilaHoy) => { setAbierta((a) => (a === f.clave ? null : f.clave)) }
  const pulsar = (f: FilaPendiente) => {
    setSel(f.clave)
    if (f.clase === 'notificacion') ir(`${rutaConta('notificaciones')}?n=${f.id}`)
    else if (f.clase === 'tarea') ir(`/conta/crm/tareas?tarea=${f.id}`)
    else desplegar(f.fila!)
  }

  // ── Repartir: a quién se le da, desde la misma fila. Asigna por el camino de cada pantalla y dice a quién.
  const [menu, setMenu] = useState<MenuAbierto | null>(null)
  const ponerPersona = (f: FilaPendiente, u: string) => {
    if (ocupado || u === f.usuario) return
    const antes = f.tarea ? f.tarea.responsable_id : f.conversacion ? f.conversacion.responsable : f.usuario
    const poner = async (quien: string | null) => {
      if (f.clase === 'tarea') await tareasApi.reasignarTarea(f.id, quien)
      else if (f.clase === 'mensaje') await canal.cambiarConversacion(f.id, { responsable: quien ?? undefined })
      else await asignar(f.id, { responsable: quien ?? undefined })
    }
    void hacer(async () => {
      await poner(u)
      return {
        ok: true, texto: `«${f.titulo}» la lleva ahora ${u === yo ? 'tú' : persona(u)?.nombre ?? 'esa persona'}.`.replace('la lleva ahora tú', 'la llevas ahora tú'),
        // Un mensaje o una notificación no se pueden volver a dejar sin nadie.
        deshacer: antes || f.clase === 'tarea' ? () => poner(antes) : undefined,
      }
    })
  }
  const elegirPersona = (f: FilaPendiente, ancla: HTMLElement) => setMenu({
    ancla, titulo: 'La lleva', alElegir: (u) => ponerPersona(f, u),
    opciones: equipo.flatMap((p) => (p.user_id ? [{ ...p, user_id: p.user_id }] : [])).sort((a, b) => Number(b.user_id === yo) - Number(a.user_id === yo)).map((p) => ({ clave: p.user_id, nombre: p.user_id === yo ? 'Yo' : p.nombre ?? 'Sin nombre', nodo: <Cara persona={p} nombre={p.nombre} tam={22} titulo={false} /> })),
  })

  // Al abrir para contestar o para poner el paso, el cursor ya está en la caja.
  useEffect(() => { if (abierta) (respuesta.current ?? paso.current)?.focus() }, [abierta])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && abierta && !document.querySelector('[aria-modal="true"]')) { setAbierta(null); return }
      if (menu || escribiendo() || e.metaKey || e.ctrlKey || e.altKey) return
      // Con el foco en un botón o un enlace, Intro es suyo.
      const enBoton = !!(document.activeElement as HTMLElement | null)?.closest?.('button, a, [role="button"]')
      // Solo por lo que se ve: ni lo plegado ni lo de «Ver más».
      const mover = (paso: 1 | -1) => {
        e.preventDefault()
        const vistas = [...document.querySelectorAll<HTMLElement>('.ht-bloque[data-clave]')], i = vistas.findIndex((x) => x.dataset.clave === sel)
        const x = vistas[i < 0 ? 0 : Math.min(vistas.length - 1, Math.max(0, i + paso))]
        if (x) { setSel(x.dataset.clave!); x.scrollIntoView({ block: 'nearest' }) }
      }
      if (e.key === 'z' && envio.pendiente) { e.preventDefault(); envio.deshacer() }
      else if (e.key === 'ArrowDown' || e.key === 'j') mover(1)
      else if (e.key === 'ArrowUp' || e.key === 'k') mover(-1)
      else if ((e.key === 'e' || e.key === 'E') && elegida?.clase === 'tarea') { e.preventDefault(); hecha(elegida.fila!) }
      else if (e.key === 'Enter' && elegida && !enBoton) { e.preventDefault(); pulsar(elegida) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const responsable = (f: FilaHoy): { persona: PersonaEquipo | null; nombre: string | null } => {
    if (f.responsableId) { const p = persona(f.responsableId); return { persona: p, nombre: p?.nombre ?? null } }
    if (f.responsableBitrix) { const p = equipo.find((x) => x.bitrix_id === f.responsableBitrix) ?? null; return { persona: p, nombre: p?.nombre ?? null } }
    return { persona: null, nombre: null }
  }

  // Sin saber qué mensajes esperan, salen todos: se dice, para que nadie tome ese número por bueno.
  const fallos = [tareasQ.isError && 'las tareas', bandejaQ.isError && 'los mensajes', notisQ.isError && 'las notificaciones'].filter(Boolean)
  const error = fallos.length ? `No se han podido leer ${fallos.join(' ni ')}. Vuelve a intentarlo en un momento.` : cargado && !gruposQ.data ? 'No se ha podido leer qué mensajes esperan respuesta: salen todos los que están sin contestar.' : null
  const otra = de === 'nadie' ? 'Sin responsable' : persona(de)?.nombre ?? 'Esta persona'
  const num = (x: number) => (cargado ? <span className="tar-num">{x}</span> : null)
  const entera = !!clase || !!busca.trim() || de !== 'todos'
  const tope = entera ? 50 : window.innerWidth < 768 ? 3 : 0
  const porGrupo = { acaban: tope || 9, vencidas: tope || 5, mensajes: tope || 5, hoy: tope || 5, tarde: tope || 25 }

  return (
    <MarcoCrm actual="hoy" cifras={{ hoy: (cargado && !error && mias.length) || undefined }}>
      <div className="hoy4">
        <Cabecera titulo="Hoy" derecha={<button type="button" className="tar-boton principal tar3-nueva" onClick={() => ir('/conta/crm/tareas?nueva=1')}><Plus size={15} aria-hidden />Nueva tarea</button>} />
        <div className="crm-cuerpo">
          {dirige && <div className="tar-barra-vistas" role="tablist" aria-label="De quién">
            <button type="button" role="tab" aria-selected={de === 'yo'} onClick={() => ver('yo')}>Lo mío{num(mias.length)}</button>
            <button type="button" role="tab" aria-selected={de === 'todos'} onClick={() => ver('todos')}>Todo el despacho{num(todo.length)}</button>
            {de !== 'yo' && de !== 'todos' && <button type="button" role="tab" aria-selected>{otra}{num(base.length)}</button>}
          </div>}
          <FueraHoy cuenta={cuenta} yo={yo} equipo={equipo} alAbrir={() => ir('/conta/crm/equipo?pestana=horarios')} />
          <div className="tar-herramientas">
            <div className="tar-tramos" role="group" aria-label="Qué">
              <button type="button" aria-pressed={!clase} onClick={() => setClase(null)}>Para hoy<span>{cargado ? buscadas.length : ''}</span></button>
              {CLASES.map((c) => <button key={c.clave} type="button" aria-pressed={clase === c.clave} onClick={() => setClase(c.clave)}>{c.nombre}<span>{cargado ? buscadas.filter((f) => f.clase === c.clave).length : ''}</span></button>)}
            </div>
            <span className="tar-hueco" />
            <label className="tar-buscar"><Search size={14} aria-hidden /><input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar asunto o cliente" aria-label="Buscar en lo de hoy" /></label>
            {conAreas && <select className="tar-select" aria-label="Área" value={area ?? ''} onChange={(e) => setArea((e.target.value || null) as Area | 'sin' | null)}>
              <option value="">Todas las áreas</option>{misAreas.map((a) => <option key={a} value={a}>{NOMBRE_AREA[a]}</option>)}<option value="sin">Sin área</option>
            </select>}
            {dirige && <select className="tar-select" aria-label="Persona" value={de === 'yo' || de === 'todos' ? '' : de} onChange={(e) => ver(e.target.value || 'todos')}>
              <option value="">Cualquier persona</option>{cargas.map((c) => <option key={c.usuario ?? 'nadie'} value={c.usuario ?? 'nadie'}>{c.usuario ? persona(c.usuario)?.nombre : 'Sin responsable'}</option>)}
            </select>}
          </div>
          {error && <p className="hoy-falla" role="alert">{error}</p>}
          <div className="hoy4-rejilla">
            {!cargado || visibles.length === 0 ? <div className="ht"><p className="hoy-vacio">{!cargado ? 'Leyendo…' : fallos.length ? 'Falta por leer una parte.' : base.length ? 'Nada con ese filtro.' : 'Nada para hoy.'}</p></div>
              : <Tabla filas={visibles} persona={persona} conPersona={de !== 'yo'} elegida={sel} abierta={abierta} alHacer={(f) => f.fila && hecha(f.fila)} alPulsar={pulsar} alAsignar={elegirPersona} porGrupo={porGrupo}
                  detalle={(f) => f.fila && <Detalle key={`${f.clave}:${restaurar}`} almacen={almacen} cuenta={cuenta} fila={f.fila} responsable={responsable(f.fila)} ocupado={ocupado} pasoRef={paso} respuestaRef={respuesta}
                    alAbrirConversacion={() => abrirConversacion(f.fila!)} alPoner={(x) => ponerPaso(f.fila!, x)} alContestar={(x) => contestar(f.fila!, x)} />} />}
            <aside className="hoy4-lado" aria-label="El despacho">
              {dirige && de !== 'yo' && <Equipo cargas={cargas} persona={persona} elegida={de === 'todos' ? null : de} alElegir={(u) => ver(u === de ? 'todos' : u)} />}
              {(dirige || misPapeles.includes('cobros')) && <CobrosMes cuenta={cuenta} ahora={ahora} />}
              {(!dirige || de === 'yo') && <Proximos tareas={misTareas} ahora={ahora} />}
              <Agentes cuenta={cuenta} quien={dirige ? null : yo} conCobros={dirige || misPapeles.includes('cobros')} notificaciones={notisQ.data?.filas} tareas={tareasQ.data} ahora={ahora} />
              <Bloques cuenta={cuenta} yo={yo} de={de} lleva={misPapeles} listo={cargado && !papelesQ.isPending} errorPapeles={papelesQ.isError}
                bloques={bloquesDe(misPapeles, (fichas?.parados ?? 0) > 0 || fichasQ.isError)} ahora={ahora} persona={persona}
                parados={{ filas: parados, total: fichas?.parados ?? 0, error: fichasQ.isError ? (fichasQ.error as Error).message : null, cargando: fichasQ.isFetching,
                  mas: () => void fichasQ.fetchNextPage(), reintentar: () => void fichasQ.refetch(), pintar: (f) => (
                    <li key={f.clave}><div className="hoy4-parado"><span>{f.nombre}</span><small>{f.meta}</small><button type="button" className="hp-ir" onClick={() => desplegar(f)}>Poner paso</button></div>
                      {abierta === f.clave && <Detalle almacen={almacen} cuenta={cuenta} fila={f} responsable={responsable(f)} ocupado={ocupado} pasoRef={paso} respuestaRef={respuesta} alAbrirConversacion={() => abrirConversacion(f)} alPoner={(x) => ponerPaso(f, x)} alContestar={(x) => contestar(f, x)} />}</li>) }} />
            </aside>
          </div>
        </div>
      </div>
      {menu && <MenuCelda key={menu.titulo} menu={menu} cerrar={() => setMenu(null)} />}
      {envio.pendiente ? (
        <AvisoEnvio pendiente={envio.pendiente} reloj={envio.reloj} alDeshacer={envio.deshacer}
          alEnviarYa={() => void envio.enviarYa(envio.pendiente!)} clase="hoy-tostada" />
      ) : tostada && (
        <div className="hoy-tostada" data-tono={tostada.ok ? 'ok' : 'falta'} role={tostada.ok ? 'status' : 'alert'}>
          {tostada.texto}
          {tostada.deshacer && (
            <button type="button" className="hoy-deshacer" onClick={() => {
              const d = tostada.deshacer!
              void hacer(async () => { await d(); return { ok: true, texto: 'Deshecho: está como antes.' } })
            }}>Deshacer</button>
          )}
          <button type="button" onClick={() => setTostada(null)} aria-label="Cerrar aviso">×</button>
        </div>
      )}
    </MarcoCrm>
  )
}
