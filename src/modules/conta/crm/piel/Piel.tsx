// src/modules/conta/crm/piel/Piel.tsx
//
// CRM09 · Las piezas de la identidad «Definitiva ronda 2» del CRM (aprobada por Julio el 12/12): el marco con el menú
// propio del CRM (iconos de color con su nombre), la cabecera de cada pantalla, los totales, los chips, las filas de
// atributos y los vacíos. Todas las pantallas del CRM van dentro de <MarcoCrm>, que pone la piel (piel.css).
import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BarChart3, CheckCircle2, Inbox, Kanban, Lightbulb, RefreshCw, Sun, Users, type LucideIcon } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { MARCA_CRM } from '@/modules/conta/crm/menu'
import { entradasDelMenu, estaAbierta, type ColorCrm, type IconoCrm } from '@/modules/conta/crm/piel/navegacion'
import { useForma, type Densidad, type Tema } from '@/modules/conta/crm/piel/forma'
import { aDondeVolver, leerPantallaDeSumied } from '@/modules/conta/crm/piel/volver'
import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'
import './piel.css'

const ICONOS: Record<IconoCrm, LucideIcon> = {
  hoy: Sun, bandeja: Inbox, tareas: CheckCircle2, fichas: Kanban, informes: BarChart3, equipo: Users, copia: RefreshCw,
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

/**
 * Todo el CRM va dentro: pone la piel y el marco propio a pantalla completa (CRM11, módulo 1 del mapa): «Volver a
 * Sumied» arriba, el menú con sus iconos de color y, abajo, «Tu forma de verlo». `actual` es el id de la pantalla en
 * PAGINAS_CRM.
 */
export function MarcoCrm({ actual, cifras, children }: { actual: string; cifras?: Partial<Record<string, number>>; children: ReactNode }) {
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
  const grupo = (g: 'trabajo' | 'despacho') => entradas.filter((e) => e.grupo === g).map((e) => {
    const n = cifras?.[e.id]
    return (
      <Link key={e.id} to={e.href} className="crm-nav" aria-current={estaAbierta(e, actual) ? 'page' : undefined}>
        <Ico icono={ICONOS[e.icono]} color={e.color} />{e.etiqueta}
        {n ? <span className={`crm-nav-cifra crm-c-${e.color}`} aria-label={`${n} pendientes`}>{n}</span> : null}
      </Link>
    )
  })
  return (
    // `cx` trae los tokens del patrón (el CRM ya no va dentro del marco de Sumied); `crm-piel`, dentro, les da los colores del CRM.
    <div className="cx crm-raiz"><div className="crm-piel crm-marco" data-tema={forma.tema} data-densidad={forma.densidad}>
      <nav className="crm-lado" aria-label={`Menú del ${MARCA_CRM.nombre}`}>
        <Link to={volver} className="crm-volver"><ArrowLeft size={14} aria-hidden />Volver a Sumied</Link>
        <div className="crm-marca"><span className="crm-marca-letra" aria-hidden>{MARCA_CRM.nombre[0]}</span><span className="crm-marca-nombre">{MARCA_CRM.nombre}</span><span className="crm-marca-pie">de Sumied</span></div>
        {grupo('trabajo')}
        <div className="crm-nav-titulo">Despacho</div>
        {grupo('despacho')}
        <section className="crm-forma" aria-label="Tu forma de verlo">
          <div className="crm-forma-titulo">Tu forma de verlo</div>
          <Par<Densidad> nombre="Espacio" valor={forma.densidad} alCambiar={(v) => cambiarForma({ densidad: v })}
            opciones={[{ v: 'comodo', et: 'Cómodo' }, { v: 'compacto', et: 'Compacto' }]} />
          <Par<Tema> nombre="Color" valor={forma.tema} alCambiar={(v) => cambiarForma({ tema: v })}
            opciones={[{ v: 'claro', et: 'Claro' }, { v: 'oscuro', et: 'Oscuro' }]} />
        </section>
      </nav>
      <div className="crm-principal">{children}</div>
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
        <div className="crm-total-cifra">{typeof cifra === 'number' ? cifra.toLocaleString('es-ES') : cifra}</div>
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
