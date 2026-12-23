// src/modules/conta/bandeja/BandejaPage.tsx
//
// Paso 3 de Sumied (20/12) · La Bandeja única (lienzo «El despacho que se hace solo», tableros Hoy y Contabilidad por
// aprobar). Solo con la barra clara (`sumied_barra`); sin ella, esta dirección lleva a Inicio › Documentos, como la
// sección Bandeja hasta hoy. Nada de lo de siempre cambia: cada fila tiene su «Abrir como siempre» y «Corregir» lleva a la
// pantalla de siempre; el asiento manual está a un clic (tecla M).
//
// Sin `?ver`: una fila de trabajo por tipo, de todos los clientes, con «Una a una» y «Aprobar N» (lo que se aprueba a
// ciegas). Con `?ver=<tipo>`: la cola a la izquierda, lo que es en el centro y lo que propongo a la derecha, con
// «Aprobar y siguiente» (A), «Corregir» (C) y las flechas.
//
// Aprobar no se hace en el acto: espera ESPERA_DESHACER con su «Deshacer» (un asiento validado ya no se toca). Al salir
// de la pantalla, lo que espera se hace en ese momento. Las cuentas, puras: bandeja.ts. Las lecturas y las acciones:
// services/bandejaService.ts. El aspecto: bandeja.css (solo --s-*).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { rutaAsiento, rutaBandeja, rutaConciliar, rutaConta, rutaDocumentos, rutaLibroDiario, rutaNuevoAsiento, rutaPuerta, rutaRevisarFactura } from '@/config/navegacion'
import * as canalCrm from '@/modules/conta/crm/canal'
import { useCrmEnElMenu } from '@/modules/conta/crm/useCrmEnElMenu'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { CuandoSeSepaLaPiel } from '@/modules/conta/cinta360/SegunCinta'
import { usePielBarra } from '@/modules/conta/barra/interruptor'
import { usePiel } from '@/modules/conta/cinta360/interruptor'
import { useSumiedMovil } from '@/modules/conta/movil/interruptor'
import { FichasMovil } from '@/modules/conta/movil/SegunMovil'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { AvisoHecho, Boton, FilaTrabajo } from '@/modules/conta/diseno'
import { aprobar, leerBandeja, type Quien } from '@/modules/conta/services/bandejaService'
import {
  ESPERA_DESHACER, NOMBRE_TIPO, TIPOS_BANDEJA, itemsDe, numeroEs, pluralEs, queCrm, quienCrm, quienFila, resumen, resumenCrm, siguiente, textoEnEspera,
  textoResultado, totalBandeja, type BandejaEmpresa, type ItemBandeja, type ResumenCrm, type TipoBandeja,
} from './bandeja'
import './bandeja.css'

type Carga = { estado: 'cargando' } | { estado: 'listo'; empresas: BandejaEmpresa[] } | { estado: 'error'; texto: string }
const CARGANDO = { estado: 'cargando' } as const

/** La pantalla de siempre de cada tipo (la lista entera, de la empresa activa). */
const DE_SIEMPRE: Record<TipoBandeja, { ruta: () => string; nombre: string }> = {
  recibidas: { ruta: () => rutaDocumentos('por-revisar'), nombre: 'Facturas recibidas' },
  libros: { ruta: () => rutaLibroDiario('revisar'), nombre: 'Asientos' },
  bancosConfirmar: { ruta: () => rutaConciliar(), nombre: 'Conciliar' },
}

/** Dónde se corrige una: su ficha de siempre. */
function rutaCorregir(x: ItemBandeja): string {
  if (x.tipo === 'recibidas') return rutaRevisarFactura(x.id)
  if (x.tipo === 'libros') return rutaAsiento(x.id)
  // El conciliador de Sumied, en el banco del movimiento (no Bancos › Movimientos, la pantalla de antes).
  return rutaConciliar(x.fuente.tipo === 'bancosConfirmar' ? x.fuente.movimiento.cuentaId : undefined)
}

const VERBO: Record<TipoBandeja, string> = { recibidas: 'Aprobar', libros: 'Validar', bancosConfirmar: 'Confirmar' }

const esTipo = (x: string | null): x is TipoBandeja => x !== null && (TIPOS_BANDEJA as readonly string[]).includes(x)

const eurosDe = (x: number | null): string =>
  x === null ? '' : x.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 })

/** La bandeja del CRM, en su vista «Sin contestar» (Bandeja.tsx lee `?bandeja=`). */
const RUTA_CRM_SIN_CONTESTAR = `${rutaConta('crm')}?bandeja=sin_contestar`

type CargaCrm = { estado: 'cargando' } | { estado: 'listo'; r: ResumenCrm } | { estado: 'error'; texto: string }

/**
 * 21/12 · Las conversaciones sin contestar del CRM (correo y WhatsApp), con las mismas lecturas y claves que la bandeja
 * del CRM (se comparte lo leído). Solo si la persona tiene el CRM en el menú: sin él, null y no se pide nada.
 */
function useSinContestarCrm(cuenta: string | null | undefined): CargaCrm | null {
  const conCrm = useCrmEnElMenu()
  const activo = conCrm && !!cuenta
  const listaQ = useQuery({
    queryKey: ['crm', cuenta, 'canal', 'bandeja2'], queryFn: () => canalCrm.bandeja(cuenta as string), enabled: activo, refetchInterval: 60_000, retry: 1,
  })
  // Como en el CRM: si no se puede saber qué viene de Bitrix24, se cuentan todas.
  const externasQ = useQuery({
    queryKey: ['crm', cuenta, 'canal', 'wa-externas'], queryFn: () => canalCrm.externasWa(cuenta as string), enabled: activo, refetchInterval: 60_000, retry: false,
  })
  const lista = listaQ.data
  const externas = externasQ.data
  const listoExternas = externasQ.isSuccess || externasQ.isError
  return useMemo((): CargaCrm | null => {
    if (!activo) return null
    if (listaQ.isError && !lista) return { estado: 'error', texto: listaQ.error instanceof Error ? listaQ.error.message : String(listaQ.error) }
    if (!lista || !listoExternas) return { estado: 'cargando' }
    return { estado: 'listo', r: resumenCrm(lista, externas ?? []) }
  }, [activo, lista, externas, listoExternas, listaQ.isError, listaQ.error])
}

interface Espera { id: number; tipo: TipoBandeja; xs: ItemBandeja[]; reloj: number }
type Aviso = { texto: string; tono: 'ok' | 'falta'; deshacer?: number } | null

export default function BandejaPage() {
  const piel = usePielBarra()
  const cinta = usePiel()
  // Sin la barra clara ni la cinta (21/12: la cinta también la tiene), como hasta hoy: la puerta por la que entra todo.
  // 21/12 · En el móvil (donde la barra y la cinta se apagan), con cualquiera de las dos en la cuenta: la Bandeja de móvil.
  const movil = useSumiedMovil()
  if (movil) return <FichasMovil><Bandeja movil /></FichasMovil>
  if (piel !== 'barra' && cinta !== 'cinta') return <CuandoSeSepaLaPiel><Navigate to={rutaPuerta()} replace /></CuandoSeSepaLaPiel>
  if (piel === 'barra') return <Bandeja />
  // 21/12 · Con la cinta, las fichas del sistema (--s-* de .s-despacho), como dentro de la barra clara: si no, otro aspecto.
  return <div className="cx-colores s-despacho" data-tema="claro" data-densidad="comoda"><Bandeja /></div>
}

function Bandeja({ movil = false }: { movil?: boolean }) {
  const { accountId, userName, userId } = useCuentaConta()
  const { empresas, activa, elegir, cargando } = useEmpresas()
  const crm = useSinContestarCrm(accountId)
  const navegar = useNavigate()
  const [query, setQuery] = useSearchParams()
  const verQ = query.get('ver')
  const ver: TipoBandeja | null = esTipo(verQ) ? verQ : null
  const hoy = hoyEnMadrid()

  const [vuelta, setVuelta] = useState(0)
  const clave = `${accountId}|${empresas.map((e) => e.id).join(',')}|${hoy}|${vuelta}`
  const [leido, setLeido] = useState<{ clave: string; carga: Carga } | null>(null)
  const carga: Carga = leido && leido.clave === clave ? leido.carga : CARGANDO

  useEffect(() => {
    if (cargando || !accountId) return
    let vivo = true
    leerBandeja(accountId, empresas.map((e) => ({ id: e.id, nombre: e.nombre })), hoy)
      .then((r) => { if (vivo) setLeido({ clave, carga: { estado: 'listo', empresas: r } }) })
      .catch((e: unknown) => { if (vivo) setLeido({ clave, carga: { estado: 'error', texto: e instanceof Error ? e.message : String(e) } }) })
    return () => { vivo = false }
    // Las empresas van en la clave (por sus ids), con el día y «Volver a intentarlo».
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, cargando])

  // ── Aprobar con su rato para deshacer ──
  /** Lo que ya no se enseña: lo que espera a hacerse y lo hecho. */
  const [fuera, setFuera] = useState<ReadonlySet<string>>(new Set())
  const [aviso, setAviso] = useState<Aviso>(null)
  const esperas = useRef(new Map<number, Espera>())
  const [enEspera, setEnEspera] = useState(0)
  const quien = useRef<Quien>({ accountId: accountId ?? '', nombre: userName, userId: userId ?? null })
  useEffect(() => { quien.current = { accountId: accountId ?? '', nombre: userName, userId: userId ?? null } }, [accountId, userName, userId])
  const vivo = useRef(true)
  const siguienteId = useRef(1)

  const quitar = (claves: readonly string[], volver: boolean) => setFuera((f) => {
    const n = new Set(f)
    for (const c of claves) { if (volver) n.delete(c); else n.add(c) }
    return n
  })

  /** Hace lo que espera: lo aprobado bien queda fuera; lo que falla vuelve a la bandeja, con el porqué. */
  const hacer = useCallback(async (e: Espera) => {
    esperas.current.delete(e.id)
    if (vivo.current) setEnEspera(esperas.current.size)
    let r
    try { r = await aprobar(e.tipo, e.xs, quien.current) }
    catch (x) { r = { bien: [], mal: e.xs.map((i) => ({ clave: i.clave, nombre: i.titulo, porque: x instanceof Error ? x.message : String(x) })) } }
    refrescarCuentasMenu()
    if (!vivo.current) return
    quitar(r.mal.map((m) => m.clave), true)
    const t = textoResultado(e.tipo, e.xs, r)
    // Lo que falla se dice siempre; lo que sale bien no tapa el «Deshacer» de lo que se aprobó después.
    setAviso((a) => (t.tono === 'falta' || a?.deshacer === undefined || a.deshacer === e.id ? { texto: t.texto, tono: t.tono } : a))
  }, [])

  const aprobarEstos = (tipo: TipoBandeja, xs: ItemBandeja[]) => {
    if (xs.length === 0) return
    const id = siguienteId.current++
    const e: Espera = { id, tipo, xs, reloj: window.setTimeout(() => { void hacer(e) }, ESPERA_DESHACER) }
    esperas.current.set(id, e)
    setEnEspera(esperas.current.size)
    quitar(xs.map((x) => x.clave), false)
    setAviso({ texto: textoEnEspera(tipo, xs), tono: 'ok', deshacer: id })
  }

  const deshacer = (id: number) => {
    const e = esperas.current.get(id)
    if (!e) return
    window.clearTimeout(e.reloj)
    esperas.current.delete(id)
    setEnEspera(esperas.current.size)
    quitar(e.xs.map((x) => x.clave), true)
    setAviso({ texto: `Deshecho: ${pluralEs(e.xs.length, NOMBRE_TIPO[e.tipo].uno, NOMBRE_TIPO[e.tipo].varios)} ${e.xs.length === 1 ? 'vuelve' : 'vuelven'} a la bandeja sin tocar.`, tono: 'ok' })
  }

  // Al salir de la pantalla, lo que espera se hace ya (no se pierde un sí); al cerrar la pestaña, se avisa.
  useEffect(() => {
    vivo.current = true
    const mapa = esperas.current
    return () => {
      vivo.current = false
      for (const e of [...mapa.values()]) { window.clearTimeout(e.reloj); void hacer(e) }
    }
  }, [hacer])
  useEffect(() => {
    if (enEspera === 0) return
    const antes = (ev: BeforeUnloadEvent) => { ev.preventDefault(); ev.returnValue = '' }
    window.addEventListener('beforeunload', antes)
    return () => window.removeEventListener('beforeunload', antes)
  }, [enEspera])

  const ir = (empresaId: string, ruta: string) => {
    if (empresaId !== activa?.id) elegir(empresaId)
    navegar(ruta)
  }

  const datos = carga.estado === 'listo' ? carga.empresas : null
  const total = datos ? totalBandeja(datos, fuera) : null

  // Tecla M: el asiento manual, siempre a un clic (fuera de un campo).
  useEffect(() => {
    const alPulsar = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || escribiendo(ev.target)) return
      if (ev.key === 'm' || ev.key === 'M') { ev.preventDefault(); navegar(rutaNuevoAsiento()) }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [navegar])

  if (!cargando && empresas.length === 0) return <Navigate to={rutaPuerta()} replace />

  const verTipo = (t: TipoBandeja | null) => {
    const p = new URLSearchParams(query)
    if (t) p.set('ver', t); else p.delete('ver')
    p.delete('una')
    setQuery(p)
  }

  return (
    <div className="bj" data-prueba="bandeja" data-movil={movil ? '' : undefined}>
      <section className="bj-cabeza">
        <div className="bj-titulos">
          <p className="bj-miga">
            {ver ? <><Link to={rutaBandeja()} onClick={(ev) => { ev.preventDefault(); verTipo(null) }}>Bandeja</Link> · Contabilidad</> : 'Lo que espera tu sí, de todos tus clientes'}
          </p>
          <h1 className="bj-titulo">
            {ver ? NOMBRE_TIPO[ver].titulo : <>Bandeja{total !== null && <> <span className="bj-contador s-cifra">{numeroEs(total)}</span></>}</>}
          </h1>
          <p className="bj-apoyo">{ver ? NOMBRE_TIPO[ver].apoyo : 'Lo he preparado yo; tú revisas y apruebas. Lo que no veo claro, te lo dejo para que lo mires.'}</p>
        </div>
        <div className="bj-acciones">
          <Boton variante="secundario" tecla="M" atajo="M" onClick={() => navegar(rutaNuevoAsiento())}>Asiento manual</Boton>
          {ver && datos && <AprobarListas tipo={ver} xs={itemsDe(datos, ver, fuera)} aprobar={aprobarEstos} />}
        </div>
      </section>

      {aviso && (
        <div className="bj-aviso">
          <AvisoHecho tono={aviso.tono}
            deshacer={aviso.deshacer !== undefined && esperas.current.has(aviso.deshacer) ? () => deshacer(aviso.deshacer as number) : undefined}
            cerrar={() => setAviso(null)}>{aviso.texto}</AvisoHecho>
        </div>
      )}

      {carga.estado === 'error' && (
        <div className="bj-fallo" role="alert">
          No he podido leer la bandeja: {carga.texto}
          <Boton variante="secundario" onClick={() => setVuelta((v) => v + 1)}>Volver a intentarlo</Boton>
        </div>
      )}

      {!datos && carga.estado === 'cargando' && <p className="bj-vacio" aria-busy="true">Mirando lo de cada cliente…</p>}

      {datos && !ver && <Resumen empresas={datos} fuera={fuera} verTipo={verTipo} aprobar={aprobarEstos} />}
      {!ver && crm && <SinContestar crm={crm} abrir={() => navegar(RUTA_CRM_SIN_CONTESTAR)} />}
      {datos && ver && (
        <UnaAUna key={ver} tipo={ver} empresas={datos} fuera={fuera} aprobar={aprobarEstos} corregir={(x) => ir(x.empresaId, rutaCorregir(x))}
          deSiempre={() => ir(itemsDe(datos, ver, fuera)[0]?.empresaId ?? activa?.id ?? '', DE_SIEMPRE[ver].ruta())} />
      )}
    </div>
  )
}

const escribiendo = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

function AprobarListas({ tipo, xs, aprobar: aprobarEstos }: { tipo: TipoBandeja; xs: ItemBandeja[]; aprobar: (t: TipoBandeja, xs: ItemBandeja[]) => void }) {
  const listas = xs.filter((x) => x.deConfianza)
  if (listas.length === 0) return null
  const t = NOMBRE_TIPO[tipo]
  return (
    <Boton variante="secundario" data-prueba="bandeja-aprobar-listas" onClick={() => aprobarEstos(tipo, listas)}>
      {listas.length === xs.length ? `Aprobar ${listas.length === 1 ? `1 ${t.uno}` : `las ${numeroEs(listas.length)}`}` : `Aprobar las ${numeroEs(listas.length)} que están listas`}
    </Boton>
  )
}

// ── Sin `ver`: una fila por tipo ──────────────────────────────────────────────────────────────────

function Resumen({ empresas, fuera, verTipo, aprobar: aprobarEstos }: {
  empresas: BandejaEmpresa[]; fuera: ReadonlySet<string>; verTipo: (t: TipoBandeja) => void; aprobar: (t: TipoBandeja, xs: ItemBandeja[]) => void
}) {
  const filas = TIPOS_BANDEJA.map((t) => resumen(empresas, t, fuera))
  const conAlgo = filas.filter((r) => r.total > 0)
  const sinLeer = filas.filter((r) => r.sinLeer > 0)
  return (
    <section className="bj-filas" aria-label="Contabilidad por aprobar">
      <h2 className="bj-grupo">Contabilidad</h2>
      {conAlgo.length === 0 && <p className="bj-vacio">Nada espera tu sí en ningún cliente.</p>}
      {conAlgo.map((r) => (
        <div key={r.tipo} data-prueba={`bandeja-fila-${r.tipo}`}>
          <FilaTrabajo numero={r.total} aprobables={r.deConfianza} que={NOMBRE_TIPO[r.tipo].titulo} quien={quienFila(r)}
            tono={r.deConfianza > 0 ? 'accion' : 'duda'}
            unaAUna={() => verTipo(r.tipo)}
            aprobar={r.deConfianza > 0 ? () => aprobarEstos(r.tipo, itemsDe(empresas, r.tipo, fuera).filter((x) => x.deConfianza)) : undefined} />
        </div>
      ))}
      {sinLeer.map((r) => (
        <p key={`sin-${r.tipo}`} className="bj-fallo" role="alert">
          {NOMBRE_TIPO[r.tipo].titulo}: no he podido leer {pluralEs(r.sinLeer, 'cliente', 'clientes')} ({empresas.filter((e) => e.items[r.tipo] === null).map((e) => e.nombre).join(', ')}).
        </p>
      ))}
      <p className="bj-nota">Las compras por mirar, las facturas por aclarar y los movimientos por aclarar siguen en Hoy y en su pantalla: necesitan que decidas tú.</p>
    </section>
  )
}

// ── 21/12 · Lo del CRM: una fila que lleva a su bandeja ──────────────────────────────────────────

function SinContestar({ crm, abrir }: { crm: CargaCrm; abrir: () => void }) {
  return (
    <section className="bj-filas" aria-label="Correo y WhatsApp sin contestar" data-prueba="bandeja-crm">
      <h2 className="bj-grupo">Correo y WhatsApp</h2>
      {crm.estado === 'cargando' && <p className="bj-vacio" aria-busy="true">Mirando lo que te han escrito…</p>}
      {crm.estado === 'error' && <p className="bj-fallo" role="alert">No he podido leer las conversaciones del CRM: {crm.texto}</p>}
      {crm.estado === 'listo' && crm.r.total === 0 && (
        <p className="bj-vacio">Todo contestado. <button type="button" className="bj-enlace" onClick={abrir}>Abrir la bandeja del CRM</button></p>
      )}
      {crm.estado === 'listo' && crm.r.total > 0 && (
        <div data-prueba="bandeja-fila-crm">
          <FilaTrabajo numero={crm.r.total} que={queCrm(crm.r.total)} quien={quienCrm(crm.r)}
            tono={crm.r.laQueMas?.urgente ? 'falta' : 'duda'} unaAUna={abrir} textoUnaAUna="Contestar en el CRM" />
        </div>
      )}
    </section>
  )
}

// ── Con `ver`: una a una ──────────────────────────────────────────────────────────────────────────

function UnaAUna({ tipo, empresas, fuera, aprobar: aprobarEstos, corregir, deSiempre }: {
  tipo: TipoBandeja; empresas: BandejaEmpresa[]; fuera: ReadonlySet<string>
  aprobar: (t: TipoBandeja, xs: ItemBandeja[]) => void; corregir: (x: ItemBandeja) => void; deSiempre: () => void
}) {
  const lista = useMemo(() => itemsDe(empresas, tipo, fuera), [empresas, tipo, fuera])
  const [query, setQuery] = useSearchParams()
  const pedida = query.get('una')
  const actual = lista.find((x) => x.clave === pedida) ?? lista[0] ?? null
  const elegir = useCallback((c: string | null) => {
    const p = new URLSearchParams(query)
    if (c) p.set('una', c); else p.delete('una')
    setQuery(p, { replace: true })
  }, [query, setQuery])
  const r = resumen(empresas, tipo, fuera)
  // 21/12 · En el móvil la cola va plegada: «‹ 3 de 12 ›» para moverse y «Ver la lista» para abrirla (bandeja.css).
  const [colaAbierta, setColaAbierta] = useState(false)

  const aprobarYSiguiente = useCallback(() => {
    if (!actual) return
    const sig = siguiente(lista, actual.clave)
    aprobarEstos(tipo, [actual])
    elegir(sig)
  }, [actual, lista, aprobarEstos, tipo, elegir])

  // Flechas para moverse, A aprueba, C corrige (fuera de un campo).
  useEffect(() => {
    const alPulsar = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || escribiendo(ev.target) || !actual) return
      const i = lista.findIndex((x) => x.clave === actual.clave)
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        const j = Math.min(lista.length - 1, Math.max(0, i + (ev.key === 'ArrowDown' ? 1 : -1)))
        ev.preventDefault(); elegir(lista[j].clave)
      } else if (ev.key === 'a' || ev.key === 'A') { ev.preventDefault(); aprobarYSiguiente() }
      else if (ev.key === 'c' || ev.key === 'C') { ev.preventDefault(); corregir(actual) }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [lista, actual, elegir, aprobarYSiguiente, corregir])

  if (!actual) {
    return (
      <section className="bj-caja bj-vacio-grande">
        <p>No queda nada de esto por aprobar en ningún cliente.</p>
        <Boton variante="secundario" onClick={deSiempre}>Abrir {DE_SIEMPRE[tipo].nombre} como siempre</Boton>
      </section>
    )
  }

  const i = lista.findIndex((x) => x.clave === actual.clave)
  return (
    <section className="bj-tres">
      <nav className="bj-caja bj-paso" aria-label="Moverse por la lista">
        <Boton variante="secundario" disabled={i <= 0} aria-label="La anterior" onClick={() => elegir(lista[i - 1].clave)}>‹</Boton>
        <span className="bj-paso-que">
          <strong className="s-cifra">{numeroEs(i + 1)} de {numeroEs(lista.length)}</strong>
          <span className="bj-apoyo">{actual.empresaNombre}</span>
        </span>
        <Boton variante="secundario" disabled={i >= lista.length - 1} aria-label="La siguiente" onClick={() => elegir(lista[i + 1].clave)}>›</Boton>
        <button type="button" className="bj-enlace bj-paso-lista" aria-expanded={colaAbierta} onClick={() => setColaAbierta((v) => !v)}>
          {colaAbierta ? 'Plegar la lista' : 'Ver la lista'}
        </button>
      </nav>
      <div className="bj-caja bj-cola" role="listbox" aria-label={NOMBRE_TIPO[tipo].titulo} data-abierta={colaAbierta ? '' : undefined}>
        <div className="bj-cola-chips">
          <span className="bj-chip" data-tono="accion">Listas · {numeroEs(r.deConfianza)}</span>
          {r.total - r.deConfianza > 0 && <span className="bj-chip" data-tono="duda">Míralo tú · {numeroEs(r.total - r.deConfianza)}</span>}
        </div>
        {lista.map((x) => (
          <button key={x.clave} type="button" role="option" aria-selected={x.clave === actual.clave} className="bj-cola-fila"
            data-prueba="bandeja-cola-fila" onClick={() => { elegir(x.clave); setColaAbierta(false) }}>
            <span className="bj-cola-titulo">{x.titulo}</span><span className="s-cifra">{eurosDe(x.importe)}</span>
            <span className="bj-apoyo">{x.empresaNombre}</span>
            <span className="bj-cola-estado" data-tono={x.deConfianza ? 'accion' : 'duda'}>{x.deConfianza ? 'Por aprobar' : 'Míralo tú'}</span>
          </button>
        ))}
        <button type="button" className="bj-enlace bj-cola-pie" onClick={deSiempre}>Abrir {DE_SIEMPRE[tipo].nombre} como siempre</button>
      </div>

      <div className="bj-caja bj-centro">
        <Documento x={actual} />
      </div>

      <div className="bj-caja bj-propuesta">
        <div className="bj-propuesta-cabeza">
          <h2 className="bj-caja-titulo">{tipo === 'bancosConfirmar' ? 'Con qué lo caso' : 'Asiento que propongo'}</h2>
          <span className="bj-chip" data-tono={actual.deConfianza ? 'ok' : 'duda'}>{actual.deConfianza ? 'Lista para aprobar' : 'Míralo tú'}</span>
        </div>
        <Propuesta x={actual} />
        <div className="bj-porque">
          <span className="bj-apoyo">Por qué lo propongo así</span>
          <span>{actual.porque || 'No he dejado el porqué.'}</span>
          {actual.porQueNo && <span className="bj-duda">{actual.porQueNo}</span>}
        </div>
        <div className="bj-botones">
          <Boton variante="principal" tecla="A" atajo="A" onClick={aprobarYSiguiente} data-prueba="bandeja-aprobar-una">
            {VERBO[tipo]} y siguiente
          </Boton>
          <Boton variante="secundario" tecla="C" atajo="C" onClick={() => corregir(actual)}>Corregir</Boton>
        </div>
        <p className="bj-nota bj-teclado">Con el teclado: flechas para moverte, A aprueba, C abre su pantalla para corregir, M el asiento manual.</p>
      </div>
    </section>
  )
}

function Documento({ x }: { x: ItemBandeja }) {
  const f = x.fuente
  return (
    <div className="bj-papel">
      <div className="bj-papel-cabeza">
        <div><strong className="bj-papel-quien">{x.titulo}</strong><div className="bj-apoyo">Para: {x.empresaNombre}</div></div>
        <div className="bj-derecha"><div className="bj-fuerte">{x.detalle}</div></div>
      </div>
      {f.tipo === 'recibidas' && (
        <dl className="bj-datos">
          <dt>Total</dt><dd className="s-cifra">{eurosDe(f.fila.total)}</dd>
          {f.fila.entendido && <><dt>Cuenta de gasto</dt><dd><span className="bj-mono">{f.fila.entendido.cuenta}</span> {f.fila.entendido.nombre}</dd></>}
          <dt>Llegó</dt><dd>{f.fila.canal === 'correo' ? 'Por correo' : f.fila.canal === 'portal' ? 'Por el portal del cliente' : f.fila.canal === 'subida' ? 'Subida a Sumied' : f.fila.canal === 'a_mano' ? 'Escrita a mano' : 'Desde compras'}</dd>
        </dl>
      )}
      {f.tipo === 'libros' && <p>{f.asiento.concepto}</p>}
      {f.tipo === 'bancosConfirmar' && (
        <dl className="bj-datos">
          <dt>Importe</dt><dd className="s-cifra">{eurosDe(f.movimiento.importeCent / 100)}</dd>
          <dt>Lo que dice el banco</dt><dd>{f.movimiento.conceptoBanco}</dd>
          {f.movimiento.contraparte && <><dt>Quién</dt><dd>{f.movimiento.contraparte}</dd></>}
        </dl>
      )}
    </div>
  )
}

function Propuesta({ x }: { x: ItemBandeja }) {
  const f = x.fuente
  if (f.tipo === 'libros') {
    const debe = f.asiento.apuntes.reduce((s, a) => s + a.debe, 0)
    const haber = f.asiento.apuntes.reduce((s, a) => s + a.haber, 0)
    return (
      <table className="bj-tabla">
        <thead><tr><th scope="col">Cuenta</th><th scope="col" className="bj-num">Debe</th><th scope="col" className="bj-num">Haber</th></tr></thead>
        <tbody>
          {f.asiento.apuntes.map((a) => (
            <tr key={a.posicion}><td><span className="bj-mono">{a.cuenta}</span> {a.nombreCuenta}</td>
              <td className="bj-num s-cifra">{a.debe ? eurosDe(a.debe) : ''}</td><td className="bj-num s-cifra">{a.haber ? eurosDe(a.haber) : ''}</td></tr>
          ))}
        </tbody>
        <tfoot><tr><td>{Math.abs(debe - haber) < 0.005 ? 'Cuadra' : 'No cuadra'}</td><td className="bj-num s-cifra">{eurosDe(debe)}</td><td className="bj-num s-cifra">{eurosDe(haber)}</td></tr></tfoot>
      </table>
    )
  }
  if (f.tipo === 'recibidas') {
    return (
      <dl className="bj-datos bj-datos-propuesta">
        <dt>Cuenta</dt><dd>{f.fila.entendido ? <><span className="bj-mono">{f.fila.entendido.cuenta}</span> {f.fila.entendido.nombre}</> : 'Sin decidir'}</dd>
        <dt>Proveedor</dt><dd>{f.fila.proveedor.nombre ?? 'Sin identificar'}</dd>
        <dt>Total</dt><dd className="s-cifra">{eurosDe(f.fila.total)}</dd>
        {f.veredicto && <><dt>Comprobado</dt><dd>{f.veredicto.motivo}</dd></>}
      </dl>
    )
  }
  return (
    <dl className="bj-datos bj-datos-propuesta">
      <dt>Con</dt><dd>{f.movimiento.propuesta?.que ?? 'Sin propuesta'}</dd>
      <dt>Importe</dt><dd className="s-cifra">{eurosDe(f.movimiento.importeCent / 100)}</dd>
    </dl>
  )
}
