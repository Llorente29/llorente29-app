// src/modules/conta/crm/tareas/ListaTareas.tsx
//
// TAR3 · TAR5 · La lista, en tabla: el título con su cliente, cuándo vence, estado, quién la lleva, lo hecho, el tiempo, los
// mensajes sin leer y las etiquetas. Con menos ancho, las últimas columnas pasan a la línea de debajo del título. La fecha, la persona y el estado se
// cambian ahí mismo. Se agrupa por plazo, por cliente o por persona, y se eligen varias (o un grupo entero) para
// cambiarlas de una vez. «Ver N más» las enseña todas (regla 7).
import { useState, type ReactNode } from 'react'
import { CornerDownRight, Flag, Lock, MessageSquare, Paperclip } from 'lucide-react'
import { BotonEstado, BotonFecha, BotonPersona, Circulo, type AbrirCelda } from '@/modules/conta/crm/tareas/celdas'
import { estaAbierta, FILAS_POR_GRUPO, nombrePrioridad, tiempo, type GrupoTareas, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

/** La línea de apoyo de una tarea (lo de `data-columna` se calla donde la tabla ya lo enseña en su columna): cliente, pasos, subtareas, a qué espera, etiquetas, archivos y mensajes sin leer. */
export function Apoyo({ t }: { t: TareaFila }) {
  const trozos: { clave: string; nodo: ReactNode }[] = []
  if (t.registro_titulo) trozos.push({ clave: 'cliente', nodo: t.registro_titulo })
  if (t.bloqueada) trozos.push({ clave: 'bloqueada', nodo: <span data-tono="duda"><Lock size={11} aria-hidden /> Espera a otra tarea</span> })
  if (t.estado === 'esperando' && t.esperando_motivo) trozos.push({ clave: 'espera', nodo: <span data-tono="duda">Esperando: {t.esperando_motivo}</span> })
  if (t.puntos_total > 0) trozos.push({ clave: 'pasos', nodo: `${t.puntos_hechos} de ${t.puntos_total} pasos` })
  if (t.subtareas_total > 0) trozos.push({ clave: 'sub', nodo: <span title="Subtareas hechas"><CornerDownRight size={11} aria-hidden /> {t.subtareas_hechas} de {t.subtareas_total}</span> })
  for (const e of t.etiquetas.slice(0, 3)) trozos.push({ clave: `#${e}`, nodo: `#${e}` })
  if (t.archivos > 0) trozos.push({ clave: 'archivos', nodo: <span title="Archivos"><Paperclip size={11} aria-hidden /> {t.archivos}</span> })
  if (t.sin_leer > 0) trozos.push({ clave: 'nuevos', nodo: <span data-tono="nuevo"><MessageSquare size={11} aria-hidden /> {t.sin_leer} sin leer</span> })
  if (!trozos.length) return null
  return <span className="tl-apoyo">{trozos.map((x) => <span key={x.clave} data-columna={!['cliente', 'bloqueada', 'espera'].includes(x.clave) || undefined}>{x.nodo}</span>)}</span>
}

export const Prioridad = ({ t }: { t: TareaFila }) => (t.prioridad >= 3
  ? <span className="tl-prioridad" title={`Prioridad ${nombrePrioridad(t.prioridad).toLowerCase()}`}><Flag size={12} aria-hidden />{nombrePrioridad(t.prioridad)}</span> : null)

/** Lo hecho: los pasos y, si no tiene, las subtareas. Sin unos ni otras no hay nada que medir. */
function Hecho({ t }: { t: TareaFila }) {
  const [hechos, total, que] = t.puntos_total > 0 ? [t.puntos_hechos, t.puntos_total, 'pasos'] : [t.subtareas_hechas, t.subtareas_total, 'subtareas']
  return <span className="tl-hecho" title={total ? `${hechos} de ${total} ${que}` : undefined}>{total > 0 && <><i><b style={{ width: `${Math.round((100 * hechos) / total)}%` }} /></i>{hechos} de {total}</>}</span>
}

export default function ListaTareas({ grupos, yo, nombreDe, abierta, elegidas, alElegir, alAbrir, alMarcar, alCoger, abrirCelda }: {
  grupos: GrupoTareas[]; yo: string | null; nombreDe: (u: string | null) => string; abierta: string | null
  elegidas: ReadonlySet<string>; alElegir: (ids: string[], poner: boolean) => void
  alAbrir: (id: string) => void; alMarcar: (t: TareaFila) => void; alCoger: (t: TareaFila) => void; abrirCelda: AbrirCelda
}) {
  const [enteros, setEnteros] = useState<Record<string, boolean>>({})
  return (
    <div className="tl" data-eligiendo={elegidas.size > 0}>
      <div className="tl-cabeza" aria-hidden><span>Tarea</span><span>Vence</span><span>Estado</span><span>La lleva</span><span className="tl-hecho">Hecho</span><span className="tl-tiempo">Tiempo</span><span className="tl-mensajes">Mensajes</span><span className="tl-etiquetas">Etiquetas</span></div>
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
                <BotonFecha t={t} abrir={abrirCelda} />
                <BotonEstado t={t} abrir={abrirCelda} />
                <span className="tl-quien" data-sin={!t.responsable_id}>
                  <BotonPersona t={t} yo={yo} nombreDe={nombreDe} abrir={abrirCelda} />
                  {!t.responsable_id && estaAbierta(t.estado) && yo && <button type="button" className="tl-coger" onClick={() => alCoger(t)}>Cogerla</button>}
                </span>
                <Hecho t={t} />
                <span className="tl-tiempo">{t.minutos || t.estimado_min ? <>{tiempo(t.minutos)}{t.estimado_min ? <small> de {tiempo(t.estimado_min)}</small> : null}</> : null}</span>
                <span className="tl-mensajes">
                  {t.sin_leer > 0 && <b title={`${t.sin_leer} sin leer`}>{t.sin_leer}</b>}
                  {t.archivos > 0 && <span title={t.archivos === 1 ? '1 archivo' : `${t.archivos} archivos`}><Paperclip size={12} aria-hidden />{t.archivos}</span>}
                </span>
                <span className="tl-etiquetas" title={t.etiquetas.join(', ')}>{t.etiquetas.slice(0, 2).map((e) => <i key={e}>{e}</i>)}{t.etiquetas.length > 2 && <small>+{t.etiquetas.length - 2}</small>}</span>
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
