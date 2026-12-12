// src/modules/conta/crm/piel/Piel.tsx
//
// CRM09 · Las piezas de la identidad «Definitiva ronda 2» del CRM (aprobada por Julio el 12/12): el marco con el menú
// propio del CRM (iconos de color con su nombre), la cabecera de cada pantalla, los totales, los chips, las filas de
// atributos y los vacíos. Todas las pantallas del CRM van dentro de <MarcoCrm>, que pone la piel (piel.css).
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BarChart3, CheckCircle2, Inbox, Kanban, Lightbulb, RefreshCw, Users, type LucideIcon } from 'lucide-react'
import { MARCA_CRM } from '@/modules/conta/crm/menu'
import { entradasDelMenu, estaAbierta, type ColorCrm, type IconoCrm } from '@/modules/conta/crm/piel/navegacion'
import './piel.css'

const ICONOS: Record<IconoCrm, LucideIcon> = {
  bandeja: Inbox, tareas: CheckCircle2, fichas: Kanban, informes: BarChart3, equipo: Users, copia: RefreshCw,
}

/** El cuadrado de color con su icono en blanco. */
export function Ico({ icono: I, color, grande = false }: { icono: LucideIcon; color: ColorCrm; grande?: boolean }) {
  return <span className={`crm-ico crm-c-${color}${grande ? ' crm-ico-g' : ''}`} aria-hidden><I size={grande ? 17 : 12} strokeWidth={2.4} /></span>
}

/** Todo el CRM va dentro: pone la piel y el menú propio. `actual` es el id de la pantalla en PAGINAS_CRM. */
export function MarcoCrm({ actual, cifras, children }: { actual: string; cifras?: Partial<Record<string, number>>; children: ReactNode }) {
  const entradas = entradasDelMenu()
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
    // `cx` trae los tokens del patrón aunque la pantalla se abra fuera del marco; `crm-piel`, dentro, les da los colores del CRM.
    <div className="cx crm-raiz"><div className="crm-piel crm-marco">
      <nav className="crm-lado" aria-label={`Menú del ${MARCA_CRM.nombre}`}>
        <div className="crm-marca"><span className="crm-marca-letra" aria-hidden>{MARCA_CRM.nombre[0]}</span><span className="crm-marca-nombre">{MARCA_CRM.nombre}</span><span className="crm-marca-pie">de Sumied</span></div>
        {grupo('trabajo')}
        <div className="crm-nav-titulo">Despacho</div>
        {grupo('despacho')}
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
