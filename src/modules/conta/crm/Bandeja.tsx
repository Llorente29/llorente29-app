// src/modules/conta/crm/Bandeja.tsx
//
// CW6 · La bandeja del CRM: todo lo que escriben los contactos por correo y WhatsApp, en una sola pantalla.
// Cuatro columnas, como las bandejas que mandan (Front, Missive, HubSpot, Superhuman), con lo que ellas no tienen
// porque no son un CRM de despacho:
//   · VISTAS: Para mí, Sin asignar, Sin contestar (con su cifra en ámbar), Todas; Por clasificar y Clientes sin ficha
//     (lo que llega de alguien que no tiene ficha); Cerradas. Filtro de canal y de etiqueta de Gmail.
//   · LISTA: avatar, quién, asunto y las primeras líneas, hora corta, cuánto lleva esperando (rojo desde 2 h, la hora
//     del aviso del CRM), adjuntos, etiquetas, paso de la ficha y quién la lleva. Búsqueda sin tildes.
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
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive, Building2, CheckCheck, CheckCircle2, ChevronDown, Clock, Download, ExternalLink, FileText, Image as ImagenIcono, Inbox, Mail, MailOpen, MessageCircle,
  ListTodo, Paperclip, RotateCcw, Search, Send, Settings, Share2, StickyNote, Tag, User, UserX, Users, X,
} from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import {
  colorAvatar, cuentas, documentoCorreo, espera, filtrar, horaCorta, horaLarga, iniciales, seLlevaFuera, sinCitar, tamano, VISTAS, CITAS,
  type FiltroCanal, type Vista,
} from '@/modules/conta/crm/bandejaModelo'
import { aplicarMarca, avisoMarca, indiceLeido, noLeida, sinLeerPorVista, type Leidos } from '@/modules/conta/crm/leidoModelo'
import { conFirma, firmaDe, SEPARADOR } from '@/modules/conta/crm/firmaModelo'
import { GuardarAdjunto } from '@/modules/conta/crm/GuardarAdjunto'
import { conBorrador, guardarBorrador, leerBorradorEntero, quitarBorrador, type Almacen } from '@/modules/conta/crm/borradorModelo'
import { AvisoEnvio } from '@/modules/conta/crm/envioDeshacer'
import { useEnvioConDeshacer, type Pendiente, type Programar } from '@/modules/conta/crm/envioDeshacerHook'
import { aTodos, errorCopias, partirDirecciones, textoCopias } from '@/modules/conta/crm/copiasModelo'
import AjustesCorreo from '@/modules/conta/crm/AjustesCorreo'
import Comentarios from '@/modules/conta/crm/comentarios/Comentarios'
import * as tareas from '@/modules/conta/crm/tareas/api'
import { estaAbierta, trozosConMenciones } from '@/modules/conta/crm/tareas/modelo'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { BandaSuspendido } from '@/modules/conta/crm/suspension/BandaSuspendido'
import { useSuspendidos } from '@/modules/conta/crm/suspension/useSuspendidos'
import './bandeja.css'

type Hacer = (f: () => Promise<string | void>) => Promise<boolean>
const ICONO = 14

const ICONOS_VISTA: Record<Vista, ReactNode> = {
  mias: <User size={ICONO} />, sin_asignar: <UserX size={ICONO} />, sin_contestar: <Clock size={ICONO} />, abiertas: <Inbox size={ICONO} />,
  por_clasificar: <Tag size={ICONO} />, clientes: <Building2 size={ICONO} />, cerradas: <Archive size={ICONO} />,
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

  // CRM14 · «Mensajes sin contestar» desde el buscador abre la bandeja en esa vista (?bandeja=sin_contestar).
  const [vista, setVista] = useState<Vista>(() => {
    const v = new URLSearchParams(window.location.search).get('bandeja')
    return VISTAS.some((x) => x.clave === v) ? v as Vista : 'abiertas'
  })
  const [canalF, setCanalF] = useState<FiltroCanal>('todo')
  // Ficha v4 · ?busca=<nombre> abre la bandeja ya filtrada (el WhatsApp de una ficha sin conversación).
  const [busca, setBusca] = useState(() => new URLSearchParams(window.location.search).get('busca') ?? '')
  const [etiqueta, setEtiqueta] = useState<string | null>(null)
  const [colaF, setColaF] = useState<string | null>(null)
  // CRM12 · ?conversacion=<id> la abre (lo usa «Hoy»).
  const [sel, setSel] = useState<string | null>(() => new URLSearchParams(window.location.search).get('conversacion'))
  const [ajustes, setAjustes] = useState(false)
  // La vuelta de Google (al conectar un correo) trae ?correo=…&texto=…: se dice una vez y se quita de la dirección.
  const [tostada, setTostada] = useState<{ ok: boolean; texto: string } | null>(() => {
    const r = new URLSearchParams(window.location.search).get('correo')
    if (!r) return null
    return { ok: r === 'conectado', texto: new URLSearchParams(window.location.search).get('texto') ?? (r === 'conectado' ? 'Correo conectado.' : 'No se ha conectado el correo.') }
  })
  const [ocupado, setOcupado] = useState(false)
  const buscar = useRef<HTMLInputElement>(null)
  const responder = useRef<HTMLTextAreaElement>(null)

  const filas = useMemo(() => {
    const f = filtrar(lista, vista, yo, canalF, busca, etiqueta)
    return colaF ? f.filter((c) => reparto.get(c.id)?.cola_id === colaF) : f
  }, [lista, vista, yo, canalF, busca, etiqueta, colaF, reparto])
  const numeros = useMemo(() => cuentas(lista, yo, canalF), [lista, yo, canalF])
  const ixLeido = useMemo(() => indiceLeido(leidosQ.data), [leidosQ.data])
  const sinLeer = useMemo(() => sinLeerPorVista(lista, yo, canalF, ixLeido), [lista, yo, canalF, ixLeido])
  const filasSinLeer = useMemo(() => filas.filter((c) => noLeida(c, ixLeido)), [filas, ixLeido])
  const etiquetas = useMemo(() => [...new Set(lista.flatMap((c) => c.etiquetas ?? []))].sort(), [lista])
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
    const t = window.setTimeout(() => setTostada(null), tostada.ok ? 5000 : 12000)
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
      .then((ok) => { if (ok && vista !== 'cerradas') setSel(siguiente?.id ?? null) })
  }, [filas, hacer, vista])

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

  const buzon = buzonQ.data ?? null
  const compartidos = compartidosQ.data ?? []
  const conectados = [buzon, ...compartidos].filter((b): b is canal.Buzon => !!b && b.estado === 'conectada')
  const conProblema = [buzon, ...compartidos].filter((b): b is canal.Buzon => !!b && (b.estado === 'reconectar' || !!b.sincro_error))
  const correoDeBuzon = (id: string | null) => [buzon, ...compartidos].find((b) => b?.id === id)?.correo ?? null

  return (
    <>
      <div className={`bdj${abierta ? '' : ' sin-ficha'}`} data-abierta={abierta ? 'true' : 'false'}>
        <nav className="bdj-vistas" aria-label="Vistas de la bandeja">
          <h2>Bandeja</h2>
          <div className="bdj-canales" role="group" aria-label="Canal">
            {(['todo', 'correo', 'whatsapp'] as FiltroCanal[]).map((k) => (
              <button key={k} className="bdj-canal" aria-pressed={canalF === k} onClick={() => setCanalF(k)}>
                {k === 'todo' ? 'Todo' : k === 'correo' ? 'Correo' : 'WhatsApp'}
              </button>
            ))}
          </div>
          {[VISTAS.slice(0, 4), VISTAS.slice(4, 6), VISTAS.slice(6)].map((grupo, i) => (
            <div className="bdj-grupo" key={i}>
              {i === 1 && <div className="bdj-grupo-titulo">Sin ficha</div>}
              {grupo.map((v) => {
                // Sin contestar y Por clasificar son colas de trabajo: su cifra es el total, en ámbar. Las demás, como
                // en Gmail, cuentan las que quien mira no ha leído (y su nombre va en negrita).
                const cola = v.clave === 'sin_contestar' || v.clave === 'por_clasificar'
                const n = cola ? numeros[v.clave] : sinLeer[v.clave]
                return (
                  <button key={v.clave} className="bdj-vista" aria-current={vista === v.clave} data-sin-leer={sinLeer[v.clave] > 0}
                    title={`${v.ayuda}${sinLeer[v.clave] ? ` · ${sinLeer[v.clave]} sin leer` : ''}`}
                    onClick={() => { setVista(v.clave); setEtiqueta(null); setColaF(null) }}>
                    {ICONOS_VISTA[v.clave]}<span>{v.nombre}</span>
                    <span className="bdj-num" data-tono={cola && n ? 'duda' : !cola && n ? 'sin-leer' : undefined}>{n || ''}</span>
                  </button>
                )
              })}
            </div>
          ))}
          {etiquetas.length > 0 && (
            <div className="bdj-grupo">
              <div className="bdj-grupo-titulo">Etiquetas de Gmail</div>
              {etiquetas.map((e) => (
                <button key={e} className="bdj-vista" aria-current={etiqueta === e} onClick={() => setEtiqueta(etiqueta === e ? null : e)}>
                  <Tag size={ICONO} /><span>{e}</span>
                </button>
              ))}
            </div>
          )}
          {colas.length > 0 && (
            <div className="bdj-grupo">
              <div className="bdj-grupo-titulo">Colas de WhatsApp</div>
              {colas.map((q) => (
                <button key={q.id} className="bdj-vista" aria-current={colaF === q.id} onClick={() => setColaF(colaF === q.id ? null : q.id)}>
                  <MessageCircle size={ICONO} /><span>{q.nombre}</span>
                  <span className="bdj-num">{lista.filter((c) => c.estado !== 'cerrada' && reparto.get(c.id)?.cola_id === q.id).length || ''}</span>
                </button>
              ))}
            </div>
          )}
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
            <div className="bdj-lista-cabecera">
              <span>{VISTAS.find((v) => v.clave === vista)?.nombre}{etiqueta ? ` · ${etiqueta}` : ''}{colaF ? ` · ${colas.find((q) => q.id === colaF)?.nombre ?? ''}` : ''} · {filas.length}
                {filasSinLeer.length > 0 && <strong className="bdj-sin-leer"> · {filasSinLeer.length} sin leer</strong>}</span>
              <span className="bdj-lista-acciones">
                {listaQ.isFetching && <span>Actualizando…</span>}
                {filasSinLeer.length > 0 && (
                  <button className="bdj-boton fantasma bdj-boton-peq" onClick={() => void marcar(filasSinLeer, true, true)}
                    title="Marcar como leídas todas las de esta vista">
                    <CheckCheck size={ICONO} />Marcar leídas
                  </button>
                )}
              </span>
            </div>
          </div>
          <div className="bdj-filas" role="listbox" aria-label="Conversaciones">
            {listaQ.error ? <div className="bdj-vacio"><div className="bdj-aviso" data-tono="falta">{(listaQ.error as Error).message}</div></div>
              : listaQ.isPending ? <div className="bdj-vacio">Cargando la bandeja…</div>
              : filas.length === 0 ? <Vacio vista={vista} busca={busca} hayCorreo={conectados.length > 0} alAjustes={() => setAjustes(true)} />
              : filas.map((c) => <FilaLista key={c.id} c={c} activa={c.id === sel} sinLeer={noLeida(c, ixLeido)} borrador={borradores.has(c.id)} alElegir={() => setSel(c.id)} responsable={nombreDe(c.responsable ?? c.ficha_responsable)} responsableId={c.responsable ?? c.ficha_responsable ?? null}
                  notas={notasSinLeer.get(c.id) ?? 0} suspendido={!!c.registro_id && suspendidos.indice.porFicha.has(c.registro_id)}
                  revisar={revisarQ.data?.get(c.id) ?? 0} />)}
          </div>
        </section>

        {abierta ? (
          <Conversacion key={`${abierta.id}:${restaurar}`} cuenta={cuenta} c={abierta} personas={personas} hacer={hacer} ocupado={ocupado} yo={yo}
            colas={colas} motivo={reparto.get(abierta.id)?.asignado_motivo ?? null}
            responder={responder} alCerrar={() => cerrarOReabrir(abierta)} correoDeBuzon={correoDeBuzon} alAjustes={() => setAjustes(true)}
            sinLeer={abiertaSinLeer} alAlternarLeida={() => alternarLeida(abierta)}
            almacen={almacen} programar={programar} alBorrador={refrescarBorradores} />
        ) : (
          <section className="bdj-conv">
            <div className="bdj-nada">
              <div>
                <Mail size={28} aria-hidden="true" />
                <p>Elige una conversación para leerla.</p>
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
          <button onClick={() => setTostada(null)} aria-label="Cerrar el aviso"><X size={14} /></button>
        </div>
      )}
    </>
  )
}

function Vacio({ vista, busca, hayCorreo, alAjustes }: { vista: Vista; busca: string; hayCorreo: boolean; alAjustes: () => void }) {
  if (busca) return <div className="bdj-vacio">Nada encaja con «{busca}» en esta vista.</div>
  if (!hayCorreo) {
    return (
      <div className="bdj-vacio">
        <Mail size={24} aria-hidden="true" />
        <div>Conecta tu correo (o el buzón común del despacho) para ver aquí lo que te escriben tus contactos.</div>
        <button className="bdj-boton principal" onClick={alAjustes}>Conectar el correo</button>
      </div>
    )
  }
  const frases: Record<Vista, string> = {
    mias: 'No tienes nada abierto a tu nombre.', sin_asignar: 'Todo lo abierto tiene responsable.', sin_contestar: 'Todo contestado. 🎉',
    abiertas: 'No hay conversaciones abiertas.', por_clasificar: 'Nada por clasificar.', clientes: 'Ningún cliente del despacho sin ficha.',
    cerradas: 'Nada cerrado en los últimos 30 días.',
  }
  return <div className="bdj-vacio">{frases[vista]}</div>
}

function Avatar({ nombre, contacto, canalDe, peq }: { nombre: string | null; contacto: string; canalDe?: 'correo' | 'whatsapp'; peq?: boolean }) {
  return (
    <span className={`bdj-avatar${peq ? ' peq' : ''}`} data-c={colorAvatar(contacto)} aria-hidden="true">
      {iniciales(nombre, contacto)}
      {canalDe && <span className="bdj-avatar-canal">{canalDe === 'whatsapp' ? <MessageCircle size={10} /> : <Mail size={10} />}</span>}
    </span>
  )
}

function FilaLista({ c, activa, sinLeer, borrador, alElegir, responsable, responsableId, notas, suspendido, revisar = 0 }: {
  c: canal.FilaBandeja; activa: boolean; sinLeer: boolean; borrador: boolean; alElegir: () => void; responsable: string | null; responsableId: string | null; notas: number
  suspendido?: boolean
  /** BCH · Con cuántos clientes coincide su correo (0: ninguno o uno). */
  revisar?: number
}) {
  const e = espera(c)
  const quien = c.ficha_titulo ?? c.cliente_nombre ?? c.nombre ?? c.contacto
  const texto = c.ultimo_texto ? sinCitar(c.ultimo_texto).nuevo : ''
  return (
    <button id={`bdj-fila-${c.id}`} className="bdj-fila" role="option" aria-selected={activa} data-sin-leer={sinLeer} onClick={alElegir}>
      <span className="bdj-fila-avatar">
        {sinLeer && <span className="bdj-punto-nuevo" role="img" aria-label="Sin leer" />}
        <Avatar nombre={c.nombre ?? c.ficha_titulo} contacto={c.contacto} canalDe={c.canal} />
      </span>
      <span style={{ minWidth: 0 }}>
        <span className="bdj-fila-1">
          <span className="bdj-quien">{quien}</span>
          {c.mensajes > 1 && <span className="bdj-cuantos" title={`${c.mensajes} mensajes`}>{c.mensajes}</span>}
          <span className="bdj-hora">{horaCorta(c.ultimo_at ?? c.ultima_entrada_at)}</span>
        </span>
        {c.ultimo_asunto && <span className="bdj-asunto" style={{ display: 'block' }}>{c.ultimo_asunto}</span>}
        <span className="bdj-resumen" style={{ display: 'block' }}>{c.ultimo_direccion === 'salida' ? 'Tú: ' : ''}{texto || '(sin texto)'}</span>
        <span className="bdj-marcas">
          {borrador && <span className="bdj-marca bdj-marca-borrador" title="Tienes un borrador sin enviar">Borrador</span>}
          {suspendido && <span className="bdj-marca" data-tono="falta" title="Cliente suspendido por impago">Suspendido</span>}
          {e && <span className="bdj-marca" data-tono={e.urgente ? 'falta' : 'duda'}><Clock size={11} />{e.texto}</span>}
          {seLlevaFuera(c) && <span className="bdj-marca" title="Se contesta en Bitrix24: aquí solo se ve">
            En Bitrix{c.externo_responsable ? ` · ${c.externo_responsable.split(/\s+/)[0]}` : ''}</span>}
          {!c.registro_id && revisar > 1 && <span className="bdj-marca" data-tono="falta" title="Su correo está en varias fichas de cliente: elige a cuál va">Revisar: {revisar} clientes</span>}
          {!c.registro_id && (c.cliente_nombre ? <span className="bdj-marca" data-tono="ok"><Building2 size={11} />Cliente</span>
            : <span className="bdj-marca" data-tono="duda"><Tag size={11} />Por clasificar</span>)}
          {c.ficha_paso && <span className="bdj-marca" data-tono="accion">{c.ficha_paso}</span>}
          {c.adjuntos && <span className="bdj-marca" title="Trae adjuntos"><Paperclip size={11} /></span>}
          {notas > 0 && <span className="bdj-marca" data-tono="nota" title="Notas internas sin leer"><StickyNote size={11} />{notas}</span>}
          {(c.etiquetas ?? []).slice(0, 2).map((t) => <span key={t} className="bdj-marca"><Tag size={11} />{t}</span>)}
          {responsable && <span className="bdj-marca bdj-marca-cara" title={`Responsable: ${responsable}`}>{responsableId ? <CaraDeUsuario userId={responsableId} nombre={responsable} tam={14} /> : <User size={11} />}{responsable.split(/[\s@]/)[0]}</span>}
        </span>
      </span>
    </button>
  )
}

// ── La conversación ────────────────────────────────────────────────────────────────────────────────────────────────

function Conversacion(props: {
  cuenta: string; c: canal.FilaBandeja; personas: canal.Persona[]; hacer: Hacer; ocupado: boolean; yo: string | null
  responder: RefObject<HTMLTextAreaElement | null>; alCerrar: () => void; correoDeBuzon: (id: string | null) => string | null
  colas: (canal.ColaWa & { id: string })[]; motivo: string | null
  sinLeer: boolean; alAlternarLeida: () => void; alAjustes: () => void
  almacen: Almacen | null; programar: Programar; alBorrador: () => void
}) {
  const { cuenta, c, personas, hacer, ocupado, responder, alCerrar, correoDeBuzon, yo, colas, motivo, sinLeer, alAlternarLeida, alAjustes, almacen, programar, alBorrador } = props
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
  const msgsQ = useQuery({ queryKey: ['crm', 'canal', 'mensajes', c.id], queryFn: () => canal.mensajes(c.id), refetchInterval: 30_000 })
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
        responsable_id: c.responsable ?? c.ficha_responsable ?? yo ?? undefined,
      })
      await tareasQ.refetch()
      const quien = personas.find((p) => p.user_id === (c.responsable ?? c.ficha_responsable ?? yo))?.nombre
      return `Tarea creada${quien ? ` para ${quien}` : ''}: «${titulo.trim()}». Está en Tareas y arriba de esta conversación.`
    })
  }

  const enviar = () => {
    const t = texto.trim()
    if (!t || ocupado || errCopias) return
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
    setTexto(''); setCc(''); setCco(''); setVerCc(false); setVerCco(false)
    setGuardado(false)
    alBorrador()
  }

  return (
    <section className="bdj-conv" aria-label={`Conversación con ${c.nombre ?? c.contacto}`}>
      {/* SUS1 · Si el cliente está suspendido por impago, se ve antes de contestar (contestar sigue permitido). */}
      <BandaSuspendido cuenta={cuenta} registroId={c.registro_id} compacta />
      <div className="bdj-conv-cabecera">
        <div className="bdj-conv-titulo">
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3>{asunto ?? c.ficha_titulo ?? c.nombre ?? c.contacto}</h3>
            <div className="bdj-sub">{c.nombre ? `${c.nombre} · ` : ''}{c.contacto} · {c.canal === 'whatsapp' ? 'WhatsApp' : 'Correo'}</div>
            {motivo && <div className="bdj-sub" title="Por qué la lleva quien la lleva">Asignada: {motivo}</div>}
          </div>
          <div className="bdj-acciones">
            <label className="bdj-sub" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <Users size={ICONO} aria-hidden="true" />
              <select className="bdj-select" aria-label="Responsable" value={c.responsable ?? c.ficha_responsable ?? ''} disabled={ocupado}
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
              {c.estado === 'cerrada' ? <><RotateCcw size={ICONO} />Reabrir</> : <><Archive size={ICONO} />Cerrar <kbd>e</kbd></>}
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
        ) : !c.registro_id ? (
          <div className="bdj-aviso" data-tono="info">
            {c.cliente_nombre ? `Es ${c.cliente_nombre}, cliente del despacho. ` : 'Quien escribe aún no tiene ficha. '}
            Para contestar desde el CRM, crea su ficha o pégalo a una (a la derecha). Así la respuesta queda en su historial.
          </div>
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
              {c.canal === 'whatsapp' && <span>WhatsApp deja contestar con texto libre 24 h después del último mensaje del cliente.</span>}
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
            <textarea ref={responder} value={texto} onChange={(e) => escribir(e.target.value)} placeholder={`Escribe a ${c.nombre ?? c.contacto}…`}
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
                  : 'La pone quien puede cambiar los ajustes del CRM.'}
              </div>
            ))}
            <div className="bdj-responder-pie">
              <span>
                {guardado && <span className="bdj-guardado" role="status">Borrador guardado · </span>}
                {c.canal === 'correo' ? 'Sale en el mismo hilo, con tu respuesta en el historial de la ficha.' : 'Se apunta en el historial de la ficha.'}
              </span>
              <button className="bdj-boton principal" disabled={ocupado || !texto.trim() || !!errCopias} onClick={enviar}>
                <Send size={ICONO} />Enviar <kbd>Ctrl ↵</kbd>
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

function TextoPlano({ texto }: { texto: string }) {
  const { nuevo, citado } = sinCitar(texto)
  const [ver, setVer] = useState(false)
  return (
    <>
      <div className="bdj-texto">{nuevo}</div>
      {citado && <button className="bdj-citado-boton" onClick={() => setVer((v) => !v)} title="Mostrar lo citado">•••</button>}
      {citado && ver && <div className="bdj-texto bdj-cargando">{citado}</div>}
    </>
  )
}

/** El correo con su formato, en un marco sin scripts (sandbox) que crece con lo que lleva dentro. */
function MarcoCorreo({ html }: { html: string }) {
  const marco = useRef<HTMLIFrameElement>(null)
  const [alto, setAlto] = useState(60)
  const [hayCitas, setHayCitas] = useState(false)
  const [verCitas, setVerCitas] = useState(false)
  const doc = useMemo(() => documentoCorreo(html, null), [html])

  const medir = useCallback(() => {
    const d = marco.current?.contentDocument
    if (d?.documentElement) setAlto(Math.min(20000, d.documentElement.scrollHeight + 4))
  }, [])
  const alCargar = () => {
    const d = marco.current?.contentDocument
    if (!d) return
    const citas = d.querySelector(CITAS.join(','))
    setHayCitas(!!citas)
    d.body.classList.toggle('sin-citas', !!citas && !verCitas)
    d.querySelectorAll('img').forEach((img) => img.addEventListener('load', medir))
    medir()
  }
  useEffect(() => {
    const d = marco.current?.contentDocument
    if (d?.body) { d.body.classList.toggle('sin-citas', hayCitas && !verCitas); medir() }
  }, [verCitas, hayCitas, medir])

  return (
    <>
      <iframe ref={marco} className="bdj-marco-correo" title="El correo" srcDoc={doc} style={{ height: alto }} onLoad={alCargar}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" />
      {hayCitas && <button className="bdj-citado-boton" onClick={() => setVerCitas((v) => !v)} title={verCitas ? 'Ocultar lo citado' : 'Mostrar lo citado'}>•••</button>}
    </>
  )
}

function Adjuntos({ cuenta, mensaje, adjuntos }: { cuenta: string; mensaje: string; adjuntos: canal.Adjunto[] }) {
  const [bajando, setBajando] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  if (!adjuntos.length) return null
  const abrir = async (a: canal.Adjunto, guardar: boolean) => {
    setBajando(a.id); setFallo(null)
    // La pestaña se abre antes de esperar (si no, el navegador la bloquea como ventana emergente).
    const pestana = !guardar && /^(application\/pdf|image\/|text\/plain)/.test(a.tipo) ? window.open('', '_blank') : null
    try {
      const url = URL.createObjectURL(await canal.adjunto(cuenta, mensaje, a))
      if (pestana) pestana.location.href = url
      else {
        const enlace = document.createElement('a')
        enlace.href = url; enlace.download = a.nombre
        document.body.appendChild(enlace); enlace.click(); enlace.remove()
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      pestana?.close()
      setFallo(e instanceof Error ? e.message : String(e))
    } finally { setBajando(null) }
  }
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div className="bdj-adjuntos">
        {adjuntos.map((a) => {
          const tipo = a.tipo === 'application/pdf' ? 'pdf' : a.tipo.startsWith('image/') ? 'imagen' : 'otro'
          return (
            <div key={a.id} className="bdj-adjunto" role="group" aria-label={a.nombre}>
              <span className="bdj-adjunto-icono" data-tipo={tipo}>{tipo === 'imagen' ? <ImagenIcono size={16} /> : <FileText size={16} />}</span>
              <button style={{ all: 'unset', cursor: 'pointer', minWidth: 0 }} onClick={() => abrir(a, false)} disabled={bajando === a.id} title={`Abrir ${a.nombre}`}>
                <div className="bdj-adjunto-nombre">{a.nombre}</div>
                <div className="bdj-adjunto-tam">{bajando === a.id ? 'Abriendo…' : tamano(a.tamano)}</div>
              </button>
              <button className="bdj-boton fantasma" onClick={() => abrir(a, true)} disabled={bajando === a.id} aria-label={`Guardar ${a.nombre}`} title="Guardar">
                <Download size={ICONO} />
              </button>
              <GuardarAdjunto cuenta={cuenta} mensaje={mensaje} a={a} />
            </div>
          )
        })}
      </div>
      {fallo && <div className="bdj-aviso" data-tono="falta">{fallo}</div>}
    </div>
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
      <div className="bdj-aviso" data-tono={c.cliente_nombre ? 'ok' : undefined}>
        {c.cliente_nombre ? 'Ya es cliente del despacho, pero no tiene ficha en el CRM.' : '¿Quién es? Decide qué hacer con lo que escribe.'}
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
