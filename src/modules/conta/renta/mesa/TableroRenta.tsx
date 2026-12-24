// src/modules/conta/renta/mesa/TableroRenta.tsx
//
// REN6 · El tablero de la mesa de rentas: los pasos siempre a la vista, cada uno con su color, y cada renta con su siguiente paso y con el de
// antes, para volver si se ha avanzado por error. También se arrastra. Una columna vacía dice qué va en ella; al filtrar, se estrecha.
import { useState } from 'react'
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react'
import { siguientePaso, type ColumnaEmbudo, type PasoEmbudo, type TarjetaEmbudo } from '@/modules/conta/crm/embudos/modelo'
import { BotonQuien, Proxima, Tiempo, type AbrirPersona } from '@/modules/conta/crm/embudos/piezas'
import { Avatar } from '@/modules/conta/renta/pantalla/piezas/Avatar'
import { pasoAnterior, quePaso, tonoDelPaso } from './pasos'

/** Cuántas tarjetas se pintan de cada columna antes de «Ver las N» (que las enseña todas: regla 7). */
const POR_COLUMNA = 50
const sentidoDe = (importe: string) => (/devolver/i.test(importe) ? 'devolver' : /ingresar/i.test(importe) ? 'ingresar' : undefined)

export default function TableroRenta({ nombre, cols, yo, nombreDe, abierta, ocupado, alAbrir, alMover, abrirPersona, filtrado, guiaDe }: {
  nombre: string; cols: ColumnaEmbudo[]; yo: string | null; nombreDe: (u: string | null) => string; abierta: string | null; ocupado: boolean
  alAbrir: (id: string) => void; alMover: (t: TarjetaEmbudo, a: PasoEmbudo) => void; abrirPersona: AbrirPersona
  /** Hay un filtro puesto: las columnas sin nada que enseñar dejan sitio a las demás. */
  filtrado: boolean
  /** Lo que toca con cada una, y si es solo potencial. */
  guiaDe: (id: string) => { corto: string | null; potencial: boolean } | null
}) {
  const [llevando, setLlevando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const [enteras, setEnteras] = useState<ReadonlySet<string>>(new Set())
  const pasos = cols.map((c) => c.paso)

  return (
    <div className="mesa-tb" role="list" aria-label={`Tablero de ${nombre}`}>
      {cols.filter((c) => c.paso.cierre !== 'perdido' || c.tarjetas.length > 0).map((c) => {
        const vacia = !c.tarjetas.length
        const pintadas = enteras.has(c.paso.id) ? c.tarjetas : c.tarjetas.slice(0, POR_COLUMNA)
        return (
          <section key={c.paso.id} role="listitem" className="mesa-col" data-tono={tonoDelPaso(c.paso.clave)} data-vacia={vacia} data-estrecha={vacia && filtrado} data-sobre={!!llevando && sobre === c.paso.id}
            aria-label={`${c.paso.nombre}: ${c.tarjetas.length}`}
            onDragOver={(e) => { if (!llevando) return; e.preventDefault(); setSobre(c.paso.id) }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null) }}
            onDrop={(e) => {
              e.preventDefault()
              const t = cols.flatMap((x) => x.tarjetas).find((x) => x.id === llevando)
              setSobre(null); setLlevando(null)
              if (t && t.paso.id !== c.paso.id) alMover(t, c.paso)
            }}>
            <h2><i aria-hidden /><span>{c.paso.nombre}</span><span className="mesa-n">{c.tarjetas.length}</span></h2>
            {vacia && <p className="mesa-hueco">{quePaso(c.paso.clave)}</p>}
            {pintadas.map((t) => {
              const guia = guiaDe(t.id)
              const sig = siguientePaso(pasos, t.paso), antes = pasoAnterior(pasos, t.paso)
              return (
                <article key={t.id} className="mesa-tarjeta" draggable data-abierta={abierta === t.id} data-parada={t.parada}
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; setLlevando(t.id) }}
                  onDragEnd={() => { setLlevando(null); setSobre(null) }}>
                  <button type="button" className="mesa-ver" onClick={() => alAbrir(t.id)}>
                    <Avatar nombres={[t.nombre]} />
                    <span><strong>{t.nombre}</strong>{guia?.potencial && <em className="mesa-potencial">Potencial</em>}{t.apoyo && <small>{t.apoyo}</small>}</span>
                    {t.importe && <span className="mesa-importe" data-sentido={sentidoDe(t.importe)}>{t.importe}</span>}
                    {guia?.corto && <span className="mesa-corto"><Sparkles size={13} aria-hidden /><span>{guia.corto}</span></span>}
                    <Proxima t={t} nombreDe={nombreDe} />
                  </button>
                  <div className="mesa-pie"><Tiempo t={t} /><BotonQuien t={t} yo={yo} nombreDe={nombreDe} abrir={abrirPersona} /></div>
                  {sig && <button type="button" className="mesa-pasar" disabled={ocupado} aria-label={`Pasar ${t.nombre} a ${sig.nombre}`} onClick={() => alMover(t, sig)}><span>Pasar a {sig.nombre}</span><ArrowRight size={14} aria-hidden /></button>}
                  {antes && <button type="button" className="mesa-atras" disabled={ocupado} aria-label={`Volver ${t.nombre} a ${antes.nombre}`} onClick={() => alMover(t, antes)}><ArrowLeft size={13} aria-hidden /><span>Volver a {antes.nombre}</span></button>}
                </article>
              )
            })}
            {pintadas.length < c.tarjetas.length && (
              <button type="button" className="tl-mas" onClick={() => setEnteras((s) => new Set([...s, c.paso.id]))}>Ver las {c.tarjetas.length.toLocaleString('es-ES')}</button>
            )}
          </section>
        )
      })}
    </div>
  )
}
