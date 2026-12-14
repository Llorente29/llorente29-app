// src/modules/conta/crm/chat/Espacio.tsx
//
// CRM20 · El espacio de un chat, a la derecha (mapa, módulo 2, PR 6: «cada departamento tiene su espacio con miembros,
// tareas y archivos»). Tres pestañas, como las de un canal de Teams: Personas (con quién está fuera hoy, sacado de
// Horarios), Tareas abiertas de su gente (solo las que quien mira puede ver) y Archivos del chat. En un grupo, quien lo
// administra cambia el nombre, añade y quita gente (con «Deshacer») y lo archiva; cualquiera puede salir.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, FileText, LogOut, Pencil, UserMinus, UserPlus, X } from 'lucide-react'
import * as tareas from '@/modules/conta/crm/tareas/api'
import { nombreEstado, type EstadoTarea } from '@/modules/conta/crm/tareas/modelo'
import { tamano } from '@/modules/conta/crm/bandejaModelo'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import type { Fuera } from '@/modules/conta/crm/equipo/horarios'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { cambiarChat, leerEspacio, salirDelChat } from '@/modules/conta/crm/chat/api'
import { horaDeLista, type ChatFila } from '@/modules/conta/crm/chat/modelo'
import type { Decir } from '@/modules/conta/crm/chat/Hilo'

type Pestana = 'personas' | 'tareas' | 'archivos'

export default function Espacio({ chat, nombre, yo, equipo, fuera, decir, alCerrar, abrirTarea, alSalir }: {
  chat: ChatFila; nombre: string; yo: string | null; equipo: readonly PersonaEquipo[]; fuera: (u: string) => Fuera | null
  decir: Decir; alCerrar: () => void; abrirTarea: (id: string) => void; alSalir: () => void
}) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', 'chat', 'espacio', chat.id], queryFn: () => leerEspacio(chat.id), refetchInterval: 60_000 })
  const [pestana, setPestana] = useState<Pestana>('personas')
  const [anadiendo, setAnadiendo] = useState(false)
  const [renombrando, setRenombrando] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const persona = (u: string | null) => equipo.find((p) => p.user_id === u) ?? null
  const gente = q.data?.gente ?? chat.gente
  const responsableDep = chat.tipo === 'departamento' ? equipo.find((p) => p.departamento_id === chat.departamento_id && p.es_jefe)?.user_id ?? null : null
  const puedoCambiar = chat.soy_admin && chat.tipo !== 'directo'
  const deMas = equipo.filter((p) => p.user_id && p.con_acceso && p.grupo === 'equipo' && !gente.includes(p.user_id))

  const recargar = () => Promise.all([qc.invalidateQueries({ queryKey: ['crm', 'chat', 'espacio', chat.id] }), qc.invalidateQueries({ queryKey: ['crm', 'chats'] }),
    qc.invalidateQueries({ queryKey: ['crm', 'comentarios', 'chat', chat.id] })])
  const cambiar = async (datos: Parameters<typeof cambiarChat>[1], deshacer?: Parameters<typeof cambiarChat>[1]) => {
    setError(null)
    try {
      const t = await cambiarChat(chat.id, datos)
      await recargar()
      decir(t, deshacer ? async () => { await cambiarChat(chat.id, deshacer); await recargar() } : undefined)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <aside className="cht-esp" aria-label={`Espacio de ${nombre}`}>
      <header className="cht-esp-cab">
        <div>
          {renombrando === null ? <h3>{chat.tipo === 'directo' ? nombre : `Espacio de ${nombre}`}</h3> : (
            <form onSubmit={(e) => { e.preventDefault(); const n = renombrando.trim(); setRenombrando(null); if (n && n !== chat.nombre) void cambiar({ nombre: n }, { nombre: chat.nombre ?? n }) }}>
              <input autoFocus value={renombrando} onChange={(e) => setRenombrando(e.target.value)} aria-label="Nombre del grupo" maxLength={80} onBlur={() => setRenombrando(null)} />
            </form>
          )}
          <p>{chat.tipo === 'departamento' ? 'Lo del departamento, en un sitio.' : chat.tipo === 'grupo' ? (chat.descripcion ?? 'Lo del grupo, en un sitio.') : 'Lo que os habéis pasado.'}</p>
        </div>
        <button type="button" className="cht-x" aria-label="Cerrar el espacio" onClick={alCerrar}><X size={15} /></button>
      </header>
      <div className="cht-tabs" role="tablist">
        {(['personas', 'tareas', 'archivos'] as Pestana[]).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={pestana === p} onClick={() => setPestana(p)}>
            {p === 'personas' ? `Personas · ${gente.length}` : p === 'tareas' ? `Tareas · ${q.data?.tareas.length ?? '…'}` : `Archivos · ${q.data?.archivos.length ?? '…'}`}
          </button>
        ))}
      </div>
      {error && <div className="cht-error" role="alert">{error}</div>}
      {q.error && <div className="cht-error" role="alert">{(q.error as Error).message}</div>}
      <div className="cht-esp-cuerpo">
        {pestana === 'personas' && <>
          {gente.map((u) => {
            const p = persona(u); const f = fuera(u)
            return (
              <div key={u} className="cht-fila">
                <Cara persona={p} nombre={p?.nombre} tam={28} />
                <div className="cht-fila-n">
                  <b>{p?.nombre ?? 'Alguien'}{u === yo ? ' (tú)' : ''}</b>
                  <small data-fuera={!!f && f.motivo !== 'horario'}>{f ? f.texto : [u === responsableDep && !/responsable/i.test(p?.cargo ?? '') ? 'Responsable' : null, p?.cargo, chat.tipo === 'departamento' && p?.departamento_id !== chat.departamento_id && u !== responsableDep ? `De ${p?.departamento ?? 'otro departamento'}` : null].filter(Boolean).join(' · ') || 'En el equipo'}</small>
                </div>
                {puedoCambiar && chat.tipo === 'grupo' && u !== yo && (
                  <button type="button" className="cht-h" onClick={() => void cambiar({ quitar: [u] }, { anadir: [u] })}><UserMinus size={13} />Quitar</button>
                )}
              </div>
            )
          })}
          {chat.tipo === 'departamento' && <p className="cht-nota">La gente del departamento (y de los que cuelgan de él) entra sola. Se cambia en Equipo › Departamentos.</p>}
          {puedoCambiar && chat.tipo === 'grupo' && (anadiendo ? (
            <div className="cht-anadir">
              <div className="cht-anadir-cab"><b>Añadir al grupo</b><button type="button" className="cht-x" aria-label="Cerrar" onClick={() => setAnadiendo(false)}><X size={13} /></button></div>
              {!deMas.length && <p className="cht-gris">Ya está todo el equipo.</p>}
              {deMas.map((p) => (
                <button key={p.clave} type="button" className="cht-fila cht-fila-boton" onClick={() => void cambiar({ anadir: [p.user_id!] }, { quitar: [p.user_id!] })}>
                  <Cara persona={p} tam={24} /><span>{p.nombre}</span><small className="cht-gris">{p.departamento ?? ''}</small>
                </button>
              ))}
            </div>
          ) : (
            <div className="cht-esp-acciones">
              <button type="button" className="cht-btn" onClick={() => setAnadiendo(true)}><UserPlus size={14} />Añadir personas</button>
              <button type="button" className="cht-btn" onClick={() => setRenombrando(chat.nombre ?? '')}><Pencil size={14} />Cambiar el nombre</button>
              <button type="button" className="cht-btn" onClick={() => void cambiar({ archivar: !chat.archivado_at }, { archivar: !!chat.archivado_at })}>
                <Archive size={14} />{chat.archivado_at ? 'Sacar del archivo' : 'Archivar el grupo'}
              </button>
            </div>
          ))}
          {chat.tipo === 'grupo' && (
            <div className="cht-esp-acciones">
              <button type="button" className="cht-btn peligro" onClick={() => {
                if (!window.confirm(`¿Salir de «${nombre}»? Dejarás de ver sus mensajes; alguien del grupo te puede volver a añadir.`)) return
                void salirDelChat(chat.id).then(async (t) => { await recargar(); decir(t); alSalir() }).catch((e: Error) => setError(e.message))
              }}><LogOut size={14} />Salir del grupo</button>
            </div>
          )}
        </>}
        {pestana === 'tareas' && <>
          {q.isPending && <p className="cht-gris">Cargando…</p>}
          {q.data && !q.data.tareas.length && <p className="cht-gris">{chat.tipo === 'directo' ? 'Las tareas no cuelgan de un chat uno a uno.' : 'Nadie de aquí tiene tareas abiertas que puedas ver.'}</p>}
          {q.data?.tareas.map((t) => (
            <button key={t.id} type="button" className="cht-tt" onClick={() => abrirTarea(t.id)}>
              <b>{t.titulo}</b>
              <span><Chip tono={t.estado === 'en_curso' ? 'violeta' : t.estado === 'revision' ? 'ambar' : 'cielo'}>{nombreEstado(t.estado as EstadoTarea)}</Chip>
                {t.vence_at ? horaDeLista(t.vence_at) : 'sin fecha'} · {persona(t.responsable_id)?.nombre?.split(' ')[0] ?? 'sin responsable'}</span>
            </button>
          ))}
        </>}
        {pestana === 'archivos' && <>
          {q.isPending && <p className="cht-gris">Cargando…</p>}
          {q.data && !q.data.archivos.length && <p className="cht-gris">Aún no se ha pasado ningún archivo. Usa «Adjuntar» al escribir.</p>}
          {q.data?.archivos.map((a) => (
            <button key={a.id} type="button" className="cht-fila cht-fila-boton" onClick={() => { void tareas.enlaceArchivo(a.ruta, a.nombre).then((u) => window.open(u, '_blank', 'noopener')).catch((e: Error) => setError(e.message)) }}>
              <span className="cht-arch-ico"><FileText size={15} /></span>
              <span className="cht-fila-n"><b>{a.nombre}</b><small>{[a.bytes ? tamano(a.bytes) : null, persona(a.subido_por)?.nombre, horaDeLista(a.creado_at)].filter(Boolean).join(' · ')}</small></span>
            </button>
          ))}
        </>}
      </div>
    </aside>
  )
}
