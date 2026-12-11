// src/modules/conta/crm/BandejaCanal.tsx
//
// CW2/CW4/CW5 · La bandeja MÍNIMA del canal (WhatsApp y correo) en la pantalla de prueba del CRM: conectar tu Gmail (y,
// debajo, los buzones compartidos del despacho con sus reglas), ver las conversaciones abiertas con su estado, leer
// los últimos mensajes, contestar y cerrar. CW5: lo que llega sin ficha va aparte, «Clientes» (ya existen en el
// despacho) y «Por clasificar», con sus botones, y la lista de ignorados. No es el diseño final.
// Cada botón dice en pantalla lo que ha pasado (regla 8).
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { diaYHora } from '@/lib/fechas'
import * as canal from '@/modules/conta/crm/canal'
import BuzonesCanal from '@/modules/conta/crm/BuzonesCanal'
import { AccionesSinFicha, Bloqueados } from '@/modules/conta/crm/ClasificarCanal'

const caja = { border: '1px solid #D9E1EC', borderRadius: 10, background: '#fff', padding: 12 } as const
const fila = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } as const
const ESTADO: Record<canal.Conversacion['estado'], string> = { sin_contestar: 'Sin contestar', contestada: 'Contestada', cerrada: 'Cerrada' }

interface Decir { decir: (ok: boolean, t: string) => void; fallo: (e: unknown) => void }

export default function BandejaCanal(props: { cuenta: string } & Decir) {
  const { cuenta } = props
  // decir y fallo cambian en cada pintado de la pantalla de arriba: se leen de una referencia para no recargar en bucle.
  const avisos = useRef<Decir>(props)
  useEffect(() => { avisos.current = props })
  const decir = (ok: boolean, t: string) => avisos.current.decir(ok, t)
  const fallo = (e: unknown) => avisos.current.fallo(e)
  const qc = useQueryClient()
  const buzonQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'buzon'], queryFn: () => canal.miBuzon(cuenta) })
  const listaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'bandeja'], queryFn: () => canal.conversaciones(cuenta), refetchInterval: 60_000 })
  const buzon = buzonQ.isPending ? undefined : (buzonQ.data ?? null)
  const lista = listaQ.data ?? null
  const [abierta, setAbierta] = useState<canal.Conversacion | null>(null)
  const msgsQ = useQuery({ queryKey: ['crm', 'canal', 'mensajes', abierta?.id ?? ''], queryFn: () => canal.mensajes(abierta!.id), enabled: !!abierta })
  const msgs = msgsQ.data ?? []
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const cargar = () => qc.invalidateQueries({ queryKey: ['crm', cuenta, 'canal'] })
  const error = buzonQ.error ?? listaQ.error ?? msgsQ.error

  // La vuelta de Google trae ?correo=…&texto=… : se dice en pantalla una vez y se quita de la dirección.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const r = q.get('correo')
    if (!r) return
    decir(r === 'conectado', q.get('texto') ?? (r === 'conectado' ? 'Correo conectado.' : 'No se ha conectado el correo.'))
    q.delete('correo'); q.delete('texto')
    window.history.replaceState(null, '', `${window.location.pathname}${q.toString() ? `?${q}` : ''}`)
  }, [])

  const abrir = (c: canal.Conversacion) => { setAbierta(c); setTexto('') }

  const hacer = async (f: () => Promise<string | void>) => {
    setOcupado(true)
    try { const t = await f(); if (t) decir(true, t); await cargar(); await qc.invalidateQueries({ queryKey: ['crm', 'canal', 'mensajes'] }) } catch (e) { fallo(e) } finally { setOcupado(false) }
  }

  const grupo = (titulo: string, filas: canal.Conversacion[], sinFicha: boolean) => (
    <div style={{ display: 'grid', gap: 4 }}>
      <div style={{ fontWeight: 600, color: '#172443', fontSize: 13 }}>{titulo} ({filas.length})</div>
      {filas.length === 0 ? <div style={{ fontSize: 13, color: '#5B6B86' }}>Ninguna.</div> : (
        <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#5B6B86' }}><th>Canal</th><th>Contacto</th><th>Estado</th><th>Último mensaje</th><th /></tr></thead>
          <tbody>
            {filas.map((c) => (
              <tr key={c.id} style={{ borderTop: '1px solid #EEF2F7', background: abierta?.id === c.id ? '#F4F7FB' : undefined, verticalAlign: 'top' }}>
                <td>{c.canal === 'whatsapp' ? 'WhatsApp' : 'Correo'}</td>
                <td>
                  {c.cliente_nombre ? <strong>Cliente: {c.cliente_nombre} · </strong> : null}
                  {c.nombre ? `${c.nombre} · ` : ''}{c.contacto}
                </td>
                <td style={{ color: c.estado === 'sin_contestar' ? '#B91C1C' : '#15803D' }}>{ESTADO[c.estado]}{c.avisada_at ? ' · avisado' : ''}</td>
                <td>{c.ultima_entrada_at ? diaYHora(c.ultima_entrada_at) : '—'}</td>
                <td style={{ display: 'grid', gap: 4 }}>
                  <div style={fila}>
                    <button onClick={() => abrir(c)}>Abrir</button>
                    <button disabled={ocupado} onClick={() => hacer(() => canal.cambiarConversacion(c.id, { estado: 'cerrada' }))}>Cerrar</button>
                  </div>
                  {sinFicha && <AccionesSinFicha cuenta={cuenta} c={c} hacer={hacer} ocupado={ocupado} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )

  return (
    <div style={{ ...caja, display: 'grid', gap: 10 }}>
      <div style={{ ...fila, justifyContent: 'space-between' }}>
        <div style={{ fontWeight: 600, color: '#172443' }}>Bandeja (WhatsApp y correo)</div>
        <div style={fila}>
          <span style={{ fontSize: 13, color: '#5B6B86' }}>
            {buzon === undefined ? 'Mirando tu correo…'
              : buzon?.estado === 'conectada' ? `Tu correo: ${buzon.correo}${buzon.sincro_at ? ` · leído ${diaYHora(buzon.sincro_at)}` : ' · aún sin leer'}${buzon.sincro_error ? ` · ${buzon.sincro_error}` : ''}`
              : buzon?.estado === 'reconectar' ? `Tu correo hay que volver a conectarlo: ${buzon.motivo ?? ''}`
              : 'Tu correo no está conectado al CRM.'}
          </span>
          {buzon?.estado === 'conectada' ? (
            <button disabled={ocupado} onClick={() => hacer(async () => (await canal.desconectarCorreo(cuenta)).texto)}>Desconectar mi correo</button>
          ) : (
            <button disabled={ocupado} onClick={() => hacer(async () => {
              const r = await canal.conectarCorreo(cuenta)
              if (r.ok && r.url) { window.location.href = r.url; return r.texto }
              throw new Error(r.texto)
            })}>Conectar mi correo (Gmail)</button>
          )}
        </div>
      </div>

      {buzon?.estado === 'conectada' && (
        <label style={{ ...fila, fontSize: 13, color: '#5B6B86' }}>
          En tu correo, si escribe alguien sin ficha:
          <select value={buzon.desconocidos ?? 'ignorar'} disabled={ocupado}
            onChange={(e) => hacer(() => canal.ajustarBuzon(buzon.id, e.target.value as canal.Desconocidos))}>
            <option value="clasificar">va a «Por clasificar» y decides tú</option>
            <option value="ignorar">se ignora</option>
            <option value="prospecto">se crea un prospecto (nunca clientes, organismos ni lo masivo)</option>
          </select>
        </label>
      )}
      <BuzonesCanal cuenta={cuenta} hacer={hacer} ocupado={ocupado} />
      <Bloqueados cuenta={cuenta} hacer={hacer} ocupado={ocupado} />

      {error && <div style={{ fontSize: 13, color: '#B91C1C' }}>{(error as Error).message}</div>}
      {lista === null ? <div style={{ fontSize: 13, color: '#5B6B86' }}>Cargando la bandeja…</div>
        : lista.length === 0 ? <div style={{ fontSize: 13, color: '#5B6B86' }}>No hay conversaciones abiertas.</div>
        : (
          <>
            {grupo('Con ficha', lista.filter((c) => c.registro_id), false)}
            {grupo('Clientes del despacho sin ficha en el CRM', lista.filter((c) => !c.registro_id && c.cliente_nombre), true)}
            {grupo('Por clasificar', lista.filter((c) => !c.registro_id && !c.cliente_nombre), true)}
          </>
        )}

      {abierta && (
        <div style={{ ...caja, display: 'grid', gap: 8 }}>
          <div style={{ ...fila, justifyContent: 'space-between' }}>
            <strong>{abierta.nombre ?? abierta.contacto}</strong>
            <button onClick={() => setAbierta(null)}>Cerrar panel</button>
          </div>
          {msgs.length === 0 && <div style={{ fontSize: 13, color: '#5B6B86' }}>Sin mensajes guardados.</div>}
          {msgs.map((m) => (
            <div key={m.id} style={{ alignSelf: m.direccion === 'salida' ? 'end' : 'start', background: m.direccion === 'salida' ? '#E8F0FC' : '#F4F7FB', borderRadius: 8, padding: 8, fontSize: 13 }}>
              {m.asunto && <div style={{ fontWeight: 600 }}>{m.asunto}</div>}
              <div style={{ whiteSpace: 'pre-wrap' }}>{m.texto ?? '(sin texto)'}</div>
              <div style={{ fontSize: 11, color: '#5B6B86' }}>{diaYHora(m.momento_at)} · {m.estado}{m.error ? ` · ${m.error}` : ''}</div>
            </div>
          ))}
          <textarea rows={3} value={texto} onChange={(e) => setTexto(e.target.value)}
            placeholder={abierta.canal === 'correo' ? 'Tu respuesta (sale por donde llegó, en el mismo hilo)' : 'Tu respuesta por WhatsApp (dentro de las 24 h)'} />
          <div style={fila}>
            <button disabled={ocupado || !texto.trim()} onClick={() => hacer(async () => {
              await canal.contestar(abierta, texto.trim())
              setTexto('')
              return abierta.canal === 'correo' ? 'Respuesta en la cola: sale en unos segundos, por donde llegó.' : 'Respuesta en la cola de WhatsApp.'
            })}>Contestar</button>
          </div>
        </div>
      )}
    </div>
  )
}
