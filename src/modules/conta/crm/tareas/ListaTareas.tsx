// src/modules/conta/crm/tareas/ListaTareas.tsx
//
// TAR3 · La lista: una fila por tarea con el título y, debajo, el cliente y cómo va. La fecha, la persona y el estado se
// cambian ahí mismo. Se agrupa por plazo, por cliente o por persona, y se eligen varias (o un grupo entero) para
// cambiarlas de una vez. «Ver N más» las enseña todas (regla 7).
import { useState, type ReactNode } from 'react'
import { CornerDownRight, Flag, Lock, MessageSquare, Paperclip } from 'lucide-react'
import { BotonEstado, BotonFecha, BotonPersona, Circulo, type AbrirCelda } from '@/modules/conta/crm/tareas/celdas'
import { estaAbierta, FILAS_POR_GRUPO, nombrePrioridad, type GrupoTareas, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

/** La línea de apoyo de una tarea: cliente, pasos, subtareas, a qué espera, etiquetas, archivos y mensajes sin leer. */
export function Apoyo({ t }: { t: TareaFila }) {
  const trozos: { clave: string; nodo: ReactNode }[] = []
  if (t.registro_titulo) trozos.push({ clave: 'cliente', nodo: t.registro_titulo })
  if (t.puntos_total > 0) trozos.push({ clave: 'pasos', nodo: `${t.puntos_hechos} de ${t.puntos_total} pasos` })
  if (t.subtareas_total > 0) trozos.push({ clave: 'sub', nodo: <span title="Subtareas hechas"><CornerDownRight size={11} aria-hidden /> {t.subtareas_hechas} de {t.subtareas_total}</span> })
  if (t.bloqueada) trozos.push({ clave: 'bloqueada', nodo: <span data-tono="duda"><Lock size={11} aria-hidden /> Espera a otra tarea</span> })
  if (t.estado === 'esperando' && t.esperando_motivo) trozos.push({ clave: 'espera', nodo: <span data-tono="duda">Esperando: {t.esperando_motivo}</span> })
  for (const e of t.etiquetas.slice(0, 3)) trozos.push({ clave: `#${e}`, nodo: `#${e}` })
  if (t.archivos > 0) trozos.push({ clave: 'archivos', nodo: <span title="Archivos"><Paperclip size={11} aria-hidden /> {t.archivos}</span> })
  if (t.sin_leer > 0) trozos.push({ clave: 'nuevos', nodo: <span data-tono="nuevo"><MessageSquare size={11} aria-hidden /> {t.sin_leer} sin leer</span> })
  if (!trozos.length) return null
  return <span className="tl-apoyo">{trozos.map((x) => <span key={x.clave}>{x.nodo}</span>)}</span>
}

export const Prioridad = ({ t }: { t: TareaFila }) => (t.prioridad >= 3
  ? <span className="tl-prioridad" title={`Prioridad ${nombrePrioridad(t.prioridad).toLowerCase()}`}><Flag size={12} aria-hidden />{nombrePrioridad(t.prioridad)}</span> : null)

export default function ListaTareas({ grupos, yo, nombreDe, abierta, elegidas, alElegir, alAbrir, alMarcar, alCoger, abrirCelda }: {
  grupos: GrupoTareas[]; yo: string | null; nombreDe: (u: string | null) => string; abierta: string | null
  elegidas: ReadonlySet<string>; alElegir: (ids: string[], poner: boolean) => void
  alAbrir: (id: string) => void; alMarcar: (t: TareaFila) => void; alCoger: (t: TareaFila) => void; abrirCelda: AbrirCelda
}) {
  const [enteros, setEnteros] = useState<Record<string, boolean>>({})
  return (
    <div className="tl" data-eligiendo={elegidas.size > 0}>
      {grupos.map((g) => {
        const ver = enteros[g.clave] ? g.tareas : g.tareas.slice(0, FILAS_POR_GRUPO)
        const todas = g.tareas.every((t) => elegidas.has(t.id))
        return (
          <section key={g.clave} className="tl-grupo" data-grupo={g.clave} aria-label={g.nombre}>
            <h2>
              <input type="checkbox" checked={todas} aria-label={`Elegir las ${g.tareas.length} de ${g.nombre}`} onChange={() => alElegir(g.tareas.map((t) => t.id), !todas)} />
              {g.nombre}<span className="tar-num">{g.tareas.length}</span>
            </h2>
            {ver.map((t) => (
              <div key={t.id} className="tl-fila" data-cerrada={!estaAbierta(t.estado)} data-abierta={abierta === t.id}>
                <input type="checkbox" checked={elegidas.has(t.id)} aria-label={`Elegir «${t.titulo}»`} onChange={(e) => alElegir([t.id], e.target.checked)} />
                <Circulo t={t} alMarcar={() => alMarcar(t)} />
                <button type="button" className="tl-titulo" onClick={() => alAbrir(t.id)}>
                  <span className="tl-nombre"><span>{t.titulo}</span><Prioridad t={t} /></span>
                  <Apoyo t={t} />
                </button>
                <BotonEstado t={t} abrir={abrirCelda} />
                <span className="tl-quien" data-sin={!t.responsable_id}>
                  <BotonPersona t={t} yo={yo} nombreDe={nombreDe} abrir={abrirCelda} />
                  {!t.responsable_id && estaAbierta(t.estado) && yo && <button type="button" className="tl-coger" onClick={() => alCoger(t)}>Cogerla</button>}
                </span>
                <BotonFecha t={t} abrir={abrirCelda} />
              </div>
            ))}
            {g.tareas.length > ver.length && (
              <button type="button" className="tl-mas" onClick={() => setEnteros({ ...enteros, [g.clave]: true })}>Ver {g.tareas.length - ver.length} más</button>
            )}
          </section>
        )
      })}
    </div>
  )
}
