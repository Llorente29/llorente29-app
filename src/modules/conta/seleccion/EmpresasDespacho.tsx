// src/modules/conta/seleccion/EmpresasDespacho.tsx
//
// E7a · Despacho › Empresas (maqueta E7, estado 3): la lista de las empresas del despacho, la misma de «Selección de
// empresa», con su ficha a la derecha:
//   · «Lleva su contabilidad en Sumied» y su ejercicio abierto;
//   · los datos del despacho (NIF, población, provincia, situación);
//   · lo que le lleva el despacho (Laboral, Contabilidad…): viene de ERP10, apagado hasta la E7b;
//   · En Sumied: desde cuándo lleva aquí la contabilidad, «Tiene su propia cuenta en Sumied · Cambiar», el responsable
//     (editable, dato nuevo de Sumied), lo pendiente (apagado) y la última vez que se abrió y quién.
// Arriba, la barra: Abrir; «En otra ventana», «Traer de ERP10», «Leer la lista de ERP10 ahora», Imprimir y Exportar a
// Excel, apagados con «Aún no está en Sumied»; y el ajuste del despacho, «Las empresas vienen de ERP10 / se llevan en
// Sumied» (lo cambia su administrador).
// Sin despacho (quien lleva solo su contabilidad): sus empresas, con la misma ficha sin lo del despacho.
// E7b (09/12): con «vienen de ERP10», «Leer la lista de ERP10 ahora» (encendido con la conexión; lo pulsa el
// administrador) y, a la derecha, «Al día con ERP10 · hace N min», que para el administrador abre «Conexión con ERP10»
// (las cuatro claves del despacho, al Vault, y «Probar»). En la ficha, lo que le lleva el despacho, su alta y su baja.

import { useDeferredValue, useLayoutEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { Check, Download, ExternalLink, FileText, KeyRound, Printer, RefreshCw, Upload, X } from 'lucide-react'
import { AltaErp10 } from './AltaErp10'
import { LaboralCegid } from './LaboralCegid'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { CLAVES_LISTA, guardarClavesLista, leerConexionLista, leerListaErp10, probarLista, type ClaveLista, type ConexionLista } from '@/modules/conta/services/erp10ListaService'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { useVentanaDeTrabajo } from '@/modules/conta/nucleo/ventanas/contexto'
import { useMisEmpresas } from '@/modules/multitenancy/hooks/useMisEmpresas'
import { enlazarEmpresa, ponerEmpresasDe, ponerResponsable } from '@/modules/conta/services/seleccionEmpresaService'
import {
  AUN_NO, CONTABILIDAD, FILTROS_DE_FABRICA, conDatosErp10, contador, cuando, enFila, fecha, grupos as hacerGrupos, iniciales, lineaErp10, mover, porQueNoSeAbre,
  type Despacho, type EmpresaLista, type Filtros,
} from './modelo'
import { usePideAlCliente } from '@/modules/conta/crm/useCrmEnElMenu'
import { NexoDelCliente } from '@/modules/conta/cinta360/NexoDelCliente'
import { BarraFiltros, Contador, Rejilla } from './piezas'
import { useSeleccionEmpresa } from './contexto'
import './seleccion.css'

type Aviso = { tono: 'bien' | 'mal'; texto: string } | null

function Apagado({ icono, texto }: { icono: React.ReactNode; texto: string }) {
  return <button type="button" className="e7-tbtn" aria-disabled="true" title={`${texto}: ${AUN_NO}`}>{icono}{texto}</button>
}

export default function EmpresasDespacho() {
  const sel = useSeleccionEmpresa()
  const empresas = useEmpresasSiHay()
  const ventana = useVentanaDeTrabajo()
  const tamano = ventana?.tamano
  // Como la maqueta: la ventana ancha (la lista y la ficha de 352 px), todo el alto de la zona de trabajo.
  useLayoutEffect(() => tamano?.({ w: 1240, h: 2000 }), [tamano])
  const abiertaId = empresas?.activa?.id ?? null
  const lista = sel?.lista ?? null
  const despacho = lista?.despacho ?? null
  const [busca, setBusca] = useState('')
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_DE_FABRICA)
  // E7a2: con 1.000 empresas la lista se rehace detrás de la tecla, sin hacer esperar al buscador.
  const buscaLista = useDeferredValue(busca)
  const gs = useMemo(() => hacerGrupos(lista?.empresas ?? [], buscaLista, filtros, !!despacho).filter((g) => g.id === 'todas' || g.id === 'encontradas'),
    [lista, buscaLista, filtros, despacho])
  const filas = useMemo(() => enFila(gs), [gs])
  const [elegida, setElegida] = useState<string | null>(null)
  const iBuscada = filas.findIndex((x) => x.fila.empresa === elegida || x.fila.registro === elegida)
  const i = iBuscada >= 0 ? iBuscada : filas.findIndex((x) => !!x.fila.empresa && x.fila.empresa === abiertaId) >= 0 ? filas.findIndex((x) => !!x.fila.empresa && x.fila.empresa === abiertaId) : (filas.length ? 0 : -1)
  const fila = i >= 0 ? filas[i].fila : null
  const [aviso, setAviso] = useState<Aviso>(null)
  const conErp10 = useMemo(() => conDatosErp10(lista?.empresas ?? []), [lista])
  const [conexionAbierta, setConexionAbierta] = useState(false)
  // ALT5 · «Traer a Sumied» en una fila «Solo en ERP10»: el código con el que se abre «Dar de alta desde ERP10».
  const [altaCodigo, setAltaCodigo] = useState<string | null>(null)
  const [leyendo10, setLeyendo10] = useState(false)
  const linea10 = lineaErp10(despacho, new Date(), false)
  // «Leer la lista de ERP10 ahora»: con la conexión y siendo su administrador. Confirma o falla en pantalla (regla 8).
  const porQueNoLee = !despacho ? null : !despacho.administrador ? 'Lo pulsa el administrador del despacho.'
    : !despacho.erp10Conexion ? 'Antes, pon las claves en «Conexión con ERP10».' : null
  const leer10 = async () => {
    if (!despacho || porQueNoLee || leyendo10) return
    setLeyendo10(true)
    setAviso({ tono: 'bien', texto: 'Leyendo la lista de ERP10…' })
    try { setAviso({ tono: 'bien', texto: await leerListaErp10(despacho.id) }); sel?.recargar() } catch (x) {
      setAviso({ tono: 'mal', texto: x instanceof Error ? x.message : 'No se ha podido leer la lista de ERP10.' })
    } finally { setLeyendo10(false) }
  }

  const marcar = (n: number) => { const f = filas[n]?.fila; if (f) { setElegida(f.empresa ?? f.registro); setAviso(null) } }
  const abrir = async (f: EmpresaLista | null) => {
    if (!f || !sel) return
    const no = await sel.abrir(f)
    if (no) setAviso({ tono: 'mal', texto: no })
  }
  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(e.key)) { e.preventDefault(); marcar(mover(i, filas.length, e.key)); return }
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'SELECT' && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); void abrir(fila) }
  }

  const cuenta = contador(lista?.empresas ?? [], gs, buscaLista, filtros)
  if (!sel) return <div className="e7"><p className="e7-vacia">Esta pantalla va dentro de Sumied.</p></div>
  return (
    <div className="e7 e7-mantw" data-prueba="empresas-despacho" onKeyDown={teclas}>
      <div className="e7-tb" role="toolbar" aria-label="Barra de Empresas">
        <button type="button" className="e7-tbtn e7-g" disabled={!fila} onClick={() => void abrir(fila)}><FileText aria-hidden="true" />Abrir</button>
        <Apagado icono={<ExternalLink aria-hidden="true" />} texto="En otra ventana" />
        <Apagado icono={<Download aria-hidden="true" />} texto="Traer de ERP10" />
        <span className="e7-tsep" aria-hidden="true" />
        {despacho?.empresasDe === 'erp10' && (
          <>
            <button type="button" className="e7-tbtn" data-prueba="leer-lista-erp10" aria-disabled={!!porQueNoLee || leyendo10 || undefined}
              title={porQueNoLee ?? 'Trae de ERP10 la lista de empresas del despacho: las nuevas, los cambios y las bajas. No borra nada.'} onClick={() => void leer10()}>
              <RefreshCw aria-hidden="true" className={leyendo10 ? 'animate-spin' : undefined} />{leyendo10 ? 'Leyendo la lista…' : 'Leer la lista de ERP10 ahora'}
            </button>
          </>
        )}
        <Apagado icono={<Printer aria-hidden="true" />} texto="Imprimir" />
        <Apagado icono={<Upload aria-hidden="true" />} texto="Exportar a Excel" />
        {aviso && <span className="e7-aviso" data-tono={aviso.tono} role="alert" style={{ marginLeft: 10 }} title={aviso.texto}>{aviso.texto}</span>}
        <span className="e7-der" style={{ display: 'inline-flex', alignItems: 'center', gap: 14 }}>
          {/* La línea de ERP10 es también la puerta de «Conexión con ERP10» (para su administrador): sin conectar, se pulsa ahí. */}
          {linea10 && (despacho?.administrador
            ? <button type="button" className="e7-sync e7-sync-btn" data-apagado={linea10.apagada ? 'si' : 'no'} data-prueba="conexion-erp10" aria-expanded={conexionAbierta}
                aria-label={`Conexión con ERP10 · ${linea10.texto}`} title="Conexión con ERP10: las claves y «Probar»" onClick={() => setConexionAbierta((x) => !x)}>
                <span data-prueba="al-dia-erp10">{linea10.texto}</span><KeyRound aria-hidden="true" />
              </button>
            : <span className="e7-sync" data-apagado={linea10.apagada ? 'si' : 'no'} data-prueba="al-dia-erp10">{linea10.texto}</span>)}
          {despacho && <AjusteDespacho key={despacho.empresasDe} id={despacho.id} de={despacho.empresasDe} administrador={despacho.administrador} recargar={sel.recargar} avisar={setAviso} />}
        </span>
      </div>
      {altaCodigo !== null && despacho && <AltaErp10 key={altaCodigo} despacho={despacho.id} nombreDespacho={despacho.nombre} codigoInicial={altaCodigo} cerrar={() => setAltaCodigo(null)} alAcabar={sel.recargar} />}
      {conexionAbierta && despacho && <ConexionErp10Despacho despacho={despacho} empresas={sel.lista?.empresas ?? []} cerrar={() => setConexionAbierta(false)} recargar={sel.recargar} />}
      <div className="e7-mant">
        <div className="e7-izq">
          <BarraFiltros busca={busca} alBuscar={setBusca} filtros={filtros} alFiltrar={setFiltros} despacho={despacho} personas={sel.personas} compacta conErp10={conErp10} />
          <div className="e7-selw">
            <Rejilla grupos={gs} marcada={i} busca={buscaLista} abiertaId={abiertaId} corta alMarcar={marcar} alAbrir={(n) => void abrir(filas[n]?.fila ?? null)}
              alFijar={(e) => { void sel.fijar(e).catch((x: unknown) => setAviso({ tono: 'mal', texto: x instanceof Error ? x.message : 'No se ha podido fijar.' })) }}
              vacia={!lista ? (sel.error ? `No se ha podido leer la lista: ${sel.error}` : 'Leyendo las empresas…') : 'Ninguna empresa encaja con lo que buscas.'} conErp10={conErp10} />
          </div>
        </div>
        {fila ? <Ficha e={fila} despachoId={despacho?.id ?? null} abrir={() => void abrir(fila)} avisar={setAviso}
          traer={despacho?.administrador && despacho.erp10Conexion && despacho.empresasDe === 'erp10' && !fila.empresa && fila.codigo ? () => setAltaCodigo(String(fila.codigo)) : undefined} /> : <div className="e7-fich" />}
      </div>
      <div className="e7-st">
        <span><kbd>↑ ↓</kbd> moverse</span><span><kbd>Intro</kbd> abre</span>
        <span><Contador n={cuenta.n} texto={cuenta.texto} /></span>
        <span className="e7-der">Despacho › Empresas</span>
      </div>
    </div>
  )
}

/** «Las empresas vienen de ERP10 / se llevan en Sumied»: lo ve todo el despacho, lo cambia su administrador. */
function AjusteDespacho({ id, de, administrador, recargar, avisar }: {
  id: string; de: 'erp10' | 'sumied'; administrador: boolean; recargar: () => void; avisar: (a: Aviso) => void
}) {
  const [valor, setValor] = useState(de)
  const [guardando, setGuardando] = useState(false)
  const cambiar = async (v: 'erp10' | 'sumied') => {
    setValor(v); setGuardando(true)
    try { avisar({ tono: 'bien', texto: await ponerEmpresasDe(id, v) }); recargar() } catch (x) {
      setValor(de); avisar({ tono: 'mal', texto: x instanceof Error ? x.message : 'No se ha podido guardar.' })
    } finally { setGuardando(false) }
  }
  return (
    <label className="e7-sync" style={{ gap: 8 }} title={administrador ? undefined : 'Lo cambia el administrador del despacho.'}>
      Las empresas
      <select className="e7-dd-sel" value={valor} disabled={!administrador || guardando} aria-label="De dónde vienen las empresas del despacho"
        onChange={(e) => void cambiar(e.target.value === 'erp10' ? 'erp10' : 'sumied')}>
        <option value="erp10">vienen de ERP10</option>
        <option value="sumied">se llevan en Sumied</option>
      </select>
    </label>
  )
}

function Ficha({ e, despachoId, abrir, avisar, traer }: { e: EmpresaLista; despachoId: string | null; abrir: () => void; avisar: (a: Aviso) => void; traer?: () => void }) {
  const sel = useSeleccionEmpresa()!
  const propia = !!despachoId && !!e.cuenta && e.cuenta !== despachoId
  const noSeAbre = porQueNoSeAbre(e)
  const conNexo = usePideAlCliente()
  return (
    <aside className="e7-fich" aria-label={`Ficha de ${e.nombre}`} data-prueba="ficha-empresa">
      <h2>{e.nombre}<small>{[e.codigo ? `[${e.codigo}]` : null, e.nif].filter(Boolean).join(' · ') || '—'}</small></h2>
      {e.empresa
        ? <div className="e7-okline"><Check aria-hidden="true" />Lleva su contabilidad en Sumied{e.ejercicioAbierto ? ` · Ejercicio ${e.ejercicioAbierto} abierto` : ''}</div>
        : <div className="e7-okline" data-tono="gris"><Check aria-hidden="true" />Aún no lleva su contabilidad en Sumied</div>}
      <div className="e7-caja">
        <h3>Datos {despachoId ? 'del despacho' : 'de la empresa'}{e.erp10 && <span className="e7-de10">vienen de ERP10</span>}</h3>
        <div className="e7-dentro"><dl className="e7-dl">
          <dt>N.I.F.</dt><dd className="e7-mono">{e.nif ?? '—'}</dd>
          <dt>Población</dt><dd>{e.poblacion ?? '—'}</dd>
          <dt>Provincia</dt><dd>{e.provincia ?? '—'}</dd>
          {e.erp10 && <><dt>Alta en el despacho</dt><dd className="e7-mono">{fecha(e.erp10.alta) || '—'}</dd></>}
          <dt>Situación</dt><dd data-prueba="situacion">{situacion(e)}</dd>
        </dl></div>
      </div>
      {despachoId && (
        <div className="e7-caja">
          <h3>Lo que le lleva el despacho <span className="e7-de10">vienen de ERP10</span></h3>
          <div className="e7-dentro">
            {e.erp10 ? (
              <div className="e7-serv" data-prueba="servicios">
                <span>Laboral</span><SiNo si={e.erp10.laboral} />
                <span>Contabilidad</span>{e.erp10.contabilidad ? <span>{CONTABILIDAD[e.erp10.contabilidad]}</span> : <span className="e7-no">No</span>}
                <span>Obligaciones</span><SiNo si={e.erp10.obligaciones} />
                <span>{e.erp10.facturacion && !e.erp10.facturacionServicios ? 'Facturación (gestión comercial)' : 'Facturación de servicios'}</span><SiNo si={e.erp10.facturacion} />
                <span>Renta</span><SiNo si={e.erp10.renta} />
              </div>
            ) : <p className="e7-gris" style={{ margin: 0, fontSize: 12 }}>Laboral, contabilidad, obligaciones, facturación y renta: llegan al leer la lista de ERP10.</p>}
          </div>
        </div>
      )}
      <div className="e7-caja">
        <h3>En Sumied</h3>
        <div className="e7-dentro"><dl className="e7-dl">
          <dt>Contabilidad aquí</dt><dd>{e.empresa ? (e.contabilidadDesde ? `Sí, desde ${fecha(e.contabilidadDesde)}` : 'Sí') : 'No'}</dd>
          {despachoId && (
            <>
              <dt>Tiene su propia cuenta en Sumied</dt>
              <dd><CuentaPropia key={`c:${e.empresa}`} e={e} propia={propia} despachoId={despachoId} avisar={avisar} /></dd>
              <dt>Responsable <span className="e7-mejora">mejora</span></dt>
              <dd><Responsable key={`r:${e.empresa}`} e={e} despachoId={despachoId} avisar={avisar} /></dd>
            </>
          )}
          <dt>Pendiente <span className="e7-mejora">mejora</span></dt><dd className="e7-gris">{AUN_NO}</dd>
          <dt>Última vez abierta</dt><dd>{e.ultimaEn ? `${cuando(e.ultimaEn)} · ${e.ultimaQuien ?? ''}` : '—'}</dd>
        </dl></div>
      </div>
      {/* 26/12 · Quién espera respuesta, sus tareas y el último contacto: lo mismo que el panel de Nexo de la empresa. */}
      {conNexo && despachoId && e.empresa && <div className="c360-apretada"><NexoDelCliente key={e.empresa} cuenta={despachoId} companyId={e.empresa} /></div>}
      <div className="e7-acc">
        <button type="button" className="e7-prim" disabled={!!noSeAbre} title={noSeAbre ?? undefined} onClick={abrir}>Abrir esta empresa <kbd>Intro</kbd></button>
        <button type="button" className="e7-btn" aria-disabled="true" title={`Abrir en otra ventana: ${AUN_NO}`}><ExternalLink aria-hidden="true" />En otra ventana</button>
        {traer && <button type="button" className="e7-prim" data-prueba="traer-a-sumied" onClick={traer}><Download aria-hidden="true" />Traer a Sumied</button>}
      </div>
      {noSeAbre && <p className="e7-gris" style={{ margin: 0, fontSize: 12 }}>{noSeAbre}</p>}
      {sel.error && <p className="e7-aviso" data-tono="mal" role="alert">{sel.error}</p>}
    </aside>
  )
}

const SiNo = ({ si }: { si: boolean }) => <span className={si ? 'e7-si' : 'e7-no'}>{si ? 'Sí' : 'No'}</span>

/** «Activa, sin fecha de baja», «De baja desde 01/01/2020» o «Ya no está en ERP10 (desde 09/12/2026)». */
function situacion(e: EmpresaLista): string {
  if (e.faltaEnErp10) return `Ya no está en ERP10 (desde ${fecha(e.faltaEnErp10)})`
  const baja = e.erp10?.baja ?? null
  if (baja && baja <= new Date().toISOString().slice(0, 10)) return `De baja desde ${fecha(baja)}`
  if (!e.activa) return 'No activa'
  if (!e.erp10) return 'Activa'
  return baja ? `Activa, de baja el ${fecha(baja)}` : 'Activa, sin fecha de baja'
}

/**
 * E7b · «Conexión con ERP10» del despacho: las cuatro claves (al Vault; no se vuelven a enseñar), «Probar» y lo que dice.
 * Solo el administrador del despacho la abre.
 */
function ConexionErp10Despacho({ despacho, empresas, cerrar, recargar }: { despacho: Despacho; empresas: readonly EmpresaLista[]; cerrar: () => void; recargar: () => void }) {
  const { userName } = useCuentaConta()
  const [conexion, setConexion] = useState<ConexionLista | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [claves, setClaves] = useState<Record<ClaveLista, string>>({ client_id: '', client_secret: '', username: '', password: '' })
  const [cambiar, setCambiar] = useState(false)
  const [haciendo, setHaciendo] = useState<string | null>(null)
  const [dicho, setDicho] = useState<{ ok: boolean; texto: string } | null>(null)
  const [vuelta, setVuelta] = useState(0)
  useLayoutEffect(() => {
    let vivo = true
    leerConexionLista(despacho.id).then((c) => { if (vivo) { setConexion(c); setError(null) } })
      .catch((x: unknown) => { if (vivo) setError(x instanceof Error ? x.message : String(x)) })
    return () => { vivo = false }
  }, [despacho.id, vuelta])
  const pide = !!conexion && (!conexion.conClaves || cambiar)
  const guardar = async () => {
    if (!conexion) return
    setHaciendo('guardar'); setDicho(null)
    try {
      setDicho({ ok: true, texto: await guardarClavesLista(despacho.id, conexion, claves, userName ?? null) })
      setClaves({ client_id: '', client_secret: '', username: '', password: '' }); setCambiar(false); setVuelta((n) => n + 1); recargar()
    } catch (x) { setDicho({ ok: false, texto: x instanceof Error ? x.message : 'No se han guardado las claves.' }) } finally { setHaciendo(null) }
  }
  const probar = async () => {
    setHaciendo('probar'); setDicho(null)
    try { setDicho({ ok: true, texto: await probarLista(despacho.id) }) } catch (x) {
      setDicho({ ok: false, texto: x instanceof Error ? x.message : 'No se ha podido entrar en ERP10.' })
    } finally { setHaciendo(null) }
  }
  return (
    <section className="e7-con10" role="dialog" aria-label="Conexión con ERP10" data-prueba="tarjeta-conexion-erp10"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar() } }}>
      <h2><KeyRound aria-hidden="true" style={{ width: 16, height: 16 }} />Conexión con ERP10
        <button type="button" aria-label="Cerrar" title="Cerrar" style={{ marginLeft: 'auto' }} onClick={cerrar}><X aria-hidden="true" style={{ width: 16, height: 16 }} /></button></h2>
      <p>Para leer de ERP10 la lista de empresas de {despacho.nombre}. Solo lee: Sumied no cambia nada en ERP10.</p>
      {error && <p className="e7-con10-dicho" data-tono="mal" role="alert">{error}</p>}
      {!conexion && !error && <p>Mirando la conexión…</p>}
      {conexion && (
        <span className="e7-con10-estado" data-si={conexion.conClaves ? 'si' : 'no'} data-prueba="estado-claves">
          {conexion.conClaves ? 'Claves guardadas (cifradas)' : 'Sin claves todavía'}
          {conexion.conClaves && !cambiar && <button type="button" className="e7-lk" onClick={() => setCambiar(true)}>Cambiar las claves</button>}
        </span>
      )}
      {pide && (
        <form className="e7-con10-form" style={{ display: 'grid', gap: 8 }} onSubmit={(e) => { e.preventDefault(); void guardar() }}>
          {CLAVES_LISTA.map(([k, rotulo, ayuda]) => (
            <label key={k}>{rotulo}
              <input aria-label={rotulo} type={k === 'username' ? 'text' : 'password'} autoComplete={k === 'username' ? 'off' : 'new-password'} value={claves[k]} spellCheck={false}
                aria-describedby={`e7-con10-${k}`} onChange={(e) => setClaves((c) => ({ ...c, [k]: e.target.value }))} />
              <small id={`e7-con10-${k}`} style={{ color: 'var(--g-8a95a3, #8A95A3)', fontSize: 11 }}>{ayuda}</small>
            </label>
          ))}
          <div className="e7-con10-acc">
            {cambiar && <button type="button" className="e7-btn" onClick={() => setCambiar(false)}>No cambiar</button>}
            <button type="submit" className="e7-prim" disabled={haciendo !== null}>{haciendo === 'guardar' ? 'Guardando…' : 'Guardar las claves'}</button>
          </div>
        </form>
      )}
      {conexion?.conClaves && !cambiar && (
        <div className="e7-con10-acc">
          <button type="button" className="e7-prim" disabled={haciendo !== null} onClick={() => void probar()} data-prueba="probar-erp10">{haciendo === 'probar' ? 'Probando…' : 'Probar'}</button>
        </div>
      )}
      {dicho && <p className="e7-con10-dicho" data-tono={dicho.ok ? 'bien' : 'mal'} role="status">{dicho.texto}</p>}
      <LaboralCegid despacho={despacho.id} empresas={empresas} />
    </section>
  )
}

/** «Sí — Talleres Arganda · Cambiar»: la empresa de Sumied (de otra cuenta) donde lleva su contabilidad. */
function CuentaPropia({ e, propia, despachoId, avisar }: { e: EmpresaLista; propia: boolean; despachoId: string; avisar: (a: Aviso) => void }) {
  const sel = useSeleccionEmpresa()!
  const cuentas = useMisEmpresas()
  const [cambiando, setCambiando] = useState(false)
  if (!propia) return <span>No, la lleva el despacho en su cuenta</span>
  const yaEnLista = new Set((sel.lista?.empresas ?? []).map((x) => x.empresa))
  const opciones = cuentas.filter((c) => c.account_id !== despachoId)
    .flatMap((c) => c.sociedades.map((s) => ({ id: s.id, texto: `${s.nombre} · ${c.nombre}` })))
    .filter((o) => o.id === e.empresa || !yaEnLista.has(o.id))
  const cambiar = async (nueva: string) => {
    if (!e.empresa || nueva === e.empresa) { setCambiando(false); return }
    try { avisar({ tono: 'bien', texto: await enlazarEmpresa(despachoId, e.empresa, nueva) }); sel.recargar() } catch (x) {
      avisar({ tono: 'mal', texto: x instanceof Error ? x.message : 'No se ha podido cambiar.' })
    } finally { setCambiando(false) }
  }
  if (cambiando) {
    return (
      <select className="e7-dd-sel" autoFocus defaultValue={e.empresa ?? ''} aria-label="La empresa de Sumied donde lleva su contabilidad"
        onChange={(x) => void cambiar(x.target.value)} onBlur={() => setCambiando(false)}>
        {opciones.map((o) => <option key={o.id} value={o.id}>{o.texto}</option>)}
      </select>
    )
  }
  return <span>Sí — {e.cuentaNombre ?? 'otra cuenta'}<button type="button" className="e7-lk" onClick={() => setCambiando(true)} disabled={opciones.length < 2}
    title={opciones.length < 2 ? 'No eres de ninguna otra cuenta de Sumied con otra empresa para elegir.' : undefined}>Cambiar</button></span>
}

/** «MR · Marta Ruiz · Cambiar»: la persona del despacho que la lleva. */
function Responsable({ e, despachoId, avisar }: { e: EmpresaLista; despachoId: string; avisar: (a: Aviso) => void }) {
  const sel = useSeleccionEmpresa()!
  const [cambiando, setCambiando] = useState(false)
  const cambiar = async (persona: string) => {
    if (!e.empresa) return
    try { avisar({ tono: 'bien', texto: await ponerResponsable(despachoId, e.empresa, persona || null) }); sel.recargar() } catch (x) {
      avisar({ tono: 'mal', texto: x instanceof Error ? x.message : 'No se ha podido guardar.' })
    } finally { setCambiando(false) }
  }
  if (!e.empresa) return <span className="e7-gris">{AUN_NO}</span>
  if (cambiando) {
    return (
      <select className="e7-dd-sel" autoFocus defaultValue={e.responsable ?? ''} aria-label={`Responsable de ${e.nombre}`}
        onChange={(x) => void cambiar(x.target.value)} onBlur={() => setCambiando(false)}>
        <option value="">Sin responsable</option>
        {sel.personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
      </select>
    )
  }
  return (
    <span data-prueba="responsable">{e.responsable ? `${iniciales(e.responsableNombre)} · ${e.responsableNombre ?? ''}` : <span className="e7-gris">Sin responsable</span>}
      <button type="button" className="e7-lk" onClick={() => setCambiando(true)}>Cambiar</button></span>
  )
}
