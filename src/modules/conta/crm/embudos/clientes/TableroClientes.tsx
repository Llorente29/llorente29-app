// src/modules/conta/crm/embudos/clientes/TableroClientes.tsx
//
// EMB2 · Las dos vistas de columnas de «Clientes nuevos»: por paso (Tablero) y por lo siguiente que toca (Actividades). La
// cabecera de cada columna dice cuántos hay y cuánto suman. Sin ratón se hace lo mismo con «→» y con la ficha.
import { useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowRight, Plus } from 'lucide-react'
import { siguientePaso, type PasoEmbudo } from '../modelo'
import { BotonQuien, type AbrirPersona } from '../piezas'
import { eur, tiempoEnPaso, type ColumnaClientes, type ColumnaPlazo, type TarjetaCliente } from './modelo'
import { Contactar, Siguiente, type AbrirCliente } from './piezas'

/** Cuántas se pintan de cada columna antes de «Ver los N» (que los enseña todos: regla 7). */
const POR_COLUMNA = 50
const COLOR_PLAZO: Record<ColumnaPlazo['clave'], string> = { vencidas: '#b3231b', hoy: '#157f4e', manana: '#0b7c9c', semana: '#2f5fe8', proxima: '#6b4be0', despues: '#5a6172', sin_fecha: '#5a6172', nada: '#8a5200' }

/** EMB3 · Elegir varias tarjetas; null si aquí no se cambian. */
export interface Eleccion { elegidos: ReadonlySet<string>; alElegir: (ids: string[], poner: boolean) => void }
interface Comun { eleccion: Eleccion | null; yo: string | null; nombreDe: (u: string | null) => string; abrir: AbrirCliente; abrirPersona: AbrirPersona | null }
interface Columna { clave: string; nombre: string; color: string; tarjetas: TarjetaCliente[]; totalCent: number; soltar: ((t: TarjetaCliente) => void) | null; arriba?: ReactNode; vacia: string; plegable: boolean }

export function TableroPorPaso({ titulo, cols, alMover, alCrear, abrirCerrados, ...comun }: Comun & {
  titulo: string
  cols: ColumnaClientes[]
  /** null: se mueve en Bitrix24. */
  alMover: ((t: TarjetaCliente, a: PasoEmbudo) => void) | null
  alCrear: ((nombre: string) => Promise<boolean>) | null
  abrirCerrados: boolean
}) {
  const pasos = cols.map((c) => c.paso)
  return (
    <Columnas {...comun} nombre={`Tablero de ${titulo}`} abiertas={abrirCerrados} arrastra={!!alMover} pasos={pasos} alMover={alMover}
      cols={cols.map((c, i) => ({
        clave: c.paso.clave, nombre: c.paso.nombre, color: c.color, tarjetas: c.tarjetas, totalCent: c.totalCent, plegable: !!c.paso.cierre,
        soltar: alMover && c.paso.id !== 'sin-paso' ? (t) => { if (t.paso.id !== c.paso.id) alMover(t, c.paso) } : null,
        arriba: i === 0 && alCrear ? <AltaDeCliente alCrear={alCrear} /> : undefined, vacia: alMover ? 'Suelta aquí' : 'Nadie',
      }))} />
  )
}

export function TableroPorPlazo({ titulo, cols, alDia, alMover, pasos, ...comun }: Comun & {
  titulo: string
  cols: ColumnaPlazo[]; pasos: PasoEmbudo[]; alDia: (t: TarjetaCliente, dia: string | null) => void; alMover: ((t: TarjetaCliente, a: PasoEmbudo) => void) | null
}) {
  return (
    <Columnas {...comun} nombre={`${titulo}, por lo siguiente que toca`} abiertas arrastra pasos={pasos} alMover={alMover} conPaso
      cols={cols.map((c) => ({
        clave: c.clave, nombre: c.nombre, color: COLOR_PLAZO[c.clave], tarjetas: c.tarjetas, totalCent: c.totalCent, plegable: false,
        soltar: c.dia === undefined ? null : (t) => { if (!c.tarjetas.includes(t)) alDia(t, c.dia!) }, vacia: c.dia === undefined ? 'Nadie' : 'Suelta aquí',
      }))} />
  )
}

function Columnas({ nombre, cols, pasos, arrastra, abiertas, conPaso = false, alMover, eleccion, yo, nombreDe, abrir, abrirPersona }: Comun & {
  nombre: string; cols: Columna[]; pasos: PasoEmbudo[]; arrastra: boolean; abiertas: boolean; conPaso?: boolean; alMover: ((t: TarjetaCliente, a: PasoEmbudo) => void) | null
}) {
  const [llevando, setLlevando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const [cambiadas, setCambiadas] = useState<ReadonlySet<string>>(new Set())
  const [enteras, setEnteras] = useState<ReadonlySet<string>>(new Set())
  const alternar = (clave: string) => setCambiadas((s) => { const n = new Set(s); if (!n.delete(clave)) n.add(clave); return n })
  return (
    <div className="cln-tb" role="list" aria-label={nombre} data-eligiendo={!!eleccion?.elegidos.size}>
      {cols.map((c) => {
        const plegada = c.plegable && (!c.tarjetas.length || cambiadas.has(c.clave) === abiertas)
        const pintadas = enteras.has(c.clave) ? c.tarjetas : c.tarjetas.slice(0, POR_COLUMNA)
        return (
          <section key={c.clave} role="listitem" className="cln-col" data-columna={c.clave} data-plegada={plegada} data-corta={conPaso && !c.tarjetas.length} data-sobre={!!llevando && sobre === c.clave} style={{ '--paso': c.color } as CSSProperties}
            aria-label={`${c.nombre}: ${c.tarjetas.length}`}
            onDragOver={(e) => { if (!llevando || !c.soltar) return; e.preventDefault(); setSobre(c.clave) }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null) }}
            onDrop={(e) => {
              e.preventDefault()
              const t = cols.flatMap((x) => x.tarjetas).find((x) => x.id === llevando)
              setSobre(null); setLlevando(null)
              if (t) c.soltar?.(t)
            }}>
            <h2>
              {c.plegable && c.tarjetas.length > 0 ? <button type="button" aria-expanded={!plegada} title={plegada ? 'Verlos' : 'Plegar'} onClick={() => alternar(c.clave)}>{c.nombre}</button> : <span title={c.nombre}>{c.nombre}</span>}
              <b>{c.tarjetas.length}</b>
            </h2>
            {!plegada && <>
              <p className="cln-total">{eur(c.totalCent)}</p>
              {c.arriba}
              {pintadas.map((t) => {
                const sig = alMover ? siguientePaso(pasos, t.paso) : null
                return (
                  <article key={t.id} className="cln-tj" data-elegida={!!eleccion?.elegidos.has(t.id)} draggable={arrastra}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; setLlevando(t.id) }}
                    onDragEnd={() => { setLlevando(null); setSobre(null) }}>
                    <div className="cln-tj-arriba">
                      {eleccion && <input type="checkbox" className="cln-elegir" aria-label={`Elegir ${t.nombre}`} checked={eleccion.elegidos.has(t.id)} onChange={(e) => eleccion.alElegir([t.id], e.target.checked)} />}
                      <button type="button" className="cln-nombre" onClick={() => abrir(t.id)}>{t.nombre}</button>
                      {t.sinContestar && <span className="cln-nuevo" title="Te ha escrito y nadie le ha contestado">Sin contestar</span>}
                    </div>
                    <div className="cln-tj-dinero"><b data-sin={!t.importe}>{t.importe ?? 'Sin importe'}</b><span data-parado={t.parada}>{conPaso ? t.paso.nombre : t.paso.cierre ? '' : tiempoEnPaso(t)}</span></div>
                    {(t.tipo || t.origen) && <small>{[t.tipo, t.origen].filter(Boolean).join(' · ')}</small>}
                    <Siguiente t={t} nombreDe={nombreDe} />
                    <div className="cln-tj-pie">
                      <Contactar t={t} abrir={abrir} />
                      {abrirPersona && <BotonQuien t={t} yo={yo} nombreDe={nombreDe} abrir={abrirPersona} />}
                      {sig && <button type="button" className="cln-pasar" aria-label={`Pasar ${t.nombre} a ${sig.nombre}`} title={`Pasar a ${sig.nombre}`} onClick={() => alMover!(t, sig)}><ArrowRight size={16} aria-hidden /></button>}
                    </div>
                  </article>
                )
              })}
              {pintadas.length < c.tarjetas.length && <button type="button" className="tl-mas" onClick={() => setEnteras((s) => new Set([...s, c.clave]))}>Ver los {c.tarjetas.length.toLocaleString('es-ES')}</button>}
              {!c.tarjetas.length && <p className="cln-vacia">{c.vacia}</p>}
            </>}
          </section>
        )
      })}
    </div>
  )
}

function AltaDeCliente({ alCrear }: { alCrear: (nombre: string) => Promise<boolean> }) {
  const [v, setV] = useState('')
  const [creando, setCreando] = useState(false)
  return (
    <form className="cln-alta" onSubmit={(e) => {
      e.preventDefault()
      if (!v.trim() || creando) return
      setCreando(true)
      void alCrear(v.trim()).then((ok) => { if (ok) setV('') }).finally(() => setCreando(false))
    }}>
      <Plus size={14} aria-hidden /><input value={v} maxLength={200} onChange={(e) => setV(e.target.value)} aria-label="Alta rápida" placeholder="Nombre y pulsar Intro" />
    </form>
  )
}
