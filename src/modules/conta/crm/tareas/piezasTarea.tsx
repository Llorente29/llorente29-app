// src/modules/conta/crm/tareas/piezasTarea.tsx
//
// Las piezas pequeñas que comparten la ficha de una tarea y sus secciones: una sección con título, añadir con Intro,
// buscar la tarea de la que depende, poner a una persona y subir archivos. (Salen del antiguo PanelTarea, TAR2.)
import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import { nombreEstado } from '@/modules/conta/crm/tareas/modelo'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'

export function Seccion({ icono, titulo, extra, children }: { icono: ReactNode; titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="tar-seccion">
      <h3>{icono}{titulo}{extra && <span style={{ marginLeft: 'auto' }}>{extra}</span>}</h3>
      {children}
    </section>
  )
}

export function Anadir({ placeholder, alAnadir }: { placeholder: string; alAnadir: (texto: string) => Promise<unknown> }) {
  const [v, setV] = useState('')
  return (
    <div className="tar-anadir">
      <Plus size={14} />
      <input className="tar-input" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && v.trim()) { const t = v.trim(); setV(''); void alAnadir(t) } }} />
    </div>
  )
}

export function BuscarTarea({ cuenta, excluir, alElegir }: { cuenta: string; excluir: string[]; alElegir: (t: { id: string; titulo: string }) => Promise<unknown> }) {
  const [v, setV] = useState('')
  const q = useQuery({ queryKey: ['crm', 'tareas', 'buscar', cuenta, v], queryFn: () => api.leerTareas(cuenta, 'todas', { texto: v }, 8), enabled: v.trim().length >= 2 })
  const res = (q.data ?? []).filter((x) => !excluir.includes(x.id))
  return (
    <div>
      <div className="tar-anadir"><Plus size={14} /><input className="tar-input" value={v} placeholder="Busca la tarea de la que depende…" onChange={(e) => setV(e.target.value)} /></div>
      {v.trim().length >= 2 && (
        <div className="tar-resultados">
          {res.map((x) => <button key={x.id} onClick={() => { setV(''); void alElegir(x) }}>{x.titulo}<span className="tar-gris"> · {nombreEstado(x.estado)}</span></button>)}
          {q.isSuccess && !res.length && <span className="tar-gris">Ninguna tarea con ese nombre.</span>}
        </div>
      )}
    </div>
  )
}

export function PonerPersona({ personas, alPoner }: { personas: PersonaChat[]; alPoner: (u: string, papel: 'colaborador' | 'observador') => Promise<unknown> }) {
  const [u, setU] = useState('')
  const [papel, setPapel] = useState<'colaborador' | 'observador'>('colaborador')
  return (
    <div className="tar-anadir">
      <select className="tar-select" value={u} onChange={(e) => setU(e.target.value)} aria-label="Persona">
        <option value="">Añadir a…</option>
        {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
      </select>
      <select className="tar-select" value={papel} onChange={(e) => setPapel(e.target.value as typeof papel)} aria-label="Cómo está en la tarea">
        <option value="colaborador">ayuda</option>
        <option value="observador">observa</option>
      </select>
      <button className="tar-boton" disabled={!u} onClick={() => { const x = u; setU(''); void alPoner(x, papel) }}>Añadir</button>
    </div>
  )
}

export function SubirArchivo({ alSubir }: { alSubir: (fs: File[]) => Promise<unknown> }) {
  return (
    <label className="tar-boton" style={{ cursor: 'pointer' }}>
      <Plus size={13} />Subir
      <input type="file" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; if (fs.length) void alSubir(fs) }} />
    </label>
  )
}
