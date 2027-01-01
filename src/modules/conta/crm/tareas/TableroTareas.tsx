// src/modules/conta/crm/tareas/TableroTareas.tsx
//
// TAR3 · Los dos tableros: por PLAZOS (soltar una tarea en «Mañana» le cambia la fecha) y por ESTADOS (soltarla en «En
// curso» le cambia el estado). Una columna vacía se queda en una tira estrecha donde también se puede soltar, para que
// quepan más. Sin ratón, lo mismo se hace con el botón de la fecha o del estado de cada tarjeta.
import { useState } from 'react'
import { Apoyo, Prioridad } from '@/modules/conta/crm/tareas/ListaTareas'
import { BotonEstado, BotonFecha, BotonPersona, type AbrirCelda } from '@/modules/conta/crm/tareas/celdas'
import {
  columna, COLUMNAS, diaDeColumna, ESTADOS, estaAbierta, tramoDe, type Columna, type EstadoTarea, type TareaFila,
} from '@/modules/conta/crm/tareas/modelo'

interface ColumnaPintada { clave: string; nombre: string; tareas: TareaFila[]; soltar: ((t: TareaFila) => void) | null }

export default function TableroTareas({ por, tareas, yo, nombreDe, abierta, alAbrir, alFechar, alEstado, abrirCelda }: {
  por: 'plazos' | 'estados'; tareas: TareaFila[]; yo: string | null; nombreDe: (u: string | null) => string; abierta: string | null
  alAbrir: (id: string) => void; alFechar: (t: TareaFila, dia: string | null) => void; alEstado: (t: TareaFila, e: EstadoTarea) => void
  abrirCelda: AbrirCelda
}) {
  const [llevando, setLlevando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const columnas: ColumnaPintada[] = por === 'plazos'
    ? [...COLUMNAS, { clave: 'antiguas' as const, nombre: 'Antiguas' }].flatMap((c): ColumnaPintada[] => {
      // Las antiguas, aparte y al final, igual que en la lista: no tapan lo vencido de verdad.
      const suyas = tareas.filter((t) => (estaAbierta(t.estado) && tramoDe(t) === 'antiguas' ? 'antiguas' : columna(t)) === c.clave)
      if (c.clave === 'antiguas') return suyas.length ? [{ clave: c.clave, nombre: c.nombre, tareas: suyas, soltar: null }] : []
      const dia = diaDeColumna(c.clave)
      // «Esta semana» sin días que queden, y «Cerradas» sin ninguna que enseñar, no ocupan sitio.
      if (!suyas.length && (c.clave === 'cerradas' || (c.clave === 'semana' && dia === undefined))) return []
      return [{ clave: c.clave, nombre: c.nombre, tareas: suyas, soltar: dia === undefined ? null : (t: TareaFila) => { if (columna(t) !== (c.clave as Columna)) alFechar(t, dia) } }]
    })
    : ESTADOS.filter((e) => e.clave !== 'cancelada' || tareas.some((t) => t.estado === 'cancelada')).map((e) => ({
      clave: e.clave, nombre: e.nombre, tareas: tareas.filter((t) => t.estado === e.clave), soltar: (t: TareaFila) => { if (t.estado !== e.clave) alEstado(t, e.clave) },
    }))

  return (
    <div className="tl-tb" data-por={por}>
      {columnas.map((c) => (
        <section key={c.clave} className="tl-tb-columna" data-columna={c.clave} data-vacia={!c.tareas.length} data-sobre={!!llevando && sobre === c.clave && !!c.soltar}
          aria-label={c.nombre}
          onDragOver={(e) => { if (!llevando || !c.soltar) return; e.preventDefault(); setSobre(c.clave) }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null) }}
          onDrop={(e) => {
            e.preventDefault()
            const t = tareas.find((x) => x.id === llevando)
            setSobre(null); setLlevando(null)
            if (t) c.soltar?.(t)
          }}>
          <h2><span>{c.nombre}</span><span className="tar-num">{c.tareas.length}</span></h2>
          {c.tareas.map((t) => (
            <article key={t.id} className="tl-tb-tarjeta" draggable data-abierta={abierta === t.id} data-cerrada={!estaAbierta(t.estado)}
              onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; setLlevando(t.id) }}
              onDragEnd={() => { setLlevando(null); setSobre(null) }}>
              <button type="button" className="tl-titulo" onClick={() => alAbrir(t.id)}>
                <span className="tl-nombre"><span>{t.titulo}</span></span>
                <Prioridad t={t} />
                <Apoyo t={t} />
              </button>
              <div className="tl-tb-pie">
                {por === 'plazos' ? <BotonFecha t={t} abrir={abrirCelda} /> : <BotonEstado t={t} abrir={abrirCelda} />}
                <BotonPersona t={t} yo={yo} nombreDe={nombreDe} abrir={abrirCelda} />
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  )
}
