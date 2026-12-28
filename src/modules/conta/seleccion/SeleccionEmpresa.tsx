// src/modules/conta/seleccion/SeleccionEmpresa.tsx
//
// E7a · «Selección de empresa» (maqueta E7 aprobada por Julio el 08/12; estados 1, 1b y 2). Sustituye a los desplegables
// de empresa de la cabecera (Cabecera.tsx y nucleo/Arriba.tsx): una sola ventana, la misma en los dos marcos.
//   · Se abre con el botón de las dos flechas, arriba, o con Ctrl E desde cualquier pantalla. Un despacho, además, la ve
//     al entrar en el marco del núcleo (una vez por sesión del navegador), como ERP10.
//   · Arriba, el buscador (código, nombre o NIF; lo que encaja, en amarillo), los filtros de ERP10 (los que aún no tienen
//     datos, apagados), el responsable y «Incluir no activas»; se recuerdan por persona.
//   · La rejilla: Fijadas (la estrella), Últimas que has abierto y Todas. ↑ ↓ mueven, Intro o doble clic abre, F fija la
//     marcada (con la rejilla elegida), Esc cierra.
//   · Abrir una de la cuenta abierta la cambia sin recargar; una de otra cuenta abre esa cuenta entera (como antes).
//   · Quien está en varias cuentas (arreglo E7a, 08/12): arriba, una pestaña por cuenta; de fábrica, la abierta.
//   · E7a2 (08/12): la pestaña de un despacho enseña su lista completa aunque no sea la cuenta abierta; las cuentas de
//     clientes que ya están en la lista de un despacho tuyo no tienen pestaña (se abren desde la lista); más de cinco
//     pestañas, un desplegable «Cuenta» con buscador. Con 1.000 empresas: la rejilla pinta solo lo que se ve, el buscador
//     no espera a la lista (useDeferredValue) y en el móvil las tarjetas llegan de 60 en 60 al rodar.
// En el móvil, la misma lista en tarjetas (estado 5).
// E7b (09/12): con la lista leída de ERP10, sus filtros y columnas encendidos y, abajo, «Lista del despacho al día con
// ERP10 · hace N min» (o que aún no está conectada o leída). Leerla se hace en Despacho › Empresas.

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ExternalLink, Minus, Search, Square, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { rutaAltaEmpresa, rutaConta } from '@/config/navegacion'
import { irse } from '@/modules/conta/diseno/plantillas/irse'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { abrirEmpresa } from '@/modules/multitenancy/services/empresasService'
import { useMisEmpresas } from '@/modules/multitenancy/hooks/useMisEmpresas'
import { useIsMobile } from '@/shell/useIsMobile'
import { apuntarAbierta, fijarEmpresa, leerResponsables, leerSeleccion, type Persona } from '@/modules/conta/services/seleccionEmpresaService'
import { SeleccionContexto, esCtrlE, useSeleccionEmpresa, type ValorSeleccion } from './contexto'
import {
  AUN_NO, CONTABILIDAD, FILTROS_DE_FABRICA, FILTROS_ERP10, conDatosErp10, conDesplegable, lineaErp10, conEstrellas, conPestanas, contador, enFila, filasDeCuenta, grupos as hacerGrupos, marcadaAlEmpezar,
  mover, pestanas as hacerPestanas, porQueNoSeAbre, queLista, rotulo, TECLAS, vistaDeFabrica, type EmpresaLista, type Filtros, type Grupo,
  type EstrellasPendientes, type ListaSeleccion,
} from './modelo'
import { AltaErp10 } from './AltaErp10'
import { BarraFiltros, Contador, DesplegableCuentas, PestanasCuentas, Rejilla } from './piezas'
import './seleccion.css'

type Aviso = { tono: 'bien' | 'mal'; texto: string } | null

const claveFiltros = (usuario: string | null) => `sumied.seleccion.filtros.${usuario ?? 'nadie'}`
const CLAVE_VISTA_AL_ENTRAR = 'sumied.seleccion.vista'

/** ¿Ya la ha visto al entrar en esta sesión del navegador? Si no, lo apunta (y dice que no). */
function vistaAlEntrar(): boolean {
  try {
    if (window.sessionStorage.getItem(CLAVE_VISTA_AL_ENTRAR) === 'si') return true
    window.sessionStorage.setItem(CLAVE_VISTA_AL_ENTRAR, 'si')
    return false
  } catch { return true }
}

function leerFiltros(usuario: string | null): Filtros {
  try {
    const o = JSON.parse(window.localStorage.getItem(claveFiltros(usuario)) ?? '{}') as Partial<Filtros>
    const f: Filtros = { ...FILTROS_DE_FABRICA, noActivas: o.noActivas === true, responsable: typeof o.responsable === 'string' ? o.responsable : null }
    for (const k of FILTROS_ERP10) f[k] = o[k] === true
    return f
  } catch { return FILTROS_DE_FABRICA }
}

/** Envuelve el marco (menu/MarcoMenu): la ventana, su tecla y la lista que comparten la ventana y Despacho › Empresas. */
export function SeleccionEmpresaProveedor({ children, alEntrar = false }: { children: ReactNode; alEntrar?: boolean }) {
  const { accountId, userId } = useCuentaConta()
  const empresas = useEmpresasSiHay()
  const [abierta, setAbierta] = useState(false)
  const [lista, setLista] = useState<ListaSeleccion | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [personas, setPersonas] = useState<Persona[]>([])
  const [deEntrada, setDeEntrada] = useState(false)
  const cuentas = useMisEmpresas()
  // E7a2 · Las listas de los OTROS despachos de quien entra (las pestañas que no son la cuenta abierta), por su id. Se
  // leen al elegir su pestaña y se vuelven a leer cada vez que se abre la ventana (como la de la base).
  const [otras, setOtras] = useState<{ vuelta: number; listas: Record<string, ListaSeleccion | 'error'> }>({ vuelta: 0, listas: {} })
  const listasOtras = useMemo(() => (otras.vuelta === vuelta ? otras.listas : {}), [otras, vuelta])
  const pidiendo = useRef(new Set<string>())
  // La estrella recién puesta no se pierde: una lectura que salió ANTES de que la base la guardara la traería como estaba.
  // Cada lectura lleva su número; cada estrella, el de la última lectura salida cuando la base contestó (o null, aún sin
  // contestar). Lo que llega de una lectura igual o anterior lleva encima las estrellas pendientes; una posterior ya es
  // la verdad y las borra.
  const lecturas = useRef(0)
  const estrellas = useRef<EstrellasPendientes>(new Map())
  const leer = useCallback(async (despacho: string | null): Promise<ListaSeleccion> => {
    const n = ++lecturas.current
    return conEstrellas(await leerSeleccion(despacho), n, estrellas.current)
  }, [])

  useEffect(() => {
    if (!userId) return
    let vivo = true
    leer(null)
      .then((l) => {
        if (!vivo) return
        setLista(l); setError(null)
      })
      .catch((e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [userId, accountId, vuelta, leer])

  // Al entrar (estado 1): un despacho la ve una vez por sesión del navegador, en el marco del núcleo. Se mira una sola
  // vez, cuando ya se sabe el marco y se ha leído la lista (el marco se sabe después de la primera lectura).
  const [mirado, setMirado] = useState(false)
  if (!mirado && alEntrar && lista) {
    setMirado(true)
    if (lista.despacho && lista.empresas.length > 1 && !vistaAlEntrar()) { setDeEntrada(true); setAbierta(true) }
  }

  const despachoId = lista?.despacho?.id ?? null
  useEffect(() => {
    if (!despachoId) return
    let vivo = true
    leerResponsables(despachoId).then((p) => { if (vivo) setPersonas(p) }).catch(() => { if (vivo) setPersonas([]) })
    return () => { vivo = false }
  }, [despachoId])

  // Ctrl E: del marco, en la captura, como Ctrl K (no les llega a las pantallas).
  useEffect(() => {
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (!esCtrlE(e)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      setDeEntrada(false)
      setAbierta(true)
      setVuelta((n) => n + 1)
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [])

  const recargar = useCallback(() => setVuelta((n) => n + 1), [])
  const listaDe = useCallback((despacho: string): ListaSeleccion | 'error' | null => listasOtras[despacho] ?? null, [listasOtras])
  const pedirLista = useCallback((despacho: string) => {
    const clave = `${vuelta}:${despacho}`
    if (pidiendo.current.has(clave)) return
    pidiendo.current.add(clave)
    const guardar = (x: ListaSeleccion | 'error') => setOtras((o) => ({ vuelta, listas: { ...(o.vuelta === vuelta ? o.listas : {}), [despacho]: x } }))
    leer(despacho).then(guardar).catch((e: unknown) => {
      console.error('[selección] no se ha podido leer la lista del despacho', e)
      guardar('error')
    })
  }, [vuelta, leer])
  const elegir = empresas?.elegir
  const abrir = useCallback(async (e: EmpresaLista): Promise<string | null> => {
    const no = porQueNoSeAbre(e)
    if (no || !e.empresa) return no ?? AUN_NO
    await apuntarAbierta(e.empresa)
    if (e.cuenta === accountId && elegir) {
      const { empresa } = e
      setAbierta(false)
      irse(() => { elegir(empresa); recargar() })
      return null
    }
    try {
      await abrirEmpresa(e.cuenta ?? '', e.empresa, rutaConta('inicio'))
      return null
    } catch (x) {
      return x instanceof Error ? x.message : 'No se ha podido abrir esa empresa.'
    }
  }, [accountId, elegir, recargar])

  const fijar = useCallback(async (e: EmpresaLista) => {
    if (!e.empresa) return
    const id = e.empresa
    // Se ve al momento (en la lista de la base y en las de los otros despachos); si la base dice que no, vuelve como estaba.
    const poner = (fijada: boolean) => {
      const en = (l: ListaSeleccion): ListaSeleccion => ({ ...l, empresas: l.empresas.map((x) => (x.empresa === id ? { ...x, fijada } : x)) })
      setLista((l) => l && en(l))
      setOtras((o) => ({ ...o, listas: Object.fromEntries(Object.entries(o.listas).map(([k, l]) => [k, l === 'error' ? l : en(l)])) }))
    }
    poner(!e.fijada)
    estrellas.current.set(id, { fijada: !e.fijada, hasta: null })
    try {
      await fijarEmpresa(id, !e.fijada)
      estrellas.current.set(id, { fijada: !e.fijada, hasta: lecturas.current })
    } catch (x) {
      estrellas.current.delete(id)
      poner(e.fijada)
      throw x
    }
  }, [])

  const cerrarVentana = useCallback(() => setAbierta(false), [])
  // Cada vez que se abre, la lista se vuelve a leer: una empresa dada de alta hace un momento ya sale.
  const abrirVentana = useCallback(() => { setDeEntrada(false); setAbierta(true); setVuelta((n) => n + 1) }, [])
  const valor = useMemo<ValorSeleccion>(() => ({ abrirVentana, abierta, lista, error, recargar, abrir, fijar, personas, cuentas, listaDe, pedirLista }),
    [abrirVentana, abierta, lista, error, recargar, abrir, fijar, personas, cuentas, listaDe, pedirLista])

  return (
    <SeleccionContexto.Provider value={valor}>
      {children}
      {abierta && <VentanaSeleccion deEntrada={deEntrada} cerrar={cerrarVentana} />}
    </SeleccionContexto.Provider>
  )
}

/** El botón de las dos flechas, arriba (estado 2): abre la ventana. */
export function BotonCambiarEmpresa({ className = '' }: { className?: string }) {
  const sel = useSeleccionEmpresa()
  if (!sel) return null
  return (
    <button type="button" className={`e7-cambia ${className}`} data-prueba="cambiar-empresa" aria-haspopup="dialog" aria-expanded={sel.abierta}
      aria-keyshortcuts="Control+E" title="Cambiar de empresa (Ctrl E)" aria-label="Cambiar de empresa (Ctrl E)" onClick={sel.abrirVentana}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" /><path d="M4 3.5V8h4.5" /><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" /><path d="M20 20.5V16h-4.5" />
      </svg>
    </button>
  )
}

/** La ventana (en el móvil, la hoja con tarjetas). */
function VentanaSeleccion({ cerrar, deEntrada }: { cerrar: () => void; deEntrada: boolean }) {
  const sel = useSeleccionEmpresa()!
  const { userId, accountId } = useCuentaConta()
  const empresas = useEmpresasSiHay()
  const movil = useIsMobile()
  const abiertaId = empresas?.activa?.id ?? null
  const [busca, setBusca] = useState('')
  const [filtros, setFiltrosEstado] = useState<Filtros>(() => leerFiltros(userId))
  const setFiltros = (f: Filtros) => {
    setFiltrosEstado(f)
    try { window.localStorage.setItem(claveFiltros(userId), JSON.stringify(f)) } catch { /* sin almacén: no se recuerdan */ }
  }
  const lista = sel.lista
  // Varias cuentas: la pestaña elegida (de fábrica, la cuenta abierta o el despacho del que cuelga). Con una sola, la lista
  // de la base tal cual.
  const pestanas = useMemo(() => hacerPestanas(sel.cuentas, lista), [sel.cuentas, lista])
  const [vistaElegida, setVista] = useState<string | null>(null)
  const vista = vistaElegida ?? vistaDeFabrica(pestanas, accountId, lista)
  const que = queLista(vista, pestanas, lista)
  const cuentaVista = sel.cuentas.find((c) => c.account_id === vista) ?? null
  // La lista de la pestaña: la de la base; la de otro despacho (se lee al elegirla); o la de una cuenta sin despacho.
  const otra = que === 'despacho' && vista ? sel.listaDe(vista) : null
  const pedirLista = sel.pedirLista
  useEffect(() => { if (que === 'despacho' && vista) pedirLista(vista) }, [que, vista, pedirLista])
  const listaVista: ListaSeleccion | null = que === 'base' ? lista : que === 'despacho' ? (otra === 'error' ? null : otra) : lista
  const despacho = que === 'cuenta' ? null : listaVista?.despacho ?? null
  const conDespacho = !!despacho
  // Las personas del despacho de la pestaña (para el filtro de responsable): las del de la base ya están; las de otro, se leen.
  const [personasOtro, setPersonasOtro] = useState<{ id: string; personas: Persona[] } | null>(null)
  useEffect(() => {
    if (que !== 'despacho' || !vista || personasOtro?.id === vista) return
    let vivo = true
    leerResponsables(vista).then((p) => { if (vivo) setPersonasOtro({ id: vista, personas: p }) }).catch(() => { if (vivo) setPersonasOtro({ id: vista, personas: [] }) })
    return () => { vivo = false }
  }, [que, vista, personasOtro?.id])
  const personasSel = sel.personas
  const personas = useMemo(() => (que === 'despacho' ? (personasOtro?.id === vista ? personasOtro.personas : []) : personasSel),
    [que, personasOtro, vista, personasSel])
  const filasVista = useMemo(() => (que === 'cuenta' ? filasDeCuenta(cuentaVista, lista) : listaVista?.empresas ?? []),
    [que, cuentaVista, lista, listaVista])
  // E7b · Lo de ERP10 solo filtra si la lista lo trae (sin datos, sus filtros se ven apagados y no esconden nada).
  const conErp10 = useMemo(() => conDatosErp10(filasVista), [filasVista])
  // El responsable es de un despacho: en otra cuenta no filtra, y en otro despacho solo si la persona es de él.
  const filtrosVista = useMemo(() => {
    const r = filtros.responsable
    const vale = conDespacho && (r === null || r === 'sin' || personas.some((p) => p.id === r))
    const f = vale ? filtros : { ...filtros, responsable: null }
    return conErp10 ? f : { ...f, ...Object.fromEntries(FILTROS_ERP10.map((k) => [k, false])) }
  }, [conDespacho, filtros, personas, conErp10])
  // Lo buscado, sin hacer esperar al buscador: con 1.000 empresas la lista se rehace detrás de la tecla, no delante.
  const buscaLista = useDeferredValue(busca)
  const gs = useMemo(() => hacerGrupos(filasVista, buscaLista, filtrosVista, conDespacho).map((g) => (
    g.id === 'todas' && que === 'cuenta' && cuentaVista ? { ...g, titulo: `Todas las empresas de ${cuentaVista.nombre}` } : g
  )), [filasVista, buscaLista, filtrosVista, conDespacho, que, cuentaVista])
  // La estrella, donde la base la recuerda (las filas sacadas de mis_empresas no la traen: sin estrella).
  const conEstrella = que !== 'cuenta' || !lista?.despacho
  const verPestanas = conPestanas(pestanas)
  const filas = useMemo(() => enFila(gs), [gs])
  const [marcada, setMarcada] = useState<{ para: string; i: number } | null>(null)
  // Lo buscado, el de la tecla (no el diferido): si no, la marcada volvía a la primera DESPUÉS de moverse con las flechas
  // (el diferido llega más tarde que las flechas pulsadas justo después de borrar lo buscado).
  const clave = `${vista}|${busca}|${JSON.stringify(filtros)}|${listaVista || que === 'cuenta' ? 'si' : 'no'}`
  const i = marcada && marcada.para === clave ? marcada.i : marcadaAlEmpezar(gs)
  const fila = i >= 0 ? filas[i]?.fila ?? null : null
  const [aviso, setAviso] = useState<Aviso>(null)
  const [abriendo, setAbriendo] = useState(false)
  const [altaAbierta, setAltaAbierta] = useState(false)
  const busqueda = useRef<HTMLInputElement>(null)
  const rejilla = useRef<HTMLDivElement>(null)

  useEffect(() => { busqueda.current?.focus() }, [])
  // Esc cierra aunque el foco se haya ido de la ventana (p. ej. la estrella que se pulsó ya no está en su grupo).
  useEffect(() => {
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.activeElement && document.activeElement.closest('.e7-capa')) return
      e.preventDefault()
      cerrar()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [cerrar])

  const marcar = (n: number) => { setMarcada({ para: clave, i: n }); setAviso(null) }
  const abrirFila = async (n: number) => {
    const f = filas[n]?.fila
    if (!f || abriendo) return
    setAbriendo(true)
    const no = await sel.abrir(f)
    setAbriendo(false)
    if (no) setAviso({ tono: 'mal', texto: no })
  }
  const fijar = async (e: EmpresaLista) => {
    rejilla.current?.focus()
    try { await sel.fijar(e) } catch (x) { setAviso({ tono: 'mal', texto: x instanceof Error ? x.message : 'No se ha podido fijar.' }) }
  }
  const enOtraVentana = () => setAviso({ tono: 'mal', texto: `Abrir en otra ventana: ${AUN_NO}` })

  // Las teclas de la ventana. Las flechas y las páginas mueven también desde el buscador; F, con la rejilla elegida.
  function teclas(e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'Escape') { e.preventDefault(); cerrar(); return }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) { enOtraVentana(); return }
      void abrirFila(i)
      return
    }
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(e.key)) { e.preventDefault(); marcar(mover(i, filas.length, e.key)); return }
    const enBuscador = (e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT'
    if (!enBuscador && (e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey && fila && conEstrella) { e.preventDefault(); void fijar(fila) }
  }

  const elegirVista = (id: string) => { setVista(id); setAviso(null); busqueda.current?.focus() }
  // Una cuenta sin empresas en Sumied (solo Folvy): se abre la cuenta entera, como el desplegable de antes.
  const abrirCuentaSinEmpresas = async () => {
    if (!cuentaVista || abriendo) return
    setAbriendo(true)
    try { await abrirEmpresa(cuentaVista.account_id, null, rutaConta('inicio')) } catch (x) {
      setAbriendo(false)
      setAviso({ tono: 'mal', texto: x instanceof Error ? x.message : 'No se ha podido abrir esa cuenta.' })
    }
  }

  const cuenta = contador(filasVista, gs, buscaLista, filtrosVista)
  const linea10 = lineaErp10(despacho)
  const sinEmpresas = !!lista && que === 'cuenta' && !!cuentaVista && filasVista.length === 0
  const leyendo = que === 'despacho' ? !listaVista : !lista
  const errorLeer = que === 'despacho' ? (otra === 'error' ? 'vuelve a abrir la ventana para intentarlo otra vez.' : null) : sel.error
  const vacia: ReactNode = leyendo ? (errorLeer ? `No se ha podido leer la lista: ${errorLeer}` : 'Leyendo las empresas…')
    : sinEmpresas ? (
      <>
        {cuentaVista!.nombre} aún no tiene empresas en Sumied.<br />
        {cuentaVista!.account_id !== accountId && (
          <button type="button" className="e7-prim" data-prueba="abrir-cuenta" disabled={abriendo} onClick={() => void abrirCuentaSinEmpresas()}>
            {abriendo ? 'Abriendo…' : `Abrir ${cuentaVista!.nombre}`}
          </button>
        )}
      </>
    )
    : busca.trim() ? 'Ninguna empresa encaja con lo que buscas.' : 'No hay empresas con estos filtros.'
  const titulo = conDespacho ? despacho!.nombre : verPestanas ? cuentaVista?.nombre ?? null : null
  const cuentas = !verPestanas ? null : conDesplegable(pestanas)
    ? <DesplegableCuentas pestanas={pestanas} vista={vista} alElegir={elegirVista} movil={movil} />
    : <PestanasCuentas pestanas={pestanas} vista={vista} alElegir={elegirVista} movil={movil} />

  if (movil) {
    return (
      <div className="e7 e7-capa" data-movil="si" role="presentation">
        <section className="e7-hoja" role="dialog" aria-modal="true" aria-label="Selección de empresa" onKeyDown={teclas}>
          <div className="e7-cabm">
            <h1>Selección de empresa <small>{cuenta.n} {cuenta.texto}</small>
              <button type="button" aria-label="Cerrar" onClick={cerrar}><X aria-hidden="true" /></button></h1>
            <label className="e7-qm"><Search aria-hidden="true" />
              <input ref={busqueda} type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Código, nombre o NIF…" aria-label="Buscar empresa por código, nombre o NIF" />
            </label>
          </div>
          {cuentas}
          {aviso && <p className="e7-aviso" data-tono={aviso.tono} role="alert" style={{ margin: '6px 14px 0', whiteSpace: 'normal' }}>{aviso.texto}</p>}
          <ListaMovil grupos={gs} filas={filas} abiertaId={abiertaId} vacia={vacia} clave={clave} alAbrir={(n) => void abrirFila(n)} conErp10={conErp10} />
        </section>
      </div>
    )
  }

  return (
    <div className="e7 e7-capa" data-sin-empresa={deEntrada ? 'si' : 'no'} role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar() }}>
      <section className="e7-win" role="dialog" aria-modal="true" aria-label="Selección de empresa" data-prueba="seleccion-empresa" onKeyDown={teclas}>
        <header className="e7-wt">
          <span className="e7-ico" aria-hidden="true">S</span><h1>Selección de empresa</h1>{titulo && <span className="e7-chip">{titulo}</span>}
          <span className="e7-wbtns">
            <button type="button" aria-label="Minimizar" title={AUN_NO} aria-disabled="true"><Minus aria-hidden="true" /></button>
            <button type="button" aria-label="Maximizar" title={AUN_NO} aria-disabled="true"><Square aria-hidden="true" /></button>
            <button type="button" className="e7-cerrar" aria-label="Cerrar la selección de empresa" title="Cerrar (Esc)" onClick={cerrar}><X aria-hidden="true" /></button>
          </span>
        </header>
        {cuentas}
        <BarraFiltros busca={busca} alBuscar={setBusca} filtros={filtrosVista} alFiltrar={setFiltros} despacho={despacho}
          personas={personas} refBusca={busqueda} conErp10={conErp10} />
        <div className="e7-selw" ref={rejilla} tabIndex={-1}>
          <Rejilla grupos={gs} marcada={i} busca={buscaLista} abiertaId={abiertaId} alMarcar={(n) => { marcar(n); rejilla.current?.focus() }}
            alAbrir={(n) => void abrirFila(n)} alFijar={conEstrella ? (e) => void fijar(e) : undefined} vacia={vacia} conErp10={conErp10} />
        </div>
        <div className="e7-selpie">
          <Contador n={cuenta.n} texto={cuenta.texto} />
          {aviso && <span className="e7-aviso" data-tono={aviso.tono} role="alert">{aviso.texto}</span>}
          <span className="e7-elegida">{fila ? <>Elegida: <b>{rotulo(fila)}</b></> : null}</span>
          <button type="button" className="e7-btn" aria-disabled="true" title={`Abrir en otra ventana: ${AUN_NO}`} onClick={enOtraVentana}>
            <ExternalLink aria-hidden="true" />En otra ventana <kbd>Ctrl Intro</kbd>
          </button>
          <button type="button" className="e7-btn" onClick={cerrar}>Cancelar <kbd>Esc</kbd></button>
          <button type="button" className="e7-prim" disabled={!fila || abriendo} onClick={() => void abrirFila(i)}>{abriendo ? 'Abriendo…' : 'Abrir'} <kbd>Intro</kbd></button>
        </div>
        {altaAbierta && despacho && <AltaErp10 despacho={despacho.id} nombreDespacho={despacho.nombre} cerrar={() => setAltaAbierta(false)} alAcabar={sel.recargar} />}
        <div className="e7-st">
          {TECLAS.map(([k, t]) => <span key={k}><kbd>{k}</kbd> {t}</span>)}
          <span>Doble clic también abre, como en ERP10</span>
          <span><span className="e7-mejora">mejora</span> = no está en ERP10</span>
          <span className="e7-der" style={{ display: 'inline-flex', gap: 14 }}>
            {linea10 && <span className="e7-sync" data-apagado={linea10.apagada ? 'si' : 'no'} data-prueba="al-dia-erp10"
              title={linea10.apagada ? 'Se conecta y se lee en Despacho › Empresas.' : undefined}>{linea10.texto}</span>}
            {/* Con «vienen de ERP10», las empresas se dan de alta allí: aquí, apagado con su porqué. */}
            {despacho?.empresasDe === 'erp10'
              ? (despacho.administrador && despacho.erp10Conexion
                ? <button type="button" className="e7-lk" data-prueba="dar-de-alta-erp10" aria-expanded={altaAbierta} onClick={() => setAltaAbierta((x) => !x)}>+ Dar de alta desde ERP10</button>
                : <span className="e7-sync" data-apagado="si" data-prueba="dar-de-alta-erp10-apagado"
                    title={!despacho.administrador ? 'Lo da de alta el administrador del despacho.' : 'Antes, pon las claves en Despacho › Empresas › «Conexión con ERP10».'}>+ Dar de alta desde ERP10</span>)
              : <Link to={rutaAltaEmpresa()} className="e7-lk" onClick={cerrar}>+ Dar de alta otra empresa</Link>}
          </span>
        </div>
      </section>
    </div>
  )
}

/** Las tarjetas del móvil (estado 5). E7a2: de 60 en 60; al llegar abajo salen las siguientes (todas existen: el contador las cuenta). */
const TARJETAS = 60
function ListaMovil({ grupos, filas, abiertaId, vacia, clave, alAbrir, conErp10 = false }: {
  grupos: Grupo[]
  filas: { grupo: Grupo['id']; fila: EmpresaLista }[]
  abiertaId: string | null
  vacia: ReactNode
  clave: string
  alAbrir: (n: number) => void
  conErp10?: boolean
}) {
  const [cuantas, setCuantas] = useState({ clave, n: TARJETAS })
  const n = cuantas.clave === clave ? cuantas.n : TARJETAS
  const fin = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = fin.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) setCuantas({ clave, n: n + TARJETAS }) }, { rootMargin: '400px' })
    io.observe(el)
    return () => io.disconnect()
  }, [clave, n])
  // Los grupos, cortados para que entre todos no pasen de n tarjetas.
  const cortados = grupos.reduce<{ g: Grupo; estas: EmpresaLista[] }[]>((out, g) => {
    const ya = out.reduce((k, x) => k + x.estas.length, 0)
    return ya >= n ? out : [...out, { g, estas: g.filas.slice(0, n - ya) }]
  }, [])
  return (
    <div className="e7-lm" aria-label="Empresas">
      {filas.length === 0 && <div className="e7-vacia">{vacia}</div>}
      {cortados.map(({ g, estas }) => {
        return (
          <div key={g.id} role="group" aria-label={g.titulo || 'Encontradas'} style={{ display: 'contents' }}>
            {g.titulo && <h2>{g.titulo === 'Últimas que has abierto' ? 'Últimas' : g.titulo}</h2>}
            {estas.map((e) => (
              <button key={`${g.id}:${e.empresa ?? e.registro}`} type="button" className="e7-it" data-prueba="fila-empresa" aria-current={(!!e.empresa && e.empresa === abiertaId) || undefined}
                aria-label={rotulo(e)} onClick={() => alAbrir(filas.findIndex((x) => x.fila === e && x.grupo === g.id))}>
                <span className="e7-l1">{e.codigo && <span className="e7-mono">{e.codigo}</span>}<span className="e7-n">{e.nombre}</span>
                  {conErp10 && (e.empresa ? <span className="e7-aqui" style={{ marginLeft: 'auto', fontSize: 10.5 }}>Aquí</span> : <span className="e7-no10" style={{ marginLeft: 'auto', fontSize: 10.5 }}>Solo en ERP10</span>)}</span>
                <span className="e7-l2">{[e.nif, e.poblacion, e.erp10?.contabilidad ? CONTABILIDAD[e.erp10.contabilidad] : null].filter(Boolean).join(' · ') || '—'}</span>
              </button>
            ))}
          </div>
        )
      })}
      {n < filas.length && <div ref={fin} className="e7-vacia" style={{ padding: 10 }}>Cargando más empresas… ({n} de {filas.length})</div>}
    </div>
  )
}
