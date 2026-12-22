// FD1 · MarcoSeccion: la barra de sección (título, resumen, chip del módulo, acciones) y su contenido con los cuatro estados.
// Toda sección de la ficha va dentro de uno, venga del núcleo o de un módulo (definición §2.7).
import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, MoreHorizontal } from 'lucide-react'
import { Esqueleto } from '@/modules/conta/crm/clientes/ficha/piezas/Esqueleto'
import { VacioConAccion, type AccionVacio } from '@/modules/conta/crm/clientes/ficha/piezas/VacioConAccion'
import { useAviso } from '@/modules/conta/crm/clientes/ficha/piezas/contextoAvisos'
import { chipModulo } from '@/modules/conta/crm/clientes/ficha/piezas/modulos'
import type { AccionFicha, ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/piezas/piezas.css'

export type EstadoSeccion = 'cargando' | 'vacio' | 'error' | 'listo'

export function MarcoSeccion({ id, titulo, resumen, modulo, acciones = [], ctx, estado = 'listo', vacio, error, filasCarga, plegada, alPlegar, sinBarra, children }: {
  id: string
  titulo: string
  resumen?: string | null
  modulo?: string
  acciones?: AccionFicha[]
  /** Hace falta si hay acciones: es lo que reciben al pulsarse. */
  ctx?: ContextoFicha
  estado?: EstadoSeccion
  vacio?: { texto: string; accion?: AccionVacio }
  error?: { texto: string; reintentar: () => void }
  filasCarga?: number
  /** FD16 · Con `alPlegar`, la barra lleva su flecha. Plegada: solo la barra (no se monta el contenido); nada se borra. */
  plegada?: boolean
  alPlegar?: () => void
  /** Ficha v4 · Sola en su pestaña: la pestaña ya dice qué es, así que la barra no se pinta (el título queda para el lector). */
  sinBarra?: boolean
  children?: ReactNode
}) {
  const avisar = useAviso()
  const [ocupada, setOcupada] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const chip = modulo ? chipModulo(modulo) : null
  const lanzar = async (a: AccionFicha) => {
    if (!ctx || ocupada) return
    setOcupada(a.id); setMenu(false)
    try { avisar(await a.hacer(ctx)) } catch (e) { avisar(`No se ha podido: ${(e as Error).message}`, { mal: true }) } finally { setOcupada(null) }
  }
  const principal = acciones.find((a) => a.principal)
  const otras = acciones.filter((a) => a !== principal)
  const boton = (a: AccionFicha, extra = '') => (
    <button key={a.id} type="button" className={`eq-boton eq-boton-chico${a.principal ? ' eq-boton-principal' : ''}${extra}`} disabled={!!ocupada} onClick={() => void lanzar(a)}>{a.etiqueta}</button>
  )
  return (
    <section id={`fc-sec-${id}`} className={`fc-seccion${sinBarra && !plegada && !acciones.length ? ' fc-seccion-sola' : ''}`} aria-label={titulo}>
      {sinBarra && !plegada && !acciones.length ? <h2 className="fc-solo-lector">{titulo}</h2> : <div className="fc-barra-sec">
        {alPlegar && (
          <button type="button" className="fc-plegar" aria-expanded={!plegada} title={plegada ? `Desplegar ${titulo}` : `Plegar ${titulo}`}
            onClick={alPlegar}>{plegada ? <ChevronRight size={15} aria-hidden /> : <ChevronDown size={15} aria-hidden />}<span className="fc-solo-lector">{plegada ? `Desplegar ${titulo}` : `Plegar ${titulo}`}</span></button>
        )}
        <h2 className="fc-seccion-titulo">{titulo}</h2>
        {chip && <span className="fc-modulo" title={`Sección del módulo ${chip}`}>{chip}</span>}
        {resumen && <span className="fc-resumen">{resumen}</span>}
        {acciones.length > 0 && (
          <div className="fc-barra-acc">
            {otras.map((a) => boton(a, ' fc-acc-otra'))}
            {principal && boton(principal)}
            {otras.length > 0 && (
              <span className="fc-menu fc-acc-mas">
                <button type="button" className="eq-boton eq-boton-chico" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={14} aria-hidden />Más acciones</button>
                {menu && <div className="fc-menu-lista" role="menu">{otras.map((a) => <button key={a.id} role="menuitem" onClick={() => void lanzar(a)}>{a.etiqueta}</button>)}</div>}
              </span>
            )}
          </div>
        )}
      </div>}
      {plegada ? (
        <button type="button" id={`fc-cuerpo-${id}`} className="fc-plegada" onClick={alPlegar}>Plegada · pulsa para desplegar</button>
      ) : <>
      {estado === 'cargando' && <Esqueleto filas={filasCarga} etiqueta={`Cargando ${titulo.toLowerCase()}…`} />}
      {estado === 'vacio' && <VacioConAccion texto={vacio?.texto ?? 'Sin datos.'} accion={vacio?.accion} />}
      {estado === 'error' && (
        <div className="fc-error" role="alert"><span>{error?.texto ?? 'No se ha podido leer.'}</span>
          {error && <button type="button" className="eq-boton eq-boton-chico" onClick={error.reintentar}>Reintentar</button>}</div>
      )}
      {estado === 'listo' && children}
      </>}
    </section>
  )
}
