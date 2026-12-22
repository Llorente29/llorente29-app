// src/modules/conta/crm/agentes/Acciones.tsx
//
// IAN6 · Lo que el agente ha dejado preparado: tareas y notas. Se corrigen y se confirman, una a una o todas; hasta entonces no se guarda
// nada. Las hace la persona, con sus permisos (conta_crm_agente_accion_hacer).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, ListChecks, StickyNote } from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { rutaConta } from '@/config/navegacion'
import { descartarAccion, hacerAccion } from '@/modules/conta/crm/agentes/api'
import type { Accion } from '../../../../../supabase/functions/_shared/agentes/acciones.ts'

type Cambios = Partial<Record<'titulo' | 'detalle' | 'responsable_id' | 'vence' | 'texto', string>>

export function Acciones({ cuenta, pregunta, acciones, alCambiar }: { cuenta: string; pregunta: string; acciones: Accion[]; alCambiar: (n: number, a: Accion) => void }) {
  const [cambios, setCambios] = useState<Record<number, Cambios>>({})
  const [fallos, setFallos] = useState<Record<number, string>>({})
  const [haciendo, setHaciendo] = useState(false)
  const [aviso, setAviso] = useState('')
  const pendientes = acciones.flatMap((a, n) => (a.estado === 'pendiente' ? [n] : []))
  const conTareas = pendientes.some((n) => acciones[n].tipo === 'tarea')
  const personas = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], enabled: conTareas, staleTime: 300_000, queryFn: () => canal.personas(cuenta) })
  const nombre = (id: string) => personas.data?.find((p) => p.user_id === id)?.nombre

  async function hacer(ns: readonly number[], como: 'hacer' | 'descartar') {
    setHaciendo(true); setAviso('')
    let bien = 0
    // De una en una: cada tarea avisa a su responsable, y un fallo no para las demás.
    for (const n of ns) {
      try { alCambiar(n, como === 'hacer' ? await hacerAccion(pregunta, n, cambios[n] ?? {}) : await descartarAccion(pregunta, n)); bien++; setFallos((f) => ({ ...f, [n]: '' })) }
      catch (e) { setFallos((f) => ({ ...f, [n]: e instanceof Error ? e.message : 'No se ha podido hacer.' })) }
    }
    if (ns.length > 1) setAviso(bien === ns.length ? `Hechas las ${bien}.` : `Hechas ${bien} de ${ns.length}. Las que faltan dicen por qué.`)
    setHaciendo(false)
  }

  return (
    <section className="agt-acciones-prep" aria-label="Lo que ha dejado preparado">
      <header><h3>{pendientes.length ? `${pendientes.length === 1 ? 'Preparada' : `${pendientes.length} preparadas`} para que la${pendientes.length === 1 ? '' : 's'} confirmes` : 'Lo que ha preparado'}</h3>
        {pendientes.length > 1 && <button type="button" className="agt-boton agt-principal" disabled={haciendo} onClick={() => void hacer(pendientes, 'hacer')}>{haciendo ? 'Haciéndolas…' : `Confirmar las ${pendientes.length}`}</button>}</header>
      {aviso && <p className="agt-aviso" role="status">{aviso}</p>}
      <ul>
        {acciones.map((a, n) => {
          const c = cambios[n] ?? {}, poner = (x: Cambios) => setCambios((t) => ({ ...t, [n]: { ...t[n], ...x } }))
          const quien = a.tipo === 'tarea' ? nombre(c.responsable_id ?? a.responsable_id) ?? a.responsable : ''
          const cliente = a.cliente && a.cliente_id && <Link to={rutaConta(`crm/clientes/${a.cliente_id}`)}>{a.cliente}</Link>
          if (a.estado !== 'pendiente') return (
            <li key={n} className="agt-hecha">
              {a.estado === 'hecha' ? <Check size={16} aria-hidden /> : null}
              <span>{a.estado === 'descartada' ? 'Descartada: ' : a.tipo === 'tarea' ? `Tarea creada para ${quien}: ` : 'Nota guardada: '}
                {a.tipo === 'tarea' && a.estado === 'hecha' && a.ref ? <Link to={rutaConta(`crm/tareas?tarea=${a.ref}`)}>{a.titulo}</Link> : a.tipo === 'tarea' ? a.titulo : a.texto}{cliente && <> · {cliente}</>}</span>
            </li>
          )
          return (
            <li key={n}>
              <p className="agt-que">{a.tipo === 'tarea' ? <ListChecks size={16} aria-hidden /> : <StickyNote size={16} aria-hidden />}<b>{a.tipo === 'tarea' ? 'Tarea' : 'Nota en la ficha'}</b>{cliente && <span>{cliente}</span>}</p>
              {a.tipo === 'tarea' ? <>
                <input aria-label="Qué hay que hacer" value={c.titulo ?? a.titulo} maxLength={200} disabled={haciendo} onChange={(e) => poner({ titulo: e.target.value })} />
                {(a.detalle || c.detalle !== undefined) && <textarea aria-label="Detalle" rows={2} value={c.detalle ?? a.detalle} maxLength={4000} disabled={haciendo} onChange={(e) => poner({ detalle: e.target.value })} />}
                <div className="agt-datos">
                  <label>Para <select value={c.responsable_id ?? a.responsable_id} disabled={haciendo} onChange={(e) => poner({ responsable_id: e.target.value })}>
                    {!personas.data?.some((p) => p.user_id === a.responsable_id) && <option value={a.responsable_id}>{a.responsable}</option>}
                    {personas.data?.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}</select></label>
                  <label>Vence <input type="date" value={c.vence ?? a.vence ?? ''} disabled={haciendo} onChange={(e) => poner({ vence: e.target.value })} /></label>
                </div>
              </> : <textarea aria-label="La nota" rows={3} value={c.texto ?? a.texto} maxLength={4000} disabled={haciendo} onChange={(e) => poner({ texto: e.target.value })} />}
              {fallos[n] && <p className="agt-aviso agt-mal" role="alert">{fallos[n]}</p>}
              <div className="agt-fila agt-fila-izq">
                <button type="button" className={pendientes.length > 1 ? 'agt-boton' : 'agt-boton agt-principal'} disabled={haciendo || !(a.tipo === 'tarea' ? c.titulo ?? a.titulo : c.texto ?? a.texto).trim()} onClick={() => void hacer([n], 'hacer')}>{a.tipo === 'tarea' ? 'Crear la tarea' : 'Guardar la nota'}</button>
                <button type="button" className="agt-enlace" disabled={haciendo} onClick={() => void hacer([n], 'descartar')}>Descartar</button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
