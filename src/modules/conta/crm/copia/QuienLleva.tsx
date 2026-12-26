// src/modules/conta/crm/copia/QuienLleva.tsx
//
// BTAR · «Quién lleva sus tareas en Sumied», dentro de «Copia de Bitrix24»: las tareas abiertas a nombre de una cuenta general o de quien
// ya no está. Se elige a alguien del equipo y vale también para las que lleguen. En Bitrix24 no cambia nada ni se avisa a nadie.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type CSSProperties } from 'react'
import * as api from '@/modules/conta/crm/copia/api'

const caja: CSSProperties = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 10, background: 'var(--s-superficie)', padding: 16 }
const th: CSSProperties = { textAlign: 'left', fontWeight: 500, color: 'var(--s-apoyo)', fontSize: 12, padding: '6px 8px', borderBottom: '1px solid var(--s-borde-decorativo)' }
const td: CSSProperties = { padding: '6px 8px', borderBottom: '1px solid var(--crm-suave-2)', fontSize: 13, color: 'var(--s-tinta)' }
const tdN: CSSProperties = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }

export default function QuienLleva({ cuenta }: { cuenta: string }) {
  const qc = useQueryClient()
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const q = useQuery({ queryKey: ['crm-copia-quien-lleva', cuenta], queryFn: () => api.leerTareasDeOtro(cuenta) })
  const poner = useMutation({
    mutationFn: (v: { bitrix: string; persona: string | null }) => api.ponerQuienLleva(cuenta, v.bitrix, v.persona),
    onSuccess: (r) => {
      setAviso({ ok: true, texto: r.frase })
      void qc.invalidateQueries({ queryKey: ['crm-copia-quien-lleva', cuenta] })
      void qc.invalidateQueries({ queryKey: ['crm', 'tareas'] })
    },
    onError: (e: Error) => setAviso({ ok: false, texto: e.message }),
  })
  const e = q.data
  if (e && e.sin_usuario.length === 0) return null

  return (
    <section style={caja} data-testid="copia-quien-lleva">
      <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Quién lleva en Sumied las tareas de quien no tiene usuario</h2>
      <p style={{ fontSize: 12, color: 'var(--s-apoyo)', margin: '0 0 8px' }}>
        Vale para sus tareas abiertas y para las que lleguen. En Bitrix24 el responsable no cambia y no se avisa a nadie. Las que ya haya puesto alguien a mano se quedan como están.
      </p>
      {q.isError ? <p role="alert" style={{ fontSize: 13, margin: 0, color: 'var(--crm-mal-tinta)' }}>{(q.error as Error).message}</p> : !e ? <p style={{ fontSize: 13, margin: 0 }}>Cargando…</p> : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>En Bitrix24</th><th style={{ ...th, textAlign: 'right' }}>Abiertas</th><th style={{ ...th, textAlign: 'right' }}>Sin responsable aquí</th><th style={th}>En Sumied las lleva</th></tr></thead>
          <tbody>
            {e.sin_usuario.map((u) => {
              const nombre = u.nombre?.trim() || `Usuario ${u.bitrix_id}`
              return (
                <tr key={u.bitrix_id}>
                  <td style={td}>{nombre}{u.activo === false && <span style={{ color: 'var(--s-apoyo)' }}> · desactivado allí</span>}</td>
                  <td style={tdN}>{u.abiertas.toLocaleString('es-ES')}</td><td style={tdN}>{u.sin_nadie.toLocaleString('es-ES')}</td>
                  <td style={td}>
                    <select aria-label={`Quién lleva en Sumied las tareas de ${nombre}`} value={u.lleva ?? ''} disabled={poner.isPending}
                      onChange={(ev) => { setAviso(null); poner.mutate({ bitrix: u.bitrix_id, persona: ev.target.value || null }) }}
                      style={{ fontSize: 13, padding: '5px 8px', border: '1px solid var(--s-borde-decorativo)', borderRadius: 6, background: 'var(--s-superficie)', color: 'var(--s-tinta)' }}>
                      <option value="">Nadie</option>
                      {e.equipo.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                    </select>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {aviso && <p role={aviso.ok ? 'status' : 'alert'} style={{ margin: '8px 0 0', fontSize: 13, color: aviso.ok ? 'var(--crm-bien)' : 'var(--crm-mal-tinta)' }}>{aviso.texto}</p>}
    </section>
  )
}
