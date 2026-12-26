// src/modules/conta/crm/piel/Piel.tsx
//
// CRM09 · Las piezas de la identidad «Definitiva ronda 2» del CRM (aprobada por Julio el 12/12): el marco con el menú
// propio del CRM (iconos de color con su nombre), la cabecera de cada pantalla, los totales, los chips, las filas de
// atributos y los vacíos. Todas las pantallas del CRM van dentro de <MarcoCrm>, que pone la piel (piel.css).
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, PanelLeftClose, PanelLeftOpen, Search, BarChart3, CheckCircle2, Inbox, Kanban, Lightbulb, MessagesSquare, RefreshCw, Sun, Users, Contact, FileStack, UserCog, Filter, LineChart, Sparkles, Waypoints, type LucideIcon } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { Campana } from '@/modules/conta/avisos/Campana'
import { MARCA_CRM } from '@/modules/conta/crm/menu'
import { entradasDelMenu, estaAbierta, type ColorCrm, type GrupoMenu, type IconoCrm } from '@/modules/conta/crm/piel/navegacion'
import { useForma, type Densidad, type Tema } from '@/modules/conta/crm/piel/forma'
import { useMenuFijo } from '@/modules/conta/crm/piel/menuFijo'
import { aDondeVolver, leerPantallaDeSumied } from '@/modules/conta/crm/piel/volver'
import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import type { Hacer } from '@/modules/conta/crm/buscar/modelo'
import './piel.css'

// CRM14 · El buscador y lo que abre al lado: se cargan al abrirlos (no pesan en la primera carga del CRM).
const Buscador = lazy(() => import('@/modules/conta/crm/buscar/Buscador'))
const PanelFicha = lazy(() => import('@/modules/conta/crm/buscar/PanelFicha'))
const PanelPersona = lazy(() => import('@/modules/conta/crm/equipo/PanelPersona'))

/** Abre el buscador del CRM (Ctrl K) desde cualquier pantalla: `window.dispatchEvent(new Event(EVENTO_BUSCAR))`. */
export const EVENTO_BUSCAR = 'crm:buscar'

const ICONOS: Record<IconoCrm, LucideIcon> = {
  indicadores: LineChart, agentes: Sparkles, embudos: Filter,
  hoy: Sun, clientes: Contact, bandeja: Inbox, tareas: CheckCircle2, fichas: Kanban, informes: BarChart3, equipo: Users, copia: RefreshCw, chat: MessagesSquare, reparto: UserCog, plantillas: FileStack,
}

/** El cuadrado de color con su icono en blanco. */
export function Ico({ icono: I, color, grande = false }: { icono: LucideIcon; color: ColorCrm; grande?: boolean }) {
  return <span className={`crm-ico crm-c-${color}${grande ? ' crm-ico-g' : ''}`} aria-hidden><I size={grande ? 17 : 12} strokeWidth={2.4} /></span>
}

/** Dos opciones que se excluyen, con su nombre escrito (nada de iconos sin nombre). */
function Par<T extends string>({ nombre, valor, opciones, alCambiar }: {
  nombre: string; valor: T; opciones: { v: T; et: string }[]; alCambiar: (v: T) => void
}) {
  return (
    <div className="crm-par" role="radiogroup" aria-label={nombre}>
      {opciones.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={valor === o.v} className="crm-par-op" onClick={() => alCambiar(o.v)}>{o.et}</button>
      ))}
    </div>
  )
}

/** Una entrada del submenú propio de una pantalla (p. ej. «Ajustes · Plantillas»): con su icono de color y, si hay dato, su cifra. */
export interface EntradaLateral { id: string; et: string; color: ColorCrm; icono: LucideIcon; href: string; cifra?: number | null }
/** El submenú propio: sustituye a los grupos del CRM en esa pantalla, con una salida («Todo el CRM») y el título de su grupo. */
export interface LateralPropio { titulo: string; volver: { et: string; href: string }; entradas: EntradaLateral[]; actual: string }

/**
 * Todo el CRM va dentro: pone la piel y el marco propio a pantalla completa (CRM11, módulo 1 del mapa): «Volver a
 * Sumied» arriba, el menú con sus iconos de color y, abajo, «Tu forma de verlo». `actual` es el id de la pantalla en
 * PAGINAS_CRM.
 */
export function MarcoCrm({ actual, cifras, lateral, children }: { actual: string; cifras?: Partial<Record<string, number>>; lateral?: LateralPropio; children: ReactNode }) {
  const entradas = entradasDelMenu()
  const [forma, cambiarForma] = useForma()
  const volver = aDondeVolver(leerPantallaDeSumied(), rutaConta(CONTA.rutas.inicio))
  const nombrePantalla = entradas.find((e) => e.id === actual)?.etiqueta
  // Una pestaña vieja del CRM que quede en las ventanas de Sumied se pinta escondida: esa no toca el título.
  const enVentana = usePestana() !== null
  useEffect(() => {
    if (enVentana) return
    const antes = document.title
    document.title = nombrePantalla ? `${nombrePantalla} · ${MARCA_CRM.nombre} · Sumied` : `${MARCA_CRM.nombre} · Sumied`
    return () => { document.title = antes }
  }, [nombrePantalla, enVentana])
  // CRM14 · Ctrl K (⌘K en Mac) abre el buscador desde cualquier pantalla del CRM, también escribiendo en un campo.
  const { accountId: cuenta, userId } = useCuentaConta()
  // Ficha v4 · El menú va plegado en un carril de 56 px y se despliega por encima al pasar el ratón; «Dejar el menú
  // abierto» lo fija, recordado por persona (menuFijo.ts).
  const [menuFijo, cambiarMenuFijo] = useMenuFijo(userId)
  const navegar = useNavigate()
  const [buscando, setBuscando] = useState(false)
  const [abierto, setAbierto] = useState<{ ficha: string } | { persona: string } | null>(null)
  const equipoQ = useEquipo(buscando || abierto ? cuenta : null)
  useEffect(() => {
    if (enVentana) return
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscando((v) => !v) }
    }
    // Ficha v4 · «Buscar o hacer… Ctrl K» de la barra de la ficha abre este mismo buscador.
    const abrir = () => setBuscando(true)
    window.addEventListener('keydown', tecla)
    window.addEventListener(EVENTO_BUSCAR, abrir)
    return () => { window.removeEventListener('keydown', tecla); window.removeEventListener(EVENTO_BUSCAR, abrir) }
  }, [enVentana])
  const hacer = (h: Hacer) => {
    setBuscando(false)
    if ('ruta' in h) navegar(h.ruta)
    else if ('ficha' in h) setAbierto({ ficha: h.ficha })
    else if ('persona' in h) setAbierto({ persona: h.persona })
  }
  const personaAbierta = abierto && 'persona' in abierto ? equipoQ.equipo.find((p) => p.clave === abierto.persona) ?? null : null
  const grupo = (g: GrupoMenu) => entradas.filter((e) => e.grupo === g).map((e) => {
    const n = cifras?.[e.id]
    return (
      <Link key={e.id} to={e.href} className="crm-nav" aria-current={estaAbierta(e, actual) ? 'page' : undefined} title={menuFijo ? undefined : e.etiqueta}>
        <Ico icono={ICONOS[e.icono]} color={e.color} /><span className="crm-nav-et">{e.etiqueta}</span>
        {n ? <span className={`crm-nav-cifra crm-c-${e.color}`} aria-label={`${n} pendientes`}>{n}</span> : null}
      </Link>
    )
  })
  return (
    // `cx` trae los tokens del patrón (el CRM ya no va dentro del marco de Sumied); `crm-piel`, dentro, les da los colores del CRM.
    <div className="cx crm-raiz"><div className="crm-piel crm-marco" data-tema={forma.tema} data-densidad={forma.densidad} data-menu={menuFijo ? 'fijo' : 'carril'} data-lateral={lateral ? 'propio' : undefined}>
      <div className="crm-lado-hueco">
      <nav className="crm-lado" aria-label={`Menú de ${MARCA_CRM.nombre}`}>
        <Link to={volver} className="crm-volver" title={menuFijo ? undefined : 'Volver a Sumied'}><ArrowLeft size={14} aria-hidden /><span className="crm-nav-et">Volver a Sumied</span></Link>
        <div className="crm-marca"><span className="crm-marca-letra" aria-hidden><Waypoints size={17} strokeWidth={2.2} /></span><span className="crm-marca-nombre">{MARCA_CRM.nombre}</span><span className="crm-marca-pie">de Sumied</span></div>
        <button type="button" className="crm-buscar" onClick={() => setBuscando(true)} aria-keyshortcuts="Control+K" title={menuFijo ? undefined : 'Buscar o hacer… · Ctrl K'}>
          <Search size={15} aria-hidden /><span className="crm-buscar-texto">Buscar o hacer…</span><kbd className="crm-buscar-tecla">Ctrl K</kbd>
        </button>
        <Campana clase="crm-nav crm-nav-boton" siempre etiqueta="Avisos" />
        {lateral ? (
          <>
            <Link to={lateral.volver.href} className="crm-nav" title={menuFijo ? undefined : lateral.volver.et}><ArrowLeft size={14} aria-hidden /><span className="crm-nav-et">{lateral.volver.et}</span></Link>
            <div className="crm-nav-titulo">{lateral.titulo}</div>
            {lateral.entradas.map((e) => (
              <Link key={e.id} to={e.href} className="crm-nav" aria-current={e.id === lateral.actual ? 'page' : undefined} title={menuFijo ? undefined : e.et}>
                <Ico icono={e.icono} color={e.color} /><span className="crm-nav-et">{e.et}</span>
                {e.cifra != null ? <span className="crm-nav-cifra crm-nav-cifra-suave">{e.cifra.toLocaleString('es-ES')}</span> : null}
              </Link>
            ))}
          </>
        ) : (
          <>
            {grupo('trabajo')}
            <div className="crm-nav-titulo">Despacho</div>
            {grupo('despacho')}
            <div className="crm-nav-titulo">Dirección</div>
            {grupo('direccion')}
          </>
        )}
        <section className="crm-forma" aria-label="Tu forma de verlo">
          <div className="crm-forma-titulo">Tu forma de verlo</div>
          <Par<Densidad> nombre="Espacio" valor={forma.densidad} alCambiar={(v) => cambiarForma({ densidad: v })}
            opciones={[{ v: 'comodo', et: 'Cómodo' }, { v: 'compacto', et: 'Compacto' }]} />
          <Par<Tema> nombre="Color" valor={forma.tema} alCambiar={(v) => cambiarForma({ tema: v })}
            opciones={[{ v: 'claro', et: 'Claro' }, { v: 'oscuro', et: 'Oscuro' }]} />
        </section>
        <button type="button" className="crm-nav crm-menu-fijo" aria-pressed={menuFijo} onClick={() => cambiarMenuFijo(!menuFijo)}
          title={menuFijo ? 'Plegar el menú: queda un carril de iconos' : 'Dejar el menú abierto'}>
          {menuFijo ? <PanelLeftClose size={15} aria-hidden /> : <PanelLeftOpen size={15} aria-hidden />}
          <span className="crm-nav-et">{menuFijo ? 'Plegar el menú' : 'Dejar el menú abierto'}</span>
        </button>
      </nav>
      </div>
      <div className="crm-principal">{children}</div>
      {cuenta && (buscando || abierto) && (
        <Suspense fallback={null}>
          {buscando && <Buscador cuenta={cuenta} base="/conta" volver={volver} equipo={equipoQ.equipo} alHacer={hacer} alCerrar={() => setBuscando(false)} />}
          {abierto && 'ficha' in abierto && <PanelFicha cuenta={cuenta} id={abierto.ficha} base="/conta" equipo={equipoQ.equipo} alCerrar={() => setAbierto(null)} />}
          {personaAbierta && <PanelPersona p={personaAbierta} equipo={equipoQ.equipo} alCerrar={() => setAbierto(null)} alAbrir={(clave) => setAbierto({ persona: clave })} />}
        </Suspense>
      )}
    </div></div>
  )
}

export function Cabecera({ titulo, sub, derecha }: { titulo: ReactNode; sub?: ReactNode; derecha?: ReactNode }) {
  return (
    <header className="crm-cabecera">
      <div><h1>{titulo}</h1>{sub && <p className="crm-cabecera-sub">{sub}</p>}</div>
      {derecha && <div className="crm-cabecera-der">{derecha}</div>}
    </header>
  )
}

/** Un total: cuadrado de color, qué es, la cifra y una línea de apoyo. Si se puede abrir, es un botón. */
export function Total({ icono, color, etiqueta, cifra, sub, alAbrir }: {
  icono: LucideIcon; color: ColorCrm; etiqueta: string; cifra: ReactNode; sub?: ReactNode; alAbrir?: () => void
}) {
  const dentro = (
    <>
      <Ico icono={icono} color={color} grande />
      <div className="crm-total-texto">
        <div className="crm-total-et">{etiqueta}</div>
        <div className="crm-total-cifra">{typeof cifra === 'number' ? cifra.toLocaleString('es-ES', { useGrouping: 'always' }) : cifra}</div>
        {sub && <div className="crm-total-sub">{sub}</div>}
      </div>
    </>
  )
  return alAbrir
    ? <button type="button" className="crm-total" onClick={alAbrir}>{dentro}</button>
    : <div className="crm-total">{dentro}</div>
}

export type TonoChip = 'gris' | 'cielo' | 'violeta' | 'ambar' | 'turquesa' | 'rosa' | 'verde' | 'azul' | 'rojo'

export function Chip({ tono = 'gris', icono: I, titulo, children }: { tono?: TonoChip; icono?: LucideIcon; titulo?: string; children: ReactNode }) {
  return <span className={`crm-chip crm-chip-${tono}`} title={titulo}>{I && <I size={11} aria-hidden />}{children}</span>
}

/** Una fila de atributo: icono tenue (con su nombre para quien no ve) y el valor. */
export function Atributo({ icono: I, nombre, children }: { icono: LucideIcon; nombre: string; children: ReactNode }) {
  return <div className="crm-attr"><I size={14} aria-label={nombre} role="img" />{children}</div>
}

export function Vacio({ icono: I, titulo, children }: { icono?: LucideIcon; titulo: ReactNode; children?: ReactNode }) {
  return <div className="crm-vacio">{I && <I size={28} className="crm-vacio-ico" aria-hidden />}<b>{titulo}</b>{children && <span>{children}</span>}</div>
}

export function Ayuda({ children }: { children: ReactNode }) {
  return <div className="crm-ayuda"><Lightbulb size={15} aria-hidden /><div>{children}</div></div>
}
