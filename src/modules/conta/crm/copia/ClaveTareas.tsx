// src/modules/conta/crm/copia/ClaveTareas.tsx
//
// BTAR · «Tareas de Bitrix24», dentro de «Copia de Bitrix24»: dónde se pega el webhook aparte para leer las tareas. No
// toca la conexión de clientes y chats. Al guardar se comprueba en Bitrix24 y se dice qué falta (regla 8).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type CSSProperties } from 'react'
import { diaYHora } from '@/lib/fechas'
import * as api from '@/modules/conta/crm/copia/api'

const caja: CSSProperties = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 10, background: 'var(--s-superficie)', padding: 16 }
const boton = (principal: boolean): CSSProperties => ({
  border: principal ? 0 : '1px solid var(--s-borde-decorativo)', background: principal ? 'var(--s-accion)' : 'var(--s-superficie)',
  color: principal ? '#fff' : 'var(--s-tinta)', borderRadius: 6, padding: '7px 12px', fontSize: 13, cursor: 'pointer',
})

export default function ClaveTareas({ cuenta }: { cuenta: string }) {
  const qc = useQueryClient()
  const [url, setUrl] = useState('')
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const q = useQuery({ queryKey: ['crm-copia-clave-tareas', cuenta], queryFn: () => api.leerClaveTareas(cuenta) })
  const hecho = {
    onSuccess: (r: { frase: string }) => { setUrl(''); setAviso({ ok: true, texto: r.frase }); void qc.invalidateQueries({ queryKey: ['crm-copia-clave-tareas', cuenta] }) },
    onError: (e: Error) => setAviso({ ok: false, texto: e.message }),
  }
  const guardar = useMutation({ mutationFn: () => api.guardarClaveTareas(cuenta, url), ...hecho })
  const quitar = useMutation({ mutationFn: () => api.quitarClaveTareas(cuenta), ...hecho })
  const ocupado = guardar.isPending || quitar.isPending
  const e = q.data

  return (
    <section style={caja} data-testid="copia-clave-tareas">
      <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Tareas de Bitrix24</h2>
      {q.isError ? <p role="alert" style={{ fontSize: 13, margin: 0, color: 'var(--crm-mal-tinta)' }}>{(q.error as Error).message}</p> : (
        <>
          <p style={{ fontSize: 13, margin: '0 0 8px' }}>
            {!e ? 'Cargando…' : e.clave ? `Webhook guardado por ${e.quien ?? 'alguien'}${e.cuando ? ` el ${diaYHora(e.cuando)}` : ''}.` : 'Para traer las tareas hace falta un webhook aparte. La copia de clientes y chats no cambia.'}
          </p>
          {e && !e.clave && (
            <ol style={{ fontSize: 13, margin: '0 0 10px', paddingLeft: 18 }}>
              <li>Con un usuario administrador de Bitrix24, abre Recursos para desarrolladores › Otros › Webhook entrante y crea uno nuevo.</li>
              <li>Marca solo estos permisos: Tareas (task), Chat y notificaciones (im) y Drive (disk).</li>
              <li>Copia la dirección que te da y pégala aquí. No la mandes por chat ni por correo: abre todas las tareas.</li>
            </ol>
          )}
          {e && (
            <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }} onSubmit={(ev) => { ev.preventDefault(); setAviso(null); guardar.mutate() }}>
              <label style={{ flex: '1 1 280px', fontSize: 12, color: 'var(--s-apoyo)' }}>
                {e.clave ? 'Cambiarlo por otro' : 'Dirección del webhook'}
                <input type="password" autoComplete="off" value={url} onChange={(ev) => setUrl(ev.target.value)} placeholder={`https://${e.portal ?? 'tu portal'}/rest/…`}
                  style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 4, padding: '7px 10px', fontSize: 13, border: '1px solid var(--s-borde-decorativo)', borderRadius: 6 }} />
              </label>
              <button type="submit" style={boton(true)} disabled={ocupado || !url.trim()}>{guardar.isPending ? 'Comprobando en Bitrix24…' : 'Comprobar y guardar'}</button>
              {e.clave && <button type="button" style={boton(false)} disabled={ocupado} onClick={() => { setAviso(null); quitar.mutate() }}>Quitar</button>}
            </form>
          )}
        </>
      )}
      {aviso && <p role={aviso.ok ? 'status' : 'alert'} style={{ margin: '8px 0 0', fontSize: 13, color: aviso.ok ? 'var(--crm-bien)' : 'var(--crm-mal-tinta)' }}>{aviso.texto}</p>}
    </section>
  )
}
