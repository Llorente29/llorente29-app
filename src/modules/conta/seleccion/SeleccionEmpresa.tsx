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
// En el móvil, la misma lista en tarjetas (estado 5).

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ExternalLink, Minus, Search, Square, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { rutaAltaEmpresa, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { abrirEmpresa } from '@/modules/multitenancy/services/empresasService'
import { useMisEmpresas } from '@/modules/multitenancy/hooks/useMisEmpresas'
import { useIsMobile } from '@/shell/useIsMobile'
import { apuntarAbierta, fijarEmpresa, leerResponsables, leerSeleccion, type Persona } from '@/modules/conta/services/seleccionEmpresaService'
import { SeleccionContexto, esCtrlE, useSeleccionEmpresa, type ValorSeleccion } from './contexto'
import {
  AUN_NO, FILTROS_DE_FABRICA, conPestanas, contador, enFila, esLaDeLaBase, filasDeLaVista, grupos as hacerGrupos, marcadaAlEmpezar,
  mover, pestanas as hacerPestanas, porQueNoSeAbre, rotulo, TECLAS, vistaDeFabrica, type EmpresaLista, type Filtros, type ListaSeleccion,
} from './modelo'
import { BarraFiltros, Contador, PestanasCuentas, Rejilla } from './piezas'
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
    return { noActivas: o.noActivas === true, responsable: typeof o.responsable === 'string' ? o.responsable : null }
  } catch { return FILTROS_DE_FABRICA }
}

/** Envuelve el marco (MarcoSegun): la ventana, su tecla y la lista que comparten la ventana y Despacho › Empresas. */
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

  useEffect(() => {
    if (!userId) return
    let vivo = true
    leerSeleccion()
      .then((l) => {
        if (!vivo) return
        setLista(l); setError(null)
      })
      .catch((e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [userId, accountId, vuelta])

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
  const elegir = empresas?.elegir
  const abrir = useCallback(async (e: EmpresaLista): Promise<string | null> => {
    const no = porQueNoSeAbre(e)
    if (no || !e.empresa) return no ?? AUN_NO
    await apuntarAbierta(e.empresa)
    if (e.cuenta === accountId && elegir) {
      elegir(e.empresa)
      setAbierta(false)
      recargar()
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
    // Se ve al momento; si la base dice que no, vuelve como estaba.
    setLista((l) => l && { ...l, empresas: l.empresas.map((x) => (x.empresa === id ? { ...x, fijada: !e.fijada } : x)) })
    try { await fijarEmpresa(id, !e.fijada) } catch (x) {
      setLista((l) => l && { ...l, empresas: l.empresas.map((y) => (y.empresa === id ? { ...y, fijada: e.fijada } : y)) })
      throw x
    }
  }, [])

  const cerrarVentana = useCallback(() => setAbierta(false), [])
  // Cada vez que se abre, la lista se vuelve a leer: una empresa dada de alta hace un momento ya sale.
  const abrirVentana = useCallback(() => { setDeEntrada(false); setAbierta(true); setVuelta((n) => n + 1) }, [])
  const valor = useMemo<ValorSeleccion>(() => ({ abrirVentana, abierta, lista, error, recargar, abrir, fijar, personas, cuentas }),
    [abrirVentana, abierta, lista, error, recargar, abrir, fijar, personas, cuentas])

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
  // Varias cuentas: la pestaña elegida (de fábrica, la cuenta abierta). Con una sola, la lista de la base tal cual.
  const [vistaElegida, setVista] = useState<string | null>(null)
  const vista = vistaElegida ?? vistaDeFabrica(sel.cuentas, accountId, lista)
  const deLaBase = esLaDeLaBase(vista, sel.cuentas, lista)
  const cuentaVista = sel.cuentas.find((c) => c.account_id === vista) ?? null
  const despacho = deLaBase ? lista?.despacho ?? null : null
  const conDespacho = !!despacho
  // El responsable es del despacho: en otra cuenta no filtra.
  const filtrosVista = useMemo(() => (conDespacho ? filtros : { ...filtros, responsable: null }), [conDespacho, filtros])
  const filasVista = useMemo(() => filasDeLaVista(vista, sel.cuentas, lista), [vista, sel.cuentas, lista])
  const gs = useMemo(() => hacerGrupos(filasVista, busca, filtrosVista, conDespacho).map((g) => (
    g.id === 'todas' && !deLaBase && cuentaVista ? { ...g, titulo: `Todas las empresas de ${cuentaVista.nombre}` } : g
  )), [filasVista, busca, filtrosVista, conDespacho, deLaBase, cuentaVista])
  // La estrella, donde la base la recuerda (las filas sacadas de mis_empresas no la traen: sin estrella).
  const conEstrella = deLaBase || !lista?.despacho
  const pestanas = useMemo(() => (conPestanas(sel.cuentas) ? hacerPestanas(sel.cuentas, lista) : []), [sel.cuentas, lista])
  const filas = useMemo(() => enFila(gs), [gs])
  const [marcada, setMarcada] = useState<{ para: string; i: number } | null>(null)
  const clave = `${vista}|${busca}|${JSON.stringify(filtros)}|${lista ? 'si' : 'no'}`
  const i = marcada && marcada.para === clave ? marcada.i : marcadaAlEmpezar(gs)
  const fila = i >= 0 ? filas[i]?.fila ?? null : null
  const [aviso, setAviso] = useState<Aviso>(null)
  const [abriendo, setAbriendo] = useState(false)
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
  useEffect(() => {
    rejilla.current?.querySelector(`tr[data-fila="${i}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [i])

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

  const cuenta = contador(filasVista, gs, busca, filtrosVista)
  const sinEmpresas = !!lista && !deLaBase && !!cuentaVista && filasVista.length === 0
  const vacia: ReactNode = !lista ? (sel.error ? `No se ha podido leer la lista: ${sel.error}` : 'Leyendo las empresas…')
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
  const titulo = conDespacho ? despacho!.nombre : pestanas.length ? cuentaVista?.nombre ?? null : null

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
          {pestanas.length > 0 && <PestanasCuentas pestanas={pestanas} vista={vista} alElegir={elegirVista} movil />}
          {aviso && <p className="e7-aviso" data-tono={aviso.tono} role="alert" style={{ margin: '6px 14px 0', whiteSpace: 'normal' }}>{aviso.texto}</p>}
          <div className="e7-lm" aria-label="Empresas">
            {filas.length === 0 && <div className="e7-vacia">{vacia}</div>}
            {gs.map((g) => (
              <div key={g.id} role="group" aria-label={g.titulo || 'Encontradas'} style={{ display: 'contents' }}>
                {g.titulo && <h2>{g.titulo === 'Últimas que has abierto' ? 'Últimas' : g.titulo}</h2>}
                {g.filas.map((e) => (
                  <button key={`${g.id}:${e.empresa ?? e.registro}`} type="button" className="e7-it" data-prueba="fila-empresa" aria-current={e.empresa === abiertaId || undefined}
                    aria-label={rotulo(e)} onClick={() => void abrirFila(filas.findIndex((x) => x.fila === e && x.grupo === g.id))}>
                    <span className="e7-l1">{e.codigo && <span className="e7-mono">{e.codigo}</span>}<span className="e7-n">{e.nombre}</span></span>
                    <span className="e7-l2">{[e.nif, e.poblacion].filter(Boolean).join(' · ') || '—'}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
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
        {pestanas.length > 0 && <PestanasCuentas pestanas={pestanas} vista={vista} alElegir={elegirVista} />}
        <BarraFiltros busca={busca} alBuscar={setBusca} filtros={filtros} alFiltrar={setFiltros} despacho={despacho}
          personas={sel.personas} refBusca={busqueda} />
        <div className="e7-selw" ref={rejilla} tabIndex={-1}>
          <Rejilla grupos={gs} marcada={i} busca={busca} abiertaId={abiertaId} alMarcar={(n) => { marcar(n); rejilla.current?.focus() }}
            alAbrir={(n) => void abrirFila(n)} alFijar={conEstrella ? (e) => void fijar(e) : undefined} vacia={vacia} />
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
        <div className="e7-st">
          {TECLAS.map(([k, t]) => <span key={k}><kbd>{k}</kbd> {t}</span>)}
          <span>Doble clic también abre, como en ERP10</span>
          <span><span className="e7-mejora">mejora</span> = no está en ERP10</span>
          <span className="e7-der" style={{ display: 'inline-flex', gap: 14 }}>
            {despacho?.empresasDe === 'erp10' && <span className="e7-sync" data-apagado="si" title={AUN_NO}>Leer la lista de ERP10: {AUN_NO.toLowerCase().replace('sumied', 'Sumied')}</span>}
            {/* Con «vienen de ERP10», las empresas se dan de alta allí: aquí, apagado con su porqué. */}
            {despacho?.empresasDe === 'erp10'
              ? <span className="e7-sync" data-apagado="si" title="Las empresas del despacho vienen de ERP10: se dan de alta allí.">+ Dar de alta otra empresa</span>
              : <Link to={rutaAltaEmpresa()} className="e7-lk" onClick={cerrar}>+ Dar de alta otra empresa</Link>}
          </span>
        </div>
      </section>
    </div>
  )
}
