// src/modules/conta/cinta360/MarcoCinta.tsx
//
// Paso 2 de Sumied (20/12) · El marco de la cinta (maqueta «ERP 360 del despacho»). De arriba abajo, sin barra lateral:
//   1. la franja: la marca, las pestañas de los módulos, «Buscar todo» (Ctrl K) y la persona;
//   2. la cinta: los botones grandes del módulo elegido, en grupos con su título;
//   3. la barra de contexto: «Estás gestionando: <empresa>» (con el cambio de empresa de siempre), los recientes y la
//      densidad (Cómoda / Compacta);
//   4. la pantalla, que rueda dentro (la página no se mueve).
//
// Como en la cinta del núcleo: cambiar de pestaña no cambia de pantalla, solo enseña otros botones; pulsar un botón abre su
// pantalla. Lo que no tiene pantalla, apagado con «Aún no está en Sumied» (no se esconde, regla 7).
//
// Qué sale y adónde lleva: mapaCinta.ts. Cómo se ve: las variables de cinta360.css. Aquí solo se dibuja.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { MARCA } from '@/marca/marca'
import { LogoHorizontal } from '@/marca/PiezasMarca'
import { useLasDosPlantillas } from '@/modules/conta/barra/interruptor'
import { usePlantillaElegida } from '@/modules/conta/barra/plantilla'
import { signOut } from '@/services/authService'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresasSiHay } from '@/modules/conta/empresa/contexto'
import { Buscador } from '@/modules/conta/marco/nuevo/Buscador'
import { BotonCambiarEmpresa, SeleccionEmpresaProveedor } from '@/modules/conta/seleccion/SeleccionEmpresa'
import { iniciales } from '@/modules/conta/piel/marco'
import { MarcoContexto } from '@/modules/conta/marco/nuevo/contexto'
import { AccionesDePagina } from '@/modules/conta/marco/AccionesDePagina'
import { Campana } from '@/modules/conta/avisos/Campana'
import { FueraDeLaPiel } from '@/modules/conta/piel/useAspecto'
import { ICONOS_CINTA } from './iconos'
import { useMarcoDeLaCinta } from './useMarcoDeLaCinta'
import { MODULOS_CINTA, moduloCinta, moduloDeLaRuta, type BotonCinta } from './mapaCinta'
import { Mas } from './Mas'
import { gruposQueSalen } from './queSale'
import { menuPersonaVisible } from '@/modules/conta/nucleo/mapa'
import type { Contexto } from '@/modules/conta/mapa/condiciones'
import { useRecientes } from './recientes'
import { CLAVE_COLOR, GAMAS, gamaGuardada, gamaLibre, PROBADOR_DE_COLORES, type Gama } from './colores'
import './cinta360.css'
import './gama.css'

const AUN_NO = 'Aún no está en Sumied'
type Densidad = 'compacta' | 'comoda'
const CLAVE_DENSIDAD = 'sumied:cinta:densidad'

/** `entera`: la pantalla trae su propio marco (el CRM, el alta) y ocupa todo el hueco; su Ctrl K es el suyo. */
export function MarcoCinta({ children, periodo = null, entera = false }: { children: ReactNode; periodo?: string | null; entera?: boolean }) {
  return (
    <SeleccionEmpresaProveedor alEntrar={false}>
      <Marco periodo={periodo} entera={entera}>{children}</Marco>
    </SeleccionEmpresaProveedor>
  )
}

function Marco({ children, periodo, entera }: { children: ReactNode; periodo: string | null; entera: boolean }) {
  const { pathname, search } = useLocation()
  const navegar = useNavigate()
  const { accountId, userId, userName, soloContabilidad } = useCuentaConta()
  const empresas = useEmpresasSiHay()
  const [moduloId, setModuloId] = useState(() => moduloDeLaRuta(pathname, rutaConta))
  const [buscando, setBuscando] = useState(false)
  const [densidad, setDensidad] = useState<Densidad>(() => (leerDensidad() === 'comoda' ? 'comoda' : 'compacta'))
  const { recientes, apuntarReciente } = useRecientes(accountId, userId)
  const [gama, setGama] = useState<Gama | null>(() => (PROBADOR_DE_COLORES ? gamaGuardada(leer(CLAVE_COLOR)) : null))
  const elegirGama = (g: Gama) => { setGama(g); try { localStorage.setItem(CLAVE_COLOR, g.id) } catch { /* solo en memoria */ } }
  // Al pasar el ratón por una gama, la pantalla la enseña ya; al salir, vuelve la elegida.
  const [probando, setProbando] = useState<Gama | null>(null)
  const vista = probando ?? gama
  // Julio, 21/12: el color del selector, en todas las pantallas y en los diálogos que se pintan fuera del marco (gama.css).
  const marca = vista?.marca ?? GAMAS[0].marca
  useLayoutEffect(() => {
    const raiz = document.documentElement
    raiz.dataset.cinta = 'si'
    raiz.style.setProperty('--c360-marca', marca)
    return () => { delete raiz.dataset.cinta; raiz.style.removeProperty('--c360-marca') }
  }, [marca])
  const modulo = moduloCinta(moduloId)
  // La pestaña sigue a la pantalla: al abrir una que está en otro módulo de la cinta, se va a ese módulo.
  const [rutaVista, setRutaVista] = useState(pathname)
  if (rutaVista !== pathname) {
    setRutaVista(pathname)
    const otro = moduloDeLaRuta(pathname, rutaConta, moduloId)
    if (otro !== MODULOS_CINTA[0].id || pathname === rutaConta(CONTA.rutas.inicio)) setModuloId(otro)
  }
  const abrirBuscador = useCallback(() => setBuscando(true), [])
  // Tableta (21/12): las pestañas se deslizan de lado; la del módulo abierto se trae a la vista.
  const pestanas = useRef<HTMLElement>(null)
  useEffect(() => {
    pestanas.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [moduloId])
  // Lo que el marco de siempre deja a sus pantallas (fila de acciones, periodo, empresa, nivel): así se abren aquí tal cual.
  const { ctx, marco, grupos, propias, setHuecoAcciones, setHuecoPeriodo, nombrePagina, esInicio } = useMarcoDeLaCinta({ densidad, abrirBuscador })

  // Lo que sale en esta empresa, y cuál está abierto: si dos botones del módulo llevan a la misma pantalla (los modelos del
  // trimestre), ninguno se marca, porque no se sabe con cuál se entró.
  const deLaCinta = useMemo(() => gruposQueSalen(modulo, ctx), [modulo, ctx])
  const actual = useMemo(() => {
    const todos = deLaCinta.flatMap((g) => [...g.botones, ...(g.mas ?? [])])
    const suyos = (ruta: string) => todos.filter((x) => x.ruta !== null && rutaConta(x.ruta) === ruta)
    const conConsulta = search ? suyos(`${pathname}${search}`) : []
    const estos = conConsulta.length > 0 ? conConsulta : suyos(pathname)
    return estos.length === 1 ? estos[0].id : null
  }, [deLaCinta, pathname, search])

  // Ctrl K (⌘K en Mac) abre «Buscar todo» desde cualquier sitio, también escribiendo en un campo.
  useEffect(() => {
    if (entera) return
    const alPulsar = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscando((v) => !v) }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [entera])

  const abrir = useCallback((boton: BotonCinta) => {
    if (boton.ruta === null) return
    apuntarReciente({ ruta: boton.ruta, nombre: boton.numero ? `${boton.numero} · ${boton.nombre}` : boton.nombre })
    navegar(rutaConta(boton.ruta))
  }, [apuntarReciente, navegar])

  const cambiarDensidad = (d: Densidad) => {
    setDensidad(d)
    try { localStorage.setItem(CLAVE_DENSIDAD, d) } catch { /* sin almacén: solo en memoria */ }
  }

  const empresa = empresas?.activa?.nombre ?? null

  return (
    <MarcoContexto.Provider value={marco}>
    <div className="c360" data-densidad={densidad} data-prueba="marco-cinta" style={vista ? ({ '--c360-marca': vista.marca } as CSSProperties) : undefined}>
      <header>
        <div className="c360-franja">
          <Link to={rutaConta(CONTA.rutas.inicio)} className="c360-marca" aria-label={`${MARCA.nombre}, inicio`}>
            <LogoHorizontal alto={24} blanco />
          </Link>
          <nav className="c360-modulos" aria-label="Módulos" role="tablist" ref={pestanas}>
            {MODULOS_CINTA.map((m) => {
              const Icono = ICONOS_CINTA[m.icono]
              return (
                <button key={m.id} type="button" role="tab" className="c360-pestana" aria-selected={m.id === modulo.id}
                  data-prueba={`cinta-modulo-${m.id}`} onClick={() => setModuloId(m.id)}>
                  <Icono size={16} aria-hidden="true" /><span>{m.nombre}</span>
                </button>
              )
            })}
          </nav>
          <div className="c360-derecha">
            <button type="button" className="c360-buscar" onClick={() => setBuscando(true)} aria-keyshortcuts={entera ? undefined : 'Control+K'}>
              <Search size={15} aria-hidden="true" /><span>Buscar todo</span>{!entera && <kbd>Ctrl K</kbd>}
            </button>
            <Campana clase="c360-campana" />
            <Persona nombre={userName} ctx={ctx} />
          </div>
        </div>

        <div className="c360-cinta" role="tabpanel" aria-label={modulo.nombre}>
          {deLaCinta.map((g) => (
            <div key={g.titulo} className="c360-grupo" role="group" aria-label={g.titulo}>
              <div className="c360-grupo-botones">
                {g.botones.map((x) => <Boton key={x.id} boton={x} actual={x.id === actual} abrir={abrir} />)}
                {g.mas && g.mas.length > 0 && <Mas grupo={g.titulo} botones={g.mas} actual={actual} abrir={abrir} />}
              </div>
              <span className="c360-grupo-titulo">{g.titulo}</span>
            </div>
          ))}
        </div>

        <div className="c360-contexto">
          <span className="c360-contexto-empresa">
            <span>Estás gestionando: <b>{empresa ?? 'ninguna empresa todavía'}</b>{periodo ? ` · ${periodo}` : ''}</span>
            <BotonCambiarEmpresa />
            <div className="c360-periodo" ref={setHuecoPeriodo} />
            <Link to="?piel=siempre" className="c360-chip-reciente" data-prueba="ver-inicio-de-siempre">Ver esta pantalla como siempre</Link>
          </span>
          <nav className="c360-recientes" aria-label="Recientes">
            <span className="c360-recientes-titulo">Recientes</span>
            {recientes.length === 0
              ? <span className="c360-recientes-titulo">lo que abras desde la cinta saldrá aquí</span>
              : recientes.map((r) => <Link key={r.ruta} to={rutaConta(r.ruta)} className="c360-chip-reciente">{r.nombre}</Link>)}
          </nav>
          {PROBADOR_DE_COLORES && <ProbadorColores actual={gama} elegir={elegirGama} probar={setProbando} />}
          <div className="c360-densidad" role="group" aria-label="Densidad">
            <button type="button" aria-pressed={densidad === 'comoda'} onClick={() => cambiarDensidad('comoda')}>Cómoda</button>
            <button type="button" aria-pressed={densidad === 'compacta'} onClick={() => cambiarDensidad('compacta')}>Compacta</button>
          </div>
        </div>
      </header>

      <div className="c360-cuerpo">
        {entera ? <div className="c360-entera">{children}</div> : esInicio
          // 21/12 · El Inicio de la cinta es Hoy del despacho, que pinta con las fichas del sistema (--s-*): sin esta caja
          // no las tiene (fuera de .cx no existen) y sale sin estilos. Las mismas que le da la barra clara.
          ? <div className="cx-colores s-despacho c360-fichas" data-tema="claro" data-densidad="comoda">{children}</div>
          // Las pantallas de siempre, con sus clases de siempre (sus estilos cuelgan de ellas) y el aspecto de siempre.
          : (
            <FueraDeLaPiel.Provider value={true}>
              <div className="cx cxm s-esqueleto s-marco c360-pagina" data-densidad={densidad}>
                <main className="cx-principal cxm-principal s-principal">
                  {propias !== 'encabezado' && (
                    <AccionesDePagina grupos={grupos} conBarra={propias === 'barra'} hueco={setHuecoAcciones} etiqueta={`Acciones de ${nombrePagina}`} />
                  )}
                  {children}
                </main>
              </div>
            </FueraDeLaPiel.Provider>
          )}
      </div>

      {buscando && <Buscador cerrar={() => setBuscando(false)} solo={soloContabilidad} conPregunta={false} ctx={ctx} />}
    </div>
    </MarcoContexto.Provider>
  )
}

function Boton({ boton, actual, abrir }: { boton: BotonCinta; actual: boolean; abrir: (b: BotonCinta) => void }) {
  const Icono = boton.icono ? ICONOS_CINTA[boton.icono] : null
  const apagado = boton.ruta === null
  return (
    <button type="button" className="c360-boton" data-prueba={`cinta-boton-${boton.id}`}
      aria-current={actual ? 'page' : undefined} aria-disabled={apagado || undefined} title={apagado ? AUN_NO : undefined}
      onClick={() => abrir(boton)}>
      {boton.numero ? <span className="c360-numero">{boton.numero}</span> : Icono ? <Icono aria-hidden="true" /> : null}
      <span>{boton.nombre}</span>
    </button>
  )
}

/** Las del menú de la persona que van sueltas; las demás son el índice de Ajustes. */
const ENTRADAS_PERSONA: ReadonlySet<string> = new Set(['ajustes/cuenta', CONTA.rutas.novedades])

function Persona({ nombre, ctx }: { nombre: string | null; ctx: Contexto }) {
  const [abierto, setAbierto] = useState(false)
  const lasDos = useLasDosPlantillas()
  const [, elegir] = usePlantillaElegida()
  const letras = iniciales(nombre)
  return (
    <div className="c360-salir">
      <button type="button" className="c360-persona" aria-haspopup="menu" aria-expanded={abierto} aria-label={nombre ?? 'Tu cuenta'}
        onClick={() => setAbierto((v) => !v)}>{letras}</button>
      {abierto && (
        <div className="c360-menu" role="menu">
          {nombre && <span className="c360-menu-titulo">{nombre}</span>}
          {/* 22/12 · Lo que tenía el menú de la persona de antes: Ajustes, Tu cuenta y Novedades. */}
          <Link role="menuitem" to={rutaConta('ajustes/empresa')} onClick={() => setAbierto(false)}>Ajustes</Link>
          {menuPersonaVisible(ctx).filter((e) => ENTRADAS_PERSONA.has(e.ruta)).map((e) => (
            <Link key={e.id} role="menuitem" to={rutaConta(e.ruta)} onClick={() => setAbierto(false)}>{e.etiqueta}</Link>
          ))}
          {/* 21/12 · Con las dos plantillas en la cuenta, cada persona elige la suya (barra/plantilla.ts). */}
          {lasDos && (
            <button type="button" role="menuitem" data-prueba="cambiar-plantilla"
              onClick={() => { setAbierto(false); elegir('barra') }}>Usar la barra clara</button>
          )}
          <button type="button" role="menuitem" onClick={() => { void signOut() }}>Cerrar sesión</button>
        </div>
      )}
    </div>
  )
}

function leerDensidad(): string | null {
  return leer(CLAVE_DENSIDAD)
}

function leer(clave: string): string | null {
  try { return localStorage.getItem(clave) } catch { return null }
}

/**
 * El botón «Colores» (provisional, colores.ts): las gamas, que se ven en toda la pantalla al pasar el ratón y se quedan al
 * pulsar, y un selector libre que cambia la pantalla mientras se mueve.
 */
function ProbadorColores({ actual, elegir, probar }: { actual: Gama | null; elegir: (g: Gama) => void; probar: (g: Gama | null) => void }) {
  const [abierto, setAbierto] = useState(false)
  const libre = (hex: string) => { const g = gamaLibre(hex); if (g) elegir(g) }
  return (
    <div className="c360-salir">
      <button type="button" className="c360-chip-reciente c360-colores-boton" aria-haspopup="menu" aria-expanded={abierto}
        data-prueba="probador-colores" onClick={() => { setAbierto((v) => !v); probar(null) }}>
        Colores{actual ? `: ${actual.nombre}` : ''}
      </button>
      {abierto && (
        <div className="c360-menu c360-colores" role="menu" onMouseLeave={() => probar(null)}>
          <span className="c360-menu-titulo">Pasa el ratón para verlo; pulsa para quedártelo (solo en este navegador)</span>
          <label className="c360-libre">
            <input type="color" value={actual?.marca ?? '#0b3d2e'} onInput={(e) => libre(e.currentTarget.value)} onChange={(e) => libre(e.currentTarget.value)} />
            Cualquier color: muévete por la paleta
          </label>
          {GAMAS.map((g) => (
            <button key={g.id} type="button" role="menuitemradio" aria-checked={actual?.id === g.id}
              onMouseEnter={() => probar(g)} onFocus={() => probar(g)} onClick={() => { elegir(g); probar(null) }}>
              <span className="c360-muestra" style={{ background: g.marca }} aria-hidden="true" />{g.nombre}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
