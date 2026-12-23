// src/modules/conta/crm/embudos/TableroEmbudo.tsx
//
// EMB1 · El tablero de un embudo. Una columna por paso; las vacías y las que ya cerraron se quedan en una tira estrecha
// (donde también se puede soltar) para que quepan todas, con su cifra siempre a la vista; la de cerradas se abre al pulsarla
// (regla 7). Sin ratón, lo mismo se hace con «Pasar a…» de cada tarjeta. Un embudo que se mueve solo no se arrastra.
import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { loQueFalta, siguientePaso, type ColumnaEmbudo, type PasoEmbudo, type TarjetaEmbudo } from './modelo'
import { BotonQuien, Tiempo, type AbrirPersona } from './piezas'

/** Cuántas tarjetas se pintan de cada columna antes de «Ver las N» (que las enseña todas: regla 7). */
const POR_COLUMNA = 50

export default function TableroEmbudo({ nombre, cols, yo, nombreDe, abierta, alAbrir, alMover, abrirPersona, abrirCerradas }: {
  nombre: string; cols: ColumnaEmbudo[]; yo: string | null; nombreDe: (u: string | null) => string; abierta: string | null
  alAbrir: (id: string) => void
  /** null: el embudo se mueve solo. */
  alMover: ((t: TarjetaEmbudo, a: PasoEmbudo) => void) | null
  abrirPersona: AbrirPersona
  /** Al buscar o filtrar, lo cerrado que coincide se ve sin tener que abrir su columna. */
  abrirCerradas: boolean
}) {
  const [llevando, setLlevando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const [cambiadas, setCambiadas] = useState<ReadonlySet<string>>(new Set())
  const [enteras, setEnteras] = useState<ReadonlySet<string>>(new Set())
  const alternar = (id: string) => setCambiadas((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  const pasos = cols.map((c) => c.paso)

  return (
    <div className="tl-tb emb-tb" role="list" aria-label={`Tablero de ${nombre}`}>
      {cols.filter((c) => c.paso.cierre !== 'perdido' || c.tarjetas.length > 0).map((c) => {
        const cerrada = !!c.paso.cierre
        const plegada = !c.tarjetas.length || (cerrada && cambiadas.has(c.paso.id) === abrirCerradas)
        const pintadas = enteras.has(c.paso.id) ? c.tarjetas : c.tarjetas.slice(0, POR_COLUMNA)
        return (
          <section key={c.paso.id} role="listitem" className="tl-tb-columna" data-columna={c.paso.clave} data-vacia={plegada} data-sobre={!!llevando && sobre === c.paso.id}
            aria-label={`${c.paso.nombre}: ${c.tarjetas.length}`}
            onDragOver={(e) => { if (!llevando || !alMover) return; e.preventDefault(); setSobre(c.paso.id) }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null) }}
            onDrop={(e) => {
              e.preventDefault()
              const t = cols.flatMap((x) => x.tarjetas).find((x) => x.id === llevando)
              setSobre(null); setLlevando(null)
              if (t && t.paso.id !== c.paso.id) alMover?.(t, c.paso)
            }}>
            <h2>
              {cerrada && c.tarjetas.length > 0
                ? <button type="button" className="emb-plegar" aria-expanded={!plegada} title={plegada ? 'Verlas' : 'Plegar'} onClick={() => alternar(c.paso.id)}>{c.paso.nombre}</button>
                : <span>{c.paso.nombre}</span>}
              <span className="tar-num">{c.tarjetas.length}</span>
            </h2>
            {!plegada && c.total && <p className="emb-total">{c.total}</p>}
            {!plegada && pintadas.map((t) => {
              const sig = alMover ? siguientePaso(pasos, t.paso) : null
              const falta = loQueFalta(t)
              return (
                <article key={t.id} className="tl-tb-tarjeta emb-tarjeta" draggable={!!alMover} data-abierta={abierta === t.id} data-fija={!alMover}
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; setLlevando(t.id) }}
                  onDragEnd={() => { setLlevando(null); setSobre(null) }}>
                  <button type="button" className="emb-abrir" onClick={() => alAbrir(t.id)}>
                    <strong>{t.nombre}</strong>
                    {t.importe && <span>{t.importe}</span>}
                    {t.apoyo && <small>{t.apoyo}</small>}
                    {t.puntos.length > 0 && <span className="emb-barra" role="img" aria-label={`${t.puntos.filter((p) => p.hecho).length} de ${t.puntos.length} puntos`}>{t.puntos.map((p) => <i key={p.clave} data-hecho={p.hecho} />)}</span>}
                    {t.puntos.length > 0 && (falta ? <small>Falta: {falta}</small> : <small data-tono="ok">Todo listo para pasar</small>)}
                    {t.tarea && <small data-tono="duda">Tarea de {t.tarea.responsableId ? nombreDe(t.tarea.responsableId) : 'nadie'}{t.tarea.vence ? `, vence el ${t.tarea.vence}` : ''}</small>}
                  </button>
                  <div className="tl-tb-pie emb-pie"><Tiempo t={t} /><BotonQuien t={t} yo={yo} nombreDe={nombreDe} abrir={abrirPersona} /></div>
                  {sig && <button type="button" className="emb-pasar" aria-label={`Pasar ${t.nombre} a ${sig.nombre}`} onClick={() => alMover!(t, sig)}><span>Pasar a {sig.nombre}</span><ArrowRight size={13} aria-hidden /></button>}
                </article>
              )
            })}
            {!plegada && pintadas.length < c.tarjetas.length && (
              <button type="button" className="tl-mas" onClick={() => setEnteras((s) => new Set([...s, c.paso.id]))}>Ver las {c.tarjetas.length.toLocaleString('es-ES')}</button>
            )}
          </section>
        )
      })}
    </div>
  )
}
