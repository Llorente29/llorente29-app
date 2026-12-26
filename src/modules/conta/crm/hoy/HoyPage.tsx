// src/modules/conta/crm/hoy/HoyPage.tsx
//
// CRM12 · «Hoy», la pantalla de entrada del CRM (mapa del CRM aprobado por Julio el 12/12, módulo 1, PR 2), igual que la
// maqueta «Definitiva ronda 2»: el saludo, cuatro cifras (para hoy, mensajes sin contestar, hechas hoy, en juego), UNA
// sola cola por urgencia (modelo.ts) y, a la derecha, lo que hay que hacer con la fila elegida sin salir de aquí:
//   · una tarea: marcarla como hecha (con «Deshacer») o abrirla;
//   · un mensaje: contestarlo aquí mismo (como en la bandeja) o abrir la conversación;
//   · una ficha parada: escribir el siguiente paso, que se crea como tarea para mañana a las 9:00 (también en las
//     copiadas de Bitrix24: la tarea es de Sumied; a Bitrix24 no se escribe nada).
// «Lo mío» o «Todo el despacho», con su cifra. Teclas: ↑ ↓ (o j k) moverse, E hecha, Intro abrir. Nunca se esconde una
// fila (regla 7: «Ver más», con lo que queda) y todo lo que se hace lo dice en pantalla (regla 8).
// CRM19 · Debajo de las cifras, quién está fuera hoy y a quién cubres tú (FueraHoy).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, ExternalLink, Kanban, MessageCircle, Send, User, Wallet,
} from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import * as canal from '@/modules/conta/crm/canal'
import { conFirma, firmaDe } from '@/modules/conta/crm/firmaModelo'
import { guardarBorrador, leerBorradorEntero, quitarBorrador, type Almacen } from '@/modules/conta/crm/borradorModelo'
import { AvisoEnvio } from '@/modules/conta/crm/envioDeshacer'
import { useEnvioConDeshacer, type Pendiente } from '@/modules/conta/crm/envioDeshacerHook'
import { partirDirecciones, textoCopias } from '@/modules/conta/crm/copiasModelo'
import * as tareasApi from '@/modules/conta/crm/tareas/api'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { Atributo, Ayuda, Cabecera, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import { leerFichasHoy, POR_PAGINA } from '@/modules/conta/crm/hoy/api'
import FueraHoy from '@/modules/conta/crm/hoy/FueraHoy'
import {
  cola, euros, filtrarCola, frase, mananaALasNueve, nombreDePila, saludo, totales, type Clase, type FichasHoy, type FilaHoy, type Quien,
} from '@/modules/conta/crm/hoy/modelo'
import './hoy.css'

const CLAVE_QUIEN = 'sumied.crm.hoy.quien'
const CLAVE_AYUDA = 'sumied.crm.hoy.ayuda'
const CLASE = {
  tarea: { nombre: 'Tarea', icono: CheckCircle2 },
  mensaje: { nombre: 'Mensaje', icono: MessageCircle },
  parado: { nombre: 'Parado', icono: AlertTriangle },
} as const

/** Un teléfono o un correo sin nombre no da iniciales: «?» (como la maqueta). */
const nombreCara = (n: string) => (/^[+\d(]/.test(n.trim()) ? null : n)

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

type Tostada = { ok: boolean; texto: string; deshacer?: () => Promise<void> }

function Hoy({ cuenta, yo, nombre }: { cuenta: string; yo: string | null; nombre: string | null }) {
  const qc = useQueryClient()
  const ir = useNavigate()
  const { equipo, persona } = useEquipo(cuenta)

  // ── Los datos: tareas y mensajes con lo de siempre; las fichas, con la función de Hoy (las dos formas a la vez, para
  // poder decir cuánto hay en cada una sin cambiar de pantalla).
  const tareasQ = useQuery({ queryKey: ['crm', cuenta, 'hoy', 'tareas'], queryFn: () => tareasApi.leerTareas(cuenta, 'todas', {}, 2000), refetchInterval: 60_000, retry: 1 })
  const bandejaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'bandeja2'], queryFn: () => canal.bandeja(cuenta), refetchInterval: 30_000, retry: 1 })
  const externasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'wa-externas'], queryFn: () => canal.externasWa(cuenta), refetchInterval: 60_000, retry: false })
  const fichas = (q: Quien) => ({
    queryKey: ['crm', cuenta, 'hoy', 'fichas', q],
    queryFn: ({ pageParam }: { pageParam: number }) => leerFichasHoy(cuenta, q, pageParam),
    initialPageParam: 0,
    getNextPageParam: (ultima: FichasHoy, todas: FichasHoy[]) => {
      const llevo = todas.reduce((n, p) => n + p.filas.length, 0)
      return llevo < ultima.parados ? llevo : undefined
    },
    refetchInterval: 120_000, retry: 1,
  })
  const misFichasQ = useInfiniteQuery(fichas('yo'))
  const todasFichasQ = useInfiniteQuery(fichas('todos'))

  const mensajes = useMemo(() => {
    const ext = new Map((externasQ.data ?? []).map((e) => [e.id, e]))
    const base = bandejaQ.data ?? []
    return ext.size ? base.map((c) => { const e = ext.get(c.id); return e ? { ...c, ...e, id: c.id } : c }) : base
  }, [bandejaQ.data, externasQ.data])

  const juntar = (pags: FichasHoy[] | undefined): FichasHoy | null => (pags?.length
    ? { ...pags[0], filas: pags.flatMap((p) => p.filas) }
    : null)
  const misFichas = useMemo(() => juntar(misFichasQ.data?.pages), [misFichasQ.data])
  const todasFichas = useMemo(() => juntar(todasFichasQ.data?.pages), [todasFichasQ.data])

  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => { const t = window.setInterval(() => setAhora(new Date()), 60_000); return () => window.clearInterval(t) }, [])

  const tareas = useMemo(() => tareasQ.data ?? [], [tareasQ.data])
  const mias = useMemo(() => ({
    tareas: tareas.filter((t) => t.responsable_id === yo),
    mensajes: mensajes.filter((c) => !!yo && (c.responsable ?? c.ficha_responsable) === yo),
  }), [tareas, mensajes, yo])
  const totalMio = totales({ ...mias, fichas: misFichas }, ahora)
  const totalTodo = totales({ tareas, mensajes, fichas: todasFichas }, ahora)

  // Lo mío si tengo algo; si no, todo el despacho. Lo que elija la persona se recuerda mientras dure la sesión.
  const [quienElegido, setQuienElegido] = useState<Quien | null>(() => {
    const v = sessionStorage.getItem(CLAVE_QUIEN)
    return v === 'yo' || v === 'todos' ? v : null
  })
  // Cada trozo cuenta como leído cuando contesta, bien o mal: si uno falla, se enseña lo demás y se dice cuál falta
  // (CRM13: la bandeja tardaba más de lo que deja la base y Hoy se quedaba para siempre en «Leyendo…»).
  const contesto = (q: { isSuccess: boolean; isError: boolean }) => q.isSuccess || q.isError
  const cargado = contesto(tareasQ) && contesto(bandejaQ) && contesto(misFichasQ)
  const quien: Quien = quienElegido ?? (cargado && totalMio.paraHoy === 0 ? 'todos' : 'yo')
  const elegirQuien = (q: Quien) => { sessionStorage.setItem(CLAVE_QUIEN, q); setQuienElegido(q); setSel(0) }

  const fichasQ = quien === 'yo' ? misFichasQ : todasFichasQ
  const fichasVistas = quien === 'yo' ? misFichas : todasFichas
  const t = quien === 'yo' ? totalMio : totalTodo
  const todas = useMemo(() => (quien === 'yo'
    ? cola({ tareas: mias.tareas, mensajes: mias.mensajes, fichas: misFichas?.filas ?? [] }, ahora)
    : cola({ tareas, mensajes, fichas: todasFichas?.filas ?? [] }, ahora)), [quien, mias, tareas, mensajes, misFichas, todasFichas, ahora])
  // 26/12 · Los filtros de la cola: de qué clase y un texto. No tocan las cifras de arriba.
  const [clase, setClase] = useState<Clase | null>(null)
  const [texto, setTexto] = useState('')
  const filas = useMemo(() => filtrarCola(todas, clase, texto), [todas, clase, texto])
  const faltan = Math.max(0, (fichasVistas?.parados ?? 0) - (fichasVistas?.filas.length ?? 0))

  // ── La fila elegida y las teclas.
  const [sel, setSel] = useState(0)
  const i = Math.min(sel, Math.max(0, filas.length - 1))
  const fila = filas[i] ?? null
  const lista = useRef<HTMLUListElement>(null)
  const paso = useRef<HTMLInputElement>(null)
  const respuesta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { lista.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' }) }, [i])

  // ── Lo que se hace, siempre con su aviso (y su «Deshacer» cuando se puede).
  const [tostada, setTostada] = useState<Tostada | null>(null)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    if (!tostada) return
    const x = window.setTimeout(() => setTostada(null), tostada.ok ? (tostada.deshacer ? 8000 : 5000) : 12000)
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
        deshacer: async () => { await tareasApi.cambiarTarea(f.id, { estado: 'pendiente' }) },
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

  const abrir = (f: FilaHoy) => {
    if (f.clase === 'tarea') ir(`/conta/crm/tareas?tarea=${f.id}`)
    else if (f.clase === 'mensaje') ir(`/conta/crm?conversacion=${f.id}`)
    else paso.current?.focus()
  }

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (escribiendo() || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'z' && envio.pendiente) { e.preventDefault(); envio.deshacer() }
      else if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); setSel(Math.min(i + 1, filas.length - 1)) }
      else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); setSel(Math.max(i - 1, 0)) }
      else if ((e.key === 'e' || e.key === 'E') && fila?.clase === 'tarea') { e.preventDefault(); hecha(fila) }
      else if (e.key === 'Enter' && fila) { e.preventDefault(); if (fila.clase === 'mensaje' && fila.conversacion?.registro_id) respuesta.current?.focus(); else abrir(fila) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const [ayuda, setAyuda] = useState(() => localStorage.getItem(CLAVE_AYUDA) !== 'vista')
  const cerrarAyuda = () => { localStorage.setItem(CLAVE_AYUDA, 'vista'); setAyuda(false) }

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

  return (
    <MarcoCrm actual="hoy" cifras={{ hoy: totalMio.paraHoy || undefined, bandeja: totalTodo.mensajes || undefined }}>
      <Cabecera
        titulo={`${saludo(ahora)}${nombreSaludo ? `, ${nombreSaludo}` : ''}`}
        sub={cargado ? frase(t.paraHoy) : 'Leyendo lo de hoy…'}
        derecha={<>
          <div className="hoy-quien" role="radiogroup" aria-label="De quién">
            <button type="button" role="radio" aria-checked={quien === 'yo'} onClick={() => elegirQuien('yo')}><User size={13} aria-hidden />Lo mío<span>{totalMio.paraHoy.toLocaleString('es-ES')}</span></button>
            <button type="button" role="radio" aria-checked={quien === 'todos'} onClick={() => elegirQuien('todos')}>Todo el despacho<span>{totalTodo.paraHoy.toLocaleString('es-ES')}</span></button>
          </div>
          <div className="hoy-teclas" aria-hidden><span><kbd>↑</kbd><kbd>↓</kbd>moverte</span><span><kbd>E</kbd>hecha</span><span><kbd>↵</kbd>abrir</span></div>
        </>}
      />
      <div className="hoy-cuerpo">
        <section className="hoy-izq" aria-label="Lo de hoy">
          <div className="hoy-cifras">
            <Cifra etiqueta="Para hoy" cifra={t.paraHoy.toLocaleString('es-ES')} sub={`${t.urgentes.toLocaleString('es-ES')} ${t.urgentes === 1 ? 'urgente' : 'urgentes'}`} tono="ambar" />
            <Cifra etiqueta="Mensajes sin contestar" cifra={t.mensajes.toLocaleString('es-ES')} sub="WhatsApp y correo" tono="azul"
              alAbrir={() => ir('/conta/crm')} />
            <Cifra etiqueta="Hechas hoy" cifra={t.hechasHoy.toLocaleString('es-ES')} sub={`Mañana: ${t.manana.toLocaleString('es-ES')}`} tono="verde"
              alAbrir={() => ir('/conta/crm/tareas')} />
            <Cifra etiqueta="En juego" cifra={euros(t.enJuego >= 10_000 ? Math.round(t.enJuego) : t.enJuego)} sub={`${t.abiertas.toLocaleString('es-ES')} ${t.abiertas === 1 ? 'ficha abierta' : 'fichas abiertas'}`} tono="violeta" />
          </div>
          <FueraHoy cuenta={cuenta} yo={yo} equipo={equipo} alAbrir={() => ir('/conta/crm/equipo?pestana=horarios')} />
          {ayuda && (
            <div className="hoy-ayuda"><Ayuda>Todo lo de hoy está en esta lista, lo más urgente arriba. Pulsa una fila y a la derecha tienes lo que
              hay que hacer. Lo que se hace aquí se puede deshacer.<button type="button" className="hoy-enlace" onClick={cerrarAyuda}>Entendido</button></Ayuda></div>
          )}
          {error && <p className="hoy-falla" role="alert">{error}</p>}
          {fichasQ.isError && (
            <p className="hoy-falla" role="alert">No se han podido leer las fichas paradas ({(fichasQ.error as Error).message}). Las tareas y los mensajes sí están.</p>
          )}
          {cargado && todas.length > 0 && (
            <div className="hoy-filtros" role="search" aria-label="Filtrar la cola" data-prueba="hoy-filtros">
              {([[null, 'Todo'], ['tarea', 'Tareas'], ['mensaje', 'Mensajes'], ['parado', 'Paradas']] as const).map(([c, et]) => (
                <button key={et} type="button" aria-pressed={clase === c} onClick={() => { setClase(c); setSel(0) }}>
                  {et}<span>{(c ? todas.filter((f) => f.clase === c).length + (c === 'parado' ? faltan : 0) : todas.length + faltan).toLocaleString('es-ES')}</span>
                </button>
              ))}
              <input type="search" aria-label="Buscar en la cola" placeholder="Buscar en la cola" value={texto} onChange={(e) => { setTexto(e.target.value); setSel(0) }} />
            </div>
          )}
          <ul className="hoy-lista" ref={lista} role="listbox" aria-label="Cola de hoy, por urgencia">
            {filas.map((f, n) => {
              const C = CLASE[f.clase]
              const r = responsable(f)
              return (
                <li key={f.clave}>
                  <button type="button" role="option" aria-selected={n === i} data-i={n} className="hoy-fila" onClick={() => setSel(n)}
                    onDoubleClick={() => abrir(f)}>
                    <span className={`hoy-clase hoy-clase-${f.clase}`}><C.icono size={12} aria-hidden />{C.nombre}</span>
                    <span className="hoy-fila-cara"><Cara persona={null} nombre={nombreCara(f.nombre)} tam={26} titulo={false} /></span>
                    <span className="hoy-fila-texto">
                      <span className="hoy-fila-titulo">{f.titulo}</span>
                      {(f.detalle || f.importe != null) && (
                        <span className="hoy-fila-detalle">{[f.detalle, f.importe != null ? euros(f.importe) : null].filter(Boolean).join(' · ')}</span>
                      )}
                    </span>
                    {r.nombre && <span className="hoy-fila-resp"><Cara persona={r.persona} nombre={r.nombre} tam={20} /></span>}
                    <span className="hoy-meta" data-urgente={f.urgente}>{f.meta}</span>
                  </button>
                </li>
              )
            })}
            {cargado && filas.length === 0 && todas.length > 0 && (
              <li className="hoy-vacio">Nada con este filtro. <button type="button" className="hoy-enlace" onClick={() => { setClase(null); setTexto('') }}>Ver todo</button></li>
            )}
            {cargado && todas.length === 0 && (
              <li className="hoy-vacio">Has terminado lo de hoy. Mañana tienes {t.manana === 1 ? '1 tarea' : `${t.manana} tareas`}.</li>
            )}
            {!cargado && <li className="hoy-vacio">Leyendo tareas, mensajes y fichas…</li>}
          </ul>
          {faltan > 0 && (clase === null || clase === 'parado') && (
            <button type="button" className="hoy-mas" disabled={fichasQ.isFetchingNextPage} onClick={() => void fichasQ.fetchNextPage()}>
              {fichasQ.isFetchingNextPage ? 'Cargando…' : `Ver ${Math.min(POR_PAGINA, faltan)} fichas paradas más · quedan ${faltan.toLocaleString('es-ES')}`}
            </button>
          )}
          <p className="hoy-pie">{t.hechasHoy ? `${t.hechasHoy} ${t.hechasHoy === 1 ? 'hecha' : 'hechas'} hoy. ` : ''}Mañana: {t.manana === 1 ? '1 tarea' : `${t.manana} tareas`}.</p>
        </section>
        <aside className="hoy-der" aria-label="Qué hacer con lo elegido">
          {fila
            ? <Detalle key={`${fila.clave}:${restaurar}`} almacen={almacen} cuenta={cuenta} fila={fila} responsable={responsable(fila)} ocupado={ocupado} pasoRef={paso} respuestaRef={respuesta}
                alHecha={() => hecha(fila)} alAbrir={() => abrir(fila)} alPoner={(x) => ponerPaso(fila, x)} alContestar={(x) => contestar(fila, x)} />
            : <p className="hoy-der-vacio">Elige una fila para ver qué hacer.</p>}
        </aside>
      </div>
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

function Cifra({ etiqueta, cifra, sub, tono, alAbrir }: { etiqueta: string; cifra: ReactNode; sub: string; tono: 'ambar' | 'azul' | 'verde' | 'violeta'; alAbrir?: () => void }) {
  const dentro = <><span className="hoy-cifra-et">{etiqueta}</span><span className={`hoy-cifra-n hoy-tono-${tono}`}>{cifra}</span><span className="hoy-cifra-sub">{sub}</span></>
  return alAbrir
    ? <button type="button" className="hoy-cifra" onClick={alAbrir}>{dentro}</button>
    : <div className="hoy-cifra">{dentro}</div>
}

function Detalle({ almacen, cuenta, fila, responsable, ocupado, pasoRef, respuestaRef, alHecha, alAbrir, alPoner, alContestar }: {
  fila: FilaHoy; responsable: { persona: PersonaEquipo | null; nombre: string | null }; ocupado: boolean
  pasoRef: React.RefObject<HTMLInputElement | null>; respuestaRef: React.RefObject<HTMLTextAreaElement | null>
  alHecha: () => void; alAbrir: () => void; alPoner: (t: string) => Promise<boolean>; alContestar: (t: string) => Promise<boolean>
  almacen: Almacen | null; cuenta: string
}) {
  // CRM P4 · El mismo borrador que en la bandeja: lo escrito aquí se guarda y vuelve (también tras «Deshacer»).
  const conv = fila.conversacion?.id ?? null
  const [texto, setTexto] = useState(() => (conv ? leerBorradorEntero(almacen, cuenta, conv).texto : ''))
  const escribir = (v: string) => {
    setTexto(v)
    if (conv) { const e = leerBorradorEntero(almacen, cuenta, conv); guardarBorrador(almacen, cuenta, conv, v, Date.now(), { cc: e.cc, cco: e.cco }) }
  }
  const f = fila
  const c = f.conversacion
  const ficha = f.ficha
  return (
    <div className="hoy-detalle">
      <div className="hoy-detalle-cabeza">
        <Cara persona={null} nombre={nombreCara(f.nombre)} tam={40} titulo={false} />
        <div style={{ minWidth: 0 }}>
          <div className="hoy-detalle-nombre">{f.nombre}</div>
          <div className="hoy-detalle-sub">{(f.clase === 'tarea' ? [f.titulo] : [f.detalle !== f.nombre ? f.detalle : null, f.importe != null ? euros(f.importe) : null])
            .filter(Boolean).join(' · ') || CLASE[f.clase].nombre}</div>
        </div>
      </div>

      <div className="hoy-atributos">
        <Atributo icono={User} nombre="Quién lo lleva">
          {responsable.nombre ? <><Cara persona={responsable.persona} nombre={responsable.nombre} tam={18} titulo={false} />{responsable.nombre}{f.responsableBitrix && !f.responsableId ? ' (en Bitrix24)' : ''}</> : <span className="hoy-tenue">Sin responsable</span>}
        </Atributo>
        {f.tarea && <Atributo icono={CalendarClock} nombre="Vence">{f.meta}</Atributo>}
        {c && <Atributo icono={MessageCircle} nombre="Canal">{c.canal === 'whatsapp' ? 'WhatsApp' : 'Correo'} · {c.contacto} · {f.meta.toLowerCase()}</Atributo>}
        {ficha && <Atributo icono={Kanban} nombre="Dónde está">{[ficha.embudo, ficha.paso].filter(Boolean).join(' › ') || ficha.objeto} · {f.meta}</Atributo>}
        {f.importe != null && <Atributo icono={Wallet} nombre="Importe">{euros(f.importe)}</Atributo>}
      </div>

      {f.clase === 'tarea' && (
        <div className="hoy-acciones">
          <button type="button" className="hoy-boton hoy-boton-accion" disabled={ocupado} onClick={alHecha}><CheckCircle2 size={16} aria-hidden />Marcar como hecha<kbd>E</kbd></button>
          <button type="button" className="hoy-boton" onClick={alAbrir}>Abrir la tarea<ArrowRight size={14} aria-hidden /></button>
        </div>
      )}

      {c && (
        <div className="hoy-acciones">
          {(c.ultimo_texto || c.ultimo_asunto) && c.ultimo_direccion === 'entrada' && (
            <div className="hoy-burbuja">{c.ultimo_asunto && <b>{c.ultimo_asunto}</b>}{c.ultimo_texto && <span>{c.ultimo_texto.slice(0, 400)}</span>}</div>
          )}
          {c.registro_id ? (
            <form onSubmit={(e) => { e.preventDefault(); void alContestar(texto).then((ok) => { if (ok) setTexto('') }) }}>
              <textarea ref={respuestaRef} value={texto} onChange={(e) => escribir(e.target.value)} rows={3}
                placeholder={`Contesta aquí mismo por ${c.canal === 'whatsapp' ? 'WhatsApp' : 'correo'}…`} aria-label="Respuesta" />
              <div className="hoy-fila-botones">
                <button type="button" className="hoy-boton" onClick={alAbrir}>Abrir conversación</button>
                <button type="submit" className="hoy-boton hoy-boton-accion" disabled={ocupado || !texto.trim()}><Send size={14} aria-hidden />Enviar</button>
              </div>
            </form>
          ) : (
            <>
              <p className="hoy-nota">Aún no tiene ficha: ábrela en la bandeja para clasificarla y contestar.</p>
              <button type="button" className="hoy-boton hoy-boton-accion" onClick={alAbrir}>Abrir conversación<ArrowRight size={14} aria-hidden /></button>
            </>
          )}
        </div>
      )}

      {ficha && (
        <div className="hoy-acciones">
          <p className="hoy-nota">Una ficha sin siguiente paso se acaba perdiendo. Escríbelo y se crea la tarea para mañana a las 9:00.</p>
          <form className="hoy-fila-botones" onSubmit={(e) => { e.preventDefault(); void alPoner(texto).then((ok) => { if (ok) setTexto('') }) }}>
            <input ref={pasoRef} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: llamar para ver si decide" aria-label="Siguiente paso" />
            <button type="submit" className="hoy-boton hoy-boton-accion" disabled={ocupado || !texto.trim()}>Poner</button>
          </form>
          {ficha.externo_crm === 'bitrix24' && (
            <p className="hoy-nota">Copiada de Bitrix24: sus datos se ven aquí y no se cambian; el siguiente paso queda en Sumied.
              {ficha.externo_url && <> <a className="hoy-enlace" href={ficha.externo_url} target="_blank" rel="noreferrer">Verla en Bitrix24<ExternalLink size={12} aria-hidden /></a></>}</p>
          )}
        </div>
      )}
    </div>
  )
}
