// src/modules/conta/crm/tareas/ListaTareas.tsx
//
// TAR3 · TAR5 · La lista, en tabla: el título con su cliente, cuándo vence, estado, quién la lleva, lo hecho, el tiempo, los
// mensajes sin leer y las etiquetas. Con menos ancho, las últimas columnas pasan a la línea de debajo del título. La fecha, la persona y el estado se
// cambian ahí mismo. Se agrupa por plazo, por cliente o por persona, y se eligen varias (o un grupo entero) para
// cambiarlas de una vez. CRML1 · Qué columnas y en qué orden lo elige quien mira (columnasTareas.ts). «Ver N más» las enseña todas (regla 7).
import { useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, CornerDownRight, Flag, Lock, MessageSquare, Paperclip } from 'lucide-react'
import { BotonEstado, BotonFecha, BotonPersona, Circulo, type AbrirCelda } from '@/modules/conta/crm/tareas/celdas'
import type { ColumnaElegida } from '@/modules/conta/crm/listas/columnas'
import { anchos, esExtra, type ColTarea } from '@/modules/conta/crm/tareas/columnasTareas'
import { estaAbierta, FILAS_POR_GRUPO, nombrePrioridad, quienTarea, tiempo, type GrupoTareas, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

/** La línea de apoyo de una tarea (lo de `data-columna` se calla donde la tabla ya lo enseña en su columna): cliente, pasos, subtareas, a qué espera, etiquetas, archivos y mensajes sin leer. */
export function Apoyo({ t }: { t: TareaFila }) {
  const trozos: { clave: string; nodo: ReactNode }[] = []
  if (t.registro_titulo) trozos.push({ clave: 'cliente', nodo: t.registro_titulo })
  if (t.bloqueada) trozos.push({ clave: 'bloqueada', nodo: <span data-tono="duda"><Lock size={11} aria-hidden /> Espera a otra tarea</span> })
  if (t.estado === 'esperando' && t.esperando_motivo) trozos.push({ clave: 'espera', nodo: <span data-tono="duda">Esperando: {t.esperando_motivo}</span> })
  if (t.puntos_total > 0) trozos.push({ clave: 'pasos', nodo: t.siguiente_paso ? `${t.puntos_hechos} de ${t.puntos_total}: ${t.siguiente_paso}` : `${t.puntos_hechos} de ${t.puntos_total} pasos` })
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
  return <span className="tl-hecho tl-extra" title={total ? `${hechos} de ${total} ${que}` : undefined}>{total > 0 && <><i><b style={{ width: `${Math.round((100 * hechos) / total)}%` }} /></i>{hechos}/{total}</>}</span>
}

const dia = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: '2-digit' }) : null)

function Celda({ col, t, yo, nombreDe, abrirCelda, alCoger }: {
  col: ColTarea; t: TareaFila; yo: string | null; nombreDe: (u: string | null) => string; abrirCelda: AbrirCelda; alCoger: (t: TareaFila) => void
}) {
  switch (col) {
    case 'vence': return <BotonFecha t={t} abrir={abrirCelda} />
    case 'estado': return <BotonEstado t={t} abrir={abrirCelda} />
    case 'persona': return (
      <span className="tl-quien" data-sin={!quienTarea(t)}>
        <BotonPersona t={t} yo={yo} nombreDe={nombreDe} abrir={abrirCelda} />
        {!quienTarea(t) && estaAbierta(t.estado) && yo && <button type="button" className="tl-coger" onClick={() => alCoger(t)}>Cogerla</button>}
      </span>
    )
    case 'hecho': return <Hecho t={t} />
    case 'tiempo': return <span className="tl-tiempo tl-extra">{t.minutos ? tiempo(t.minutos) : t.estimado_min ? <small>prev. {tiempo(t.estimado_min)}</small> : null}</span>
    case 'mensajes': return (
      <span className="tl-mensajes tl-extra">
        {t.sin_leer > 0 && <b title={`${t.sin_leer} sin leer`}>{t.sin_leer}</b>}
        {t.archivos > 0 && <span title={t.archivos === 1 ? '1 archivo' : `${t.archivos} archivos`}><Paperclip size={12} aria-hidden />{t.archivos}</span>}
      </span>
    )
    case 'etiquetas': return <span className="tl-etiquetas tl-extra" title={t.etiquetas.join(', ')}>{t.etiquetas.slice(0, 2).map((e) => <i key={e}>{e}</i>)}{t.etiquetas.length > 2 && <small>+{t.etiquetas.length - 2}</small>}</span>
    case 'cliente': return <span className="tl-dato tl-cliente" title={t.registro_titulo ?? undefined}>{t.registro_titulo}</span>
    case 'paso': return <span className="tl-dato tl-sig" title={t.siguiente_paso ?? undefined}>{t.siguiente_paso}</span>
    case 'prioridad': return <span className="tl-dato tl-extra">{t.prioridad > 0 && nombrePrioridad(t.prioridad)}</span>
    case 'empieza': return <span className="tl-dato tl-extra">{dia(t.empieza_at)}</span>
    case 'creador': return <span className="tl-dato tl-extra">{t.creada_por && (t.creada_por === yo ? 'Tú' : nombreDe(t.creada_por))}</span>
    case 'creada': return <span className="tl-dato tl-extra">{dia(t.creado_at)}</span>
  }
}

export default function ListaTareas({ alta, grupos, columnas, yo, nombreDe, abierta, elegidas, alElegir, alAbrir, alMarcar, alCoger, abrirCelda }: {
  alta?: ReactNode; grupos: GrupoTareas[]; columnas: ColumnaElegida<ColTarea>[]; yo: string | null; nombreDe: (u: string | null) => string; abierta: string | null
  elegidas: ReadonlySet<string>; alElegir: (ids: string[], poner: boolean) => void
  alAbrir: (id: string) => void; alMarcar: (t: TareaFila) => void; alCoger: (t: TareaFila) => void; abrirCelda: AbrirCelda
}) {
  const [plegados, setPlegados] = useState<Record<string, boolean>>({})
  const [enteros, setEnteros] = useState<Record<string, boolean>>({})
  return (
    <div className="tl" data-eligiendo={elegidas.size > 0} style={anchos(columnas) as CSSProperties}>
      <div className="tl-cabeza" aria-hidden><span>Tarea</span>{columnas.map((c) => <span key={c.clave} data-col={c.clave} className={esExtra(c.clave) ? 'tl-extra' : undefined}>{c.nombre}</span>)}</div>
      {alta}
      {grupos.map((g) => {
        const ver = plegados[g.clave] ? [] : enteros[g.clave] ? g.tareas : g.tareas.slice(0, FILAS_POR_GRUPO)
        const todas = g.tareas.every((t) => elegidas.has(t.id))
        return (
          <section key={g.clave} className="tl-grupo" data-grupo={g.clave} aria-label={g.nombre}>
            <h2>
              <input type="checkbox" checked={todas} aria-label={`Elegir las ${g.tareas.length} de ${g.nombre}`} onChange={() => alElegir(g.tareas.map((t) => t.id), !todas)} />
              <button type="button" className="tl-plegar" aria-expanded={!plegados[g.clave]} onClick={() => setPlegados({ ...plegados, [g.clave]: !plegados[g.clave] })}>
                {plegados[g.clave] ? <ChevronRight size={15} aria-hidden /> : <ChevronDown size={15} aria-hidden />}{g.nombre}<span>{g.tareas.length}</span>
              </button>
            </h2>
            {ver.map((t) => (
              <div key={t.id} className="tl-fila" data-cerrada={!estaAbierta(t.estado)} data-abierta={abierta === t.id}>
                <input type="checkbox" checked={elegidas.has(t.id)} aria-label={`Elegir «${t.titulo}»`} onChange={(e) => alElegir([t.id], e.target.checked)} />
                <Circulo t={t} alMarcar={() => alMarcar(t)} />
                <button type="button" className="tl-titulo" onClick={() => alAbrir(t.id)}>
                  <span className="tl-nombre"><span>{t.titulo}</span><Prioridad t={t} /></span>
                  <Apoyo t={t} />
                </button>
                {columnas.map((c) => <Celda key={c.clave} col={c.clave} t={t} yo={yo} nombreDe={nombreDe} abrirCelda={abrirCelda} alCoger={alCoger} />)}
              </div>
            ))}
            {!plegados[g.clave] && g.tareas.length > ver.length && (
              <button type="button" className="tl-mas" onClick={() => setEnteros({ ...enteros, [g.clave]: true })}>Ver {g.tareas.length - ver.length} más</button>
            )}
          </section>
        )
      })}
    </div>
  )
}
