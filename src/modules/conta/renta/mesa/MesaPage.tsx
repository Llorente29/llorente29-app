// src/modules/conta/renta/mesa/MesaPage.tsx
//
// REN3 · La mesa de rentas (/conta/renta/declaraciones; REN6: en /conta/renta está el inicio): todas las de un ejercicio, en tablero o en lista, con su familia, el paso en el que van,
// cuánto llevan ahí y quién las lleva. Se abren de una en una o muchas a la vez. Solo entra quien lleva Renta: lo decide la base
// (conta_renta_puedo) y a los demás se les dice cómo pedirlo. El tablero, la lista y el panel son los de «Embudos».
// Cada cambio dice lo que ha hecho y se puede deshacer (regla 8). Nada de aquí escribe a un cliente.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Calculator, Columns3, FileText, FileUp, List, Plus, Search, Send, X } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import CaraDeUsuario from '@/modules/conta/crm/equipo/CaraDeUsuario'
import { Cabecera, Vacio } from '@/modules/conta/crm/piel/Piel'
import ListaEmbudo from '@/modules/conta/crm/embudos/ListaEmbudo'
import PanelEmbudo from '@/modules/conta/crm/embudos/PanelEmbudo'
import { enLista, esOrden, filtrando, filtrar, NADIE, ordenar, ORDENES, siguientePaso, SIN_FILTRO, type FiltroEmbudo, type Orden, type PasoEmbudo, type TarjetaEmbudo } from '@/modules/conta/crm/embudos/modelo'
import type { AbrirPersona } from '@/modules/conta/crm/embudos/piezas'
import MenuCelda, { type MenuAbierto } from '@/modules/conta/crm/tareas/MenuCelda'
import Tostada from '@/modules/conta/crm/tareas/Tostada'
import { MarcoRenta } from '@/modules/conta/renta/pantalla/MarcoRenta'
import TraerRentas from '@/modules/conta/renta/anterior/TraerRentas'
import PrepararPrerentas from '@/modules/conta/renta/prerenta/PrepararPrerentas'
import { leerConexion } from '@/modules/conta/renta/fiscales/api'
import HaciendaEnPanel from '@/modules/conta/renta/fiscales/HaciendaEnPanel'
import PrerentaEnPanel from '@/modules/conta/renta/prerenta/PrerentaEnPanel'
import * as pre from '@/modules/conta/renta/prerenta/api'
import { fraseDePrerentas, PRIMERO_CON_MODULOS, PRIMER_EJERCICIO, textoAproximado, type CandidatoPrerenta, type HechaPrerenta } from '@/modules/conta/renta/prerenta/modelo'
import { PRIMERO_CON_TARIFAS } from '@/modules/conta/renta/tarifas/modelo'
import PrecioEnPanel from '@/modules/conta/renta/tarifas/PrecioEnPanel'
import VistoEnPanel from '@/modules/conta/renta/visto/VistoEnPanel'
import PresentarRentas from '@/modules/conta/renta/presentar/PresentarRentas'
import AbrirRentas from './AbrirRentas'
import DarPorPresentada from './DarPorPresentada'
import { cuantosApuntados, type Apuntado } from '@/modules/conta/renta/prerenta/apuntado'
import { comunidadDe as comunidadPorDomicilio } from './comunidades'
import { ApuntarCampo, CampoEnPanel } from './Campo'
import { APARTADOS, type Ingresos } from '@/modules/conta/renta/prerenta/ingresos'
import { ApuntarDeducciones, DeduccionesEnPanel } from './Deducciones'
import { EditarFamilia, FamiliaEnPanel } from './Familia'
import { ApuntarIngresos, IngresosEnPanel } from './Ingresos'
import { PapelesEnPanel, PasarALaRenta } from './PapelesEnPanel'
import type { EnlaceRenta } from './papeles'
import * as api from './api'
import { confirmarClientes } from './acciones'
import { clientesDe, conLoPropuesto, personalDe, siguientesDe, type Siguiente } from './guia'
import { pasoAnterior, tonoDelPaso } from './pasos'
import { SabeEnPanel, TocaEnPanel } from './SabeEnPanel'
import SoloQuienLlevaRenta from './SoloQuienLlevaRenta'
import TableroRenta from './TableroRenta'
import { ejerciciosParaElegir, fraseDeAbrir, idTarjeta, leerEjercicio, nombreDe as nombreRenta, textoResultado, type Abiertas, type PersonaRenta, type RentaMesa } from './modelo'
import { fechasDe } from './useGuia'
import { useHacer } from './useHacer'
import { claveRenta, useMesa } from './useMesa'
import '@/modules/conta/crm/tareas/tareas.css'
import '@/modules/conta/crm/tareas/lista.css'
import '@/modules/conta/crm/embudos/embudos.css'
import './mesa.css'

type Forma = 'tablero' | 'lista'
const CLAVE_FORMA = 'sumied.renta.forma'
const CLAVE_ORDEN = 'sumied.renta.orden'
const leer = (clave: string) => { try { return window.localStorage.getItem(clave) } catch { return null } }
const recordar = (clave: string, valor: string) => { try { window.localStorage.setItem(clave, valor) } catch { /* sin almacén: solo se pierde el recuerdo */ } }
/** Nada que hacer al entrar: ni persona, ni paradas, ni abrir, ni preparar, ni traer. */
const SIN_ENCARGO = '||||'
const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e))
const dia = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso))

export default function MesaPage() {
  const { accountId: cuenta, userId: yo } = useCuentaConta()
  return <MarcoRenta actual="mesa">{cuenta ? <SoloQuienLlevaRenta key={cuenta} cuenta={cuenta}><Mesa cuenta={cuenta} yo={yo ?? null} /></SoloQuienLlevaRenta> : <p style={{ padding: 24 }}>Cargando la cuenta…</p>}</MarcoRenta>
}

function Mesa({ cuenta, yo }: { cuenta: string; yo: string | null }) {
  const [params, setParams] = useSearchParams()
  const [forma, setForma] = useState<Forma>(() => (leer(CLAVE_FORMA) === 'lista' ? 'lista' : 'tablero'))
  const [orden, setOrden] = useState<Orden>(() => { const o = leer(CLAVE_ORDEN); return esOrden(o) ? o : 'urgente' })
  const [filtro, setFiltro] = useState<FiltroEmbudo>(SIN_FILTRO)
  const [abriendo, setAbriendo] = useState(false)
  const [preparando, setPreparando] = useState(false)
  const [mandando, setMandando] = useState(false)
  const [trayendo, setTrayendo] = useState(false)
  const [campo, setCampo] = useState<{ r: RentaMesa; personas: PersonaRenta[] } | null>(null)
  const [deducciones, setDeducciones] = useState<{ r: RentaMesa; personas: PersonaRenta[] } | null>(null)
  const [ingresos, setIngresos] = useState<{ r: RentaMesa; personas: PersonaRenta[]; de: PersonaRenta } | null>(null)
  const [familia, setFamilia] = useState<{ r: RentaMesa; personas: PersonaRenta[] } | null>(null)
  const [mandado, setMandado] = useState<{ r: RentaMesa; personas: PersonaRenta[]; e: EnlaceRenta } | null>(null)
  const [presentando, setPresentando] = useState<{ r: RentaMesa; a: PasoEmbudo } | null>(null)
  const [quitando, setQuitando] = useState<string | null>(null)
  const [menu, setMenu] = useState<MenuAbierto | null>(null)
  const { hacer, ocupado, releer, tostada, decir, callar } = useHacer(cuenta)
  const buscar = useRef<HTMLInputElement>(null)

  const ahora = useMemo(() => new Date(), [])
  const ejercicio = leerEjercicio(params.get('ano'), ahora)
  const fichaPedida = params.get('ficha')
  const M = useMesa(cuenta, ejercicio, true)
  const nombreDe = useCallback((u: string | null) => (u ? M.personas.find((p) => p.user_id === u)?.nombre ?? 'Otra persona' : 'Nadie'), [M.personas])

  const poner = useCallback((cambios: Record<string, string | null>) => setParams((p) => {
    const n = new URLSearchParams(p)
    for (const [k, v] of Object.entries(cambios)) { if (v) n.set(k, v); else n.delete(k) }
    return n
  }, { replace: true }), [setParams])

  const rentaDe = (id: string) => M.rentas.find((r) => idTarjeta(r) === id || r.id === id) ?? null
  const abierta = fichaPedida ? rentaDe(fichaPedida) : null
  const tarjeta = abierta ? M.cols.flatMap((c) => c.tarjetas).find((t) => t.id === idTarjeta(abierta)) ?? null : null
  // Un aviso trae la ficha y no de qué año es: se mira, y se va a ese ejercicio.
  const buscarla = !!fichaPedida && !abierta && !M.cargando && !M.error
  const dondeQ = useQuery({ queryKey: [...claveRenta(cuenta), 'donde', fichaPedida], queryFn: () => api.dondeEsta(cuenta, fichaPedida!), enabled: buscarla, staleTime: 0 })
  const otroAno = buscarla && dondeQ.data && dondeQ.data.ejercicio !== ejercicio ? dondeQ.data.ejercicio : null
  useEffect(() => { if (otroAno) poner({ ano: String(otroAno) }) }, [otroAno, poner])

  // REN6 · Lo que pide el inicio: un paso o lo que tiene tarea para hoy se quedan en la dirección; lo demás se pone una vez y se quita de ella.
  const pasoPedido = M.pasos.find((p) => p.clave === params.get('paso')) ?? null
  const conTarea = params.get('tareas') === '1'
  const encargo = ['persona', 'paradas', 'abrir', 'preparar', 'traer'].map((x) => params.get(x) ?? '').join('|')
  const [atendido, setAtendido] = useState(SIN_ENCARGO)
  if (encargo !== atendido) {
    const [persona, paradas, abrir, prepararlas, traer] = encargo.split('|')
    setAtendido(encargo)
    if (persona || paradas) setFiltro({ ...SIN_FILTRO, persona, paradas: paradas === '1' })
    if (abrir === '1') setAbriendo(true)
    if (prepararlas === '1') setPreparando(true)
    if (traer === '1' && ejercicio >= PRIMER_EJERCICIO) setTrayendo(true)
  }
  useEffect(() => { if (encargo !== SIN_ENCARGO) poner({ persona: null, paradas: null, abrir: null, preparar: null, traer: null }) }, [encargo, poner])

  const pedidas = useMemo(() => (pasoPedido || conTarea ? M.cols.map((c) => ({
    ...c, tarjetas: c.tarjetas.filter((t) => (!pasoPedido || t.paso.id === pasoPedido.id) && (!conTarea || (!t.paso.cierre && (t.tarea?.plazo === 'vencidas' || t.tarea?.plazo === 'hoy')))),
  })) : M.cols), [M.cols, pasoPedido, conTarea])
  // REN6 · Lo que toca con cada una. Los clientes sin renta abierta se ven en «Clientes»: aquí solo hacen falta los que la tienen.
  const { cols, rentas, sabe, prerentas, enlaces, vistos, autonomos, leyendoLoDemas } = M
  const clientes = useMemo(() => (leyendoLoDemas ? [] : clientesDe({ cols, rentas, sabe, prerentas, candidatos: [], conocidos: [], autonomos, ejercicio })), [leyendoLoDemas, cols, rentas, sabe, prerentas, autonomos, ejercicio])
  const guia = useMemo(() => siguientesDe({ enlaces, vistos, clientes, rentas, cols, ...fechasDe(ejercicio, ahora) }), [enlaces, vistos, clientes, rentas, cols, ejercicio, ahora])
  const vistas = useMemo(() => ordenar(filtrar(pedidas, filtro), orden), [pedidas, filtro, orden])
  const quitarFiltros = () => { setFiltro(SIN_FILTRO); poner({ paso: null, tareas: null }) }
  const filas = useMemo(() => enLista(vistas, orden), [vistas, orden])
  const hay = M.rentas.length > 0
  const cerrar = () => { setQuitando(null); poner({ ficha: null }) }
  const alternar = (id: string) => { setQuitando(null); poner({ ficha: fichaPedida === id ? null : id }) }

  const moverYa = async (r: RentaMesa, a: PasoEmbudo, p?: api.Presentacion) => {
    const nombre = nombreRenta(r), antes = M.pasos.find((x) => x.id === r.paso_id) ?? null
    const ok = await hacer(async () => {
      const sinVisto = r.estado === 'presentada' ? await api.motivoSinVisto(r.id) : undefined
      await api.mover(r.id, a.id, p)
      const texto = p ? `Renta de ${nombre} presentada: ${textoResultado(p.resultadoCents)!.toLowerCase()}.` : `${nombre} está ahora en «${a.nombre}».`
      if (!antes) return texto
      return { texto, deshacer: async () => {
        const conDias = await api.devolver(r, antes.id, sinVisto)
        return `${nombre} vuelve a «${antes.nombre}».${conDias || antes.cierre ? '' : ' Los días empiezan a contar hoy.'}`
      } }
    })
    if (ok) setPresentando(null)
  }
  const mover = (t: TarjetaEmbudo, a: PasoEmbudo) => {
    const r = rentaDe(t.id)
    if (ocupado || !r) return
    if (a.clave === 'presentada') setPresentando({ r, a })
    else void moverYa(r, a)
  }

  const abrirPersona: AbrirPersona = (t, ancla) => {
    const r = rentaDe(t.id)
    if (!r) return
    const frase = (u: string | null) => (!u ? `${t.nombre}: sin responsable.` : u === yo ? `${t.nombre}: ahora la llevas tú.` : `${t.nombre}: ahora la lleva ${nombreDe(u)}.`)
    const opcion = (u: string, nombre: string) => ({ clave: u, nombre, nodo: <CaraDeUsuario userId={u} nombre={nombreDe(u)} tam={22} /> })
    setMenu({
      ancla, titulo: 'Persona',
      alElegir: (x) => {
        const u = x === NADIE ? null : x
        if (u === r.responsable_id) return
        void hacer(async () => {
          await api.ponerResponsable(r.id, u)
          return { texto: frase(u), deshacer: async () => { await api.ponerResponsable(r.id, r.responsable_id); return frase(r.responsable_id) } }
        })
      },
      opciones: [...(yo ? [opcion(yo, 'Yo')] : []), ...M.personas.filter((p) => p.user_id !== yo).map((p) => opcion(p.user_id, p.nombre)),
        { clave: NADIE, nombre: 'Nadie', nodo: <span className="tl-nadie" aria-hidden>?</span> }],
    })
  }

  const alAbrir = (r: Abiertas) => {
    setAbriendo(false)
    const texto = fraseDeAbrir(r, ejercicio), n = r.abiertas.length
    void hacer(async () => (n ? { texto, deshacer: async () => { const q = await api.quitar(cuenta, r.abiertas); return q === 1 ? 'La renta que habías abierto se ha quitado.' : `Las ${q.toLocaleString('es-ES')} rentas que habías abierto se han quitado.` } } : texto))
  }
  const quitarNuevas = (hs: readonly HechaPrerenta[]) => {
    const ids = hs.flatMap((h) => (h.creada && h.declaracion ? [h.declaracion] : []))
    return { n: ids.length, deshacer: async () => { const q = await api.quitar(cuenta, ids); return q === 1 ? 'La renta nueva se ha quitado.' : `Las ${q.toLocaleString('es-ES')} rentas nuevas se han quitado.` } }
  }
  const alPreparar = (hs: HechaPrerenta[]) => {
    const q = quitarNuevas(hs)
    const texto = `${fraseDePrerentas(hs)}${q.n ? ` ${q.n === 1 ? 'Se ha abierto 1 renta' : `Se han abierto ${q.n.toLocaleString('es-ES')} rentas`} que no estaba${q.n === 1 ? '' : 'n'}.` : ''}`
    void hacer(async () => (q.n ? { texto, deshacer: q.deshacer } : texto))
  }
  // Quien no es autónomo se calcula con lo apuntado en su renta.
  const sinLibros = (r: RentaMesa): CandidatoPrerenta => {
    const s = M.sabe.get(r.id)
    return { cliente: r.titular_party_id!, nombre: nombreRenta(r), empresas: [], codigoPostal: s?.codigo_postal ?? null, provincia: s?.provincia ?? null, activo: true, abierta: true, declaracion: r.id, enModulos: [], noSePuede: null }
  }
  // REN24 · Las que el cliente ha aprobado y siguen sin presentar.
  const aprobadas = ejercicio < PRIMER_EJERCICIO ? [] : M.rentas.flatMap((r) => {
    const v = M.vistos.get(r.id)
    return v?.aprobado_at && r.titular_party_id && r.estado !== 'presentada' && r.estado !== 'rectificada' ? [{ candidato: M.autonomos.find((x) => x.cliente === r.titular_party_id) ?? sinLibros(r), nombre: nombreRenta(r), visto: v }] : []
  })
  const calcularUna = (r: RentaMesa) => void hacer(async () => {
    if (!r.titular_party_id) throw new Error(`${nombreRenta(r)} no está unida a un cliente.`)
    const c = (await pre.leerCandidatos(cuenta, ejercicio)).find((x) => x.cliente === r.titular_party_id) ?? sinLibros(r)
    const con = await leerConexion(cuenta)
    const h = await pre.preparar(cuenta, ejercicio, c, con.lista && con.ejercicios.includes(ejercicio))
    if (h.resultado == null) throw new Error(`${nombreRenta(r)}, sin cifra: ${h.porque ?? 'no se ha podido calcular.'}`)
    return `${nombreRenta(r)}: ${textoAproximado(h.resultado, h.sin130, h.modelo, h.completa)!.toLowerCase()}.${h.hacienda ? ` ${h.hacienda}` : ''}`
  })
  const hacerLoQueToca = (r: RentaMesa, t: TarjetaEmbudo, s: Siguiente) => {
    if (s.accion === 'calcular') calcularUna(r)
    else if (s.accion === 'revisar' || s.accion === 'duda') { const z = document.getElementById(s.accion === 'duda' ? 'mesa-visto' : 'mesa-papeles'); z?.scrollIntoView({ behavior: 'smooth', block: 'start' }); z?.focus({ preventScroll: true }) }
    else if (s.accion === 'mover') { const a = siguientePaso(M.pasos, t.paso); if (a) mover(t, a) }
    else if (s.accion === 'confirmar') {
      const c = clientes.find((x) => x.declaracion === r.id)
      if (c) void hacer(async () => { const h = await confirmarClientes(cuenta, ejercicio, [c]); return h.deshacer ? { texto: h.texto, deshacer: h.deshacer } : h.texto })
    } else if (s.accion === 'completar') void hacer(async () => {
      const ps = conLoPropuesto(await api.leerFamilia(cuenta, r.id), personalDe(r, M.sabe.get(r.id) ?? null).propone)
      setFamilia({ r, personas: ps })
    })
  }
  const guardarFamilia = async (r: RentaMesa, modalidad: RentaMesa['modalidad'], ps: PersonaRenta[]): Promise<string | null> => {
    try {
      // Las deducciones y los ingresos se guardan en su cuadro: aquí no se mandan, para no pisar los que otro acabe de apuntar.
      await api.guardarFamilia(r.id, modalidad, ps.map((p) => ({ ...p, renta: undefined, ingresos: undefined })))
      setFamilia(null)
      decir(true, `Guardada la familia de ${nombreRenta(r)}: ${ps.length === 1 ? 'solo el declarante' : `${ps.length} personas`}, ${modalidad}.`)
      await releer()
      return null
    } catch (e) { return mensaje(e) }
  }

  // La comunidad apuntada o, si no, la de su domicilio: decide qué deducciones se preguntan.
  const comunidadDe = (r: RentaMesa, ps: readonly PersonaRenta[] = []) => { const s = M.sabe.get(r.id); return ps.find((p) => p.papel === 'declarante')?.comunidad || (s ? comunidadPorDomicilio(s.codigo_postal, s.provincia) : null) }
  const guardarCampo = async (r: RentaMesa, ps: readonly PersonaRenta[], renta: Apuntado): Promise<string | null> => {
    try {
      await api.guardarFamilia(r.id, r.modalidad, ps.map((p) => ({ ...p, ingresos: undefined, ...(p.papel === 'declarante' ? { renta } : {}) })))
      setCampo(null)
      const n = renta.agrarias.length
      decir(true, `${nombreRenta(r)}: ${renta.quiosco ? 'quiosco de prensa' : 'sin quiosco'} y ${n === 0 ? 'nada del campo' : n === 1 ? '1 explotación' : `${n} explotaciones`}. Vuelve a calcular su pre-renta.`)
      await releer()
      return null
    } catch (e) { return mensaje(e) }
  }
  const guardarIngresos = async (r: RentaMesa, ps: readonly PersonaRenta[], de: PersonaRenta, x: Ingresos): Promise<string | null> => {
    try {
      await api.guardarFamilia(r.id, r.modalidad, ps.map((p) => ({ ...p, renta: undefined, ingresos: p === de ? x : undefined })))
      setIngresos(null)
      const quedan = APARTADOS.filter((a) => !x.visto[a.clave]).length
      decir(true, `Guardados los ingresos de ${de.nombre || nombreRenta(r)}: ${quedan === 0 ? 'todo mirado' : quedan === 1 ? 'queda 1 apartado por mirar' : `quedan ${quedan} apartados por mirar`}. Vuelve a calcular su pre-renta.`)
      await releer()
      return null
    } catch (e) { return mensaje(e) }
  }
  // REN14 · Lo que el cliente ha mandado, a su renta y dado por revisado. Primero se da por revisado: si acaba de mandar otra cosa, se para sin tocar nada.
  const guardarMandado = async (r: RentaMesa, e: EnlaceRenta, ps: PersonaRenta[] | null): Promise<string | null> => {
    const enviado = e.respuesta!.enviado_at!
    try {
      await api.revisarRespuesta(r.id, enviado, true)
      if (ps) {
        try { await api.guardarFamilia(r.id, r.modalidad, ps.map((p) => ({ ...p, renta: undefined }))) } catch (x) { await api.revisarRespuesta(r.id, enviado, false).catch(() => null); throw x }
      }
      setMandado(null)
      decir(true, ps ? `Lo de ${nombreRenta(r)} está en su renta y dado por revisado. Vuelve a calcular su pre-renta.` : `Lo de ${nombreRenta(r)}, dado por revisado.`)
      await releer()
      return null
    } catch (x) { return mensaje(x) }
  }
  const guardarDeducciones = async (r: RentaMesa, ps: readonly PersonaRenta[], renta: Apuntado): Promise<string | null> => {
    try {
      await api.guardarFamilia(r.id, r.modalidad, ps.map((p) => ({ ...p, ingresos: undefined, ...(p.papel === 'declarante' ? { renta } : {}) })))
      setDeducciones(null)
      const n = cuantosApuntados(renta)
      decir(true, `Guardadas las deducciones de ${nombreRenta(r)}: ${n === 0 ? 'ninguna' : n === 1 ? '1 apuntada' : `${n} apuntadas`}. Vuelve a calcular su pre-renta.`)
      await releer()
      return null
    } catch (e) { return mensaje(e) }
  }

  const elegirForma = (f: Forma) => { setForma(f); recordar(CLAVE_FORMA, f) }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const escribiendo = !!t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable)
      if (menu || document.querySelector('[aria-modal="true"]')) return
      if (e.key === 'Escape') { if (escribiendo) t!.blur(); else if (fichaPedida) poner({ ficha: null }); return }
      if (e.key === '/' && !escribiendo && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); buscar.current?.focus() }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [menu, fichaPedida, poner])

  const nombreMesa = `Rentas de ${ejercicio}`
  const c = M.cifras
  return (
    <>
      <div className="tar3 emb mesa" data-lado={!!tarjeta}>
        <div className="tar3-principal">
          <Cabecera titulo={nombreMesa} sub={`Se presentan en la campaña de ${ejercicio + 1}`} derecha={<>
            <select className="tar-select" aria-label="Ejercicio" value={ejercicio} onChange={(e) => { setFiltro(SIN_FILTRO); poner({ ano: e.target.value, ficha: null, paso: null, tareas: null }) }}>
              {ejerciciosParaElegir([...M.ejercicios.map((x) => x.ejercicio), ejercicio], ahora).map((e) => <option key={e} value={e}>Ejercicio {e}</option>)}
            </select>
            {aprobadas.length > 0 && <button type="button" className="tar-boton" disabled={M.leyendoLoDemas} onClick={() => setMandando(true)}><Send size={15} aria-hidden />{aprobadas.length === 1 ? 'Presentar la aprobada' : `Presentar las ${aprobadas.length.toLocaleString('es-ES')} aprobadas`}</button>}
            {ejercicio >= PRIMER_EJERCICIO && <button type="button" className="tar-boton" onClick={() => setTrayendo(true)}><FileUp size={15} aria-hidden />Traer rentas de {ejercicio - 1}</button>}
            {ejercicio >= PRIMER_EJERCICIO && <button type="button" className="tar-boton" onClick={() => setPreparando(true)}><Calculator size={15} aria-hidden />Preparar pre-rentas</button>}
            <button type="button" className="tar-boton principal tar3-nueva" onClick={() => setAbriendo(true)}><Plus size={15} aria-hidden />Abrir rentas</button>
          </>} />
          <div className="tar crm-cuerpo">
            {hay && (
              <p className="emb-resumen">
                <span><b>{c.vivas}</b> por presentar</span><span><b>{c.presentadas}</b> {c.presentadas === 1 ? 'presentada' : 'presentadas'}</span>
                {c.sinResponsable > 0 && <span><b>{c.sinResponsable}</b> sin responsable</span>}
                {M.prerentas.size > 0 && <span><b>{[...M.prerentas.values()].filter((p) => p.resultado_cents != null).length}</b> con pre-renta</span>}
              </p>
            )}
            {hay && (
              <div className="mesa-camino" role="group" aria-label="Ver solo un paso">
                {M.cols.filter((c) => c.paso.cierre !== 'perdido' || c.tarjetas.length > 0).map((c) => (
                  <button key={c.paso.id} type="button" data-tono={tonoDelPaso(c.paso.clave)} data-cero={!c.tarjetas.length} aria-pressed={pasoPedido?.id === c.paso.id}
                    onClick={() => poner({ paso: pasoPedido?.id === c.paso.id ? null : c.paso.clave, tareas: null })}><b>{c.tarjetas.length.toLocaleString('es-ES')}</b><span>{c.paso.nombre}</span></button>
                ))}
              </div>
            )}
            {hay && (
              <div className="tar-herramientas">
                <label className="tar-buscar"><Search size={14} aria-hidden />
                  <input ref={buscar} type="search" value={filtro.texto} onChange={(e) => setFiltro({ ...filtro, texto: e.target.value })} placeholder="Buscar cliente" aria-label={`Buscar en ${nombreMesa}`} />
                </label>
                <button type="button" className="tl-filtro" aria-pressed={filtro.paradas} onClick={() => setFiltro({ ...filtro, paradas: !filtro.paradas })}>Solo paradas<span className="tar-num" data-tono={c.paradas ? 'duda' : undefined}>{c.paradas}</span></button>
                <select className="tar-select" aria-label="Persona" value={filtro.persona} onChange={(e) => setFiltro({ ...filtro, persona: e.target.value })}>
                  <option value="">Cualquier persona</option>
                  {M.personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.user_id === yo ? 'Yo' : p.nombre}</option>)}
                  <option value={NADIE}>Sin responsable</option>
                </select>
                <select className="tar-select" aria-label="Orden" value={orden} onChange={(e) => { const o = e.target.value as Orden; setOrden(o); recordar(CLAVE_ORDEN, o) }}>
                  {ORDENES.map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}
                </select>
                {(pasoPedido || conTarea) && <button type="button" className="tl-filtro" data-puesto="true" aria-label="Quitar el filtro del inicio" onClick={() => poner({ paso: null, tareas: null })}>{pasoPedido ? `Solo ${pasoPedido.nombre}` : 'Con tarea para hoy'}<X size={13} aria-hidden /></button>}
                <div className="tar-formas" role="group" aria-label="Cómo verlo">
                  <button type="button" aria-pressed={forma === 'tablero'} title="Tablero" onClick={() => elegirForma('tablero')}><Columns3 size={15} aria-hidden />Tablero</button>
                  <button type="button" aria-pressed={forma === 'lista'} title="Lista" onClick={() => elegirForma('lista')}><List size={15} aria-hidden />Lista</button>
                </div>
              </div>
            )}
            {M.error && <div className="tar-aviso" data-tono="falta" role="alert">{M.error.message}</div>}
            {M.cargando && !M.error && <p className="tar-gris">Cargando las rentas…</p>}
            {buscarla && dondeQ.isSuccess && !otroAno && (
              <div className="tar-aviso" data-tono="duda" role="status"><span>La renta que buscas ya no está, o no la puedes ver.</span><button type="button" className="tar-boton" onClick={cerrar}>Entendido</button></div>
            )}
            {!hay && !M.cargando && !M.error && (
              <Vacio icono={FileText} titulo={`Ninguna renta de ${ejercicio} abierta`}>
                Elige a quién se le hace y salen aquí, de pedir la documentación a presentarla.<button type="button" className="tar-boton principal" onClick={() => setAbriendo(true)}>Abrir las primeras</button>
              </Vacio>
            )}
            {hay && !filas.length && (
              <div className="tar-vacio"><p>Ninguna renta con lo que has elegido.</p><button type="button" className="tar-boton" onClick={quitarFiltros}>Quitar los filtros</button></div>
            )}
            {filas.length > 0 && (forma === 'tablero' ? (
              <TableroRenta nombre={nombreMesa} cols={vistas} yo={yo} nombreDe={nombreDe} abierta={tarjeta?.id ?? null} ocupado={ocupado} alAbrir={alternar} alMover={mover} abrirPersona={abrirPersona} filtrado={filtrando(filtro) || !!pasoPedido || conTarea}
                guiaDe={(id) => { const g = guia.get(id); return g ? { corto: g.s?.corto ?? null, potencial: g.potencial } : null }} />
            ) : (
              <ListaEmbudo nombre={nombreMesa} filas={filas} yo={yo} nombreDe={nombreDe} abierta={tarjeta?.id ?? null} alAbrir={alternar} abrirPersona={abrirPersona} />
            ))}
          </div>
        </div>

        {tarjeta && abierta && (
          <PanelEmbudo key={tarjeta.id} cuenta={cuenta} t={tarjeta} pasos={M.pasos} yo={yo} personas={M.personas} nombreDe={nombreDe} ocupado={ocupado} hacer={hacer} alMover={mover} abrirPersona={abrirPersona} alCerrar={cerrar}
            toca={guia.get(tarjeta.id)?.s && <TocaEnPanel s={guia.get(tarjeta.id)!.s!} ocupado={ocupado} alHacer={(s) => hacerLoQueToca(abierta, tarjeta, s)} />}
            bajoSiguiente={(() => { const a = pasoAnterior(M.pasos, tarjeta.paso); return a && <button type="button" className="tar-boton mesa-volver" disabled={ocupado} onClick={() => mover(tarjeta, a)}><ArrowLeft size={14} aria-hidden />Volver a {a.nombre}</button> })()}
            datos={<>
              {abierta.presentada_at && <><dt>Presentada</dt><dd>{dia(abierta.presentada_at)}</dd></>}
              {abierta.justificante && <><dt>Justificante</dt><dd>{abierta.justificante}</dd></>}
              {abierta.titular_party_id && <><dt>Cliente</dt><dd><Link className="tar-enlace" to={rutaConta(`crm/clientes/${abierta.titular_party_id}`)}>Abrir su ficha</Link></dd></>}
            </>}
            pie={abierta.estado !== 'presentada' && abierta.estado !== 'rectificada' && (
              <div className="emb-quitar">
                {quitando === abierta.id ? <>
                  <span>Solo se quita si está vacía. ¿Quitar la renta de {tarjeta.nombre}?</span>
                  <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await api.quitar(cuenta, [abierta.id]); return `La renta de ${tarjeta.nombre} se ha quitado.` }).then((ok) => { setQuitando(null); if (ok) cerrar() })}>Sí, quitarla</button>
                  <button type="button" className="tar-boton" onClick={() => setQuitando(null)}>No</button>
                </> : <button type="button" className="tar-enlace" onClick={() => setQuitando(abierta.id)}>Quitar esta renta</button>}
              </div>
            )}>
            <PapelesEnPanel key={abierta.id} cuenta={cuenta} r={abierta} ejercicio={ejercicio} ocupado={ocupado} hacer={hacer} alPasar={(personas, e) => setMandado({ r: abierta, personas, e })} />
            {ejercicio >= PRIMERO_CON_TARIFAS && <PrecioEnPanel key={`precio-${abierta.id}`} cuenta={cuenta} r={abierta} ejercicio={ejercicio} ocupado={ocupado} hacer={hacer} />}
            {ejercicio >= PRIMERO_CON_TARIFAS && <VistoEnPanel key={`visto-${abierta.id}`} cuenta={cuenta} r={abierta} v={M.vistos.get(abierta.id) ?? null} ejercicio={ejercicio} pre={M.prerentas.get(abierta.id)?.resultado_cents ?? null} ocupado={ocupado} hacer={hacer} />}
            <SabeEnPanel r={abierta} s={M.sabe.get(abierta.id) ?? null} ejercicio={ejercicio} libros={guia.get(tarjeta.id)?.libros ?? false} />
            {ejercicio >= PRIMER_EJERCICIO && abierta.estado !== 'presentada' && abierta.estado !== 'rectificada' && <PrerentaEnPanel p={M.prerentas.get(abierta.id) ?? null} ocupado={ocupado} alCalcular={() => calcularUna(abierta)} />}
            {ejercicio >= PRIMER_EJERCICIO && <HaciendaEnPanel key={`hacienda-${abierta.id}`} cuenta={cuenta} r={abierta} ejercicio={ejercicio} ocupado={ocupado} hacer={hacer} />}
            {ejercicio >= PRIMER_EJERCICIO && <IngresosEnPanel cuenta={cuenta} r={abierta} alCambiar={(personas, de) => setIngresos({ r: abierta, personas, de })} />}
            {ejercicio >= PRIMERO_CON_MODULOS && <CampoEnPanel cuenta={cuenta} r={abierta} enModulos={M.prerentas.get(abierta.id)?.detalle.modelo === '131'} alCambiar={(personas) => setCampo({ r: abierta, personas })} />}
            <DeduccionesEnPanel cuenta={cuenta} r={abierta} comunidad={comunidadDe(abierta)} ejercicio={ejercicio} alCambiar={(personas) => setDeducciones({ r: abierta, personas })} />
            <FamiliaEnPanel cuenta={cuenta} r={abierta} ejercicio={ejercicio} alCambiar={(personas) => setFamilia({ r: abierta, personas })} />
          </PanelEmbudo>
        )}
      </div>

      <div className="tar tar3-encima">
        {abriendo && <AbrirRentas cuenta={cuenta} ejercicio={ejercicio} nombreDe={nombreDe} alAbrir={alAbrir} cerrar={() => setAbriendo(false)} />}
        {trayendo && <TraerRentas cuenta={cuenta} ejercicio={ejercicio - 1} alGuardar={() => void releer()} cerrar={() => setTrayendo(false)} />}
        {preparando && <PrepararPrerentas cuenta={cuenta} ejercicio={ejercicio} alAcabar={alPreparar} cerrar={() => setPreparando(false)} />}
        {mandando && <PresentarRentas cuenta={cuenta} ejercicio={ejercicio} aprobadas={aprobadas} alAcabar={(frase) => { if (frase) decir(true, frase); void releer() }} cerrar={() => setMandando(false)} />}
        {mandado && <PasarALaRenta nombre={nombreRenta(mandado.r)} ejercicio={ejercicio} personas={mandado.personas} e={mandado.e} alGuardar={(ps) => guardarMandado(mandado.r, mandado.e, ps)} cerrar={() => setMandado(null)} />}
        {ingresos && <ApuntarIngresos ejercicio={ejercicio} persona={ingresos.de} conConyuge={ingresos.personas.some((p) => p.papel === 'conyuge' && !p.fallecimiento)} alGuardar={(x) => guardarIngresos(ingresos.r, ingresos.personas, ingresos.de, x)} cerrar={() => setIngresos(null)} />}
        {campo && <ApuntarCampo nombre={nombreRenta(campo.r)} ejercicio={ejercicio} personas={campo.personas} alGuardar={(a) => guardarCampo(campo.r, campo.personas, a)} cerrar={() => setCampo(null)} />}
        {deducciones && <ApuntarDeducciones nombre={nombreRenta(deducciones.r)} ejercicio={ejercicio} comunidad={comunidadDe(deducciones.r, deducciones.personas)} personas={deducciones.personas} alGuardar={(a) => guardarDeducciones(deducciones.r, deducciones.personas, a)} cerrar={() => setDeducciones(null)} />}
        {familia && <EditarFamilia nombre={nombreRenta(familia.r)} ejercicio={ejercicio} modalidad={familia.r.modalidad} personas={familia.personas} alGuardar={(m, ps) => guardarFamilia(familia.r, m, ps)} cerrar={() => setFamilia(null)} />}
        {presentando && <DarPorPresentada aprobado={M.vistos.get(presentando.r.id)?.aprobado_at ? M.vistos.get(presentando.r.id)!.resultado_cents : null} nombre={nombreRenta(presentando.r)} ejercicio={ejercicio} ocupado={ocupado} alSeguir={(p) => void moverYa(presentando.r, presentando.a, p)} cerrar={() => setPresentando(null)} />}
        {menu && <MenuCelda menu={menu} cerrar={() => setMenu(null)} />}
        {tostada && <Tostada tostada={tostada} cerrar={callar} />}
      </div>
    </>
  )
}
