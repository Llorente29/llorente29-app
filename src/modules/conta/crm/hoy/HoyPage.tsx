// src/modules/conta/crm/hoy/HoyPage.tsx
//
// CRM12 · «Hoy», la pantalla de entrada (mapa del CRM aprobado por Julio el 12/12).
// HOY2 (Julio, 26/12, con boceto aprobado: «realmente lo útil, no todo como un cubo de basura, y siempre pensando en el usuario que entra») ·
//   · «Para hoy»: solo lo de hoy, lo más urgente arriba y sin repetidos (secciones.ts). Siempre se abre en «Lo mío».
//   · Lo atrasado, aparte: una línea con su cifra que lleva a repasarlo (?ver=repasar, Repasar.tsx). Nunca encima de lo de hoy.
//   · A la derecha, los bloques de lo que lleva quien entra (equipo/papeles.ts), lo principal primero (Bloques.tsx).
//   · Dirección puede ver todo el despacho o a una persona (?de=todos, ?de=<usuario>).
// Cada fila se resuelve aquí (Detalle.tsx) y se puede deshacer. Teclas: ↑ ↓ (o j k) moverse, E hecha, Intro abrir o contestar. Nada se esconde
// (regla 7) y todo lo que se hace lo dice en pantalla (regla 8).
// CRM19 · Quién está fuera hoy y a quién cubres tú (FueraHoy).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import * as canal from '@/modules/conta/crm/canal'
import { conFirma, firmaDe } from '@/modules/conta/crm/firmaModelo'
import { leerBorradorEntero, quitarBorrador, type Almacen } from '@/modules/conta/crm/borradorModelo'
import { quienLleva } from '@/modules/conta/crm/bandejaModelo'
import { AvisoEnvio } from '@/modules/conta/crm/envioDeshacer'
import { useEnvioConDeshacer, type Pendiente } from '@/modules/conta/crm/envioDeshacerHook'
import { partirDirecciones, textoCopias } from '@/modules/conta/crm/copiasModelo'
import * as tareasApi from '@/modules/conta/crm/tareas/api'
import type { EstadoTarea } from '@/modules/conta/crm/tareas/modelo'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { AREAS, NOMBRE_AREA, type Area } from '@/modules/conta/crm/equipo/organigrama'
import { enOrden, usePapeles } from '@/modules/conta/crm/equipo/papeles'
import { Cabecera, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import { leerAreas, leerFichasHoy, leerTareasHoy } from '@/modules/conta/crm/hoy/api'
import { Bloques } from '@/modules/conta/crm/hoy/Bloques'
import { Detalle } from '@/modules/conta/crm/hoy/Detalle'
import FueraHoy from '@/modules/conta/crm/hoy/FueraHoy'
import { Repasar } from '@/modules/conta/crm/hoy/Repasar'
import { bloquesDe, seccionar } from '@/modules/conta/crm/hoy/secciones'
import { mananaALasNueve, quienTarea, type FichasHoy, type FilaHoy } from '@/modules/conta/crm/hoy/modelo'
import { carga, CLASES, pendientes, type ClasePendiente, type Pendiente as FilaPendiente } from '@/modules/conta/crm/hoy/pendiente'
import { Agentes, CobrosMes, Equipo, Proximos } from '@/modules/conta/crm/hoy/Paneles'
import { Tabla } from '@/modules/conta/crm/hoy/Tabla'
import { leerBuzon } from '@/modules/conta/notificaciones/api'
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

async function deCuatroEnCuatro<T>(xs: readonly T[], f: (x: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < xs.length; i += 4) await Promise.all(xs.slice(i, i + 4).map(f))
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
  const repasando = params.get('ver') === 'repasar'
  const ver = (cambios: { de?: string; ver?: string | null }) => {
    setParams((antes) => {
      const p = new URLSearchParams(antes)
      if (cambios.de !== undefined) { if (cambios.de === 'yo') p.delete('de'); else p.set('de', cambios.de) }
      if (cambios.ver !== undefined) { if (cambios.ver) p.set('ver', cambios.ver); else p.delete('ver') }
      return p
    })
    setSel(0); setAbierta(null); setArea(null)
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
  const [clase, setClase] = useState<ClasePendiente | null>(null), [busca, setBusca] = useState('')

  const mensajes = useMemo(() => {
    const ext = new Map((externasQ.data ?? []).map((e) => [e.id, e]))
    const base = bandejaQ.data ?? []
    return ext.size ? base.map((c) => { const e = ext.get(c.id); return e ? { ...c, ...e, id: c.id } : c }) : base
  }, [bandejaQ.data, externasQ.data])

  const fichas = useMemo((): FichasHoy | null => {
    const pags = de === 'yo' || de === 'todos' ? fichasQ.data?.pages : undefined
    return pags?.length ? { ...pags[0], filas: pags.flatMap((p) => p.filas) } : null
  }, [fichasQ.data, de])

  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => { const t = window.setInterval(() => setAhora(new Date()), 60_000); return () => window.clearInterval(t) }, [])

  const tareas = useMemo(() => tareasQ.data ?? [], [tareasQ.data])
  const deEse = useCallback((u: string | null) => ({
    tareas: tareas.filter((t) => !!u && quienTarea(t) === u),
    mensajes: mensajes.filter((c) => !!u && quienLleva(c) === u),
  }), [tareas, mensajes])
  const mio = useMemo(() => deEse(yo), [deEse, yo])
  const elegido = useMemo(() => (de === 'yo' ? mio : de === 'todos' ? { tareas, mensajes } : deEse(de)), [de, mio, deEse, tareas, mensajes])
  const s = useMemo(() => seccionar({ ...elegido, fichas: fichas?.filas }, ahora), [elegido, fichas, ahora])
  // Cada trozo cuenta como leído cuando contesta, bien o mal: si uno falla, se enseña lo demás y se dice cuál falta (CRM13).
  const contesto = (q: { isSuccess: boolean; isError: boolean }) => q.isSuccess || q.isError
  const cargado = contesto(tareasQ) && contesto(bandejaQ)

  // ── Quien lleva varias áreas puede ver una sola.
  const misAreas = useMemo(() => AREAS.filter((a) => (misPapeles as readonly string[]).includes(a)), [misPapeles])
  const conAreas = de === 'yo' && misAreas.length > 1
  const todo4 = useMemo(() => pendientes({ tareas, mensajes, notificaciones: notisQ.data?.filas ?? [] }, ahora), [tareas, mensajes, notisQ.data, ahora])
  const mias4 = useMemo(() => todo4.filter((f) => !!yo && f.usuario === yo), [todo4, yo])
  const cargas = useMemo(() => carga(todo4), [todo4])
  const tareasDeLaLista = useMemo(() => mias4.flatMap((f) => (f.tarea ? [f.tarea] : [])), [mias4])
  const areasQ = useQuery({
    queryKey: ['crm', cuenta, 'hoy', 'areas', yo, tareasDeLaLista.map((x) => x.id).join()], enabled: conAreas && !!yo && tareasDeLaLista.length > 0, staleTime: 300_000, retry: 1,
    queryFn: () => leerAreas(cuenta, yo!, tareasDeLaLista), placeholderData: (antes) => antes,
  })
  const areaDe = (f: FilaHoy): Area | null => (conAreas && f.tarea ? areasQ.data?.get(f.tarea.id) ?? null : null)
  const [area, setArea] = useState<Area | 'sin' | null>(null)
  const llano = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const base4 = de === 'yo' ? mias4 : de === 'todos' ? todo4 : todo4.filter((f) => (f.usuario ?? 'nadie') === de)
  const buscadas = base4.filter((f) => (!busca.trim() || llano(`${f.titulo} ${f.cliente ?? ''}`).includes(llano(busca.trim()))) && (!area || !conAreas || (f.fila ? areaDe(f.fila) ?? 'sin' : 'sin') === area))
  const visibles4 = clase ? buscadas.filter((f) => f.clase === clase) : buscadas
  const filas = visibles4.flatMap((f) => (f.fila ? [f.fila] : []))

  // ── La fila elegida, la que está abierta y las teclas.
  const [sel, setSel] = useState(0)
  const [abierta, setAbierta] = useState<string | null>(null)
  const i = Math.min(sel, Math.max(0, filas.length - 1))
  const fila = filas[i] ?? null
  const paso = useRef<HTMLInputElement>(null)
  const respuesta = useRef<HTMLTextAreaElement>(null)
  const conTeclas = useRef(false)
  useEffect(() => { if (conTeclas.current && fila) document.querySelector(`.ht-bloque[data-clave="${fila.clave}"]`)?.scrollIntoView({ block: 'nearest' }) }, [fila])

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

  // Repasar: cerrar de golpe lo marcado. Una tarea queda hecha; un mensaje, su conversación cerrada (si vuelve a escribir, se abre sola).
  const cerrarVarias = async (varias: readonly FilaHoy[]): Promise<void> => {
    const hechas: { tarea?: { id: string; estado: EstadoTarea }; conversacion?: string }[] = [], fallos: string[] = []
    const una = async (f: FilaHoy) => {
      try {
        if (f.clase === 'tarea') await tareasApi.cambiarTarea(f.id, { estado: 'hecha' })
        else await canal.cambiarConversacion(f.id, { estado: 'cerrada' })
        hechas.push(f.clase === 'tarea' ? { tarea: { id: f.id, estado: f.tarea!.estado } } : { conversacion: f.id })
      } catch (e) { fallos.push(e instanceof Error ? e.message : String(e)) }
    }
    await hacer(async () => {
      await deCuatroEnCuatro(varias, una)
      const n = hechas.length, t1 = hechas.filter((x) => x.tarea).length, m = n - t1
      const que = [t1 ? `${t1} ${t1 === 1 ? 'tarea' : 'tareas'}` : null, m ? `${m} ${m === 1 ? 'conversación' : 'conversaciones'}` : null].filter(Boolean).join(' y ')
      const mal = fallos.length ? ` ${fallos.length === 1 ? 'Una no se ha podido cerrar' : `${fallos.length} no se han podido cerrar`} y sigue${fallos.length === 1 ? '' : 'n'} en la lista: ${fallos[0]}` : ''
      return {
        ok: fallos.length === 0, texto: `${n ? `Cerradas: ${que}.` : 'No se ha cerrado nada.'}${mal}`,
        deshacer: n ? async () => {
          const peor: string[] = []
          await deCuatroEnCuatro(hechas, async (x) => {
            try { if (x.tarea) await tareasApi.cambiarTarea(x.tarea.id, { estado: x.tarea.estado }); else await canal.cambiarConversacion(x.conversacion!, { estado: 'sin_contestar' }) } catch (e) { peor.push(e instanceof Error ? e.message : String(e)) }
          })
          if (peor.length) throw new Error(`${peor.length} no se han podido devolver: ${peor[0]}`)
        } : undefined,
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
  const desplegar = (f: FilaHoy, n?: number) => { if (n !== undefined) setSel(n); setAbierta((a) => (a === f.clave ? null : f.clave)) }
  const abrir = (f: FilaHoy) => {
    if (f.clase === 'tarea') ir(`/conta/crm/tareas?tarea=${f.id}`)
    else if (f.clase === 'mensaje') abrirConversacion(f)
    else setAbierta(f.clave)
  }
  // Al abrir para contestar o para poner el paso, el cursor ya está en la caja.
  useEffect(() => { if (abierta) (respuesta.current ?? paso.current)?.focus() }, [abierta])

  useEffect(() => {
    if (repasando) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && abierta && !document.querySelector('[aria-modal="true"]')) { setAbierta(null); return }
      if (escribiendo() || e.metaKey || e.ctrlKey || e.altKey) return
      // Con el foco en un botón o un enlace, Intro es suyo.
      const enBoton = !!(document.activeElement as HTMLElement | null)?.closest?.('button, a, [role="button"]')
      const mover = (n: number) => { e.preventDefault(); conTeclas.current = true; setSel(n) }
      if (e.key === 'z' && envio.pendiente) { e.preventDefault(); envio.deshacer() }
      else if (e.key === 'ArrowDown' || e.key === 'j') mover(Math.min(i + 1, filas.length - 1))
      else if (e.key === 'ArrowUp' || e.key === 'k') mover(Math.max(i - 1, 0))
      else if ((e.key === 'e' || e.key === 'E') && fila?.clase === 'tarea') { e.preventDefault(); hecha(fila) }
      else if (e.key === 'Enter' && fila && !enBoton) { e.preventDefault(); if (fila.clase === 'mensaje') desplegar(fila); else abrir(fila) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const responsable = (f: FilaHoy): { persona: PersonaEquipo | null; nombre: string | null } => {
    if (f.responsableId) { const p = persona(f.responsableId); return { persona: p, nombre: p?.nombre ?? null } }
    if (f.responsableBitrix) { const p = equipo.find((x) => x.bitrix_id === f.responsableBitrix) ?? null; return { persona: p, nombre: p?.nombre ?? null } }
    return { persona: null, nombre: null }
  }

  const fallos = [
    tareasQ.isError ? 'las tareas' : null,
    bandejaQ.isError ? 'los mensajes de la bandeja' : null,
  ].filter(Boolean)
  const error = fallos.length
    ? `No se han podido leer ${fallos.join(' ni ')}. Lo demás de la lista sí está; vuelve a intentarlo en un momento.`
    : null
  const otra = de !== 'yo' && de !== 'todos' ? persona(de)?.nombre ?? 'esta persona' : null
  const deQuien = otra ? `de ${otra}` : de === 'todos' ? 'de todo el despacho' : 'tuyo'

  // ── HOY4 · La tabla y los paneles.
  const abrir4 = (f: FilaPendiente) => { if (f.clase === 'notificacion') ir(rutaConta('notificaciones')); else if (f.clase === 'mensaje') setAbierta((a) => (a === f.clave ? null : f.clave)); else if (f.fila) abrir(f.fila) }

  return (
    <MarcoCrm actual="hoy" cifras={{ hoy: mias4.length || undefined }}>
      {repasando ? (
        <Repasar cuenta={cuenta} filas={s.atrasado} cargado={cargado} deQuien={deQuien} error={error} ocupado={ocupado} ahora={ahora}
          nombreDe={de === 'yo' ? null : (f) => responsable(f).nombre ?? 'Sin responsable'}
          alVolver={() => ver({ ver: null })} alAbrir={abrir} alCerrar={cerrarVarias} />
      ) : <div className="hoy4">
        <Cabecera titulo="Hoy" derecha={<button type="button" className="tar-boton principal tar3-nueva" onClick={() => ir('/conta/crm/tareas?nueva=1')}><Plus size={15} aria-hidden />Nueva tarea</button>} />
        <div className="crm-cuerpo">
          {dirige && <div className="tar-barra-vistas" role="tablist" aria-label="De quién">
            <button type="button" role="tab" aria-selected={de === 'yo'} onClick={() => ver({ de: 'yo' })}>Lo mío<span className="tar-num">{mias4.length}</span></button>
            <button type="button" role="tab" aria-selected={de === 'todos'} onClick={() => ver({ de: 'todos' })}>Todo el despacho<span className="tar-num">{todo4.length}</span></button>
            {de !== 'yo' && de !== 'todos' && <button type="button" role="tab" aria-selected>{de === 'nadie' ? 'Sin responsable' : otra}<span className="tar-num">{base4.length}</span></button>}
          </div>}
          <FueraHoy cuenta={cuenta} yo={yo} equipo={equipo} alAbrir={() => ir('/conta/crm/equipo?pestana=horarios')} />
          <div className="tar-herramientas">
            <div className="tar-tramos" role="group" aria-label="Qué">
              <button type="button" aria-pressed={!clase} onClick={() => setClase(null)}>Para hoy<span>{buscadas.length}</span></button>
              {CLASES.map((c) => <button key={c.clave} type="button" aria-pressed={clase === c.clave} onClick={() => setClase(c.clave)}>{c.nombre}<span>{buscadas.filter((f) => f.clase === c.clave).length}</span></button>)}
            </div>
            <span className="tar-hueco" />
            <label className="tar-buscar"><Search size={14} aria-hidden /><input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar asunto o cliente" aria-label="Buscar en lo de hoy" /></label>
            {conAreas && <select className="tar-select" aria-label="Área" value={area ?? ''} onChange={(e) => setArea((e.target.value || null) as Area | 'sin' | null)}>
              <option value="">Todas las áreas</option>{misAreas.map((a) => <option key={a} value={a}>{NOMBRE_AREA[a]}</option>)}<option value="sin">Sin área</option>
            </select>}
            {dirige && <select className="tar-select" aria-label="Persona" value={de === 'yo' || de === 'todos' ? '' : de} onChange={(e) => ver({ de: e.target.value || 'todos' })}>
              <option value="">Cualquier persona</option>{cargas.map((c) => <option key={c.usuario ?? 'nadie'} value={c.usuario ?? 'nadie'}>{c.usuario ? persona(c.usuario)?.nombre : 'Sin responsable'}</option>)}
            </select>}
          </div>
          {error && <p className="hoy-falla" role="alert">{error}</p>}
          {notisQ.isError && <p className="hoy-falla" role="alert">No se han podido leer las notificaciones.</p>}
          <div className="hoy4-rejilla">
            {!cargado || visibles4.length === 0 ? <div className="ht"><p className="hoy-vacio">{!cargado ? 'Leyendo…' : 'Nada para hoy.'}</p></div>
              : <Tabla filas={visibles4} persona={persona} conPersona={de !== 'yo'} elegida={sel > 0 ? fila?.clave ?? null : null} abierta={abierta} alHacer={(f) => f.fila && hecha(f.fila)} alPulsar={abrir4}
                  alElegir={abrir4} porGrupo={clase || de !== 'todos' ? { acaban: 50, mensajes: 50, hoy: 50, tarde: 50 } : window.innerWidth < 768 ? { acaban: 3, mensajes: 3, hoy: 3, tarde: 3 } : { acaban: 9, mensajes: 5, hoy: 5, tarde: 25 }}
                  detalle={(f) => f.fila && <Detalle key={`${f.clave}:${restaurar}`} almacen={almacen} cuenta={cuenta} fila={f.fila} responsable={responsable(f.fila)} ocupado={ocupado} pasoRef={paso} respuestaRef={respuesta}
                    alHecha={() => hecha(f.fila!)} alAbrir={() => abrir(f.fila!)} alAbrirConversacion={() => abrirConversacion(f.fila!)} alPoner={(x) => ponerPaso(f.fila!, x)} alContestar={(x) => contestar(f.fila!, x)} />} />}
            <aside className="hoy4-lado" aria-label="El despacho">
              {dirige && de !== 'yo' && <Equipo cargas={cargas} persona={persona} elegida={de === 'todos' ? null : de} alElegir={(u) => ver({ de: u === de ? 'todos' : u })} />}
              {(dirige || misPapeles.includes('cobros')) && <CobrosMes cuenta={cuenta} />}
              {(!dirige || de === 'yo') && <Proximos tareas={mio.tareas} ahora={ahora} />}
              <Agentes cuenta={cuenta} />
              <Bloques cuenta={cuenta} yo={yo} de={de} lleva={misPapeles} listo={cargado && !papelesQ.isPending} errorPapeles={papelesQ.isError}
                bloques={bloquesDe(misPapeles, (fichas?.parados ?? 0) > 0 || fichasQ.isError).filter((b) => !['equipo', 'cobros', 'semana'].includes(b))} tareas={tareas} mensajes={mensajes} elegido={elegido} ahora={ahora} persona={persona}
                verPersona={(u) => ver({ de: u })} parados={{ filas: s.parados, total: fichas?.parados ?? 0, error: fichasQ.isError ? (fichasQ.error as Error).message : null, cargando: fichasQ.isFetching,
                  mas: () => void fichasQ.fetchNextPage(), reintentar: () => void fichasQ.refetch(), pintar: (f) => (
                    <li key={f.clave}><div className="hoy4-parado"><span>{f.nombre}</span><small>{f.meta}</small><button type="button" className="hp-ir" onClick={() => desplegar(f)}>Poner paso</button></div>
                      {abierta === f.clave && <Detalle almacen={almacen} cuenta={cuenta} fila={f} responsable={responsable(f)} ocupado={ocupado} pasoRef={paso} respuestaRef={respuesta} alHecha={() => hecha(f)} alAbrir={() => abrir(f)} alAbrirConversacion={() => abrirConversacion(f)} alPoner={(x) => ponerPaso(f, x)} alContestar={(x) => contestar(f, x)} />}</li>) }} />
            </aside>
          </div>
        </div>
      </div>}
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
