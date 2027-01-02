// src/modules/conta/menu/ordenado/Lado.tsx
//
// «Ordenar Sumied», paso 1 · Las dos piezas nuevas del marco: las pestañas de los clientes abiertos, arriba, y el menú de la
// izquierda, que es el del despacho o el del cliente en el que se está. Pulsar un nombre entra en su primera pantalla; la
// flecha abre todas las suyas (el panel de MarcoMenu). Plegado, solo los iconos.

import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, PanelLeftClose, PanelLeftOpen, Plus, X, type LucideIcon } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { MARCA } from '@/marca/marca'
import { CuadradoMarca, LogoHorizontal } from '@/marca/PiezasMarca'
import { letrasDeEmpresa } from '../modeloMenu'
import type { ClienteAbierto } from './clientesAbiertos'
import type { AreaOrdenada } from './ordenar'
import { NUESTRA } from './reparto'

const DESPACHO_Y = 'Despacho'

/**
 * Cómo se llama el programa (Julio, 02/01/2027): siempre a la vista, también con el menú plegado. Un despacho lo lleva en la fila
 * de los clientes abiertos; quien no tiene esa fila, encima del menú. Pulsarlo lleva a la primera pantalla.
 */
export function MarcaDelMenu({ a, nombre, donde, alIr }: { a: string; nombre: string; donde: 'fila' | 'menu'; alIr?: () => void }) {
  return (
    <Link to={a} className="mo-marca" data-donde={donde} aria-label={`${MARCA.nombre}, ${nombre}`} data-prueba="menu-marca" onClick={alIr}>
      <LogoHorizontal alto={donde === 'fila' ? 25 : 24} blanco={donde === 'menu'} />
      {donde === 'menu' && <span className="mo-marca-corta" aria-hidden="true"><CuadradoMarca lado={24} />{MARCA.nombre}</span>}
    </Link>
  )
}

export function PestanasClientes({ marca, clientes, colores, actual, enElDespacho, irAlDespacho, ir, cerrar, abrirOtro }: {
  marca: ReactNode
  clientes: readonly ClienteAbierto[]
  /** El de cada uno, en el mismo orden. */
  colores: readonly string[]
  actual: ClienteAbierto | null; enElDespacho: boolean
  irAlDespacho: () => void; ir: (c: ClienteAbierto) => void; cerrar: (c: ClienteAbierto) => void; abrirOtro: string
}) {
  return (
    <nav className="mo-pestanas" aria-label="Lo que tienes abierto" data-prueba="menu-clientes-abiertos">
      {marca}
      <span className="mo-pestana" data-actual={enElDespacho || undefined}>
        <button type="button" aria-current={enElDespacho ? 'true' : undefined} data-prueba="menu-pestana-despacho" onClick={irAlDespacho}><b>{DESPACHO_Y}</b></button>
      </span>
      {clientes.map((c, i) => {
        const mirando = c === actual
        return (
          <span key={`${c.ficha ?? ''}|${c.empresa ?? ''}`} className="mo-pestana" data-actual={mirando || undefined} style={{ '--mo-color': colores[i] } as CSSProperties}>
            <button type="button" aria-current={mirando ? 'true' : undefined} title={c.nif ? `${c.nombre} · ${c.nif}` : c.nombre} data-prueba="menu-pestana-cliente" onClick={() => ir(c)}>
              <i aria-hidden="true">{letrasDeEmpresa(c.nombre)}</i><b>{c.nombre}</b>
            </button>
            <button type="button" className="mo-cerrar" aria-label={`Cerrar ${c.nombre}`} title="Cerrar" onClick={() => cerrar(c)}><X size={15} aria-hidden="true" /></button>
          </span>
        )
      })}
      <Link className="mo-otro" to={abrirOtro} data-prueba="menu-abrir-cliente"><Plus size={16} aria-hidden="true" />Abrir cliente</Link>
    </nav>
  )
}

export interface ClienteDelMenu { nombre: string; nif: string | null; color: string; propia: boolean; sinEmpresa: boolean; enOtraCuenta?: boolean }

export function LadoOrdenado({ marca, areas, actual, abierta, cliente, otraPropia, plegado, plegar, cuantas, abrirPanel, alIr, nuestra }: {
  /** El nombre del programa, si no está ya arriba. */
  marca: ReactNode
  areas: readonly AreaOrdenada[]; actual: string | null; abierta: string | null
  /** El cliente en el que se está; sin él, es el menú del despacho. */
  cliente: ClienteDelMenu | null
  /** Con dos empresas propias, la otra: se cambia con un botón. */
  otraPropia: { nombre: string; ir: () => void } | null
  plegado: boolean
  /** Sin él (en el móvil), no se pliega. */
  plegar: ((v: boolean) => void) | null
  cuantas: (a: AreaOrdenada) => { n: number; texto: string }
  abrirPanel: (id: string, boton: HTMLElement) => void
  alIr: () => void
  /** El botón de la contabilidad del despacho: delante de qué área va, y qué hace. */
  nuestra: { delante: string | null; rotulo: string; ir: () => void } | null
}) {
  const estilo = cliente ? { '--c360-marca': cliente.color, '--c360-marca-suave': '#fff' } as CSSProperties : undefined
  return (
    <nav className="m-lado mo-lado" aria-label={cliente ? `Menú de ${cliente.nombre}` : 'Menú'} data-plegado={plegado || undefined} data-prueba={cliente ? 'menu-de-cliente' : 'menu-de-despacho'} style={estilo}>
      {marca}
      {plegar && (
        <button type="button" className="m-boton mo-plegar" aria-expanded={!plegado} aria-label={plegado ? 'Desplegar menú' : 'Plegar menú'} title={plegado ? 'Desplegar menú' : 'Plegar menú'} data-prueba="menu-plegar" onClick={() => plegar(!plegado)}>
          {plegado ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}<span>Plegar menú</span>
        </button>
      )}
      {cliente && !plegado && (
        <div className="mo-quien" data-prueba="menu-quien">
          <b>{cliente.nombre}</b>
          <small>{[cliente.nif, cliente.propia ? 'Nuestra empresa' : null].filter(Boolean).join(' · ')}</small>
          {otraPropia && <button type="button" data-prueba="menu-otra-propia" onClick={otraPropia.ir}>Cambiar a {otraPropia.nombre}</button>}
        </div>
      )}
      {areas.map((a) => (
        <div key={a.id} className="mo-hueco">
          {nuestra?.delante === a.id && <>{<Rotulo texto={nuestra.rotulo} />}<Entrada icono={NUESTRA.icono} nombre={NUESTRA.nombre} id={NUESTRA.id} alPulsar={nuestra.ir} /></>}
          {a.grupo && <Rotulo texto={a.grupo} />}
          <Entrada icono={a.icono} nombre={a.nombre} id={a.id} actual={actual === a.id} a={rutaConta(a.tarjetas[0].pantallas[0].ruta)} estado={{ pantalla: a.tarjetas[0].pantallas[0].id }} alPulsar={alIr} cuantas={cuantas(a)}
            flecha={todas(a) > 1 && !plegado ? { abierta: abierta === a.id, abrir: (b) => abrirPanel(a.id, b) } : undefined} />
        </div>
      ))}
      {cliente?.sinEmpresa && !plegado && <p className="mo-nota">{cliente.enOtraCuenta ? 'Su contabilidad está en otra cuenta de Sumied: se entra desde su ficha.' : 'No le llevamos la contabilidad en Sumied: de este cliente hay ficha, no libros.'}</p>}
    </nav>
  )
}

const todas = (a: AreaOrdenada) => a.tarjetas.reduce((n, t) => n + t.pantallas.length, 0)
const Rotulo = ({ texto }: { texto: string }) => <span className="m-de">{texto}</span>

function Entrada({ icono: Icono, nombre, id, actual = false, a, estado, alPulsar, cuantas, flecha }: {
  icono: LucideIcon; nombre: string; id: string; actual?: boolean; a?: string; estado?: { pantalla: string }; alPulsar: () => void; cuantas?: { n: number; texto: string }
  flecha?: { abierta: boolean; abrir: (b: HTMLElement) => void }
}) {
  const dentro = <><Icono size={19} aria-hidden="true" /><span>{nombre}</span>{cuantas && cuantas.n > 0 && <b className="m-cuantas"><span aria-hidden="true">{cuantas.texto}</span><span className="m-oculto">, {cuantas.n.toLocaleString('es-ES')} por mirar</span></b>}</>
  const comun = { className: 'm-boton', 'data-prueba': `menu-${id}`, title: nombre, 'aria-current': actual ? 'page' as const : undefined }
  return (
    <span className="mo-entrada" data-actual={actual || undefined} data-abierta={flecha?.abierta || undefined}>
      {a ? <Link {...comun} to={a} state={estado} onClick={alPulsar}>{dentro}</Link> : <button {...comun} type="button" onClick={alPulsar}>{dentro}</button>}
      {flecha && <button type="button" className="mo-flecha" aria-expanded={flecha.abierta} aria-label={`Todo lo de ${nombre}`} title={`Todo lo de ${nombre}`} data-prueba={`menu-abrir-${id}`} onClick={(e) => flecha.abrir(e.currentTarget)}><ChevronRight size={16} aria-hidden="true" /></button>}
    </span>
  )
}
