// src/modules/conta/crm/copia/MisDirectos.tsx
//
// CHB6 · «Mis mensajes directos de Bitrix24», dentro de «Copia de Bitrix24»: dónde pega cada uno su propia clave. No es la de las
// tareas ni la toca. Al guardar se comprueba en Bitrix24 que es de quien la pega (regla 8).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type CSSProperties } from 'react'
import { diaYHora } from '@/lib/fechas'
import * as api from '@/modules/conta/crm/copia/api'

const caja: CSSProperties = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 10, background: 'var(--s-superficie)', padding: 16 }
const boton = (principal: boolean): CSSProperties => ({
  border: principal ? 0 : '1px solid var(--s-borde-decorativo)', background: principal ? 'var(--s-accion)' : 'var(--s-superficie)',
  color: principal ? '#fff' : 'var(--s-tinta)', borderRadius: 6, padding: '7px 12px', fontSize: 13, cursor: 'pointer',
})

function comoVa(e: api.EstadoMisDirectos): string {
  if (!e.encendido) return 'La copia de los chats está apagada: no entra ninguna conversación hasta que se encienda.'
  if (!e.conversaciones) return 'Las conversaciones empiezan a entrar en unos minutos.'
  return e.al_dia < e.conversaciones ? `Copiadas ${e.al_dia} de ${e.conversaciones} conversaciones.` : `${e.conversaciones === 1 ? '1 conversación copiada' : `${e.conversaciones} conversaciones copiadas`} y al día.`
}

export default function MisDirectos({ cuenta }: { cuenta: string }) {
  const qc = useQueryClient()
  const [url, setUrl] = useState('')
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const q = useQuery({ queryKey: ['crm-copia-mis-directos', cuenta], queryFn: () => api.leerMisDirectos(cuenta) })
  const hecho = {
    onSuccess: (r: { frase: string }) => { setUrl(''); setAviso({ ok: true, texto: r.frase }); void qc.invalidateQueries({ queryKey: ['crm-copia-mis-directos', cuenta] }) },
    onError: (e: Error) => setAviso({ ok: false, texto: e.message }),
  }
  const guardar = useMutation({ mutationFn: () => api.guardarClaveDirectos(cuenta, url), ...hecho })
  const quitar = useMutation({ mutationFn: () => api.quitarClaveDirectos(cuenta), ...hecho })
  const ocupado = guardar.isPending || quitar.isPending
  const e = q.data
  // Sin ser administrador de la cuenta, la base no contesta nada: no hay nada que enseñar.
  if (q.isSuccess && !e) return null

  return (
    <section style={caja} data-testid="copia-mis-directos">
      <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Mis mensajes directos de Bitrix24</h2>
      {q.isError ? <p role="alert" style={{ fontSize: 13, margin: 0, color: 'var(--crm-mal-tinta)' }}>{(q.error as Error).message}</p> : !e ? <p style={{ fontSize: 13, margin: 0 }}>Cargando…</p> : (
        <>
          <p style={{ fontSize: 13, margin: '0 0 8px' }}>
            {e.ocupado ? 'Otra persona de la cuenta ya copia los suyos, y de momento solo puede hacerlo una.'
              : e.clave ? `Tu clave está guardada${e.cuando ? ` desde el ${diaYHora(e.cuando)}` : ''}. ${comoVa(e)}`
              : 'Trae a tu chat tus conversaciones con cada persona. Las veis solo los dos, nadie recibe avisos y en Bitrix24 no se escribe nada.'}
          </p>
          {!e.clave && !e.ocupado && (
            <ol style={{ fontSize: 13, margin: '0 0 10px', paddingLeft: 18 }}>
              <li>Entra en Bitrix24 con tu propio usuario y abre Recursos para desarrolladores › Otros › Webhook entrante. Crea uno nuevo: no edites el de las tareas.</li>
              <li>Marca solo estos permisos: Chat y notificaciones (im) y Drive (disk).</li>
              <li>Copia la dirección que te da y pégala aquí. No la mandes por chat ni por correo: abre tus conversaciones.</li>
            </ol>
          )}
          {!e.ocupado && (
            <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }} onSubmit={(ev) => { ev.preventDefault(); setAviso(null); guardar.mutate() }}>
              <label style={{ flex: '1 1 280px', fontSize: 12, color: 'var(--s-apoyo)' }}>
                {e.clave ? 'Cambiarla por otra' : 'Dirección de tu webhook'}
                <input type="password" autoComplete="off" value={url} onChange={(ev) => setUrl(ev.target.value)} placeholder={`https://${e.portal ?? 'tu portal'}/rest/…`}
                  style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 4, padding: '7px 10px', fontSize: 13, border: '1px solid var(--s-borde-decorativo)', borderRadius: 6 }} />
              </label>
              <button type="submit" style={boton(true)} disabled={ocupado || !url.trim()}>{guardar.isPending ? 'Comprobando en Bitrix24…' : 'Comprobar y traer mis mensajes'}</button>
              {e.clave && <button type="button" style={boton(false)} disabled={ocupado} onClick={() => { setAviso(null); quitar.mutate() }}>Quitar</button>}
            </form>
          )}
        </>
      )}
      {aviso && <p role={aviso.ok ? 'status' : 'alert'} style={{ margin: '8px 0 0', fontSize: 13, color: aviso.ok ? 'var(--crm-bien)' : 'var(--crm-mal-tinta)' }}>{aviso.texto}</p>}
    </section>
  )
}
