// src/modules/conta/bandeja/BandejaPage.tsx
//
// Paso 3 de Sumied (20/12) · La Bandeja única (lienzo «El despacho que se hace solo», tableros Hoy y Contabilidad por
// aprobar). Solo con la cinta o el menú nuevo; sin ellos, esta dirección lleva a Inicio › Documentos, como la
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
import { useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { rutaAsiento, rutaBandeja, rutaConciliar, rutaConta, rutaDocumentos, rutaLibroDiario, rutaNuevoAsiento, rutaPuerta, rutaRevisarFactura } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { CuandoSeSepaLaPiel } from '@/modules/conta/cinta360/SegunCinta'
import { usePiel } from '@/modules/conta/cinta360/interruptor'
import { useSumiedMovil } from '@/modules/conta/movil/interruptor'
import { FichasMovil } from '@/modules/conta/movil/SegunMovil'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { AvisoHecho, Boton, FilaTrabajo } from '@/modules/conta/diseno'
import { REVISAR } from '@/modules/conta/menu/datosMenu'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'
import { usePideAlCliente } from '@/modules/conta/crm/useCrmEnElMenu'
import { PedirAlCliente } from '@/modules/conta/nexo/pedir/PedirAlCliente'
import type { QuePedir } from '@/modules/conta/nexo/pedir/pedirCliente'
import { clavePorRevisar } from '@/modules/conta/menu/usePorRevisar'
import { aprobar, leerBandeja, type Quien } from '@/modules/conta/services/bandejaService'
import {
  ESPERA_DESHACER, NOMBRE_TIPO, SIN_FILTRO, TIPOS_BANDEJA, filtrar, hayFiltro, itemsDe, leerFiltro, numeroEs, pluralEs, porCliente, queCrm, quienCrm, quienFila,
  resumen, siguiente, textoEnEspera, textoResultado, totalBandeja, tramo, type BandejaEmpresa, type Filtro, type ItemBandeja, type TipoBandeja,
} from './bandeja'
import { Filtros } from './Filtros'
import { useSinContestarCrm, type CargaCrm } from './useSinContestarCrm'
import './bandeja.css'

type Carga = { estado: 'cargando' } | { estado: 'listo'; empresas: BandejaEmpresa[]; /** Clientes que aún se están leyendo. */ faltan: number } | { estado: 'error'; texto: string }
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
  x === null ? '' : x.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, useGrouping: true })

/** La bandeja del CRM, en su vista «Sin contestar» (Bandeja.tsx lee `?bandeja=`). */
const RUTA_CRM_SIN_CONTESTAR = `${rutaConta('crm')}?bandeja=sin_contestar`

interface Espera { id: number; tipo: TipoBandeja; xs: ItemBandeja[]; reloj: number }
type Aviso = { texto: string; tono: 'ok' | 'falta'; deshacer?: readonly number[] } | null

export default function BandejaPage() {
  const cinta = usePiel()
  // Sin la cinta, como hasta hoy: la puerta por la que entra todo. En el móvil, con la cinta en la cuenta, la de móvil.
  const movil = useSumiedMovil()
  if (movil) return <FichasMovil><Bandeja movil /></FichasMovil>
  if (cinta !== 'cinta') return <CuandoSeSepaLaPiel><Navigate to={rutaPuerta()} replace /></CuandoSeSepaLaPiel>
  // 21/12 · Las fichas del sistema (--s-* de .s-despacho): si no, otro aspecto.
  return <div className="cx-colores s-despacho" data-tema="claro" data-densidad="comoda"><Bandeja /></div>
}

function Bandeja({ movil = false }: { movil?: boolean }) {
  const { accountId, userName, userId } = useCuentaConta()
  const { empresas, activa, elegir, cargando } = useEmpresas()
  const crm = useSinContestarCrm(accountId)
  // 26/12 · Con el menú nuevo se llama Revisar y se entra ya en la lista, con lo propuesto al lado (la maqueta aprobada).
  const junta = useMenuNuevo()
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
    leerBandeja(accountId, empresas.map((e) => ({ id: e.id, nombre: e.nombre })), hoy,
      (leidas, faltan) => { if (vivo) setLeido({ clave, carga: { estado: 'listo', empresas: leidas, faltan } }) })
      .then((r) => { if (vivo) setLeido({ clave, carga: { estado: 'listo', empresas: r, faltan: 0 } }) })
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
    setAviso((a) => (t.tono === 'falta' || a?.deshacer === undefined || a.deshacer.includes(e.id) ? { texto: t.texto, tono: t.tono } : a))
  }, [])

  // De tipos distintos a la vez (la lista junta del menú nuevo), cada tipo por su camino y un solo «Deshacer» para todo.
  const aprobarEstos = (xs: ItemBandeja[]) => {
    const nuevas = TIPOS_BANDEJA.flatMap((tipo) => {
      const suyos = xs.filter((x) => x.tipo === tipo)
      if (suyos.length === 0) return []
      const e: Espera = { id: siguienteId.current++, tipo, xs: suyos, reloj: window.setTimeout(() => { void hacer(e) }, ESPERA_DESHACER) }
      esperas.current.set(e.id, e)
      return [e]
    })
    if (nuevas.length === 0) return
    setEnEspera(esperas.current.size)
    quitar(xs.map((x) => x.clave), false)
    setAviso({ texto: nuevas.map((e) => textoEnEspera(e.tipo, e.xs)).join(' '), tono: 'ok', deshacer: nuevas.map((e) => e.id) })
  }

  const deshacer = (ids: readonly number[]) => {
    const vuelven = ids.flatMap((id) => esperas.current.get(id) ?? [])
    if (vuelven.length === 0) return
    for (const e of vuelven) { window.clearTimeout(e.reloj); esperas.current.delete(e.id) }
    setEnEspera(esperas.current.size)
    quitar(vuelven.flatMap((e) => e.xs.map((x) => x.clave)), true)
    const que = vuelven.map((e) => pluralEs(e.xs.length, NOMBRE_TIPO[e.tipo].uno, NOMBRE_TIPO[e.tipo].varios)).join(' y ')
    setAviso({ texto: `Deshecho: ${que} ${vuelven.length === 1 && vuelven[0].xs.length === 1 ? 'vuelve' : 'vuelven'} a la bandeja sin tocar.`, tono: 'ok' })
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

  const todos = carga.estado === 'listo' ? carga.empresas : null
  // Mientras faltan clientes por leer, ni el número del menú, ni «Aprobar las N», ni «todo revisado»: aún no se sabe.
  const faltan = carga.estado === 'listo' ? carga.faltan : 0
  const totalDeTodos = todos ? totalBandeja(todos, fuera) : null
  // 26/12 · Los filtros van en la dirección; de aquí abajo todo cuenta y aprueba lo filtrado.
  const filtro = leerFiltro(query, activa?.id ?? null)
  const { cliente, estado, texto } = filtro
  const datos = useMemo(() => (todos ? filtrar(todos, { cliente, estado, texto }) : null), [todos, cliente, estado, texto])
  const total = datos ? totalBandeja(datos, fuera) : null
  const filtrado = hayFiltro(filtro)
  const ponerFiltro = (f: Filtro) => {
    const p = new URLSearchParams(query)
    for (const [k, v] of [['cliente', f.cliente], ['estado', f.estado === 'todas' ? null : f.estado], ['q', f.texto || null]] as const) { if (v) p.set(k, v); else p.delete(k) }
    p.delete('una')
    setQuery(p, { replace: true })
  }

  // El contador «Revisar» del menú nuevo dice lo mismo que esta pantalla, sin volver a leer cada cliente.
  const qc = useQueryClient()
  const claveMenu = JSON.stringify(clavePorRevisar(accountId, empresas))
  useEffect(() => { if (totalDeTodos !== null && faltan === 0) qc.setQueryData(JSON.parse(claveMenu) as string[], totalDeTodos) }, [qc, claveMenu, totalDeTodos, faltan])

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
            {ver && !junta ? <><Link to={rutaBandeja()} onClick={(ev) => { ev.preventDefault(); verTipo(null) }}>Bandeja</Link> · Contabilidad</> : 'Lo que espera tu sí, de todos tus clientes'}
          </p>
          <h1 className="bj-titulo">
            {ver && !junta ? NOMBRE_TIPO[ver].titulo : <>{junta ? REVISAR.nombre : 'Bandeja'}{total !== null && <> <span className="bj-contador s-cifra">{filtrado ? `${numeroEs(total)} de ${numeroEs(totalDeTodos ?? 0)}` : numeroEs(total)}</span></>}</>}
          </h1>
          <p className="bj-apoyo">{ver ? NOMBRE_TIPO[ver].apoyo : 'Lo he preparado yo; tú revisas y apruebas. Lo que no veo claro, te lo dejo para que lo mires.'}</p>
        </div>
        <div className="bj-acciones">
          <Boton variante="secundario" tecla="M" atajo="M" onClick={() => navegar(rutaNuevoAsiento())}>Asiento manual</Boton>
          {ver && !junta && datos && faltan === 0 && <AprobarListas tipo={ver} xs={itemsDe(datos, ver, fuera)} aprobar={aprobarEstos} />}
        </div>
      </section>

      {aviso && (
        <div className="bj-aviso">
          <AvisoHecho tono={aviso.tono}
            deshacer={aviso.deshacer?.some((id) => esperas.current.has(id)) ? () => deshacer(aviso.deshacer ?? []) : undefined}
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
      {faltan > 0 && todos && (
        <p className="bj-vacio" aria-busy="true" data-prueba="bandeja-faltan">Mirando lo de cada cliente: {numeroEs(todos.length)} de {numeroEs(todos.length + faltan)}. Lo que ya he leído, puedes ir revisándolo.</p>
      )}

      {todos && (totalDeTodos !== 0 || filtrado) && (
        <Filtros filtro={filtro} poner={ponerFiltro} clientes={porCliente(todos, fuera)} elegida={empresas.find((e) => e.id === cliente) ?? null} />
      )}
      {datos && junta && <PorTipo empresas={datos} fuera={fuera} ver={ver} verTipo={verTipo} />}
      {datos && junta && <SinLeer empresas={datos} fuera={fuera} />}
      {datos && junta && (
        <UnaAUna key={ver ?? 'todo'} tipo={ver} leyendo={faltan > 0} quitarFiltros={filtrado ? () => ponerFiltro(SIN_FILTRO) : null} empresas={datos} fuera={fuera} aprobar={aprobarEstos}
          corregir={(x) => ir(x.empresaId, rutaCorregir(x))} deSiempre={(t) => ir(itemsDe(datos, t, fuera)[0]?.empresaId ?? activa?.id ?? '', DE_SIEMPRE[t].ruta())} />
      )}
      {datos && !junta && filtrado && !ver && total === 0 && totalDeTodos !== 0 && faltan === 0 && (
        <p className="bj-vacio">Nada con estos filtros. <button type="button" className="bj-enlace" onClick={() => ponerFiltro(SIN_FILTRO)}>Quitar los filtros</button></p>
      )}

      {datos && !junta && !ver && (total !== 0 || !filtrado || datos.some((e) => TIPOS_BANDEJA.some((t) => e.items[t] === null))) && <Resumen empresas={datos} fuera={fuera} verTipo={verTipo} aprobar={faltan > 0 ? null : aprobarEstos} />}
      {datos && !ver && cliente === null && <PorCliente clientes={porCliente(datos, fuera)} abrir={(id) => ponerFiltro({ ...filtro, cliente: id })} />}
      {!ver && !filtrado && crm && <SinContestar crm={crm} abrir={() => navegar(RUTA_CRM_SIN_CONTESTAR)} />}
      {datos && ver && !junta && (
        <UnaAUna key={ver} tipo={ver} leyendo={faltan > 0} quitarFiltros={filtrado ? () => ponerFiltro(SIN_FILTRO) : null} empresas={datos} fuera={fuera} aprobar={aprobarEstos} corregir={(x) => ir(x.empresaId, rutaCorregir(x))}
          deSiempre={(t) => ir(itemsDe(datos, t, fuera)[0]?.empresaId ?? activa?.id ?? '', DE_SIEMPRE[t].ruta())} />
      )}
    </div>
  )
}

const escribiendo = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

function AprobarListas({ tipo, xs, aprobar: aprobarEstos }: { tipo: TipoBandeja; xs: ItemBandeja[]; aprobar: (xs: ItemBandeja[]) => void }) {
  const listas = xs.filter((x) => x.deConfianza)
  if (listas.length === 0) return null
  const t = NOMBRE_TIPO[tipo]
  return (
    <Boton variante="secundario" data-prueba="bandeja-aprobar-listas" onClick={() => aprobarEstos(listas)}>
      {listas.length === xs.length ? `Aprobar ${listas.length === 1 ? `1 ${t.uno}` : `las ${numeroEs(listas.length)}`}` : `Aprobar las ${numeroEs(listas.length)} que están listas`}
    </Boton>
  )
}

// ── Sin `ver`: una fila por tipo ──────────────────────────────────────────────────────────────────

function Resumen({ empresas, fuera, verTipo, aprobar: aprobarEstos }: {
  empresas: BandejaEmpresa[]; fuera: ReadonlySet<string>; verTipo: (t: TipoBandeja) => void
  /** null: aún faltan clientes por leer. */
  aprobar: ((xs: ItemBandeja[]) => void) | null
}) {
  const filas = TIPOS_BANDEJA.map((t) => resumen(empresas, t, fuera))
  const conAlgo = filas.filter((r) => r.total > 0)
  return (
    <section className="bj-filas" aria-label="Contabilidad por aprobar">
      <h2 className="bj-grupo">Contabilidad</h2>
      {conAlgo.length === 0 && aprobarEstos && <p className="bj-vacio">Nada espera tu sí en ningún cliente.</p>}
      {conAlgo.map((r) => (
        <div key={r.tipo} data-prueba={`bandeja-fila-${r.tipo}`}>
          <FilaTrabajo numero={r.total} aprobables={r.deConfianza} que={NOMBRE_TIPO[r.tipo].titulo} quien={quienFila(r)}
            tono={r.deConfianza > 0 ? 'accion' : 'duda'}
            unaAUna={() => verTipo(r.tipo)}
            aprobar={r.deConfianza > 0 && aprobarEstos ? () => aprobarEstos(itemsDe(empresas, r.tipo, fuera).filter((x) => x.deConfianza)) : undefined} />
        </div>
      ))}
      <SinLeer empresas={empresas} fuera={fuera} />
      <p className="bj-nota">Las compras por mirar, las facturas por aclarar y los movimientos por aclarar siguen en Hoy y en su pantalla: necesitan que decidas tú.</p>
    </section>
  )
}

/** Lo que no se ha podido leer se dice, con los clientes. */
function SinLeer({ empresas, fuera }: { empresas: BandejaEmpresa[]; fuera: ReadonlySet<string> }) {
  return TIPOS_BANDEJA.map((t) => resumen(empresas, t, fuera)).filter((r) => r.sinLeer > 0).map((r) => (
    <p key={r.tipo} className="bj-fallo" role="alert">
      {NOMBRE_TIPO[r.tipo].titulo}: no he podido leer {pluralEs(r.sinLeer, 'cliente', 'clientes')} ({empresas.filter((e) => e.items[r.tipo] === null).map((e) => e.nombre).join(', ')}).
    </p>
  ))
}

// ── 26/12 · Con el menú nuevo: todo junto, o de un tipo, y lo que Sumied ya ha hecho solo ─────────────

function PorTipo({ empresas, fuera, ver, verTipo }: { empresas: BandejaEmpresa[]; fuera: ReadonlySet<string>; ver: TipoBandeja | null; verTipo: (t: TipoBandeja | null) => void }) {
  const boton = (t: TipoBandeja | null, nombre: string, cuantos: number | null) => (
    <button key={nombre} type="button" aria-current={ver === t || undefined} data-prueba={`bandeja-tipo-${t ?? 'todo'}`} onClick={() => verTipo(t)}>{nombre}{cuantos !== null && <span className="s-cifra">{numeroEs(cuantos)}</span>}</button>
  )
  return (
    <nav className="bj-tipos" aria-label="Qué revisar">
      {boton(null, 'Todo', totalBandeja(empresas, fuera))}
      {TIPOS_BANDEJA.map((t) => boton(t, NOMBRE_TIPO[t].corto, empresas.length > 0 && empresas.every((e) => e.items[t] === null) ? null : itemsDe(empresas, t, fuera).length))}
      <Link to={rutaConta('ajustes/folvy')}>Hecho solo</Link>
    </nav>
  )
}

// ── 26/12 · Cliente a cliente: quién tiene más esperando ─────────────────────────────────────────────

const CLIENTES_A_LA_VISTA = 10

function PorCliente({ clientes, abrir }: { clientes: ReturnType<typeof porCliente>; abrir: (id: string) => void }) {
  const [todos, setTodos] = useState(false)
  if (clientes.length < 2) return null
  const vista = todos ? clientes : clientes.slice(0, CLIENTES_A_LA_VISTA)
  return (
    <section className="bj-filas" aria-label="Por cliente" data-prueba="bandeja-por-cliente">
      <h2 className="bj-grupo">Por cliente</h2>
      <div className="bj-caja bj-clientes">
        <table className="bj-tabla">
          <thead><tr>
            <th scope="col">Cliente</th><th scope="col" className="bj-num">Facturas</th><th scope="col" className="bj-num">Asientos</th>
            <th scope="col" className="bj-num">Banco</th><th scope="col" className="bj-num">Listas</th><th scope="col" className="bj-num">En total</th>
          </tr></thead>
          <tbody>
            {vista.map((c) => (
              <tr key={c.id}>
                <th scope="row"><button type="button" className="bj-enlace" data-prueba="bandeja-cliente" onClick={() => abrir(c.id)}>{c.nombre}</button></th>
                {TIPOS_BANDEJA.map((t) => <td key={t} className="bj-num s-cifra">{c.por[t] ? numeroEs(c.por[t]) : ''}</td>)}
                <td className="bj-num s-cifra">{c.listas ? numeroEs(c.listas) : ''}</td><td className="bj-num s-cifra bj-fuerte">{numeroEs(c.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {clientes.length > CLIENTES_A_LA_VISTA && (
        <button type="button" className="bj-enlace" onClick={() => setTodos((v) => !v)}>{todos ? 'Ver menos' : `Ver los ${numeroEs(clientes.length)} clientes`}</button>
      )}
    </section>
  )
}

// ── 21/12 · Lo del CRM: una fila que lleva a su bandeja ──────────────────────────────────────────

function SinContestar({ crm, abrir }: { crm: CargaCrm; abrir: () => void }) {
  return (
    <section className="bj-filas" aria-label="Correo y WhatsApp sin contestar" data-prueba="bandeja-crm">
      <h2 className="bj-grupo">Correo y WhatsApp</h2>
      {crm.estado === 'cargando' && <p className="bj-vacio" aria-busy="true">Mirando lo que te han escrito…</p>}
      {crm.estado === 'error' && <p className="bj-fallo" role="alert">No he podido leer las conversaciones de Nexo: {crm.texto}</p>}
      {crm.estado === 'listo' && crm.r.total === 0 && (
        <p className="bj-vacio">Todo contestado. <button type="button" className="bj-enlace" onClick={abrir}>Abrir la bandeja de Nexo</button></p>
      )}
      {crm.estado === 'listo' && crm.r.total > 0 && (
        <div data-prueba="bandeja-fila-crm">
          <FilaTrabajo numero={crm.r.total} que={queCrm(crm.r.total)} quien={quienCrm(crm.r)}
            tono={crm.r.laQueMas?.urgente ? 'falta' : 'duda'} unaAUna={abrir} textoUnaAUna="Contestar en Nexo" />
        </div>
      )}
    </section>
  )
}

// ── Con `ver`: una a una ──────────────────────────────────────────────────────────────────────────

function UnaAUna({ tipo, leyendo, quitarFiltros, empresas, fuera, aprobar: aprobarEstos, corregir, deSiempre }: {
  /** null: de todos los tipos, juntos. */
  tipo: TipoBandeja | null
  /** Aún faltan clientes por leer: la lista crece. */
  leyendo: boolean; quitarFiltros: (() => void) | null; empresas: BandejaEmpresa[]; fuera: ReadonlySet<string>
  aprobar: (xs: ItemBandeja[]) => void; corregir: (x: ItemBandeja) => void; deSiempre: (t: TipoBandeja) => void
}) {
  const lista = useMemo(() => (tipo ? [tipo] : TIPOS_BANDEJA).flatMap((t) => itemsDe(empresas, t, fuera)), [empresas, tipo, fuera])
  const [query, setQuery] = useSearchParams()
  const pedida = query.get('una')
  // La que pide la dirección puede ser de un cliente que aún no se ha leído: se espera a ella, no se enseña otra en su lugar.
  const porLlegar = leyendo && !!pedida && !fuera.has(pedida)
  const actual = lista.find((x) => x.clave === pedida) ?? (porLlegar ? null : lista[0] ?? null)
  const elegir = useCallback((c: string | null) => {
    const p = new URLSearchParams(query)
    if (c) p.set('una', c); else p.delete('una')
    setQuery(p, { replace: true })
  }, [query, setQuery])
  // La lista crece mientras se lee: la que se está mirando se deja elegida, para que no cambie sola justo al aprobar.
  const laPrimera = leyendo && actual && pedida !== actual.clave ? actual.clave : null
  useEffect(() => { if (laPrimera) elegir(laPrimera) }, [laPrimera, elegir])
  const junta = useMenuNuevo()
  const { accountId } = useCuentaConta()
  const conNexo = usePideAlCliente()
  // 26/12 · Lo que se le está pidiendo al cliente (con el diálogo abierto, las teclas de la lista no hacen nada).
  const [pidiendo, setPidiendo] = useState<ItemBandeja | null>(null)
  const titulo = tipo ? NOMBRE_TIPO[tipo].titulo : 'Lo que espera tu sí'
  // 21/12 · En el móvil la cola va plegada: «‹ 3 de 12 ›» para moverse y «Ver la lista» para abrirla (bandeja.css).
  const [colaAbierta, setColaAbierta] = useState(false)

  // 26/12 · Marcar varias y aprobarlas de una vez. Solo se marcan las listas: lo que pide mirarlo se aprueba una a una.
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set())
  const ultima = useRef<string | null>(null)
  const listas = useMemo(() => lista.filter((x) => x.deConfianza), [lista])
  const lasMarcadas = useMemo(() => listas.filter((x) => marcadas.has(x.clave)), [listas, marcadas])
  const marcar = useCallback((clave: string, conMayusculas: boolean) => {
    const claves = tramo(lista, conMayusculas ? ultima.current : clave, clave)
    ultima.current = clave
    setMarcadas((m) => {
      const n = new Set(m)
      const quitarla = !conMayusculas && m.has(clave)
      for (const c of claves) { if (quitarla) n.delete(c); else n.add(c) }
      return n
    })
  }, [lista])
  const aprobarMarcadas = () => {
    const quedan = lista.filter((x) => !marcadas.has(x.clave))
    aprobarEstos(lasMarcadas)
    setMarcadas(new Set())
    if (actual && marcadas.has(actual.clave)) elegir(quedan[0]?.clave ?? null)
  }

  const aprobarYSiguiente = useCallback(() => {
    if (!actual) return
    const sig = siguiente(lista, actual.clave)
    aprobarEstos([actual])
    elegir(sig)
  }, [actual, lista, aprobarEstos, elegir])

  // Flechas para moverse, A aprueba, C corrige (fuera de un campo).
  useEffect(() => {
    const alPulsar = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || escribiendo(ev.target) || !actual || pidiendo) return
      const i = lista.findIndex((x) => x.clave === actual.clave)
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        const j = Math.min(lista.length - 1, Math.max(0, i + (ev.key === 'ArrowDown' ? 1 : -1)))
        ev.preventDefault(); elegir(lista[j].clave)
      } else if (ev.key === 'a' || ev.key === 'A') { ev.preventDefault(); aprobarYSiguiente() }
      else if (ev.key === 'c' || ev.key === 'C') { ev.preventDefault(); corregir(actual) }
      else if ((ev.key === 'x' || ev.key === 'X') && actual.deConfianza) { ev.preventDefault(); marcar(actual.clave, false) }
      else if ((ev.key === 'p' || ev.key === 'P') && conNexo) { ev.preventDefault(); setPidiendo(actual) }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [lista, actual, elegir, aprobarYSiguiente, corregir, marcar, pidiendo, conNexo])

  if (!actual && leyendo) return null
  if (!actual) {
    return (
      <section className="bj-caja bj-vacio-grande">
        <p>{quitarFiltros ? 'Nada de esto con los filtros que tienes puestos.' : tipo ? 'No queda nada de esto por aprobar en ningún cliente.' : 'Todo revisado: nada espera tu sí en ningún cliente.'}</p>
        {quitarFiltros && <Boton variante="principal" onClick={quitarFiltros}>Quitar los filtros</Boton>}
        {tipo && <Boton variante="secundario" onClick={() => deSiempre(tipo)}>Abrir {DE_SIEMPRE[tipo].nombre} como siempre</Boton>}
      </section>
    )
  }

  const i = lista.findIndex((x) => x.clave === actual.clave)
  const queEs = actual.tipo === 'bancosConfirmar' ? 'Con qué lo caso' : 'Asiento que propongo'
  return (
    <section className="bj-tres" data-junta={junta || undefined} data-tipo={actual.tipo}>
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
      <div className="bj-caja bj-cola" role="group" aria-label={titulo} data-abierta={colaAbierta ? '' : undefined}>
        <div className="bj-cola-chips">
          {listas.length > 0 && (
            <label className="bj-marcar-todas">
              <input type="checkbox" data-prueba="bandeja-marcar-todas" checked={lasMarcadas.length === listas.length}
                ref={(el) => { if (el) el.indeterminate = lasMarcadas.length > 0 && lasMarcadas.length < listas.length }}
                onChange={(ev) => setMarcadas(ev.target.checked ? new Set(listas.map((x) => x.clave)) : new Set())} />
              Listas · {numeroEs(listas.length)}
            </label>
          )}
          {lista.length > listas.length && <span className="bj-chip" data-tono="duda">Míralo tú · {numeroEs(lista.length - listas.length)}</span>}
          {lasMarcadas.length > 0 && (
            <Boton variante="principal" data-prueba="bandeja-aprobar-marcadas" onClick={aprobarMarcadas}>
              {lasMarcadas.length === 1 ? 'Aprobar la marcada' : `Aprobar las ${numeroEs(lasMarcadas.length)} marcadas`}
            </Boton>
          )}
        </div>
        {lista.map((x) => (
          <div key={x.clave} className="bj-cola-linea" data-actual={x.clave === actual.clave || undefined}>
            <span className="bj-cola-marca">
              {x.deConfianza && (
                <input type="checkbox" aria-label={`Marcar ${x.titulo}, de ${x.empresaNombre}`} data-prueba="bandeja-marcar" checked={marcadas.has(x.clave)}
                  onChange={(ev) => marcar(x.clave, (ev.nativeEvent as MouseEvent).shiftKey)} />
              )}
            </span>
            <button type="button" aria-current={x.clave === actual.clave || undefined} className="bj-cola-fila"
              data-prueba="bandeja-cola-fila" onClick={() => { elegir(x.clave); setColaAbierta(false) }}>
              <span className="bj-cola-titulo">{x.titulo}</span><span className="s-cifra">{eurosDe(x.importe)}</span>
              <span className="bj-apoyo">{x.empresaNombre}</span>
              <span className="bj-cola-estado" data-tono={x.deConfianza ? 'accion' : 'duda'}>{x.deConfianza ? 'Por aprobar' : 'Míralo tú'}</span>
            </button>
          </div>
        ))}
        <button type="button" className="bj-enlace bj-cola-pie" onClick={() => deSiempre(actual.tipo)}>Abrir {DE_SIEMPRE[actual.tipo].nombre} como siempre</button>
      </div>

      {!(junta && actual.tipo === 'libros') && (
        <div className="bj-caja bj-centro">
          <Documento x={actual} />
        </div>
      )}

      <div className="bj-caja bj-propuesta">
        {junta && (
          <div className="bj-cual">
            <h2>{actual.titulo}</h2><strong className="s-cifra">{eurosDe(actual.importe)}</strong>
            <span className="bj-apoyo">{actual.empresaNombre} · {actual.detalle}</span>
          </div>
        )}
        <div className="bj-propuesta-cabeza">
          {junta ? <h3 className="bj-caja-titulo">{queEs}</h3> : <h2 className="bj-caja-titulo">{queEs}</h2>}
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
            {VERBO[actual.tipo]} y siguiente
          </Boton>
          <Boton variante="secundario" tecla="C" atajo="C" onClick={() => corregir(actual)}>Corregir</Boton>
          {conNexo && <Boton variante="secundario" tecla="P" atajo="P" data-prueba="bandeja-pedir" onClick={() => setPidiendo(actual)}>Pedírselo al cliente</Boton>}
        </div>
        <p className="bj-nota bj-teclado">Con el teclado: flechas para moverte, A aprueba, X la marca, C abre su pantalla para corregir,{conNexo ? ' P se lo pide al cliente,' : ''} M el asiento manual. Con Mayúsculas al marcar, todas las de en medio.</p>
      </div>
      {pidiendo && accountId && (
        <PedirAlCliente cuenta={accountId} empresaId={pidiendo.empresaId} empresa={pidiendo.empresaNombre} que={quePedir(pidiendo)} alCerrar={() => setPidiendo(null)} />
      )}
    </section>
  )
}

/** Lo que se le cuenta al cliente de cada cosa: lo suyo, sin la cuenta ni el porqué de la propuesta. */
function quePedir(x: ItemBandeja): QuePedir {
  const f = x.fuente
  if (f.tipo === 'recibidas') return { tipo: 'factura', proveedor: x.titulo, numero: f.fila.numero, importe: x.importe, fecha: x.fecha }
  if (f.tipo === 'libros') return { tipo: 'apunte', concepto: x.titulo, importe: x.importe, fecha: x.fecha }
  return { tipo: 'movimiento', concepto: f.movimiento.conceptoBanco || x.titulo, importe: x.importe, fecha: x.fecha }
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
