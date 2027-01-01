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
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Clock, MessageCircle } from 'lucide-react'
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
import { Repasar } from '@/modules/conta/crm/hoy/Repasar'
import { bloquesDe, fraseAtrasado, fraseHoy, seccionar } from '@/modules/conta/crm/hoy/secciones'
import { euros, mananaALasNueve, nombreDePila, quienTarea, saludo, totales, type FichasHoy, type FilaHoy } from '@/modules/conta/crm/hoy/modelo'
import './hoy.css'

const ICONO = { tarea: CheckCircle2, mensaje: MessageCircle, parado: AlertTriangle } as const
/** Las que se pintan de primeras; el resto, con «Ver las N». */
const DE_PRIMERAS = 15

const escribiendo = () => {
  const a = document.activeElement
  // CRM14 · Con un panel o el buscador abiertos encima, las teclas son suyas, no de la lista de debajo.
  if (document.querySelector('[aria-modal="true"]')) return true
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || (a as HTMLElement).isContentEditable)
}

export default function HoyPage() {
  const { accountId: cuenta, userId: yo, userName } = useCuentaConta()
  if (!cuenta) return <MarcoCrm actual="hoy"><p style={{ padding: 32 }}>Cargando la cuenta…</p></MarcoCrm>
  return <Hoy cuenta={cuenta} yo={yo ?? null} nombre={userName} />
}

async function deCuatroEnCuatro<T>(xs: readonly T[], f: (x: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < xs.length; i += 4) await Promise.all(xs.slice(i, i + 4).map(f))
}

type Tostada = { ok: boolean; texto: string; deshacer?: () => Promise<void> }

function Hoy({ cuenta, yo, nombre }: { cuenta: string; yo: string | null; nombre: string | null }) {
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
    setSel(0); setAbierta(null); setTodasLasFilas(false); setArea(null)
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
  // Lo mío, siempre: es el número del menú (useParaHoy.ts), con la misma vara.
  const numeroMio = useMemo(() => seccionar(mio, ahora).hoy.length, [mio, ahora])
  const numeroTodo = useMemo(() => (dirige ? seccionar({ tareas, mensajes }, ahora).hoy.length : 0), [dirige, tareas, mensajes, ahora])
  const s = useMemo(() => seccionar({ ...elegido, fichas: fichas?.filas }, ahora), [elegido, fichas, ahora])
  const t = useMemo(() => totales({ ...elegido, fichas: null }, ahora), [elegido, ahora])
  // Cada trozo cuenta como leído cuando contesta, bien o mal: si uno falla, se enseña lo demás y se dice cuál falta (CRM13).
  const contesto = (q: { isSuccess: boolean; isError: boolean }) => q.isSuccess || q.isError
  const cargado = contesto(tareasQ) && contesto(bandejaQ)

  // ── Quien lleva varias áreas puede ver una sola.
  const misAreas = useMemo(() => AREAS.filter((a) => (misPapeles as readonly string[]).includes(a)), [misPapeles])
  const conAreas = de === 'yo' && misAreas.length > 1
  const tareasDeLaLista = useMemo(() => s.hoy.flatMap((f) => (f.tarea ? [f.tarea] : [])), [s.hoy])
  const areasQ = useQuery({
    queryKey: ['crm', cuenta, 'hoy', 'areas', yo, tareasDeLaLista.map((x) => x.id).join()], enabled: conAreas && !!yo && tareasDeLaLista.length > 0, staleTime: 300_000, retry: 1,
    queryFn: () => leerAreas(cuenta, yo!, tareasDeLaLista), placeholderData: (antes) => antes,
  })
  const areaDe = (f: FilaHoy): Area | null => (conAreas && f.tarea ? areasQ.data?.get(f.tarea.id) ?? null : null)
  const [area, setArea] = useState<Area | 'sin' | null>(null)
  const cuantas = (a: Area | 'sin') => s.hoy.filter((f) => (areaDe(f) ?? 'sin') === a).length
  const deHoy = area && conAreas ? s.hoy.filter((f) => (areaDe(f) ?? 'sin') === area) : s.hoy
  const [todasLasFilas, setTodasLasFilas] = useState(false)
  const filas = todasLasFilas ? deHoy : deHoy.slice(0, DE_PRIMERAS)

  // ── La fila elegida, la que está abierta y las teclas.
  const [sel, setSel] = useState(0)
  const [abierta, setAbierta] = useState<string | null>(null)
  const i = Math.min(sel, Math.max(0, filas.length - 1))
  const fila = filas[i] ?? null
  const lista = useRef<HTMLUListElement>(null)
  const paso = useRef<HTMLInputElement>(null)
  const respuesta = useRef<HTMLTextAreaElement>(null)
  const conTeclas = useRef(false)
  useEffect(() => { if (conTeclas.current) lista.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' }) }, [i])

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
  const nombreSaludo = nombreDePila(nombre)
  const otra = de !== 'yo' && de !== 'todos' ? persona(de)?.nombre ?? 'esta persona' : null
  const deQuien = otra ? `de ${otra}` : de === 'todos' ? 'de todo el despacho' : 'tuyo'

  const pintar = (f: FilaHoy, n: number | null) => {
    const Icono = ICONO[f.clase]
    const r = responsable(f)
    const a = areaDe(f)
    const texto = f.clase === 'mensaje' && f.conversacion?.ultimo_direccion === 'entrada' ? f.conversacion.ultimo_asunto || f.conversacion.ultimo_texto : null
    return (
      <li key={f.clave} className="hoy-fila" data-i={n ?? undefined} data-elegida={n !== null && n === i} data-abierta={abierta === f.clave}>
        <div className="hoy-fila-linea">
          {f.clase === 'tarea'
            ? <button type="button" className="hoy-icono" disabled={ocupado} aria-label={`Marcar como hecha: ${f.titulo}`} title="Marcar como hecha (E)" onClick={() => hecha(f)}><Icono size={18} aria-hidden /></button>
            : <span className="hoy-icono" data-clase={f.clase}><Icono size={18} aria-hidden /></span>}
          <button type="button" className="hoy-fila-texto" aria-expanded={abierta === f.clave} onClick={() => desplegar(f, n ?? undefined)}>
            <span className="hoy-fila-titulo">{f.titulo}</span>
            <span className="hoy-fila-detalle">
              {a && <span className="hoy-area">{NOMBRE_AREA[a]}</span>}
              {[texto ? `«${texto.replace(/\s+/g, ' ').trim().slice(0, 140)}»` : null, f.detalle, f.importe != null ? euros(f.importe) : null].filter(Boolean).join(' · ')}
            </span>
          </button>
          {de === 'todos' && <span className="hoy-fila-resp"><Cara persona={r.persona} nombre={r.nombre} tam={24} /></span>}
          <span className="hoy-meta" data-urgente={f.urgente}>{f.meta}</span>
          <button type="button" className="hoy-boton" onClick={() => (f.clase === 'tarea' ? abrir(f) : desplegar(f, n ?? undefined))}>
            {f.clase === 'tarea' ? 'Abrir' : f.clase === 'mensaje' ? 'Contestar' : 'Poner paso'}</button>
        </div>
        {abierta === f.clave && (
          <Detalle key={`${f.clave}:${restaurar}`} almacen={almacen} cuenta={cuenta} fila={f} responsable={r} ocupado={ocupado} pasoRef={paso} respuestaRef={respuesta}
            alHecha={() => hecha(f)} alAbrir={() => abrir(f)} alAbrirConversacion={() => abrirConversacion(f)} alPoner={(x) => ponerPaso(f, x)} alContestar={(x) => contestar(f, x)} />
        )}
      </li>
    )
  }

  return (
    <MarcoCrm actual="hoy" cifras={{ hoy: numeroMio || undefined }}>
      {repasando ? (
        <Repasar cuenta={cuenta} filas={s.atrasado} cargado={cargado} deQuien={deQuien} error={error} ocupado={ocupado} ahora={ahora}
          nombreDe={de === 'yo' ? null : (f) => responsable(f).nombre ?? 'Sin responsable'}
          alVolver={() => ver({ ver: null })} alAbrir={abrir} alCerrar={cerrarVarias} />
      ) : <>
        <Cabecera
          titulo={otra ? `Lo de ${otra}` : `${saludo(ahora)}${nombreSaludo ? `, ${nombreSaludo}` : ''}`}
          sub={!cargado ? 'Leyendo lo de hoy…' : error ? (s.hoy.length > 0 ? `${s.hoy.length.toLocaleString('es-ES')} ${s.hoy.length === 1 ? 'cosa' : 'cosas'} para hoy de lo que se ha podido leer; falta una parte.` : 'No se ha podido leer todo lo de hoy.') : fraseHoy(s.hoy.length, s.atrasado.length)}
          derecha={dirige && (
            <div className="hoy-quien" role="radiogroup" aria-label="De quién">
              <button type="button" role="radio" aria-checked={de === 'yo'} onClick={() => ver({ de: 'yo' })}>Lo mío<span>{numeroMio.toLocaleString('es-ES')}</span></button>
              <button type="button" role="radio" aria-checked={de === 'todos'} onClick={() => ver({ de: 'todos' })}>Todo el despacho<span>{numeroTodo.toLocaleString('es-ES')}</span></button>
              {otra && <button type="button" role="radio" aria-checked>{otra}<span>{s.hoy.length.toLocaleString('es-ES')}</span></button>}
            </div>
          )}
        />
        <div className="hoy-cuerpo">
          <div className="hoy-izq">
            <FueraHoy cuenta={cuenta} yo={yo} equipo={equipo} alAbrir={() => ir('/conta/crm/equipo?pestana=horarios')} />
            {error && <p className="hoy-falla" role="alert">{error}</p>}
            {conAreas && s.hoy.length > 0 && !areasQ.isError && (
              <div className="hoy-quien hoy-areas" role="radiogroup" aria-label="De qué área">
                <button type="button" role="radio" aria-checked={area === null} onClick={() => setArea(null)}>Todo<span>{s.hoy.length}</span></button>
                {misAreas.map((a) => <button key={a} type="button" role="radio" aria-checked={area === a} onClick={() => { setArea(a); setSel(0) }}>{NOMBRE_AREA[a]}<span>{cuantas(a)}</span></button>)}
                {cuantas('sin') > 0 && <button type="button" role="radio" aria-checked={area === 'sin'} onClick={() => { setArea('sin'); setSel(0) }}>Sin área<span>{cuantas('sin')}</span></button>}
              </div>
            )}
            <section className="hoy-caja" aria-label="Para hoy" data-prueba="hoy-lista">
              <h2>Para hoy</h2>
              <ul className="hoy-lista" ref={lista}>
                {filas.map((f, n) => <Fragment key={f.clave}>{pintar(f, n)}</Fragment>)}
                {cargado && filas.length === 0 && !error && (
                  <li className="hoy-vacio">{area ? 'Nada de esta área para hoy.' : `Nada ${deQuien} para hoy. Mañana: ${t.manana === 1 ? '1 tarea' : `${t.manana} tareas`}.`}</li>
                )}
                {cargado && filas.length === 0 && error && <li className="hoy-vacio">No se ha podido leer todo, así que no se puede decir que no haya nada para hoy.</li>}
                {!cargado && <li className="hoy-vacio">Leyendo tareas y mensajes…</li>}
              </ul>
              {deHoy.length > filas.length && <button type="button" className="hoy-mas" onClick={() => setTodasLasFilas(true)}>Ver las {deHoy.length.toLocaleString('es-ES')}</button>}
            </section>
            {s.atrasado.length > 0 && (
              <section className="hoy-atrasado" aria-label="Atrasado" data-prueba="hoy-atrasado">
                <Clock size={20} aria-hidden />
                <div><b>{s.atrasado.length.toLocaleString('es-ES')} {s.atrasado.length === 1 ? 'cosa atrasada' : 'cosas atrasadas'}</b><span>{fraseAtrasado(s.atrasado, ahora)}</span></div>
                <button type="button" className="hoy-boton" onClick={() => ver({ ver: 'repasar' })}>Repasar</button>
              </section>
            )}
            {t.hechasHoy > 0 && <p className="hoy-pie">{t.hechasHoy === 1 ? '1 hecha' : `${t.hechasHoy.toLocaleString('es-ES')} hechas`} hoy.</p>}
          </div>
          <Bloques cuenta={cuenta} yo={yo} de={de} lleva={misPapeles} listo={cargado && !papelesQ.isPending} errorPapeles={papelesQ.isError}
            bloques={bloquesDe(misPapeles, (fichas?.parados ?? 0) > 0 || fichasQ.isError)} tareas={tareas} mensajes={mensajes} elegido={elegido} ahora={ahora} persona={persona}
            verPersona={(u) => ver({ de: u })} parados={{ filas: s.parados, total: fichas?.parados ?? 0, error: fichasQ.isError ? (fichasQ.error as Error).message : null, cargando: fichasQ.isFetching,
              mas: () => void fichasQ.fetchNextPage(), reintentar: () => void fichasQ.refetch(), pintar: (f) => pintar(f, null) }} />
        </div>
      </>}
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
