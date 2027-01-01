// src/modules/conta/crm/Bandeja.tsx
//
// CW6 · La bandeja del CRM: todo lo que escriben los contactos por correo y WhatsApp, en una sola pantalla.
// Tres columnas y la ficha:
//   · SECCIONES (MSJ2): lo que espera respuesta; aparte y a la vista, documentación, gracias, avisos y antiguos; y quién lleva cada cosa.
//     Cada conversación está en una sola: las cifras suman y la de lo elegido es la de la lista (bandejaSecciones.ts).
//   · LISTA: por dónde escribe (sobre gris, correo; globo verde, WhatsApp), quién, asunto, primeras líneas, cuánto espera y quién la lleva.
//     Se eligen varias para asignarlas, marcarlas o cerrarlas de una vez. Búsqueda sin tildes.
//   · CONVERSACIÓN: el hilo entero, como en Gmail (lo anterior plegado, el último abierto), cada correo con su formato
//     original (html en un marco sin scripts), lo citado escondido tras «…», los adjuntos para abrir o guardar y las
//     imágenes de la firma en su sitio. El cuerpo y los adjuntos se piden a Gmail al abrirlos: no se guardan en Sumied.
//     Contestar abajo (Ctrl+Intro), desde la dirección por la que llegó y en el mismo hilo. Asignar y cerrar arriba.
//   · FICHA: la del contacto (paso, importe, responsable, datos) o, si no tiene, crear prospecto, «es de esta ficha»
//     o ignorar; si es un cliente del despacho, se dice.
// Atajos: j/k (o ↓/↑) moverse, e cerrar, r contestar, / buscar, Esc salir. Cada botón dice en pantalla lo que ha
// pasado (regla 8). Los ajustes del correo (conectar buzones, reglas por dirección y desde las etiquetas, ignorados),
// en un panel aparte.
// CW8 · El número inteligente de WhatsApp: las colas en la columna de vistas, por qué lleva cada conversación quien la
// lleva, y «Pasar a…» otra cola o persona con una nota interna.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive, ArrowLeft, CheckCheck, CheckCircle2, ChevronDown, ExternalLink, ListFilter, Mail, MailOpen,
  ListTodo, Paperclip, RotateCcw, Search, Send, Settings, Share2, StickyNote, Tag, User, UserX, Users, X,
} from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { nombresDeEtiqueta,
  canalDeLaDireccion, colorAvatar, espera, horaCorta, horaLarga, iniciales, quienLleva, sinCitar, type FiltroCanal } from '@/modules/conta/crm/bandejaModelo'
import { lleva, NOMBRE_SECCION, PENDIENTES, repasar, tramos, type Quien, type Seccion } from '@/modules/conta/crm/bandejaSecciones'
import { esperanA, leerGrupos } from '@/modules/conta/crm/mensajesGrupo'
import { aplicarMarca, avisoMarca, indiceLeido, noLeida, type Leidos } from '@/modules/conta/crm/leidoModelo'
import { conFirma, firmaDe, SEPARADOR } from '@/modules/conta/crm/firmaModelo'
import { Adjuntos, MarcoCorreo, TextoPlano } from '@/modules/conta/crm/correoPiezas'
import EstadoWeb from '@/modules/conta/crm/web/EstadoWeb'
import IconoCanal from '@/modules/conta/crm/web/IconoCanal'
import { NOMBRE_CANAL, type CanalConversacion } from '@/modules/conta/crm/web/canales'
import PonerRespuesta from '@/modules/conta/crm/plantillas/PonerRespuesta'
import { fraseSinEscribir, sinEscribir } from '@/modules/conta/crm/plantillas/respuestas'
import { conBorrador, guardarBorrador, leerBorradorEntero, quitarBorrador, type Almacen } from '@/modules/conta/crm/borradorModelo'
import { AvisoEnvio } from '@/modules/conta/crm/envioDeshacer'
import { useEnvioConDeshacer, type Pendiente, type Programar } from '@/modules/conta/crm/envioDeshacerHook'
import { aTodos, errorCopias, partirDirecciones, textoCopias } from '@/modules/conta/crm/copiasModelo'
import AjustesCorreo from '@/modules/conta/crm/AjustesCorreo'
import EscribirPlantilla from '@/modules/conta/crm/whatsapp/EscribirPlantilla'
import { dejaWhatsApp } from '@/modules/conta/crm/embudos/clientes/modelo'
import Comentarios from '@/modules/conta/crm/comentarios/Comentarios'
import * as tareas from '@/modules/conta/crm/tareas/api'
import { estaAbierta, trozosConMenciones } from '@/modules/conta/crm/tareas/modelo'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { BandaSuspendido } from '@/modules/conta/crm/suspension/BandaSuspendido'
import { useSuspendidos } from '@/modules/conta/crm/suspension/useSuspendidos'
import '@/modules/conta/crm/listas/listas.css'
import './bandeja.css'

type Hacer = (f: () => Promise<string | void>) => Promise<boolean>
const ICONO = 14

const POR_LOTE = 200
/** Las vistas de antes (?bandeja=…), que usan el buscador y los enlaces guardados. */
const DE_ANTES: Record<string, { seccion: Seccion; quien?: Quien; sinFicha?: boolean }> = {
  mias: { seccion: 'abiertas', quien: 'yo' }, sin_asignar: { seccion: 'abiertas', quien: 'nadie' }, sin_contestar: { seccion: 'espera', quien: 'todos' }, abiertas: { seccion: 'abiertas', quien: 'todos' },
  por_clasificar: { seccion: 'abiertas', quien: 'todos', sinFicha: true }, clientes: { seccion: 'abiertas', quien: 'todos', sinFicha: true }, cerradas: { seccion: 'cerradas', quien: 'todos' },
}

export default function Bandeja({ cuenta, alAbrirFicha }: { cuenta: string; alAbrirFicha?: (registro: string) => void }) {
  const qc = useQueryClient()
  const suspendidos = useSuspendidos(cuenta)
  const listaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'bandeja2'], queryFn: () => canal.bandeja(cuenta), refetchInterval: 30_000 })
  // BCH · Las que coinciden con varios clientes por su correo (no se elige sola): se marcan para revisar. Sin la tanda, nada.
  const revisarQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'por-revisar'], queryFn: () => canal.porRevisar(cuenta).catch(() => new Map<string, number>()), refetchInterval: 60_000 })
  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], queryFn: () => canal.personas(cuenta), staleTime: 300_000 })
  const yoQ = useQuery({ queryKey: ['crm', 'yo'], queryFn: canal.yo, staleTime: Infinity })
  // CRM P1 · Lo leído por quien mira (por persona, como en Gmail).
  const leidosQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'leidos'], queryFn: () => canal.leidos(cuenta), refetchInterval: 60_000 })
  const buzonQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'buzon'], queryFn: () => canal.miBuzon(cuenta) })
  const compartidosQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'compartidos'], queryFn: () => canal.buzonesCompartidos(cuenta) })
  // CW8 · Las colas del número inteligente y la cola y el porqué de cada conversación de WhatsApp.
  const intelQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'wa-inteligente'], queryFn: () => canal.inteligenteWa(cuenta), staleTime: 300_000, retry: false })
  const repartoQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'wa-reparto'], queryFn: () => canal.repartoWa(cuenta), refetchInterval: 30_000, retry: false })
  const colas = useMemo(() => (intelQ.data?.colas ?? []).filter((c): c is canal.ColaWa & { id: string } => !!c.id), [intelQ.data])
  const reparto = useMemo(() => new Map((repartoQ.data ?? []).map((r) => [r.id, r])), [repartoQ.data])
  // CRM09 · Las copiadas de Bitrix24 y quién las lleva allí (no cuentan como sin contestar ni, con responsable, sin asignar).
  const externasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'wa-externas'], queryFn: () => canal.externasWa(cuenta), refetchInterval: 60_000, retry: false })
  const yo = yoQ.data ?? null
  const lista = useMemo(() => {
    const ext = new Map((externasQ.data ?? []).map((e) => [e.id, e]))
    const base = listaQ.data ?? []
    return ext.size ? base.map((c) => { const e = ext.get(c.id); return e ? { ...c, ...e, id: c.id } : c }) : base
  }, [listaQ.data, externasQ.data])
  const personas = useMemo(() => personasQ.data ?? [], [personasQ.data])

  // MSJ1 · Cuáles no esperan respuesta. Si no se puede leer, esperan todas.
  const gruposQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'grupos'], queryFn: () => leerGrupos(cuenta).catch(() => null), refetchInterval: 30_000 })
  const grupos = gruposQ.data
  // CRM14 · El buscador abre la bandeja en una vista (?bandeja=sin_contestar).
  const [entrada] = useState(() => DE_ANTES[new URLSearchParams(window.location.search).get('bandeja') ?? ''])
  const [seccion, setSeccion] = useState<Seccion>(entrada?.seccion ?? 'espera')
  const [elegido, setQuien] = useState<Quien | null>(entrada?.quien ?? null)
  // De entrada, lo mío; si nada espera mi respuesta, todo el equipo.
  // Se decide una vez, con todo leído: contestar lo último mío no cambia la lista de sitio.
  const cargando = listaQ.isPending || gruposQ.isPending || externasQ.isPending || yoQ.isPending
  if (elegido === null && !cargando && !listaQ.error) setQuien(yo && esperanA(lista, grupos, yo, quienLleva).length ? yo : 'todos')
  const quien: Quien = elegido === 'yo' ? yo ?? 'todos' : elegido ?? 'todos'
  const [filtros, setFiltros] = useState({ sinLeer: false, adjuntos: false, sinFicha: !!entrada?.sinFicha, etiqueta: null as string | null, cola: null as string | null })
  const [verFiltros, setVerFiltros] = useState(false)
  const puestos = Object.values(filtros).filter(Boolean).length
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set())
  const [tope, setTope] = useState(POR_LOTE)
  // 26/12 · El canal va en la dirección (?canal=whatsapp): la entrada «WhatsApp» del menú y el botón de aquí son lo mismo.
  const { pathname, search } = useLocation()
  const navegar = useNavigate()
  const canalF = canalDeLaDireccion(search)
  const setCanalF = (k: FiltroCanal) => {
    const q = new URLSearchParams(search)
    if (k === 'todo') q.delete('canal'); else q.set('canal', k)
    const s = q.toString()
    navegar(`${pathname}${s ? `?${s}` : ''}`, { replace: true })
  }
  // Ficha v4 · ?busca=<nombre> abre la bandeja ya filtrada (el WhatsApp de una ficha sin conversación).
  const [busca, setBusca] = useState(() => new URLSearchParams(window.location.search).get('busca') ?? '')
  // CRM12 · ?conversacion=<id> la abre (lo usa «Hoy»).
  const [sel, setSel] = useState<string | null>(() => new URLSearchParams(window.location.search).get('conversacion'))
  const [ajustes, setAjustes] = useState(() => new URLSearchParams(window.location.search).has('ajustes'))  // WAPL · ?ajustes=whatsapp los abre
  // La vuelta de Google (al conectar un correo) trae ?correo=…&texto=…: se dice una vez y se quita de la dirección.
  const [tostada, setTostada] = useState<{ ok: boolean; texto: string; deshacer?: () => void } | null>(() => {
    const r = new URLSearchParams(window.location.search).get('correo')
    if (!r) return null
    return { ok: r === 'conectado', texto: new URLSearchParams(window.location.search).get('texto') ?? (r === 'conectado' ? 'Correo conectado.' : 'No se ha conectado el correo.') }
  })
  const [ocupado, setOcupado] = useState(false)
  const buscar = useRef<HTMLInputElement>(null)
  const responder = useRef<HTMLTextAreaElement>(null)

  const ixLeido = useMemo(() => indiceLeido(leidosQ.data), [leidosQ.data])
  const { filas, secciones, personas: porPersona, canales, sinContestar } = useMemo(() => repasar(cargando ? [] : lista, { seccion, quien, canal: canalF, busca, ...filtros },
    { grupos, noLeida: (c) => noLeida(c, ixLeido), colaDe: (id) => reparto.get(id)?.cola_id ?? null }), [cargando, lista, seccion, quien, canalF, busca, filtros, grupos, ixLeido, reparto])
  const grupitos = useMemo(() => tramos(filas.slice(0, tope), seccion), [filas, tope, seccion])
  const delTramo = useMemo(() => new Map(tramos(filas, seccion).map((t) => [t.nombre, t.filas.length])), [filas, seccion])
  // Solo cuentan las marcadas que se ven: nada se cambia fuera de la lista.
  const elegidas = useMemo(() => filas.filter((c) => marcadas.has(c.id)), [filas, marcadas])
  const etiquetas = useMemo(() => [...new Set(lista.flatMap((c) => c.etiquetas ?? []))].sort(), [lista])
  const nombreEtiqueta = useMemo(() => nombresDeEtiqueta(etiquetas), [etiquetas])
  const equipo = [...porPersona, ...(porPersona.has(quien) ? [] : [[quien, 0] as [Quien, number]])].filter(([k]) => !['todos', 'nadie', 'bitrix', yo].includes(k)).sort((a, b) => b[1] - a[1])
  const abierta = lista.find((c) => c.id === sel) ?? null
  // CRM05 · Las notas internas sin leer de cada conversación de la lista (como mucho las 300 primeras).
  const idsVisibles = useMemo(() => filas.slice(0, 300).map((c) => c.id), [filas])
  const sinLeerQ = useQuery({
    queryKey: ['crm', 'sin-leer', 'conversacion', idsVisibles], queryFn: () => tareas.sinLeer('conversacion', idsVisibles),
    enabled: idsVisibles.length > 0, refetchInterval: 60_000,
  })
  const notasSinLeer = useMemo(() => new Map((sinLeerQ.data ?? []).map((x) => [x.objeto_id, x.sin_leer])), [sinLeerQ.data])
  const nombreDe = useCallback((id: string | null) => personas.find((p) => p.user_id === id)?.nombre ?? null, [personas])

  const decir = useCallback((ok: boolean, texto: string) => setTostada({ ok, texto }), [])
  useEffect(() => {
    if (!tostada) return
    const t = window.setTimeout(() => setTostada(null), tostada.deshacer ? 20000 : tostada.ok ? 5000 : 12000)
    return () => window.clearTimeout(t)
  }, [tostada])

  const hacer: Hacer = useCallback(async (f) => {
    setOcupado(true)
    try {
      const t = await f()
      if (t) decir(true, t)
      await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'canal'] })
      await qc.invalidateQueries({ queryKey: ['crm', 'canal', 'mensajes'] })
      return true
    } catch (e) {
      decir(false, e instanceof Error ? e.message : String(e))
      return false
    } finally { setOcupado(false) }
  }, [qc, cuenta, decir])

  // CRM P3 · Los borradores (en el navegador de quien escribe) y el envío que espera su «Deshacer».
  const almacen = useMemo<Almacen | null>(() => { try { return window.localStorage } catch { return null } }, [])
  const [borradores, setBorradores] = useState<Set<string>>(() => conBorrador(almacen, cuenta))
  const refrescarBorradores = useCallback(() => setBorradores(conBorrador(almacen, cuenta)), [almacen, cuenta])
  const [restaurar, setRestaurar] = useState(0)
  // CRM P4 · «Deshacer envío» es el mismo que en Hoy (envioDeshacer.tsx).
  const { pendiente, reloj, programar: programarEnvio, deshacer, enviarYa } = useEnvioConDeshacer({
    almacen, cuenta, ejecutar: hacer,
    alVolverABorrador: useCallback(() => { refrescarBorradores(); setRestaurar((n) => n + 1) }, [refrescarBorradores]),
    alDeshacer: useCallback((p: Pendiente) => {
      setSel(p.conversacion)
      decir(true, `Envío deshecho: lo que escribiste a ${p.nombre} vuelve a la caja.`)
    }, [decir]),
  })
  const programar: Programar = useCallback((e) => { setTostada(null); programarEnvio(e) }, [programarEnvio])

  // CRM P1 · Marcar leídas o no leídas: la pantalla cambia al momento y, si la base falla, vuelve atrás y lo dice.
  // Las llamadas van en fila: abrir (leída) y Mayús+U enseguida no pueden llegar a la base en otro orden.
  const fila = useRef<Promise<unknown>>(Promise.resolve())
  const marcar = useCallback(async (convs: canal.FilaBandeja[], leida: boolean, avisar: boolean) => {
    if (!convs.length) return
    const clave = ['crm', cuenta, 'canal', 'leidos']
    const antes = qc.getQueryData<Leidos | null>(clave)
    if (antes) qc.setQueryData(clave, aplicarMarca(antes, convs, leida))
    const turno = fila.current.catch(() => undefined)
    let listo = () => {}
    fila.current = new Promise<void>((r) => { listo = r })
    await turno
    try {
      const n = await canal.marcarLeido(cuenta, convs.map((c) => c.id), leida)
      if (!antes) await qc.invalidateQueries({ queryKey: clave })
      if (avisar) decir(true, avisoMarca(n, leida, convs.length === 1 ? convs[0].ficha_titulo ?? convs[0].nombre ?? convs[0].contacto : null))
    } catch (e) {
      if (antes) qc.setQueryData(clave, antes)
      decir(false, `No se ha podido marcar como ${leida ? 'leída' : 'no leída'}: ${e instanceof Error ? e.message : String(e)}`)
    } finally { listo() }
  }, [qc, cuenta, decir])

  // Abrir una conversación la deja leída, como en Gmail; salvo si quien mira acaba de marcarla sin leer (hasta que se
  // vaya a otra).
  const aMano = useRef<string | null>(null)
  useEffect(() => { if (aMano.current && aMano.current !== sel) aMano.current = null }, [sel])
  const abiertaSinLeer = !!abierta && noLeida(abierta, ixLeido)
  useEffect(() => {
    if (!abierta || !abiertaSinLeer || aMano.current === abierta.id) return
    void marcar([abierta], true, false)
  }, [abierta, abiertaSinLeer, marcar])
  const alternarLeida = useCallback((c: canal.FilaBandeja) => {
    const leida = noLeida(c, ixLeido)
    aMano.current = leida ? null : c.id
    void marcar([c], leida, true)
  }, [ixLeido, marcar])

  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (!q.has('correo')) return
    q.delete('correo'); q.delete('texto')
    window.history.replaceState(null, '', `${window.location.pathname}${q.toString() ? `?${q}` : ''}`)
  }, [])

  const mover = useCallback((paso: number) => {
    if (!filas.length) return
    const i = filas.findIndex((c) => c.id === sel)
    const j = i < 0 ? 0 : Math.min(filas.length - 1, Math.max(0, i + paso))
    setSel(filas[j].id)
    document.getElementById(`bdj-fila-${filas[j].id}`)?.scrollIntoView({ block: 'nearest' })
  }, [filas, sel])

  const cerrarOReabrir = useCallback((c: canal.FilaBandeja) => {
    if (c.estado === 'cerrada') {
      void hacer(async () => { await canal.cambiarConversacion(c.id, { estado: c.ultimo_direccion === 'entrada' ? 'sin_contestar' : 'contestada' }); return `Reabierta: ${c.nombre ?? c.contacto}.` })
      return
    }
    const i = filas.findIndex((x) => x.id === c.id)
    const siguiente = filas[i + 1] ?? filas[i - 1] ?? null
    void hacer(async () => { await canal.cambiarConversacion(c.id, { estado: 'cerrada' }); return `Cerrada: ${c.nombre ?? c.contacto}. Está en «Cerradas» 30 días.` })
      .then((ok) => { if (ok && seccion !== 'cerradas') setSel(siguiente?.id ?? null) })
  }, [filas, hacer, seccion])

  // MSJ2 · Varias a la vez, de una en una contra la base: si una falla, se dice cuántas han entrado.
  const aVarias = async (que: canal.FilaBandeja[], f: (c: canal.FilaBandeja) => Promise<unknown>, hecho: (n: number) => string, deshacerlo?: (hechas: canal.FilaBandeja[]) => void) => {
    setOcupado(true)
    const hechas: canal.FilaBandeja[] = []
    try {
      for (const c of que) { await f(c); hechas.push(c) }
      setTostada({ ok: true, texto: hecho(hechas.length), deshacer: deshacerlo && (() => deshacerlo(hechas)) })
      setMarcadas(new Set())
    } catch (e) { decir(false, `Hechas ${hechas.length} de ${que.length}. ${e instanceof Error ? e.message : String(e)}`) }
    finally { await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'canal'] }); setOcupado(false) }
  }
  const cuantas = (n: number) => `${n} ${n === 1 ? 'conversación' : 'conversaciones'}`
  const cerrarVarias = () => {
    const que = elegidas.filter((c) => c.estado !== 'cerrada')
    if (!que.length || !window.confirm(`¿Cerrar ${cuantas(que.length)}? No se envía nada a nadie.`)) return
    void aVarias(que, (c) => canal.cambiarConversacion(c.id, { estado: 'cerrada' }), (n) => `Cerradas ${cuantas(n)}. Están en «Cerradas» 30 días.`,
      (hechas) => void aVarias(hechas, (c) => canal.cambiarConversacion(c.id, { estado: c.estado }), (n) => `Reabiertas ${cuantas(n)}.`))
  }
  const asignarVarias = (id: string) => void aVarias(elegidas, (c) => canal.cambiarConversacion(c.id, { responsable: id }), (n) => `${cuantas(n)} para ${nombreDe(id) ?? 'esa persona'}.`)

  // Los atajos de teclado (los de Gmail y Superhuman), fuera de los campos de texto.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const escribiendo = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      // CRM14 · Con un panel o el buscador abiertos encima (fuera de esta pantalla), las teclas son suyas.
      if (document.querySelector('.crm-flotante [aria-modal="true"]')) return
      if (e.key === 'Escape') { if (escribiendo) t!.blur(); else if (busca) setBusca(''); return }
      if (escribiendo || e.metaKey || e.ctrlKey || e.altKey || ajustes) return
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); mover(1) }
      else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); mover(-1) }
      else if (e.key === '/') { e.preventDefault(); buscar.current?.focus() }
      else if (e.key === 'r' && abierta) { e.preventDefault(); responder.current?.focus() }
      else if (e.key === 'e' && abierta) { e.preventDefault(); cerrarOReabrir(abierta) }
      else if (e.key === 'z' && pendiente) { e.preventDefault(); deshacer() }
      // CRM P1 · Los de Gmail: Mayús+U, no leída; Mayús+I, leída.
      else if ((e.key === 'U' || e.key === 'u') && e.shiftKey && abierta) { e.preventDefault(); aMano.current = abierta.id; void marcar([abierta], false, true) }
      else if ((e.key === 'I' || e.key === 'i') && e.shiftKey && abierta) { e.preventDefault(); aMano.current = null; void marcar([abierta], true, true) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [mover, abierta, busca, ajustes, cerrarOReabrir, marcar, pendiente, deshacer])

  const irA = (k: Seccion) => { setSeccion(k); setMarcadas(new Set()); setTope(POR_LOTE); if (k !== seccion) setSel(null) }
  const deQuien = (k: Quien) => { setQuien(k); setMarcadas(new Set()); setTope(POR_LOTE) }
  const buzon = buzonQ.data ?? null
  const compartidos = compartidosQ.data ?? []
  const conectados = [buzon, ...compartidos].filter((b): b is canal.Buzon => !!b && b.estado === 'conectada')
  const conProblema = [buzon, ...compartidos].filter((b): b is canal.Buzon => !!b && (b.estado === 'reconectar' || !!b.sincro_error))
  const correoDeBuzon = (id: string | null) => [buzon, ...compartidos].find((b) => b?.id === id)?.correo ?? null

  return (
    <>
      <div className={`bdj${abierta ? '' : ' sin-ficha'}`} data-abierta={abierta ? 'true' : 'false'}>
        <nav className="bdj-vistas" aria-label="Secciones">
          <h2>Mensajes</h2>
          <div className="bdj-grupos">
            <div className="bdj-grupo">
              <div className="bdj-grupo-titulo">Sin contestar<span>{num(sinContestar)}</span></div>
              {PENDIENTES.map((k) => <Entrada key={k} nombre={NOMBRE_SECCION[k]} n={secciones[k]} puesta={seccion === k} alPulsar={() => irA(k)} />)}
            </div>
            <div className="bdj-grupo bdj-reparto">
              <div className="bdj-grupo-titulo">Quién las lleva</div>
              <Entrada nombre="Todo el equipo" n={porPersona.get('todos') ?? 0} puesta={quien === 'todos'} alPulsar={() => deQuien('todos')} />
              {yo && <Entrada nombre="Yo" n={porPersona.get(yo) ?? 0} puesta={quien === yo} alPulsar={() => deQuien(yo)} />}
              {(porPersona.has('nadie') || quien === 'nadie') && <Entrada nombre="Nadie" n={porPersona.get('nadie') ?? 0} tono="duda" puesta={quien === 'nadie'} alPulsar={() => deQuien('nadie')} />}
              {equipo.map(([id, n]) => <Entrada key={id} nombre={nombreDe(id) ?? 'Persona sin nombre'} n={n} puesta={quien === id} alPulsar={() => deQuien(id)} />)}
              {porPersona.has('bitrix') && <Entrada nombre="En Bitrix" n={porPersona.get('bitrix')!} puesta={quien === 'bitrix'} alPulsar={() => deQuien('bitrix')} />}
            </div>
            <div className="bdj-grupo">
              <div className="bdj-grupo-titulo">Lo demás</div>
              {(['contestadas', 'bitrix', 'abiertas', 'cerradas'] as const).map((k) => <Entrada key={k} nombre={NOMBRE_SECCION[k]} n={secciones[k]} puesta={seccion === k} alPulsar={() => irA(k)} />)}
            </div>
          </div>
          <div className="bdj-pie">
            {conectados.length === 0 && conProblema.length === 0 ? (
              <div className="bdj-estado-buzon"><span className="bdj-punto" data-tono="neutro" />Ningún correo conectado</div>
            ) : (
              <>
                {conectados.map((b) => (
                  <div key={b.id} className="bdj-estado-buzon" title={b.sincro_at ? `Leído ${horaLarga(b.sincro_at)}` : 'Aún sin leer'}>
                    <span className="bdj-punto" data-tono={b.sincro_error ? 'falta' : undefined} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.correo}</span>
                  </div>
                ))}
                {conProblema.filter((b) => b.estado === 'reconectar').map((b) => (
                  <div key={b.id} className="bdj-estado-buzon"><span className="bdj-punto" data-tono="falta" />{b.correo ?? 'Un correo'}: hay que volver a conectarlo</div>
                ))}
              </>
            )}
            <button className="bdj-boton fantasma" onClick={() => setAjustes(true)}><Settings size={ICONO} />Ajustes del correo</button>
          </div>
        </nav>

        <section className="bdj-lista" aria-label="Conversaciones">
          <div className="bdj-buscar">
            <label className="bdj-buscar-caja">
              <Search size={ICONO} aria-hidden="true" />
              <input ref={buscar} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar persona, asunto, ficha…" aria-label="Buscar en la bandeja" />
              {busca ? <button className="bdj-boton fantasma" aria-label="Borrar la búsqueda" onClick={() => setBusca('')}><X size={ICONO} /></button> : <kbd>/</kbd>}
            </label>
            <div className="bdj-lista-canales">
              <div className="bdj-canales" role="group" aria-label="Por dónde escriben">
                {(['todo', 'correo', 'whatsapp', ...(canales.web || canalF === 'web' ? ['web'] : [])] as FiltroCanal[]).map((k) => (
                  <button key={k} type="button" className="bdj-canal" aria-pressed={canalF === k} onClick={() => setCanalF(k)}>
                    {k !== 'todo' && <span className="bdj-por" data-canal={k}><IconoCanal canal={k} size={11} /></span>}{k === 'todo' ? 'Todo' : k === 'web' ? 'Web' : NOMBRE_CANAL[k]}<b>{num(canales[k])}</b>
                  </button>
                ))}
              </div>
              <div className="bdj-filtros">
                <button type="button" className="bdj-boton bdj-icono" aria-expanded={verFiltros} data-puesto={puestos > 0} aria-label={`Filtros${puestos ? ` (${puestos})` : ''}`} title="Filtros" onClick={() => setVerFiltros(!verFiltros)}><ListFilter size={ICONO} />{puestos || null}</button>
                {verFiltros && (
                  <div className="lst-panel" role="dialog" aria-label="Filtros">
                    {([['sinLeer', 'Sin leer'], ['adjuntos', 'Con adjuntos'], ['sinFicha', 'De alguien sin ficha']] as const).map(([k, t]) => (
                      <label key={k}><input type="checkbox" checked={filtros[k]} onChange={() => setFiltros({ ...filtros, [k]: !filtros[k] })} />{t}</label>))}
                    {etiquetas.length > 0 && <select className="bdj-select" aria-label="Etiqueta de Gmail" value={filtros.etiqueta ?? ''} onChange={(e) => setFiltros({ ...filtros, etiqueta: e.target.value || null })}>
                      <option value="">Cualquier etiqueta de Gmail</option>{etiquetas.map((e) => <option key={e} value={e}>{nombreEtiqueta.get(e)}</option>)}</select>}
                    {colas.length > 0 && <select className="bdj-select" aria-label="Cola de WhatsApp" value={filtros.cola ?? ''} onChange={(e) => setFiltros({ ...filtros, cola: e.target.value || null })}>
                      <option value="">Cualquier cola de WhatsApp</option>{colas.map((q) => <option key={q.id} value={q.id}>{q.nombre}</option>)}</select>}
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="bdj-lista-cabecera" data-eligiendo={elegidas.length > 0}>
            <input type="checkbox" aria-label={`Elegir las ${filas.length}`} disabled={!filas.length} checked={filas.length > 0 && elegidas.length === filas.length}
              onChange={() => setMarcadas(elegidas.length === filas.length ? new Set() : new Set(filas.map((c) => c.id)))} />
            {elegidas.length === 0 ? <><strong>{NOMBRE_SECCION[seccion]}</strong><span>{num(filas.length)}</span>
            <select className="bdj-select bdj-solo-movil" aria-label="Quién las lleva" value={quien} onChange={(e) => deQuien(e.target.value)}>
              <option value="todos">Todo el equipo ({porPersona.get('todos') ?? 0})</option>
              {yo && <option value={yo}>Yo ({porPersona.get(yo) ?? 0})</option>}
              <option value="nadie">Nadie ({porPersona.get('nadie') ?? 0})</option>
              {equipo.map(([id, n]) => <option key={id} value={id}>{nombreDe(id) ?? 'Persona sin nombre'} ({n})</option>)}
            </select></> : (
              <>
                <strong>{num(elegidas.length)} {elegidas.length === 1 ? 'elegida' : 'elegidas'}</strong>
                <span className="bdj-lista-acciones">
                  <select className="bdj-select" aria-label="Asignar a" value="" disabled={ocupado} onChange={(e) => e.target.value && asignarVarias(e.target.value)}>
                    <option value="">Asignar a…</option>{personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}</select>
                  <button type="button" className="bdj-boton bdj-icono" disabled={ocupado} aria-label="Marcar leídas" title="Marcar leídas" onClick={() => { void marcar(elegidas, true, true); setMarcadas(new Set()) }}><CheckCheck size={ICONO} /></button>
                  {seccion !== 'cerradas' && <button type="button" className="bdj-boton" disabled={ocupado} onClick={cerrarVarias}><Archive size={ICONO} />Cerrar</button>}
                </span>
              </>
            )}
          </div>
          <div className="bdj-filas" role="region" aria-label="Conversaciones">
            {listaQ.error ? <div className="bdj-vacio"><div className="bdj-aviso" data-tono="falta">{(listaQ.error as Error).message}</div></div>
              : cargando ? <div className="bdj-vacio">Cargando la bandeja…</div>
              : filas.length === 0 ? <Vacio seccion={seccion} filtrando={!!busca || puestos > 0 || canalF !== 'todo' || quien !== 'todos'} hayCorreo={conectados.length > 0} alAjustes={() => setAjustes(true)} />
              : grupitos.map((t) => (
                <div key={t.nombre} role="group" aria-label={t.nombre || NOMBRE_SECCION[seccion]}>
                  {t.nombre && <div className="bdj-tramo">{t.nombre}<span>{delTramo.get(t.nombre)}</span></div>}
                  {t.filas.map((c) => <FilaLista key={c.id} c={c} activa={c.id === sel} sinLeer={noLeida(c, ixLeido)} borrador={borradores.has(c.id)} alElegir={() => setSel(c.id)}
                    marcada={marcadas.has(c.id)} alMarcar={() => setMarcadas((s) => { const n = new Set(s); if (!n.delete(c.id)) n.add(c.id); return n })}
                    responsable={nombreDe(quienLleva(c))} responsableId={quienLleva(c)} notas={notasSinLeer.get(c.id) ?? 0} suspendido={!!c.registro_id && suspendidos.indice.porFicha.has(c.registro_id)}
                    revisar={revisarQ.data?.get(c.id) ?? 0} />)}
                </div>))}
            {filas.length > tope && <button type="button" className="bdj-mas" onClick={() => setTope(tope + POR_LOTE)}>Ver {Math.min(POR_LOTE, filas.length - tope)} más de {num(filas.length)}</button>}
          </div>
        </section>

        {abierta ? (
          <Conversacion key={`${abierta.id}:${restaurar}`} cuenta={cuenta} c={abierta} personas={personas} hacer={hacer} ocupado={ocupado} yo={yo}
            colas={colas} motivo={reparto.get(abierta.id)?.asignado_motivo ?? null}
            responder={responder} alVolver={() => setSel(null)} alCerrar={() => cerrarOReabrir(abierta)} correoDeBuzon={correoDeBuzon} alAjustes={() => setAjustes(true)}
            sinLeer={abiertaSinLeer} alAlternarLeida={() => alternarLeida(abierta)}
            almacen={almacen} programar={programar} alBorrador={refrescarBorradores} />
        ) : (
          <section className="bdj-conv">
            <div className="bdj-nada">
              <div>
                <Mail size={28} aria-hidden="true" />
                <div className="bdj-atajos">
                  <kbd>j</kbd><span>siguiente</span><kbd>k</kbd><span>anterior</span><kbd>r</kbd><span>contestar</span>
                  <kbd>e</kbd><span>cerrar</span><kbd>/</kbd><span>buscar</span><kbd>Ctrl ↵</kbd><span>enviar</span>
                  <kbd>Mayús U</kbd><span>no leída</span><kbd>Mayús I</kbd><span>leída</span><kbd>z</kbd><span>deshacer el envío</span>
                </div>
              </div>
            </div>
          </section>
        )}

        {abierta && <PanelFicha cuenta={cuenta} c={abierta} hacer={hacer} ocupado={ocupado} nombreDe={nombreDe} alAbrirFicha={alAbrirFicha} />}
      </div>

      {ajustes && <AjustesCorreo cuenta={cuenta} personas={personas} hacer={hacer} ocupado={ocupado} alCerrar={() => setAjustes(false)} />}

      {pendiente ? (
        <AvisoEnvio pendiente={pendiente} reloj={reloj} alDeshacer={deshacer} alEnviarYa={() => void enviarYa(pendiente)} clase="bdj-tostada" />
      ) : tostada && (
        <div className="bdj-tostada" role="status" data-tono={tostada.ok ? undefined : 'falta'}>
          {tostada.ok ? <CheckCircle2 size={16} aria-hidden="true" /> : null}
          <span>{tostada.texto}</span>
          {tostada.deshacer && <button onClick={tostada.deshacer}>Deshacer</button>}
          <button onClick={() => setTostada(null)} aria-label="Cerrar el aviso"><X size={14} /></button>
        </div>
      )}
    </>
  )
}

const num = (n: number) => n.toLocaleString('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions)

function Entrada({ nombre, n, puesta, tono, alPulsar }: { nombre: string; n: number; puesta: boolean; tono?: 'duda'; alPulsar: () => void }) {
  return <button type="button" className="bdj-vista" aria-current={puesta} title={nombre} onClick={alPulsar}><span>{nombre}</span><span className="bdj-num" data-tono={n ? tono : undefined}>{num(n)}</span></button>
}

function Vacio({ seccion, filtrando, hayCorreo, alAjustes }: { seccion: Seccion; filtrando: boolean; hayCorreo: boolean; alAjustes: () => void }) {
  if (filtrando) return <div className="bdj-vacio">Nada con esos filtros en «{NOMBRE_SECCION[seccion]}».</div>
  if (!hayCorreo) {
    return (
      <div className="bdj-vacio">
        <Mail size={24} aria-hidden="true" />
        <div>No hay ningún correo conectado.</div>
        <button className="bdj-boton principal" onClick={alAjustes}>Conectar el correo</button>
      </div>
    )
  }
  return <div className="bdj-vacio">{seccion === 'espera' ? 'Nadie espera respuesta.' : `Nada en «${NOMBRE_SECCION[seccion]}».`}</div>
}

/** Por dónde escribe: sobre gris cuadrado, correo; globo verde redondo, WhatsApp. */
const Por = ({ canal: k }: { canal: CanalConversacion }) => <span className="bdj-por grande" data-canal={k} title={NOMBRE_CANAL[k]}><IconoCanal canal={k} size={15} /><span className="bdj-solo-lee">{NOMBRE_CANAL[k]}</span></span>

function Avatar({ nombre, contacto, canalDe, peq }: { nombre: string | null; contacto: string; canalDe?: CanalConversacion; peq?: boolean }) {
  return (
    <span className={`bdj-avatar${peq ? ' peq' : ''}`} data-c={colorAvatar(contacto)} aria-hidden="true">
      {iniciales(nombre, contacto)}
      {canalDe && <span className="bdj-avatar-canal"><IconoCanal canal={canalDe} size={10} /></span>}
    </span>
  )
}

function FilaLista({ c, activa, sinLeer, borrador, alElegir, marcada, alMarcar, responsable, responsableId, notas, suspendido, revisar = 0 }: {
  c: canal.FilaBandeja; activa: boolean; sinLeer: boolean; borrador: boolean; alElegir: () => void; marcada: boolean; alMarcar: () => void
  responsable: string | null; responsableId: string | null; notas: number
  suspendido?: boolean
  /** BCH · Con cuántos clientes coincide su correo (0: ninguno o uno). */
  revisar?: number
}) {
  const e = espera(c)
  const quien = c.ficha_titulo ?? c.cliente_nombre ?? c.nombre ?? c.contacto
  const texto = c.ultimo_texto ? sinCitar(c.ultimo_texto).nuevo : ''
  const larga = !!e && / d[ií]as?$/.test(e.texto) && parseInt(e.texto, 10) > 7
  return (
    <div className="bdj-fila" data-sin-leer={sinLeer} data-activa={activa} data-marcada={marcada}>
      <label className="bdj-fila-marcar"><Por canal={c.canal} /><input type="checkbox" checked={marcada} onChange={alMarcar} aria-label={`Elegir la de ${quien}`} /></label>
      <button type="button" id={`bdj-fila-${c.id}`} className="bdj-fila-abrir" aria-current={activa} onClick={alElegir}>
        <span className="bdj-fila-1">
          <span className="bdj-quien">{quien}</span>
          {sinLeer && <span className="bdj-punto-nuevo" role="img" aria-label="Sin leer" />}
          {c.mensajes > 1 && <span className="bdj-cuantos" title={`${c.mensajes} mensajes`}>{c.mensajes}</span>}
          <span className="bdj-hora" data-larga={larga} title={c.ultima_entrada_at ? horaLarga(c.ultima_entrada_at) : undefined}>{e ? e.texto : horaCorta(c.ultimo_at ?? c.ultima_entrada_at)}</span>
        </span>
        {c.ultimo_asunto && <span className="bdj-asunto">{c.ultimo_asunto}</span>}
        <span className="bdj-fila-3">
          {borrador && <span className="bdj-aparte" data-tono="falta">Borrador</span>}
          {suspendido && <span className="bdj-aparte" data-tono="falta" title="Cliente suspendido por impago">Suspendido</span>}
          {!c.registro_id && <span className="bdj-aparte" data-tono="duda">{revisar > 1 ? `En ${revisar} fichas` : 'Sin ficha'}</span>}
          <span className="bdj-resumen">{c.ultimo_direccion === 'salida' ? 'Tú: ' : ''}{texto || '(sin texto)'}</span>
          {c.adjuntos && <Paperclip size={12} aria-label="Con adjuntos" />}
          {notas > 0 && <span className="bdj-aparte" data-tono="duda" title="Notas internas sin leer"><StickyNote size={11} />{notas}</span>}
          {lleva(c) === 'bitrix' ? <span className="bdj-aparte" title={c.externo_responsable ?? undefined}>Bitrix</span>
            : responsable && responsableId ? <span className="bdj-lleva" title={`La lleva ${responsable}`}><CaraDeUsuario userId={responsableId} nombre={responsable} tam={18} /><span className="bdj-solo-lee">{responsable}</span></span>
            : <span className="bdj-aparte bdj-nadie">Nadie</span>}
        </span>
      </button>
    </div>
  )
}

// ── La conversación ────────────────────────────────────────────────────────────────────────────────────────────────

function Conversacion(props: {
  cuenta: string; c: canal.FilaBandeja; personas: canal.Persona[]; hacer: Hacer; ocupado: boolean; yo: string | null
  responder: RefObject<HTMLTextAreaElement | null>; alVolver: () => void; alCerrar: () => void; correoDeBuzon: (id: string | null) => string | null
  colas: (canal.ColaWa & { id: string })[]; motivo: string | null
  sinLeer: boolean; alAlternarLeida: () => void; alAjustes: () => void
  almacen: Almacen | null; programar: Programar; alBorrador: () => void
}) {
  const { cuenta, c, personas, hacer, ocupado, responder, alVolver, alCerrar, correoDeBuzon, yo, colas, motivo, sinLeer, alAlternarLeida, alAjustes, almacen, programar, alBorrador } = props
  // CRM P2 · La firma del despacho con mi nombre, debajo de lo que escribo (solo correo).
  const firmaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'firma'], queryFn: () => canal.firma(cuenta), staleTime: 300_000, enabled: c.canal === 'correo' })
  const firma = c.canal === 'correo' ? firmaDe(firmaQ.data) : null
  const [pasando, setPasando] = useState(false)
  const [pasarA, setPasarA] = useState('')
  const [notaPaso, setNotaPaso] = useState('')
  const pasar = () => {
    const [tipo, id] = pasarA.split(':')
    if (!id) return
    void hacer(async () => {
      const t = await canal.pasarConversacion(c.id, tipo === 'cola' ? { cola: id, nota: notaPaso } : { persona: id, nota: notaPaso })
      setPasando(false); setPasarA(''); setNotaPaso('')
      await qc.invalidateQueries({ queryKey: ['crm', 'comentarios', 'conversacion', c.id] })
      return t
    }).catch(() => undefined)
  }
  const qc = useQueryClient()
  // CRM05 · Las notas internas (las ve el equipo, nunca el cliente) van en el hilo, entre los correos, en amarillo; y
  // las tareas de esta conversación, arriba.
  const notasQ = useQuery({ queryKey: ['crm', 'comentarios', 'conversacion', c.id], queryFn: () => tareas.leerComentarios('conversacion', c.id), refetchInterval: 20_000 })
  const tareasQ = useQuery({ queryKey: ['crm', 'tareas', cuenta, 'conversacion', c.id], queryFn: () => tareas.leerTareas(cuenta, 'conversacion', { conversacion_id: c.id }) })
  const [modo, setModo] = useState<'responder' | 'nota'>('responder')
  const nombres = useMemo(() => personas.map((p) => p.nombre), [personas])
  const msgsQ = useQuery({ queryKey: ['crm', 'canal', 'mensajes', c.id], queryFn: () => canal.mensajes(c.id), refetchInterval: c.canal === 'web' ? 4_000 : 30_000 })
  const msgs = msgsQ.data ?? []
  // Abierto de entrada, el último (como Gmail); pulsar en uno lo abre o lo pliega.
  const [alternados, setAlternados] = useState<Set<string>>(new Set())
  const [verTodos, setVerTodos] = useState(false)
  // CRM P3 · Lo escrito se guarda como borrador mientras se escribe (y vuelve al abrirla otra vez).
  const [inicial] = useState(() => leerBorradorEntero(almacen, cuenta, c.id))
  const [texto, setTexto] = useState(inicial.texto)
  // CRM P4 · CC y CCO (como Gmail: se abren con su enlace, o solos si el borrador ya los traía), y se guardan con él.
  const [cc, setCc] = useState(inicial.cc)
  const [cco, setCco] = useState(inicial.cco)
  const [verCc, setVerCc] = useState(!!inicial.cc.trim())
  const [verCco, setVerCco] = useState(!!inicial.cco.trim())
  const [guardado, setGuardado] = useState(() => !!(inicial.texto.trim() || inicial.cc.trim() || inicial.cco.trim()))
  const hayAlgo = (t: string, a: string, b: string) => !!(t.trim() || a.trim() || b.trim())
  const escribir = (v: string, nuevoCc = cc, nuevoCco = cco) => {
    const habia = hayAlgo(texto, cc, cco)
    setTexto(v); setCc(nuevoCc); setCco(nuevoCco)
    setGuardado(guardarBorrador(almacen, cuenta, c.id, v, Date.now(), { cc: nuevoCc, cco: nuevoCco }))
    if (habia !== hayAlgo(v, nuevoCc, nuevoCco)) alBorrador()
  }
  // CRMP1 · Lo que la respuesta puesta traía por escribir («[importe]»): sin escribirlo no se manda.
  const [trajo, setTrajo] = useState<string[]>([])
  const [avisoEscribir, setAvisoEscribir] = useState<string | null>(null)
  const hilo = useRef<HTMLDivElement>(null)

  const ultimo = msgs[msgs.length - 1]?.id
  const abierto = (id: string) => (id === ultimo) !== alternados.has(id)
  useEffect(() => { hilo.current?.scrollTo({ top: hilo.current.scrollHeight }) }, [ultimo])

  const ultimaEntrada = [...msgs].reverse().find((m) => m.direccion === 'entrada') ?? null
  const desde = c.canal === 'correo' ? (ultimaEntrada?.nuestra ?? correoDeBuzon(ultimaEntrada?.buzon_id ?? null)) : null
  // CRM P4 · «Responder a todos»: los demás del Para y el CC del último correo que llegó (el mismo que se abre al entrar),
  // sin el contacto ni nuestras direcciones.
  const ultimoCorreoQ = useQuery({
    queryKey: ['crm', 'canal', 'correo', ultimaEntrada?.id ?? ''], queryFn: () => canal.leerCorreo(cuenta, ultimaEntrada!.id),
    enabled: c.canal === 'correo' && !!ultimaEntrada?.buzon_id, staleTime: 300_000, retry: false,
  })
  const otros = c.canal === 'correo' && ultimoCorreoQ.data
    ? aTodos(ultimoCorreoQ.data.para, ultimoCorreoQ.data.cc, c.contacto, [desde, ...msgs.map((m) => m.nuestra), ...msgs.map((m) => correoDeBuzon(m.buzon_id))])
    : []
  const listaCc = partirDirecciones(cc)
  const listaCco = partirDirecciones(cco)
  const errCopias = c.canal === 'correo' ? errorCopias(listaCc, listaCco) : null
  const aTodosPuesto = otros.length > 0 && otros.every((d) => listaCc.includes(d))
  const responderATodos = () => {
    const nuevo = [...listaCc, ...otros.filter((d) => !listaCc.includes(d))].join(', ')
    setVerCc(true)
    escribir(texto, nuevo, cco)
    responder.current?.focus()
  }
  // El atajo de Gmail: «a», responder a todos (fuera de los campos de texto).
  useEffect(() => {
    if (!otros.length) return
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.key !== 'a' || e.metaKey || e.ctrlKey || e.altKey || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable))) return
      e.preventDefault(); responderATodos()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })
  const plegables = msgs.length > 4 && !verTodos ? msgs.slice(1, msgs.length - 2) : []
  const visibles = plegables.length ? [msgs[0], ...msgs.slice(msgs.length - 2)] : msgs
  const asunto = c.ultimo_asunto ?? msgs.find((m) => m.asunto)?.asunto ?? null
  const notas = useMemo(() => [...(notasQ.data ?? [])].filter((n) => n.tipo === 'mensaje' && !n.borrado_at).reverse(), [notasQ.data])
  /** Las notas entre dos correos visibles (desde el anterior, sin incluir, hasta este, sin incluir). */
  const notasAntesDe = (hasta: string | null, desde: string | null) =>
    notas.filter((n) => (!desde || n.creado_at >= desde) && (!hasta || n.creado_at < hasta))
  const abiertasTareas = (tareasQ.data ?? []).filter((t) => estaAbierta(t.estado))
  useEffect(() => { hilo.current?.scrollTo({ top: hilo.current.scrollHeight }) }, [notas.length])
  // Abrir la conversación deja leídas sus notas (baja la cifra amarilla de la lista).
  const notasLeidas = useRef(false)
  useEffect(() => {
    if (!notasQ.data || notasLeidas.current) return
    notasLeidas.current = true
    if (notasQ.data.some((n) => n.tipo === 'mensaje')) {
      void tareas.marcarLeido('conversacion', c.id).then(() => qc.invalidateQueries({ queryKey: ['crm', 'sin-leer'] })).catch(() => undefined)
    }
  }, [notasQ.data, c.id, qc])
  const crearTarea = () => {
    const titulo = window.prompt('Tarea de esta conversación (queda enlazada a ella y a su ficha):', `Seguir con ${c.ficha_titulo ?? c.nombre ?? c.contacto}`)
    if (!titulo?.trim()) return
    void hacer(async () => {
      await tareas.crearTarea(cuenta, {
        titulo: titulo.trim(), conversacion_id: c.id, registro_id: c.registro_id ?? undefined,
        responsable_id: quienLleva(c) ?? yo ?? undefined,
      })
      await tareasQ.refetch()
      const quien = personas.find((p) => p.user_id === (quienLleva(c) ?? yo))?.nombre
      return `Tarea creada${quien ? ` para ${quien}` : ''}: «${titulo.trim()}». Está en Tareas y arriba de esta conversación.`
    })
  }

  const enviar = () => {
    const t = texto.trim()
    if (!t || ocupado || errCopias) return
    const falta = fraseSinEscribir(sinEscribir(t, trajo))
    if (falta) { setAvisoEscribir(falta); responder.current?.focus(); return }
    // CHW1 · En el chat de la web hay alguien esperando: sale en el momento, sin los segundos de «Deshacer».
    if (c.canal === 'web') {
      void hacer(async () => { await canal.contestar(c, t); quitarBorrador(almacen, cuenta, c.id); setTexto(''); setTrajo([]); setGuardado(false); await msgsQ.refetch(); return `Enviado a ${c.nombre ?? c.contacto} por el chat de la web.` }).catch(() => undefined)
      responder.current?.focus()
      return
    }
    // CRM P3 · Como Gmail: sale a los DESHACER_SEGUNDOS, con «Deshacer» a la vista. Hasta entonces no se ha mandado nada.
    const final = conFirma(t, firma)
    const copias = c.canal === 'correo' ? { cc: listaCc, cco: listaCco } : { cc: [], cco: [] }
    programar({
      conversacion: c.id, nombre: c.nombre ?? c.contacto, texto, copias: { cc, cco },
      salir: async () => {
        try { await canal.contestar(c, final, copias) } catch (e) {
          throw new Error(`No se ha enviado a ${c.contacto}: ${e instanceof Error ? e.message : String(e)} Lo que escribiste sigue en la caja.`, { cause: e })
        }
        return c.canal === 'correo'
          ? `Enviado a ${c.contacto}${textoCopias(copias.cc, copias.cco)}${desde ? ` desde ${desde}` : ''}, en el mismo hilo${firma ? ', con la firma del despacho' : ''}. Sale en unos segundos.`
          : `Enviado por WhatsApp a ${c.contacto}.`
      },
    })
    quitarBorrador(almacen, cuenta, c.id)
    setTexto(''); setTrajo([]); setCc(''); setCco(''); setVerCc(false); setVerCco(false)
    setGuardado(false)
    alBorrador()
  }

  return (
    <section className="bdj-conv" aria-label={`Conversación con ${c.nombre ?? c.contacto}`}>
      {/* SUS1 · Si el cliente está suspendido por impago, se ve antes de contestar (contestar sigue permitido). */}
      <BandaSuspendido cuenta={cuenta} registroId={c.registro_id} compacta />
      <div className="bdj-conv-cabecera">
        <div className="bdj-conv-titulo">
          <button type="button" className="bdj-boton bdj-icono bdj-solo-movil" aria-label="Volver a la lista" onClick={alVolver}><ArrowLeft size={16} /></button>
          <Por canal={c.canal} />
          <div className="bdj-conv-quien">
            <h3 title={asunto ?? undefined}>{asunto ?? c.ficha_titulo ?? c.nombre ?? c.contacto}</h3>
            <div className="bdj-sub">{c.nombre ? `${c.nombre} · ` : ''}{c.contacto}</div>
            {motivo && <div className="bdj-sub" title="Por qué la lleva quien la lleva">Asignada: {motivo}</div>}
          </div>
          <div className="bdj-acciones">
            <label className="bdj-sub" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <Users size={ICONO} aria-hidden="true" />
              <select className="bdj-select" aria-label="Responsable" value={quienLleva(c) ?? ''} disabled={ocupado}
                onChange={(e) => {
                  const id = e.target.value
                  if (!id) return
                  void hacer(async () => { await canal.cambiarConversacion(c.id, { responsable: id }); return `Asignada a ${personas.find((p) => p.user_id === id)?.nombre ?? 'esa persona'}.` })
                }}>
                <option value="">Sin asignar</option>
                {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
              </select>
            </label>
            {c.canal === 'whatsapp' && (
              <button className="bdj-boton" disabled={ocupado} aria-expanded={pasando} onClick={() => setPasando(!pasando)} title="Pasarla a otra cola o persona, con una nota interna">
                <Share2 size={ICONO} />Pasar a…
              </button>
            )}
            <button className="bdj-boton" disabled={ocupado} onClick={crearTarea} title="Crear una tarea enlazada a esta conversación">
              <ListTodo size={ICONO} />Crear tarea
            </button>
            <button className="bdj-boton" onClick={alAlternarLeida} title={sinLeer ? 'Marcar como leída (Mayús+I)' : 'Marcar como no leída (Mayús+U)'}>
              {sinLeer ? <><MailOpen size={ICONO} />Marcar leída</> : <><Mail size={ICONO} />No leída</>}
            </button>
            <button className="bdj-boton" disabled={ocupado} onClick={alCerrar}>
              {c.estado === 'cerrada' ? <><RotateCcw size={ICONO} />Reabrir</> : <><Archive size={ICONO} />{c.estado === 'sin_contestar' ? 'Cerrar sin contestar' : 'Cerrar'}</>}
            </button>
          </div>
        </div>
        {pasando && (
          <div className="bdj-pasar" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
            <select className="bdj-select" aria-label="Pasar a" value={pasarA} onChange={(e) => setPasarA(e.target.value)}>
              <option value="">¿A quién?</option>
              {colas.length > 0 && <optgroup label="Cola (le toca a quien diga el reparto)">{colas.map((q) => <option key={q.id} value={`cola:${q.id}`}>{q.nombre}</option>)}</optgroup>}
              <optgroup label="Persona">{personas.map((p) => <option key={p.user_id} value={`persona:${p.user_id}`}>{p.nombre}</option>)}</optgroup>
            </select>
            <input className="bdj-select" style={{ flex: 1, minWidth: 160 }} aria-label="Nota interna para quien la recibe" placeholder="Nota interna (el cliente no la ve)"
              value={notaPaso} onChange={(e) => setNotaPaso(e.target.value)} />
            <button className="bdj-boton principal" disabled={ocupado || !pasarA} onClick={pasar}>Pasar</button>
          </div>
        )}
        {abiertasTareas.length > 0 && (
          <div className="bdj-marcas" style={{ marginTop: 6 }}>
            {abiertasTareas.map((t) => (
              <a key={t.id} className="bdj-marca" data-tono="accion" href={`/conta/crm/tareas?tarea=${t.id}`} title="Abrir la tarea">
                <ListTodo size={11} />{t.titulo}{t.vence_at ? ` · ${horaCorta(t.vence_at)}` : ''}
              </a>
            ))}
          </div>
        )}
      </div>

      <div className="bdj-hilo" ref={hilo}>
        {msgsQ.error && <div className="bdj-aviso" data-tono="falta">{(msgsQ.error as Error).message}</div>}
        {msgsQ.isPending && <div className="bdj-cargando">Cargando la conversación…</div>}
        {visibles.map((m, i) => (
          <div key={m.id} style={{ display: 'contents' }}>
            {notasAntesDe(m.momento_at, i === 0 ? null : visibles[i - 1].momento_at).map((n) => <NotaHilo key={n.id} n={n} nombres={nombres} />)}
            <MensajeHilo cuenta={cuenta} c={c} m={m} abierto={abierto(m.id)}
              alAlternar={() => setAlternados((s) => { const n = new Set(s); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n })} />
            {i === 0 && plegables.length > 0 && (
              <button className="bdj-boton plegados bdj-plegados" onClick={() => setVerTodos(true)}>
                <ChevronDown size={ICONO} />{plegables.length} mensajes más
              </button>
            )}
          </div>
        ))}
        {notasAntesDe(null, visibles[visibles.length - 1]?.momento_at ?? null).map((n) => <NotaHilo key={n.id} n={n} nombres={nombres} />)}
      </div>

      <div className="bdj-responder" data-modo={modo}>
        <div className="bdj-modos" role="tablist" aria-label="Qué escribes">
          <button role="tab" aria-selected={modo === 'responder'} onClick={() => setModo('responder')}><Send size={12} />Responder al cliente</button>
          <button role="tab" aria-selected={modo === 'nota'} onClick={() => setModo('nota')}><StickyNote size={12} />Nota interna</button>
        </div>
        {modo === 'nota' ? (
          <Comentarios cuenta={cuenta} objeto="conversacion" id={c.id} personas={personas} yo={yo} variante="nota" sinLista />
        ) : !c.registro_id && !(c.canal === 'whatsapp' && c.cliente_nombre) ? (
          <div className="bdj-aviso" data-tono="info">
            {c.cliente_nombre ? `Es ${c.cliente_nombre}, cliente del despacho. ` : 'Quien escribe aún no tiene ficha. '}
            Para contestar desde Nexo, crea su ficha o pégalo a una (a la derecha). Así la respuesta queda en su historial.
          </div>
        ) : c.canal === 'whatsapp' && !dejaWhatsApp(c.ultima_entrada_at, new Date()) ? (
          <EscribirPlantilla cuenta={cuenta} destino={{ conversacion: c.id }} nombre={c.nombre ?? c.ficha_titulo ?? c.cliente_nombre ?? c.contacto} telefono={c.contacto} hacer={hacer} alAjustes={alAjustes}
            porque={c.ultima_entrada_at ? 'Han pasado más de 24 horas desde su último mensaje.' : 'Aún no te ha escrito por WhatsApp.'} />
        ) : (
          <>
            <div className="bdj-responder-para">
              <span>Para: <strong>{c.contacto}</strong></span>
              {desde && <span>Desde: <strong>{desde}</strong></span>}
              {c.canal === 'correo' && (
                <span className="bdj-copias-enlaces">
                  {otros.length > 0 && !aTodosPuesto && (
                    <button type="button" className="bdj-enlace" onClick={responderATodos} title={`Pone en CC a ${otros.join(', ')} (atajo: a)`}>
                      Responder a todos ({otros.length + 1})
                    </button>
                  )}
                  {!verCc && <button type="button" className="bdj-enlace" onClick={() => setVerCc(true)}>Cc</button>}
                  {!verCco && <button type="button" className="bdj-enlace" onClick={() => setVerCco(true)}>Cco</button>}
                </span>
              )}
              {c.canal === 'web' && <EstadoWeb id={c.id} texto={texto} ocupado={ocupado} alPorCorreo={() => {
                const falta = fraseSinEscribir(sinEscribir(texto, trajo))
                if (falta) { setAvisoEscribir(falta); return }
                void hacer(async () => {
                  await canal.contestar(c, texto.trim())
                  try { await canal.webPorCorreo(c.registro_id!, texto.trim()) } catch (e) { throw new Error(`Queda en el chat, pero el correo no ha salido: ${e instanceof Error ? e.message : String(e)}`, { cause: e }) }
                  quitarBorrador(almacen, cuenta, c.id); setTexto(''); setTrajo([]); setGuardado(false); await msgsQ.refetch()
                  return `Va por correo a ${c.contacto}, y queda en el chat por si vuelve.`
                }).catch(() => undefined)
              }} />}
            </div>
            {c.canal === 'correo' && verCc && (
              <label className="bdj-copia">
                <span>Cc</span>
                <input className="bdj-select" value={cc} onChange={(e) => escribir(texto, e.target.value, cco)} autoFocus={!cc}
                  placeholder="direcciones separadas por comas" aria-label="Con copia (Cc)" />
              </label>
            )}
            {c.canal === 'correo' && verCco && (
              <label className="bdj-copia">
                <span>Cco</span>
                <input className="bdj-select" value={cco} onChange={(e) => escribir(texto, cc, e.target.value)} autoFocus={!cco && !verCc}
                  placeholder="copia oculta: los demás no la ven" aria-label="Con copia oculta (Cco)" />
              </label>
            )}
            {errCopias && <div className="bdj-copia-error" role="alert">{errCopias}</div>}
            <textarea ref={responder} value={texto} onChange={(e) => { escribir(e.target.value); setAvisoEscribir(null) }} placeholder={`Escribe a ${c.nombre ?? c.contacto}…`}
              aria-label="Tu respuesta"
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar() } }} />
            {c.canal === 'correo' && firmaQ.data !== undefined && (firma ? (
              <div className="bdj-firma" aria-label="Tu firma, que sale debajo">
                <span aria-hidden="true">{SEPARADOR}</span>
                <span className="bdj-firma-texto">{firma}</span>
              </div>
            ) : (
              <div className="bdj-firma vacia">
                Sin firma del despacho.{' '}
                {firmaQ.data?.puedo ? <button type="button" className="bdj-enlace" onClick={alAjustes}>Ponerla en Ajustes del correo</button>
                  : 'La pone quien puede cambiar los ajustes de Nexo.'}
              </div>
            ))}
            {avisoEscribir && <div className="bdj-copia-error" role="alert">{avisoEscribir}</div>}
            <div className="bdj-responder-pie">
              <PonerRespuesta cuenta={cuenta} nombre={c.nombre ?? c.ficha_titulo} texto={texto} caja={responder} alPoner={(v, por) => { escribir(v); setTrajo((x) => [...x, ...por]); setAvisoEscribir(null) }} />
              <span>
                {guardado && <span className="bdj-guardado" role="status">Borrador guardado · </span>}
                
              </span>
              <button className="bdj-boton principal" disabled={ocupado || !texto.trim() || !!errCopias} onClick={enviar}>
                <Send size={ICONO} />{c.canal === 'correo' ? 'Enviar correo' : c.canal === 'whatsapp' ? 'Enviar WhatsApp' : 'Enviar'}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

/** Una nota interna dentro del hilo: amarilla y con «Nota interna», para no confundirla nunca con un correo. */
function NotaHilo({ n, nombres }: { n: { id: string; autor: string; texto: string; creado_at: string; archivos: { id: string }[] }; nombres: string[] }) {
  return (
    <div className="bdj-nota" role="note">
      <div className="bdj-nota-cabecera"><StickyNote size={12} /><strong>{n.autor}</strong><span>Nota interna · {horaLarga(n.creado_at)}</span></div>
      <div className="bdj-nota-texto">
        {trozosConMenciones(n.texto, nombres).map((t, i) => t.mencion ? <mark key={i}>{t.texto}</mark> : <span key={i}>{t.texto}</span>)}
      </div>
      {n.archivos?.length > 0 && <div className="bdj-nota-cabecera"><Paperclip size={11} />{n.archivos.length} archivo{n.archivos.length > 1 ? 's' : ''}</div>}
    </div>
  )
}

function MensajeHilo({ cuenta, c, m, abierto, alAlternar }: { cuenta: string; c: canal.FilaBandeja; m: canal.Mensaje; abierto: boolean; alAlternar: () => void }) {
  const salida = m.direccion === 'salida'
  const quien = salida ? (m.nuestra ?? 'Despacho') : (c.nombre ?? c.contacto)
  const deGmail = c.canal === 'correo' && !!m.buzon_id
  const correoQ = useQuery({
    queryKey: ['crm', 'canal', 'correo', m.id], queryFn: () => canal.leerCorreo(cuenta, m.id),
    enabled: abierto && deGmail, staleTime: Infinity, gcTime: 30 * 60_000, retry: false,
  })
  const resumen = m.texto ? sinCitar(m.texto).nuevo : ''
  return (
    <article className="bdj-msg" data-dir={m.direccion}>
      <button className="bdj-msg-cabecera" onClick={alAlternar} aria-expanded={abierto}>
        <Avatar nombre={salida ? m.nuestra : (c.nombre ?? c.ficha_titulo)} contacto={salida ? (m.nuestra ?? 'despacho') : c.contacto} peq />
        <span className="bdj-msg-de">
          <strong>{quien}</strong>
          <span className="bdj-sub">{salida ? `a ${c.contacto}` : `${c.contacto}${m.nuestra ? ` → ${m.nuestra}` : ''}`}</span>
        </span>
        <span className="bdj-msg-fecha">
          {m.adjuntos && <Paperclip size={12} aria-label="Trae adjuntos" />}
          {m.estado === 'fallido' || m.error ? <span className="bdj-marca" data-tono="falta">No enviado</span>
            : salida && m.estado === 'pendiente' ? <span className="bdj-marca" data-tono="duda">Saliendo…</span> : null}
          {horaLarga(m.momento_at)}
        </span>
      </button>
      {!abierto ? (
        <div className="bdj-msg-resumen">{resumen || '(sin texto)'}</div>
      ) : (
        <div className="bdj-msg-cuerpo">
          {m.error && <div className="bdj-aviso" data-tono="falta">{m.error}</div>}
          {!deGmail ? (
            <TextoPlano texto={m.texto ?? '(sin texto)'} />
          ) : correoQ.isPending ? (
            <>
              <TextoPlano texto={m.texto ?? ''} />
              <div className="bdj-cargando">Abriendo el correo en Gmail…</div>
            </>
          ) : correoQ.error ? (
            <>
              <TextoPlano texto={m.texto ?? ''} />
              <div className="bdj-aviso">Solo se ve el principio: {(correoQ.error as Error).message}</div>
            </>
          ) : correoQ.data ? (
            <>
              {correoQ.data.html ? <MarcoCorreo html={correoQ.data.html} /> : <TextoPlano texto={correoQ.data.texto ?? m.texto ?? ''} />}
              <Adjuntos cuenta={cuenta} mensaje={m.id} adjuntos={correoQ.data.adjuntos} />
            </>
          ) : null}
          {(m.etiquetas ?? []).length > 0 && (
            <div className="bdj-marcas">{(m.etiquetas ?? []).map((t) => <span key={t} className="bdj-marca"><Tag size={11} />{t}</span>)}</div>
          )}
        </div>
      )}
    </article>
  )
}

// ── La ficha ───────────────────────────────────────────────────────────────────────────────────────────────────────

const PUBLICOS = /^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|gmx|protonmail|proton)\./i
const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })

function PanelFicha({ cuenta, c, hacer, ocupado, nombreDe, alAbrirFicha }: {
  cuenta: string; c: canal.FilaBandeja; hacer: Hacer; ocupado: boolean; nombreDe: (id: string | null) => string | null
  alAbrirFicha?: (registro: string) => void
}) {
  const [buscando, setBuscando] = useState(false)
  const [texto, setTexto] = useState('')
  const fichasQ = useQuery({
    queryKey: ['crm', cuenta, 'canal', 'fichas', texto.trim()], queryFn: () => canal.buscarFichas(cuenta, texto),
    enabled: buscando && texto.trim().length >= 2,
  })
  const dominio = c.contacto.includes('@') ? c.contacto.split('@')[1] : ''

  if (c.registro_id) {
    return (
      <aside className="bdj-ficha" aria-label="Ficha">
        <div>
          <h4>Ficha</h4>
          <div className="bdj-ficha-nombre">{c.ficha_titulo}</div>
          {c.ficha_paso && <div className="bdj-marcas"><span className="bdj-marca" data-tono="accion">{c.ficha_paso}</span></div>}
        </div>
        <dl className="bdj-datos">
          {c.ficha_importe != null && <><dt>Importe</dt><dd>{euros(Number(c.ficha_importe))}</dd></>}
          <dt>Responsable</dt><dd>{nombreDe(c.ficha_responsable) ?? 'Sin asignar'}</dd>
          {c.ficha_correo && <><dt>Correo</dt><dd>{c.ficha_correo}</dd></>}
          {c.ficha_telefono && <><dt>Teléfono</dt><dd>{c.ficha_telefono}</dd></>}
          <dt>Mensajes</dt><dd>{c.mensajes}</dd>
        </dl>
        {alAbrirFicha && (
          <button className="bdj-boton" onClick={() => alAbrirFicha(c.registro_id!)}><ExternalLink size={ICONO} />Abrir la ficha</button>
        )}
      </aside>
    )
  }

  return (
    <aside className="bdj-ficha" aria-label="Sin ficha">
      <div>
        <h4>{c.cliente_nombre ? 'Cliente del despacho' : 'Sin ficha'}</h4>
        <div className="bdj-ficha-nombre">{c.cliente_nombre ?? c.nombre ?? c.contacto}</div>
        <div className="bdj-sub" style={{ fontSize: 'var(--s-t-s)', color: 'var(--s-apoyo)' }}>{c.contacto}</div>
      </div>
      <div className="bdj-pila">
        <button className="bdj-boton principal" disabled={ocupado} onClick={() => void hacer(() => canal.clasificar(c.id, 'prospecto'))}>
          <User size={ICONO} />{c.cliente_nombre ? 'Crear su ficha' : 'Crear prospecto'}
        </button>
        <button className="bdj-boton" disabled={ocupado} onClick={() => setBuscando((v) => !v)}><Search size={ICONO} />Es de una ficha que ya existe…</button>
        {buscando && (
          <div style={{ display: 'grid', gap: 6 }}>
            <input className="bdj-input" autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre o correo de la ficha" />
            {fichasQ.error && <div className="bdj-aviso" data-tono="falta">{(fichasQ.error as Error).message}</div>}
            {texto.trim().length >= 2 && fichasQ.data?.length === 0 && <div className="bdj-cargando">Ninguna ficha encaja con «{texto.trim()}».</div>}
            {(fichasQ.data ?? []).length > 0 && (
              <div className="bdj-resultados">
                {(fichasQ.data ?? []).map((f) => (
                  <button key={f.id} disabled={ocupado} onClick={() => void hacer(async () => { const t = await canal.clasificar(c.id, 'ficha', f.id); setBuscando(false); return t })}>
                    {f.titulo}{f.correo ? ` · ${f.correo}` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {c.canal === 'correo' && (
          <>
            <button className="bdj-boton fantasma" disabled={ocupado} onClick={() => void hacer(() => canal.clasificar(c.id, 'ignorar'))}>
              <UserX size={ICONO} />Ignorar siempre a esta dirección
            </button>
            {dominio && !PUBLICOS.test(dominio) && (
              <button className="bdj-boton fantasma" disabled={ocupado} onClick={() => void hacer(() => canal.clasificar(c.id, 'ignorar_dominio'))}>
                <UserX size={ICONO} />Ignorar todo @{dominio}
              </button>
            )}
          </>
        )}
      </div>
    </aside>
  )
}
