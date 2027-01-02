// src/modules/conta/menu/MarcoMenu.tsx
//
// Sumied (Julio, 26/12) · El marco del menú nuevo (maqueta «Sumied, menú nuevo»): a la izquierda, las áreas, separadas en lo
// de todos los clientes y lo de la empresa abierta; al pulsar una, un panel ancho con todas sus pantallas en tarjetas, que se
// cierra solo al elegir. Arriba, la empresa en grande, buscar y las favoritas; debajo, las pantallas abiertas y las vecinas
// de la que se mira. En tableta, el menú se estrecha; en el móvil, se abre con el botón de las tres rayas.
//
// Aquí solo se dibuja: QUÉ sale, cómo se llama, dónde va y de qué color está en datosMenu.ts; las cuentas, en modeloMenu.ts;
// el aspecto, en cinta360/menu.css. Las pantallas se pintan como en la cinta (CuerpoCinta).
//
// 01/01/2027 · «Ordenar Sumied», paso 1: quien lo elige en sus iniciales ve el MENÚ ORDENADO (`ordenado`): las mismas pantallas,
// repartidas en lo del despacho y lo del cliente abierto, con una pestaña por cliente. Cada sitio, en ordenado/reparto.ts; las
// pestañas, en ordenado/usePestanasClientes.ts. Lo demás (panel, buscar, favoritas, avisos) es lo de siempre para los dos.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, Contact, Menu, Pin, Search, Star, Waypoints, X } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { CON_MARCA, MARCA } from '@/marca/marca'
import { LogoHorizontal } from '@/marca/PiezasMarca'
import { signOut } from '@/services/authService'
import { useIsMobile } from '@/shell/useIsMobile'
import { Campana } from '@/modules/conta/avisos/Campana'
import { CuerpoCinta } from '@/modules/conta/cinta360/CuerpoCinta'
import { GAMAS } from '@/modules/conta/cinta360/colores'
import { useMarcoDeLaCinta } from '@/modules/conta/cinta360/useMarcoDeLaCinta'
import { useForma } from '@/modules/conta/crm/piel/forma'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { destinoDelClic } from '@/modules/conta/diseno/plantillas/avisoSalir'
import { irse } from '@/modules/conta/diseno/plantillas/irse'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import type { Contexto } from '@/modules/conta/mapa/condiciones'
import { colorDeEmpresa } from '@/modules/conta/marco/colorEmpresa'
import { Buscador } from '@/modules/conta/marco/nuevo/Buscador'
import { MarcoContexto } from '@/modules/conta/marco/nuevo/contexto'
import { useDesplegable } from '@/modules/conta/marco/nuevo/useDesplegable'
import { iniciales } from '@/modules/conta/piel/marco'
import { PISTA_SAFARI, useInstalarAplicacion, usePantallaCompleta } from '@/modules/conta/nucleo/aplicacion'
import { useSinContestarCrm } from '@/modules/conta/bandeja/useSinContestarCrm'
import { useParaHoy } from '@/modules/conta/crm/hoy/useParaHoy'
import { useCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { useSeleccionEmpresa } from '@/modules/conta/seleccion/contexto'
import { SeleccionEmpresaProveedor } from '@/modules/conta/seleccion/SeleccionEmpresa'
import { COLORES_DE_LAS_PANTALLAS, HOY, INICIO, MEDIDAS, NIVELES_DEL_MENU, TECLAS, TEXTOS, TIPOS_DE_TARJETA, type Area, type Pantalla, type SinHacer, type TipoTarjeta } from './datosMenu'
import { apartadosDe, areasQueSalen, buscarEnElMenu, cifraCorta, claveAbierta, cuentaDe, cuentaDelArea, dondeEstas, faltanEn, letrasDeEmpresa, llevaClientes, ponerEnAbierta, repartirAbiertas, rutaDeVecina, sueltasQueSalen, todasLasQueSalen, visitar, type Abierta, type Cuentas } from './modeloMenu'
import { useAbiertas } from './pestanasAbiertas'
import { useMiAcceso } from '@/modules/conta/administracion/useMiAcceso'
import { conMisPermisos } from './permisosDelMenu'
import { alternarFavorita, cambiarMenu, MENU_DE_FABRICA, plegarMenu, TOPE_FAVORITAS, useGama, usePreferenciasMenu, type CualMenu } from './preferencias'
import { buscarClientes } from './ordenado/datosClientes'
import { LadoOrdenado, MarcaDelMenu, PestanasClientes } from './ordenado/Lado'
import { abreElDespacho, GRUPO_DEL_DESPACHO, type AreaOrdenada } from './ordenado/ordenar'
import { usePestanasClientes } from './ordenado/usePestanasClientes'
import { usePorRevisar } from './usePorRevisar'
import { useTeclasDelMenu } from './useTeclasDelMenu'
import { MARCA_CRM } from '@/modules/conta/crm/menu'
import { NexoDelCliente } from '@/modules/conta/cinta360/NexoDelCliente'
import '@/modules/conta/cinta360/cinta360.css'
import '@/modules/conta/cinta360/gama.css'
import '@/modules/conta/cinta360/menu.css'
import '@/modules/conta/cinta360/menuOrdenado.css'

const FAVORITAS = 'favoritas'
const CLAVE_DENSIDAD = 'sumied:cinta:densidad'
type Densidad = 'compacta' | 'comoda'
const leerDensidad = (): Densidad => { try { return localStorage.getItem(CLAVE_DENSIDAD) === 'comoda' ? 'comoda' : 'compacta' } catch { return 'compacta' } }
const BASE = rutaConta('')

/** `entera`: la pantalla trae su propio marco (el CRM, el alta) y ocupa todo el hueco; su Ctrl K es el suyo. */
const NEXO_ABIERTO = 'sumied.nexo.abierto'

export function MarcoMenu({ children, entera = false }: { children: ReactNode; entera?: boolean }) {
  const alElegirRef = useRef<((empresa: string) => void) | null>(null)
  return (
    <SeleccionEmpresaProveedor alEntrar={false} alElegir={alElegirRef}>
      <Marco entera={entera} alElegirRef={alElegirRef}>{children}</Marco>
    </SeleccionEmpresaProveedor>
  )
}

/** Con qué pantalla del menú se entra (viaja con la navegación): hay varias en la misma dirección, los modelos del trimestre. */
const desde = (pantalla: string) => ({ pantalla })
const pulsadaEn = (estado: unknown): string | null =>
  estado && typeof estado === 'object' && 'pantalla' in estado && typeof estado.pantalla === 'string' ? estado.pantalla : null

/** Lo último que se supo de la cuenta: al pasar de una pantalla del CRM a otra el marco se monta de nuevo, y el menú no parpadea. */
let recordado: { cuenta: string | null; empresa: string | null; ctx: Contexto } | null = null

function Marco({ children, entera, alElegirRef }: { children: ReactNode; entera: boolean; alElegirRef: RefObject<((empresa: string) => void) | null> }) {
  const { pathname, search, key, state } = useLocation()
  const navegar = useNavigate()
  const movil = useIsMobile()
  const { accountId, userId, userName, soloContabilidad } = useCuentaConta()
  const { activa, empresas, elegir } = useEmpresas()
  const sel = useSeleccionEmpresa()
  const { favoritas, menu, plegado } = usePreferenciasMenu()
  const ordenado = (menu ?? MENU_DE_FABRICA) === 'ordenado'
  const marca = useGama()?.marca ?? GAMAS[0].marca
  const { abiertas, poner } = useAbiertas(accountId)
  const [densidad, setDensidad] = useState<Densidad>(leerDensidad)
  const [buscando, setBuscando] = useState(false)
  const [aviso, setAviso] = useState('')
  // El panel y el cajón se abren EN una pantalla: al ir a otra, se cierran solos.
  const [panel, setPanel] = useState<{ id: string; en: string; apartado?: string } | null>(null)
  const [cajonEn, setCajonEn] = useState<string | null>(null)
  const panelId = panel?.en === key ? panel.id : null
  const cajon = cajonEn === key
  const alAbrir = useRef<HTMLElement | null>(null)
  const elPanel = useRef<HTMLElement>(null)
  const vecinas = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const raiz = document.documentElement
    raiz.dataset.cinta = 'si'
    raiz.dataset.menu = 'nuevo'
    raiz.style.setProperty('--c360-marca', marca)
    return () => { delete raiz.dataset.cinta; delete raiz.dataset.menu; raiz.style.removeProperty('--c360-marca') }
  }, [marca])

  const abrirBuscador = useCallback(() => setBuscando(true), [])
  const { ctx: ctxAhora, listo, errorDelContexto, marco, setHuecoPeriodo, cambiarPreferencias, avisoPreferencias, quitarAvisoPreferencias, ...lado } = useMarcoDeLaCinta({ densidad, abrirBuscador })
  // Al cambiar de empresa, lo suyo tarda un momento en leerse: mientras, el menú se queda como estaba, no se encoge y vuelve.
  const [ultimo, setUltimo] = useState(() => (ordenado && recordado?.cuenta === accountId ? recordado.ctx : ctxAhora))
  if (listo && ultimo !== ctxAhora) setUltimo(ctxAhora)
  const ctx = listo ? ctxAhora : ultimo
  const [seSupo, setSeSupo] = useState(() => recordado !== null && recordado.cuenta === accountId)
  if (listo && !seSupo) setSeSupo(true)
  useEffect(() => { if (listo) recordado = { cuenta: accountId, empresa: activa?.id ?? null, ctx: ctxAhora } }, [listo, accountId, activa?.id, ctxAhora])
  const mio = useMiAcceso(accountId)
  const camino = pathname.startsWith(BASE) ? pathname.slice(BASE.length).replace(/^\/+|\/+$/g, '') : pathname
  const deAntes = useMemo(() => conMisPermisos(areasQueSalen(ctx), mio), [ctx, mio])
  const arriba = useMemo(() => sueltasQueSalen(ctx), [ctx])
  const orden = usePestanasClientes({ encendido: ordenado, salen: deAntes, sueltas: arriba, ctx, sabido: listo || seSupo || errorDelContexto, alDia: listo || errorDelContexto || recordado?.empresa === activa?.id, camino, pulsada: pulsadaEn(state) })
  const areas = ordenado ? orden.areas : deAntes
  const despacho = llevaClientes(ctx)
  // Lo que espera, con la misma vara que cada pantalla: lo de la empresa, lo del CRM, lo de hoy y lo de todos los clientes.
  const deLaEmpresa = useCuentasMenu()
  const crm = useSinContestarCrm(accountId, false)
  const paraHoy = useParaHoy(accountId, userId)
  const porRevisar = usePorRevisar(accountId, empresas)
  const cuentas: Cuentas = { ...deLaEmpresa, crm: crm?.estado === 'listo' ? crm.r.total : null, hoy: paraHoy, porRevisar }
  const sitio = ordenado ? orden.sitio : dondeEstas(areas, camino, search, pulsadaEn(state))
  const { area, pantalla } = sitio
  const enLaEmpresa = ordenado ? orden.enSuEmpresa : area ? area.de === 'empresa' : pantalla?.id === INICIO.id
  const favoritasQueSalen = useMemo(() => {
    const todas = new Map(todasLasQueSalen(areas).map((x) => [x.pantalla.id, x]))
    return favoritas.flatMap((id) => { const x = todas.get(id); return x ? [x] : [] })
  }, [areas, favoritas])
  const lasDelPanel = panelId ? areas.find((a) => a.id === panelId) ?? null : null
  // Un área partida en apartados se abre por el de la pantalla que se mira.
  const apartados = lasDelPanel ? apartadosDe(lasDelPanel) : []
  const apartado = panel?.apartado ?? (lasDelPanel && area?.id === lasDelPanel.id ? sitio.tarjeta?.apartado : undefined) ?? apartados[0]
  const { buscar: buscarEnOrden, despacho: conClientes } = orden
  const buscarOpciones = useCallback((q: string) => (ordenado ? buscarEnOrden(q) : buscarEnElMenu(q, areas, rutaConta, [...arriba, INICIO])), [ordenado, buscarEnOrden, areas, arriba])
  const buscarEnClientes = useCallback((q: string) => buscarClientes(accountId ?? '', q), [accountId])
  useEffect(() => { alElegirRef.current = ordenado ? orden.alElegirEmpresa : null })

  // La pantalla del menú que se mira se queda en las abiertas, con la empresa y la dirección por la que se va.
  const empresaDe = enLaEmpresa ? activa?.id ?? null : null
  const nombreEmpresaDe = enLaEmpresa ? activa?.nombre ?? null : null
  // Una pantalla de la empresa, cuando ya se sabe de cuál (al entrar, la empresa llega un momento después).
  const abierta: Abierta | null = area && pantalla && !orden.ficha && (!enLaEmpresa || activa)
    ? { pantalla: pantalla.id, nombre: nombreEntero(pantalla), empresa: empresaDe, nombreEmpresa: nombreEmpresaDe, url: `${pathname}${search}` } : null
  const claveActual = abierta ? claveAbierta(abierta) : null
  const comoTexto = JSON.stringify(abierta)
  // Pasar por una pantalla no la deja abierta (Julio, 26/12): se queda si se hace algo en ella. Hacer algo es escribir, elegir o
  // pulsar un botón suyo, o que cambie su dirección (un filtro, una ficha) después de haberla tocado.
  const tocada = useRef<string | null>(null)
  const anterior = useRef<Abierta | null>(null)
  useEffect(() => {
    const a = JSON.parse(comoTexto) as Abierta | null
    if (!a) return
    const antes = anterior.current
    anterior.current = a
    const clave = claveAbierta(a)
    if (antes === null || claveAbierta(antes) !== clave) tocada.current = null
    const seMueve = tocada.current === clave && antes !== null && antes.url !== a.url
    poner((l) => { const con = visitar(l, a); return seMueve ? ponerEnAbierta(con, clave, { trabajada: true }) : con })
  }, [comoTexto, poner])
  const trabajar = () => {
    if (claveActual && abiertas.some((x) => claveAbierta(x) === claveActual && !x.trabajada)) poner((l) => ponerEnAbierta(l, claveActual, { trabajada: true }))
  }
  const alTocar = () => { tocada.current = claveActual }
  const alPulsarDentro = (e: MouseEvent<HTMLElement>) => { if ((e.target as Element).closest('button, [role="button"], [role="tab"], [role="option"]')) trabajar() }
  // En una pantalla estrecha, la vecina que se mira se trae a la vista.
  useEffect(() => {
    vecinas.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [claveActual])

  const cerrar = useCallback(() => { setPanel(null); setCajonEn(null); alAbrir.current?.focus() }, [])
  const abrirPanel = (id: string, boton: HTMLElement) => {
    if (panelId === id) { cerrar(); return }
    if (!movil || !cajon) alAbrir.current = boton
    setPanel({ id, en: key })
  }
  useEffect(() => { if (panelId) elPanel.current?.focus() }, [panelId])
  const algoAbierto = panelId !== null || cajon
  // Nexo al lado, desde cualquier pantalla: se queda abierto al cambiar de pantalla o de empresa. En el Inicio de la empresa
  // y dentro de Nexo no sale: ya se está viendo.
  // En una pantalla estrecha tapa lo de debajo: solo vale para la pantalla en la que se abrió, y se cierra con Escape.
  const [nexoEn, setNexoEn] = useState(() => sessionStorage.getItem(NEXO_ABIERTO))
  const estrecha = window.matchMedia?.('(max-width: 1100px)').matches ?? false
  const nexo = nexoEn !== null && (!estrecha || nexoEn === pathname)
  const ponerNexo = useCallback((v: boolean) => {
    setNexoEn(v ? pathname : null)
    if (v) sessionStorage.setItem(NEXO_ABIERTO, pathname); else sessionStorage.removeItem(NEXO_ABIERTO)
  }, [pathname])
  // Ficha única, paso 3 · La vuelta a la ficha, arriba en todas las pantallas de la empresa (solo un despacho tiene fichas). En el
  // menú ordenado, la ficha ya es lo primero del menú del cliente.
  const conFicha = !ordenado && ctx.crm && enLaEmpresa && !!activa && area?.id !== 'crm'
  const conNexo = !ordenado && ctx.crm && !!activa && area?.id !== 'crm' && pantalla?.id !== INICIO.id
  useEffect(() => {
    if (!nexo || !estrecha || algoAbierto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') ponerNexo(false) }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [nexo, estrecha, algoAbierto, ponerNexo])
  useEffect(() => {
    if (!algoAbierto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [algoAbierto, cerrar])
  // Con algo sin guardar, avisoSalir.ts para el clic en el enlace antes de que llegue aquí: el desplegable se cierra igual, que si
  // no tapa la pregunta. Después del clic, no durante: quitar el enlace a medias dejaría la navegación en manos del navegador.
  useEffect(() => {
    if (!algoAbierto) return
    const alClic = (e: globalThis.MouseEvent) => { if (destinoDelClic(e)) window.setTimeout(() => { setPanel(null); setCajonEn(null) }) }
    window.addEventListener('click', alClic, true)
    return () => window.removeEventListener('click', alClic, true)
  }, [algoAbierto])

  // Ctrl K (⌘K en Mac) abre «Buscar todo» desde cualquier sitio, también escribiendo en un campo.
  useEffect(() => {
    if (entera) return
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setPanel(null); setBuscando((v) => !v) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [entera])

  useTeclasDelMenu({ pathname, apagadas: entera || buscando, buscar: abrirBuscador })

  // Lo que ha pasado se dice en pantalla y se va solo.
  useEffect(() => {
    if (!aviso) return
    const t = window.setTimeout(() => setAviso(''), 4000)
    return () => window.clearTimeout(t)
  }, [aviso])
  // El nivel se guarda en la base: se dice cuando ha quedado guardado, o que no ha podido ser.
  useEffect(() => {
    if (!avisoPreferencias) return
    const t = window.setTimeout(quitarAvisoPreferencias, 4000)
    return () => window.clearTimeout(t)
  }, [avisoPreferencias, quitarAvisoPreferencias])
  const dicho = aviso || (avisoPreferencias?.texto ?? '')
  const marcar = (p: Pantalla) => {
    const estaba = favoritas.includes(p.id)
    if (!alternarFavorita(p.id)) { setAviso(`Ya tienes ${TOPE_FAVORITAS} favoritas. Quita una para añadir «${p.nombre}».`); return }
    setAviso(estaba ? `Quitada de favoritas: «${p.nombre}».` : `Añadida a favoritas: «${p.nombre}».`)
  }
  const cambiarDensidad = (d: Densidad) => {
    setDensidad(d)
    try { localStorage.setItem(CLAVE_DENSIDAD, d) } catch { /* sin almacén: solo en memoria */ }
  }

  const irAPestana = (a: Abierta) => {
    irse(() => {
      if (a.empresa && a.empresa !== activa?.id && empresas.some((e) => e.id === a.empresa)) elegir(a.empresa)
      navegar(a.url, { state: desde(a.pantalla) })
    })
  }
  // La que se mira no se repite aquí: ya la dice la fila de sus vecinas (Julio, 26/12: «¿recordatorio en 3 sitios a la vez?»).
  const quepan = useCuantasCaben()
  const caben = ordenado ? 0 : quepan
  const reparto = useMemo(() => repartirAbiertas(abiertas, caben), [abiertas, caben])
  const sinLaActual = (l: readonly Abierta[]) => l.filter((a) => claveAbierta(a) !== claveActual)
  const otras = sinLaActual(reparto.abiertas)
  const recientes = sinLaActual(reparto.recientes).slice(0, MEDIDAS.recientes)
  // Cerrarla la deja en Recientes, por si ha sido sin querer.
  const cerrarPestana = (a: Abierta) => poner((l) => ponerEnAbierta(l, claveAbierta(a), { trabajada: false, fijada: false }))
  const fijar = (a: Abierta) => {
    if (!a.fijada && abiertas.filter((x) => x.fijada).length >= MEDIDAS.abiertas) { setAviso(`Ya tienes ${MEDIDAS.abiertas} fijadas. Suelta una para fijar «${a.nombre}».`); return }
    poner((l) => ponerEnAbierta(l, claveAbierta(a), a.fijada ? { fijada: false, trabajada: true } : { fijada: true }))
    setAviso(a.fijada ? `«${a.nombre}» ya no está fijada.` : `Fijada: «${a.nombre}». Se queda siempre a mano.`)
  }

  const suelta = (p: Pantalla, n?: number | null) => (
    <Boton key={p.id} cuantas={n ?? 0} icono={p.icono} nombre={p.nombre} actual={!area && pantalla?.id === p.id} a={rutaConta(p.ruta)} id={p.id} alIr={() => { setPanel(null); setCajonEn(null) }} />
  )
  const deArea = (a: Area) => (
    <Boton key={a.id} cuantas={cuentaDelArea(a, cuentas)} icono={a.icono} nombre={a.nombre} actual={area?.id === a.id} abierto={panelId === a.id} id={a.id} alPulsar={(b) => abrirPanel(a.id, b)} />
  )
  const fila = (p: Pantalla, tipo: TipoTarjeta, corta = false) => (
    <Fila key={p.id} corta={corta} cuantas={cuentaDe(p, cuentas)} pantalla={p} tipo={tipo} actual={sitio.exacta && pantalla?.id === p.id} favorita={favoritas.includes(p.id)} marcar={() => marcar(p)} alIr={() => { setPanel(null); setCajonEn(null) }} />
  )
  // El logo de la empresa, si lo ha puesto en «Tu empresa»; si no, sus letras con su color.
  const ficha = ctx.logoEmpresa ? <img className="m-ficha" src={ctx.logoEmpresa} alt="" /> : <i className="m-ficha" style={{ background: (ordenado && orden.cliente?.color) || colorDeEmpresa(marco.colorEmpresa, activa?.nombre) }} aria-hidden="true">{letrasDeEmpresa(activa?.nombre)}</i>
  const inicioDeLaMarca = (ctx.crm || conClientes) && arriba[0] ? arriba[0] : INICIO
  const marcaDelMenu = (donde: 'fila' | 'menu') => <MarcaDelMenu a={rutaConta(inicioDeLaMarca.ruta)} nombre={inicioDeLaMarca.nombre} donde={donde} alIr={() => { setPanel(null); setCajonEn(null) }} />
  const hermanas = sitio.tarjeta && !sitio.tarjeta.pestanasPropias ? sitio.tarjeta.pantallas : []
  const estrella = sitio.exacta && pantalla && (
    <button type="button" className="m-fijar" aria-pressed={favoritas.includes(pantalla.id)}
      aria-label={favoritas.includes(pantalla.id) ? TEXTOS.quitar : TEXTOS.anadir} title={favoritas.includes(pantalla.id) ? TEXTOS.quitar : TEXTOS.anadir} onClick={() => marcar(pantalla)}>
      <Star size={17} aria-hidden="true" />
    </button>
  )
  const deTarjeta = (t: Area['tarjetas'][number]) => t.pantallas.map((p) => (
    <Link key={p.id} to={rutaConta(rutaDeVecina(p.ruta, t.conserva, search))} state={desde(p.id)} aria-current={sitio.exacta && p.id === pantalla?.id ? 'page' : undefined}>{p.corto ?? nombreEntero(p)}</Link>
  ))
  const cambiarDeMenu = (m: CualMenu) => irse(() => { setPanel(null); setCajonEn(null); cambiarMenu(m) })
  const estilo = {
    '--c360-marca': marca, '--m-menu': `${MEDIDAS.menu}px`, '--m-menu-tableta': `${MEDIDAS.menuTableta}px`, '--m-panel': `${MEDIDAS.panel}px`, '--m-columna': `${MEDIDAS.columna}px`,
    ...(ordenado && lasDelPanel ? { '--m-columnas': Math.min(3, lasDelPanel.tarjetas.length), '--m-panel': `${Math.min(3, lasDelPanel.tarjetas.length) * 300 + 60}px` } : {}),
  } as CSSProperties

  return (
    <MarcoContexto.Provider value={marco}>
      <div className="c360 m-marco cx-colores" data-densidad={densidad} data-movil={movil || undefined} data-abierto={algoAbierto || undefined} data-exacta={(area !== null && sitio.exacta) || undefined} data-ordenado={ordenado || undefined} data-plegado={(ordenado && plegado && !movil) || undefined} data-prueba="marco-menu" style={estilo}>
        {ordenado && conClientes && <PestanasClientes marca={marcaDelMenu('fila')} {...orden.pestanas} />}
        {algoAbierto && <div className="m-velo" onClick={cerrar} data-prueba="menu-velo" />}
        {ordenado && (!movil || cajon) && (
          <LadoOrdenado marca={conClientes ? null : marcaDelMenu('menu')} areas={orden.lado} actual={area?.id ?? null} abierta={panelId} cliente={orden.cliente} otraPropia={orden.otraPropia} plegado={plegado && !movil} plegar={movil ? null : plegarMenu}
            cuantas={(a: AreaOrdenada) => { const n = cuentaDelArea(a, cuentas); return { n, texto: cifraCorta(n) } }} abrirPanel={abrirPanel} alIr={() => { setPanel(null); setCajonEn(null) }}
            nuestra={conClientes && !orden.cliente ? { delante: abreElDespacho(orden.lado), rotulo: GRUPO_DEL_DESPACHO, ir: () => { setPanel(null); setCajonEn(null); if (!orden.irALaPropia()) { setAviso('Elige cuál es la empresa de tu despacho.'); sel?.abrirVentana() } } } : null} />
        )}
        {!ordenado && (!movil || cajon) && (
          <nav className="m-lado" aria-label="Menú">
            <Link to={rutaConta((ctx.crm ? arriba[0] : INICIO).ruta)} className="m-logo" aria-label={`${MARCA.nombre}, ${(ctx.crm ? arriba[0] : INICIO).nombre}`}><LogoHorizontal alto={24} blanco /></Link>
            {arriba.map((p) => suelta(p, p.id === HOY.id ? paraHoy : porRevisar))}
            <span className="m-de">{despacho ? TEXTOS.deTodos : TEXTOS.deLaCuenta}</span>
            {areas.filter((a) => a.de === 'todos').map(deArea)}
            <span className="m-de">{TEXTOS.deLaEmpresa}</span>
            {!ctx.soloCrm && suelta(INICIO)}
            {areas.filter((a) => a.de === 'empresa').map(deArea)}
          </nav>
        )}
        {panelId && (
          <nav className="m-panel" ref={elPanel} tabIndex={-1} aria-label={lasDelPanel?.nombre ?? TEXTOS.favoritas} data-prueba={`menu-panel-${panelId}`}>
            <div className="m-panel-cabeza">
              <i className="m-panel-icono" aria-hidden="true">{lasDelPanel ? <lasDelPanel.icono size={21} /> : <Star size={21} />}</i>
              <h2>{lasDelPanel?.nombre ?? TEXTOS.favoritas}</h2>
              <span className="m-panel-de">
                {ordenado && lasDelPanel ? <b>{orden.cliente?.nombre ?? (conClientes ? TEXTOS.deTodos : activa?.nombre)}</b> : lasDelPanel?.de === 'empresa' ? <>{ficha}<b>{activa?.nombre ?? TEXTOS.sinEmpresa}</b></> : lasDelPanel ? (despacho ? TEXTOS.apoyoDeTodos : TEXTOS.apoyoDeLaCuenta) : TEXTOS.apoyoFavoritas}
              </span>
              <button type="button" className="m-suave" onClick={cerrar}><X size={16} aria-hidden="true" />{TEXTOS.cerrar}</button>
            </div>
            {lasDelPanel && panel && apartados.length > 0 && (
              <div className="m-apartados" role="group" aria-label={`Apartados de ${lasDelPanel.nombre}`}>
                {apartados.map((x) => (
                  <button key={x} type="button" aria-pressed={x === apartado} onClick={() => setPanel({ ...panel, apartado: x })}>
                    {x}<Cuantas n={cuentaDelArea({ ...lasDelPanel, tarjetas: lasDelPanel.tarjetas.filter((t) => t.apartado === x) }, cuentas)} />
                  </button>
                ))}
              </div>
            )}
            <div className="m-tarjetas">
              {lasDelPanel
                ? lasDelPanel.tarjetas.filter((t) => t.apartado === undefined || t.apartado === apartado).map((t) => (
                  <Tarjeta key={t.titulo} titulo={t.titulo} tipo={t.tipo}>
                    {t.pantallas.map((p) => fila(p, t.tipo, true))}
                    {t.sinHacer?.map((x) => <FilaSinHacer key={x.ruta} que={x} actual={camino === x.ruta} alIr={() => { setPanel(null); setCajonEn(null) }} />)}
                  </Tarjeta>
                ))
                : areas.map((a) => {
                  const suyas = favoritasQueSalen.filter((x) => x.area.id === a.id)
                  return suyas.length > 0 && <Tarjeta key={a.id} titulo={a.nombre} tipo="configurar">{suyas.map((x) => fila(x.pantalla, x.tarjeta.tipo))}</Tarjeta>
                })}
            </div>
            {!lasDelPanel && favoritasQueSalen.length === 0 && <p>{TEXTOS.sinFavoritas}</p>}
            {!lasDelPanel && recientes.length > 0 && (
              <div className="m-tarjetas"><Tarjeta titulo={TEXTOS.recientes} tipo="consultar"><ListaRecientes de={activa?.id} lista={recientes} alIr={irAPestana} alFijar={movil ? undefined : fijar} /></Tarjeta></div>
            )}
            {lasDelPanel?.tarjetas.some((t) => t.sinHacer?.length) && <p className="m-en-gris">{TEXTOS.enGris}</p>}
            {lasDelPanel && <Faltan nombres={faltanEn(lasDelPanel, ctx)} />}
          </nav>
        )}

        <div className="m-centro">
          <header className="m-arriba">
            {movil && (
              <button type="button" className="m-icono" aria-label="Menú" aria-expanded={cajon} data-prueba="menu-cajon"
                onClick={(e) => { alAbrir.current = e.currentTarget; setCajonEn(cajon ? null : key) }}><Menu size={22} aria-hidden="true" /></button>
            )}
            {orden.fichaArriba && <span className="mo-etiqueta" style={{ background: orden.cliente?.color }} title={orden.cliente?.nif ?? undefined} data-prueba="menu-etiqueta-cliente">{orden.cliente?.nombre}</span>}
            {orden.conEmpresaArriba && <button type="button" className="m-empresa" style={ordenado && orden.cliente ? { '--c360-marca': orden.cliente.color, '--c360-marca-suave': '#fff' } as CSSProperties : undefined} data-dentro={enLaEmpresa || undefined} data-prueba="cambiar-empresa" aria-haspopup="dialog" aria-expanded={sel?.abierta}
              aria-keyshortcuts="Control+E" title="Cambiar de empresa (Ctrl E)" onClick={() => { setPanel(null); sel?.abrirVentana() }}>
              {ficha}
              <span><b data-prueba="empresa-abierta" title={activa?.razonSocial ?? activa?.nombre}>{activa?.nombre ?? TEXTOS.sinEmpresa}</b><small>{ordenado ? activa?.nif ?? TEXTOS.elegida : enLaEmpresa ? TEXTOS.trabajas : TEXTOS.elegida} · {TEXTOS.cambiar}</small></span>
            </button>}
            {conFicha && (
              <button type="button" className="m-nexo" data-prueba="ver-su-ficha" title="Abrir la ficha de este cliente" onClick={() => { setPanel(null); navegar(rutaConta(`${CONTA.rutas.fichaCliente}/${encodeURIComponent(activa?.id ?? '')}`)) }}>
                <Contact size={18} aria-hidden="true" /><span>Ver su ficha</span>
              </button>
            )}
            {conNexo && (
              <button type="button" className="m-nexo" data-prueba="menu-nexo" aria-expanded={nexo} aria-label={TEXTOS.nexo} title={TEXTOS.nexo} onClick={() => ponerNexo(!nexo)}>
                <Waypoints size={18} aria-hidden="true" /><span>{MARCA_CRM.nombre}</span>
              </button>
            )}
            <div className="c360-periodo" ref={setHuecoPeriodo} />
            <button type="button" className="m-buscar" aria-label={ordenado && conClientes ? 'Buscar un cliente o una pantalla' : TEXTOS.buscar} onClick={() => { setPanel(null); setBuscando(true) }} aria-keyshortcuts={entera ? undefined : 'Control+K'}>
              <Search size={17} aria-hidden="true" /><span>{ordenado && conClientes ? 'Buscar un cliente o una pantalla' : TEXTOS.buscar}</span>{!entera && <kbd>Ctrl K</kbd>}
            </button>
            <div className="m-favoritas" role="group" aria-label={TEXTOS.favoritas}>
              {favoritasQueSalen.slice(0, MEDIDAS.favoritasArriba).map(({ pantalla: p }) => (
                <Link key={p.id} to={rutaConta(p.ruta)} state={desde(p.id)}><Star size={14} aria-hidden="true" />{p.nombre}</Link>
              ))}
              <button type="button" data-prueba="menu-favoritas" aria-expanded={panelId === FAVORITAS} onClick={(e) => abrirPanel(FAVORITAS, e.currentTarget)}>
                {favoritasQueSalen.length > MEDIDAS.favoritasArriba || movil ? `Todas (${favoritasQueSalen.length})` : TEXTOS.favoritas}
              </button>
            </div>
            <div className="m-persona-hueco">
              <Campana clase="c360-campana" />
              <Persona nombre={userName} aFolvy={!ctx.solo} conOscuro={/^(crm|renta)(\/|$)/.test(camino)} densidad={densidad} cambiarDensidad={cambiarDensidad}
                nivel={marco.nivel ?? 'medio'} cambiarNivel={(n) => cambiarPreferencias({ nivel: n.nivel }, `${TEXTOS.nivel}: ${n.nombre.toLowerCase()}.`)}
                ordenado={ordenado} cambiarDeMenu={cambiarDeMenu} />
            </div>
          </header>

          {otras.length > 0 && !movil && !ordenado && (
            <nav className="m-abiertas" aria-label={TEXTOS.abiertas}>
              <b>{TEXTOS.abiertas}</b>
              {otras.map((a) => (
                <span key={claveAbierta(a)} data-fijada={a.fijada || undefined}>
                  <button type="button" onClick={() => irAPestana(a)}><Nombre a={a} de={activa?.id} /></button>
                  <Fijar a={a} alFijar={fijar} />
                  {!a.fijada && <button type="button" className="m-chico" aria-label={`Cerrar ${a.nombre}`} title="Cerrar" onClick={() => cerrarPestana(a)}><X size={14} aria-hidden="true" /></button>}
                </span>
              ))}
              {recientes.length > 0 && <Recientes de={activa?.id} lista={recientes} alIr={irAPestana} alFijar={fijar} />}
            </nav>
          )}

          {ordenado && area && !(area as AreaOrdenada).pestanasPropias && (
            <>
              <nav className="m-vecinas mo-apartados" aria-label={area.nombre} data-prueba="menu-apartados">
                <button type="button" className="m-area" aria-expanded={panelId === area.id} onClick={(e) => abrirPanel(area.id, e.currentTarget)}>{area.nombre}<ChevronDown size={15} aria-hidden="true" /></button>
                {area.tarjetas.length > 1 && area.tarjetas.map((t) => (
                  <Link key={t.titulo} to={rutaConta(rutaDeVecina(t.pantallas[0].ruta, t.conserva, search))} state={desde(t.pantallas[0].id)} aria-current={t === sitio.tarjeta ? 'true' : undefined}>{t.titulo}</Link>
                ))}
                {estrella}
              </nav>
              {hermanas.length > 1 && sitio.tarjeta && <nav className="m-vecinas mo-hermanas" ref={vecinas} aria-label={sitio.tarjeta.titulo}>{deTarjeta(sitio.tarjeta)}</nav>}
            </>
          )}
          {!ordenado && area && (
            <nav className="m-vecinas" ref={vecinas} aria-label={sitio.tarjeta?.titulo ?? area.nombre}>
              <button type="button" className="m-area" aria-expanded={panelId === area.id} onClick={(e) => abrirPanel(area.id, e.currentTarget)}>
                {area.nombre}<ChevronDown size={15} aria-hidden="true" />
              </button>
              {hermanas.length > 1 && sitio.tarjeta && deTarjeta(sitio.tarjeta)}
              {estrella}
            </nav>
          )}

          <div className="m-cuerpo">
            <div className="c360-cuerpo" onPointerDownCapture={alTocar} onKeyDownCapture={alTocar} onChangeCapture={trabajar} onClickCapture={alPulsarDentro}>{orden.cambiandoDeEmpresa ? <p className="mo-espera" role="status">Abriendo la empresa del despacho…</p> : <CuerpoCinta entera={entera} densidad={densidad} movil={movil} lado={lado} deLaEmpresa={area?.de === 'empresa' && !sitio.tarjeta?.deLaPersona} salidas={sitio.exacta && !movil && pantalla?.salidas && !/[?&]ver=listado\b/.test(search) ? { titulo: pantalla.nombre, cuales: pantalla.salidas } : undefined}>{children}</CuerpoCinta>}</div>
            {conNexo && nexo && accountId && activa && (
              <aside className="m-nexo-lado" aria-label={TEXTOS.nexo} data-prueba="menu-nexo-lado">
                <div className="m-nexo-cabeza"><span>{ficha}<b>{activa.nombre}</b></span>
                  <button type="button" className="m-suave" onClick={() => ponerNexo(false)}><X size={16} aria-hidden="true" />{TEXTOS.cerrar}</button></div>
                <NexoDelCliente key={activa.id} cuenta={accountId} companyId={activa.id} />
              </aside>
            )}
          </div>
        </div>

        <p className="m-aviso" role="status" data-visible={dicho !== '' || undefined}>{dicho}</p>
        {buscando && <div className="cx cxm c360-suelto"><Buscador cerrar={() => setBuscando(false)} solo={soloContabilidad} conPregunta={false} ctx={ctx} pantallas={buscarOpciones} clientes={ordenado && conClientes ? buscarEnClientes : undefined} /></div>}
      </div>
    </MarcoContexto.Provider>
  )
}

const nombreEntero = (p: Pantalla) => (p.numero ? `${p.numero} · ${p.nombre}` : p.nombre)

/** Un botón del menú de la izquierda: con `a`, va a su pantalla; sin él, abre el panel del área. */
function Boton({ cuantas, icono: Icono, nombre, actual, abierto, a, id, alPulsar, alIr }: {
  cuantas: number; icono?: Area['icono']; nombre: string; actual: boolean; abierto?: boolean; a?: string; id: string; alPulsar?: (b: HTMLElement) => void; alIr?: () => void
}) {
  const dentro = <>{Icono && <Icono size={19} aria-hidden="true" />}<span>{nombre}</span><Cuantas n={cuantas} /></>
  const comun = { className: 'm-boton', 'data-prueba': `menu-${id}`, 'aria-current': actual ? 'page' as const : undefined }
  if (a) return <Link {...comun} to={a} onClick={alIr}>{dentro}</Link>
  return <button {...comun} type="button" aria-expanded={abierto} onClick={(e) => alPulsar?.(e.currentTarget)}>{dentro}</button>
}

/** El número de lo que espera; sin nada, no sale. */
function Cuantas({ n }: { n: number }) {
  if (n === 0) return null
  return <b className="m-cuantas" data-prueba="menu-cuantas"><span aria-hidden="true">{cifraCorta(n)}</span><span className="m-oculto">, {n.toLocaleString('es-ES')} {TEXTOS.pendientes}</span></b>
}

function Tarjeta({ titulo, tipo, children }: { titulo: string; tipo: TipoTarjeta; children: ReactNode }) {
  return <section className="m-tarjeta" aria-label={titulo} style={{ '--m-tinta': TIPOS_DE_TARJETA[tipo].tinta } as CSSProperties}><h3>{titulo}</h3>{children}</section>
}

/** Una función que aún no está: en gris, y lleva a su «Todavía no». */
function FilaSinHacer({ que, actual, alIr }: { que: SinHacer; actual: boolean; alIr: () => void }) {
  return (
    <div className="m-fila" data-falta data-actual={actual || undefined}>
      <Link to={rutaConta(que.ruta)} title={TEXTOS.todaviaNo} aria-current={actual ? 'page' : undefined} data-prueba={`menu-falta-${que.ruta.split('/').pop()}`} onClick={alIr}>
        <span className="m-fila-icono" aria-hidden="true" /><span>{que.nombre}</span><span className="m-oculto">, {TEXTOS.todaviaNo}</span>
      </Link>
    </div>
  )
}

function Fila({ corta, cuantas, pantalla: p, tipo, actual, favorita, marcar, alIr }: { corta: boolean; cuantas: number; pantalla: Pantalla; tipo: TipoTarjeta; actual: boolean; favorita: boolean; marcar: () => void; alIr: () => void }) {
  const { tinta, fondo } = TIPOS_DE_TARJETA[tipo]
  const seLlama = (corta && p.corto) || p.nombre
  const entero = p.numero ? `${p.numero} · ${seLlama}` : seLlama
  return (
    <div className="m-fila" data-actual={actual || undefined} style={{ '--m-tinta': tinta, '--m-fondo': fondo } as CSSProperties}>
      <Link to={rutaConta(p.ruta)} state={desde(p.id)} aria-current={actual ? 'page' : undefined} aria-label={cuantas ? `${entero}, ${cuantas.toLocaleString('es-ES')} ${TEXTOS.pendientes}` : entero} data-prueba={`menu-ir-${p.id}`} onClick={alIr}>
        <span className="m-fila-icono" aria-hidden="true">{p.numero ?? (p.icono && <p.icono size={17} />)}</span><span>{seLlama}</span><Cuantas n={cuantas} />
      </Link>
      {p.formas?.map((f) => <Link key={f.nombre} className="m-forma" to={rutaConta(f.ruta)} aria-label={`${p.nombre}, ${f.nombre}`} onClick={alIr}>{f.nombre}</Link>)}
      <button type="button" className="m-estrella" aria-pressed={favorita} aria-label={`${favorita ? TEXTOS.quitar : TEXTOS.anadir}: ${p.nombre}`} onClick={marcar}><Star size={16} aria-hidden="true" /></button>
    </div>
  )
}

/** Regla 7: lo que aún no existe se dice, al pie y sin estorbar. */
function Faltan({ nombres }: { nombres: readonly string[] }) {
  if (nombres.length === 0) return null
  return <details className="m-faltan"><summary>{TEXTOS.faltan} ({nombres.length})</summary><ul>{nombres.map((n) => <li key={n}>{n}</li>)}</ul></details>
}

type NivelDelMenu = (typeof NIVELES_DEL_MENU)[number]

function Persona({ nombre, aFolvy, conOscuro, densidad, cambiarDensidad, nivel, cambiarNivel, ordenado, cambiarDeMenu }: {
  ordenado: boolean; cambiarDeMenu: (m: CualMenu) => void
  nombre: string | null; aFolvy: boolean; conOscuro: boolean; densidad: Densidad; cambiarDensidad: (d: Densidad) => void; nivel: string; cambiarNivel: (n: NivelDelMenu) => void
}) {
  const { abierto, setAbierto, alternar, caja, boton } = useDesplegable()
  const { esDemo } = useCuentaConta()
  const [enAyuda, setEnAyuda] = useState(false)
  // El carril del CRM no sale con este menú (piel.css): su «Tu forma de verlo» se cambia desde aquí.
  const [forma, cambiarForma] = useForma()
  const app = useInstalarAplicacion()
  const pantalla = usePantallaCompleta()
  const otra: Densidad = densidad === 'comoda' ? 'compacta' : 'comoda'
  const navegar = useNavigate()
  const [errorSalir, setErrorSalir] = useState<string | null>(null)
  const salir = async () => {
    setErrorSalir(null)
    const r = await signOut()
    if (!r.ok) { setErrorSalir(`No se ha podido cerrar la sesión: ${r.error ?? 'sin respuesta'}. Vuelve a probar.`); return }
    // Sin sesión, /login enseña la entrada; quedarse donde estaba dejaba la pantalla en blanco.
    navegar('/login')
  }
  const enlace = (a: string, texto: string) => <Link role="menuitem" to={rutaConta(a)} onClick={() => setAbierto(false)}>{texto}</Link>
  return (
    <div className="c360-salir" ref={caja}>
      <button type="button" ref={boton} className="c360-persona" aria-haspopup="menu" aria-expanded={abierto} aria-label={nombre ?? 'Tu cuenta'} data-prueba="menu-persona" onClick={() => { setEnAyuda(false); alternar() }}>{iniciales(nombre)}</button>
      {abierto && enAyuda && <Ayuda volver={() => setEnAyuda(false)} />}
      {abierto && !enAyuda && (
        <div className="c360-menu" role="menu">
          {nombre && <span className="c360-menu-titulo">{nombre}</span>}
          {/* Solo una cuenta de demostración tiene esa pantalla (volver a empezar): a las demás las llevaba a Ajustes. */}
          {esDemo && enlace('ajustes/cuenta', 'Tu cuenta')}
          {enlace(CONTA.rutas.colorPrograma, 'Color del programa')}
          {enlace(CONTA.rutas.novedades, 'Novedades')}
          {ordenado && enlace('ajustes/avisos', 'Avisos')}
          <button type="button" role="menuitem" data-prueba="menu-cambiar-de-menu" onClick={() => { setAbierto(false); cambiarDeMenu(ordenado ? 'antes' : 'ordenado') }}>{ordenado ? 'Volver al menú de antes' : 'Probar el menú nuevo'}</button>
          <button type="button" role="menuitem" data-prueba="menu-ayuda" onClick={() => setEnAyuda(true)}>{TEXTOS.ayuda}</button>
          <button type="button" role="menuitem" onClick={() => { setAbierto(false); cambiarDensidad(otra); cambiarForma({ densidad: otra === 'comoda' ? 'comodo' : 'compacto' }) }}>{otra === 'comoda' ? 'Ver más holgado' : 'Ver más junto'}</button>
          {conOscuro && <button type="button" role="menuitem" onClick={() => { setAbierto(false); cambiarForma({ tema: forma.tema === 'oscuro' ? 'claro' : 'oscuro' }) }}>{forma.tema === 'oscuro' ? 'Ver en claro' : 'Ver en oscuro'}</button>}
          {app.estado === 'instalable' && CON_MARCA && <button type="button" role="menuitem" onClick={() => { setAbierto(false); void app.instalar() }}>{`Instalar ${MARCA.nombre} en este ordenador`}</button>}
          {app.estado === 'safari' && CON_MARCA && <span className="c360-menu-titulo">{PISTA_SAFARI}</span>}
          {pantalla.puede && app.estado !== 'instalada' && <button type="button" role="menuitem" onClick={() => { setAbierto(false); pantalla.alternar() }}>{pantalla.activa ? 'Salir de pantalla completa' : 'Pantalla completa'}</button>}
          <div role="group" aria-label={TEXTOS.nivel} className="m-niveles">
            <span className="c360-menu-titulo">{TEXTOS.nivel}</span>
            {NIVELES_DEL_MENU.map((n) => (
              <button key={n.nivel} type="button" role="menuitemradio" aria-checked={nivel === n.nivel} title={n.dice} onClick={() => { setAbierto(false); cambiarNivel(n) }}>{n.nombre}</button>
            ))}
          </div>
          {aFolvy && <Link role="menuitem" to="/">{TEXTOS.folvy}</Link>}
          <button type="button" role="menuitem" onClick={() => { void salir() }}>Cerrar sesión</button>
          {errorSalir && <span className="c360-menu-titulo" role="alert">{errorSalir}</span>}
        </div>
      )}
    </div>
  )
}

/** Las teclas y lo que dice cada color, en el mismo desplegable. */
function Ayuda({ volver }: { volver: () => void }) {
  return (
    <div className="c360-menu m-ayuda" role="group" aria-label={TEXTOS.ayuda} data-prueba="menu-ayuda-abierta">
      <button type="button" onClick={volver} autoFocus>{TEXTOS.deLaAyuda}</button>
      <dl>{TECLAS.map((t) => <div key={t.tecla}><dt><kbd>{t.tecla}</kbd></dt><dd>{t.hace}</dd></div>)}</dl>
      <div className="cx cxm c360-suelto"><ul>{COLORES_DE_LAS_PANTALLAS.map((c) => <li key={c.tono}><span className="s-chip" data-tono={c.tono}>{c.nombre}</span> {c.dice}</li>)}</ul></div>
    </div>
  )
}

/** Cuántas pantallas abiertas caben en el ancho de esta ventana, sin que la fila se desplace. */
function useCuantasCaben(): number {
  return useSyncExternalStore(
    (f) => { window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) },
    () => MEDIDAS.abiertasEstrecha.reduce<number>((n, x) => (window.innerWidth < x.desde ? x.caben : n), MEDIDAS.abiertas),
  )
}

/** El nombre y, si es de otra empresa que la elegida, de cuál. Si no cabe, se acorta la empresa antes que la pantalla. */
function Nombre({ a, de }: { a: Abierta; de: string | undefined }) {
  const empresa = a.nombreEmpresa && a.empresa !== de ? a.nombreEmpresa.split(/\s+/).slice(0, 2).join(' ').replace(/,$/, '') : null
  return <span className="m-nombre" title={empresa ? `${a.nombre} · ${empresa}` : a.nombre}><span>{a.nombre}</span>{empresa && <small>{` · ${empresa}`}</small>}</span>
}

function Fijar({ a, alFijar }: { a: Abierta; alFijar: (a: Abierta) => void }) {
  const texto = a.fijada ? TEXTOS.soltar : TEXTOS.fijar
  return <button type="button" className="m-chico" aria-pressed={!!a.fijada} aria-label={`${texto} ${a.nombre}`} title={texto} onClick={() => alFijar(a)}><Pin size={14} aria-hidden="true" /></button>
}

/** Por las que se ha pasado y las que ya no caben: están a un toque, y se pueden fijar. */
function Recientes({ de, lista, alIr, alFijar }: { de: string | undefined; lista: readonly Abierta[]; alIr: (a: Abierta) => void; alFijar: (a: Abierta) => void }) {
  const { abierto, setAbierto, alternar, caja, boton } = useDesplegable()
  return (
    <div className="m-recientes" ref={caja}>
      <button type="button" ref={boton} aria-expanded={abierto} onClick={alternar} data-prueba="menu-recientes">{TEXTOS.recientes}<ChevronDown size={15} aria-hidden="true" /></button>
      {abierto && <div className="m-recientes-lista"><ListaRecientes de={de} lista={lista} alIr={(a) => { setAbierto(false); alIr(a) }} alFijar={alFijar} /></div>}
    </div>
  )
}

function ListaRecientes({ de, lista, alIr, alFijar }: { de: string | undefined; lista: readonly Abierta[]; alIr: (a: Abierta) => void; alFijar?: (a: Abierta) => void }) {
  return (
    <ul className="m-reciente">
      {lista.map((a) => <li key={claveAbierta(a)}><button type="button" onClick={() => alIr(a)}><Nombre a={a} de={de} /></button>{alFijar && <Fijar a={a} alFijar={alFijar} />}</li>)}
    </ul>
  )
}
