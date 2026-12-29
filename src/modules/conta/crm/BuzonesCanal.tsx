// src/modules/conta/crm/BuzonesCanal.tsx
//
// CW4 · Los buzones compartidos del despacho en la pantalla de prueba del CRM: conectar uno (un administrador del
// CRM), qué hacer con lo que escribe alguien sin ficha, y las reglas por dirección («lo que llegue a altas@ es de
// Ana, y se le contesta desde altas@»). Cada despacho lo monta a su manera; un despacho con correos individuales no
// necesita nada de esto (cada persona conecta el suyo arriba). No es el diseño final. Cada botón dice en pantalla lo
// que ha pasado (regla 8); lo que no se puede lo dice la base con su frase.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { diaYHora } from '@/lib/fechas'
import * as canal from '@/modules/conta/crm/canal'

const caja = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 10, background: 'var(--s-superficie)', padding: 12 } as const
const fila = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } as const
const gris = { fontSize: 13, color: 'var(--s-apoyo)' } as const

export default function BuzonesCanal({ cuenta, hacer, ocupado }: {
  cuenta: string; ocupado: boolean; hacer: (f: () => Promise<string | void>) => Promise<unknown>
}) {
  const buzonesQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'compartidos'], queryFn: () => canal.buzonesCompartidos(cuenta) })
  const reglasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'reglas'], queryFn: () => canal.reglas(cuenta) })
  const buzones = buzonesQ.data ?? []
  const reglas = reglasQ.data ?? []
  const error = buzonesQ.error ?? reglasQ.error

  const irAGoogle = async (r: { ok: boolean; texto: string; url?: string }) => {
    if (r.ok && r.url) { window.location.href = r.url; return r.texto }
    throw new Error(r.texto)
  }

  return (
    <div style={{ ...caja, display: 'grid', gap: 8, background: 'var(--s-suave)' }}>
      <div style={{ ...fila, justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontWeight: 600, color: 'var(--s-tinta)' }}>Buzones compartidos del despacho</div>
          <div style={gris}>Para un buzón común (por ejemplo, uno al que llegan todas las direcciones con sus etiquetas). Lo conecta un administrador.</div>
        </div>
        <button disabled={ocupado} onClick={() => hacer(async () => irAGoogle(await canal.conectarCompartido(cuenta)))}>Conectar un buzón compartido</button>
      </div>
      {error && <div style={{ fontSize: 13, color: 'var(--crm-mal-tinta)' }}>{(error as Error).message}</div>}
      {buzonesQ.isPending ? <div style={gris}>Cargando…</div>
        : buzones.length === 0 ? <div style={gris}>Ninguno. Si cada persona usa su propio correo, no hace falta.</div>
        : buzones.map((b) => (
          <Compartido key={b.id} cuenta={cuenta} buzon={b} reglas={reglas.filter((r) => r.buzon_id === b.id)} hacer={hacer} ocupado={ocupado} irAGoogle={irAGoogle} />
        ))}
    </div>
  )
}

function Compartido({ cuenta, buzon: b, reglas, hacer, ocupado, irAGoogle }: {
  cuenta: string; buzon: canal.Buzon; reglas: canal.Regla[]; ocupado: boolean
  hacer: (f: () => Promise<string | void>) => Promise<unknown>
  irAGoogle: (r: { ok: boolean; texto: string; url?: string }) => Promise<string>
}) {
  const [direccion, setDireccion] = useState('')
  const [persona, setPersona] = useState('')
  const conectado = b.estado === 'conectada'
  return (
    <div style={{ ...caja, display: 'grid', gap: 6 }}>
      <div style={{ ...fila, justifyContent: 'space-between' }}>
        <span style={{ fontSize: 13 }}>
          <strong>{b.correo ?? '(sin terminar de conectar)'}</strong>{' · '}
          {conectado ? (b.sincro_at ? `leído ${diaYHora(b.sincro_at)}` : 'aún sin leer') : b.estado === 'reconectar' ? `hay que volver a conectarlo: ${b.motivo ?? ''}` : 'desconectado'}
          {b.sincro_error ? ` · ${b.sincro_error}` : ''}
        </span>
        <span style={fila}>
          {conectado
            ? <>
              <button disabled={ocupado} title="Para dejar correos preparados en este buzón, sin enviarlos" onClick={() => hacer(async () => irAGoogle(await canal.permitirBorradores(cuenta, b.id)))}>Permitir borradores</button>
              <button disabled={ocupado} onClick={() => hacer(async () => (await canal.desconectarCompartido(cuenta, b.id)).texto)}>Desconectar</button>
            </>
            : <button disabled={ocupado} onClick={() => hacer(async () => irAGoogle(await canal.conectarCompartido(cuenta, b.id)))}>Volver a conectar</button>}
        </span>
      </div>
      <label style={{ ...fila, fontSize: 13 }}>
        Si escribe alguien sin ficha:
        <select value={b.desconocidos ?? 'ignorar'} disabled={ocupado}
          onChange={(e) => hacer(() => canal.ajustarBuzon(b.id, e.target.value as canal.Desconocidos))}>
          <option value="clasificar">va a «Por clasificar» y decides tú</option>
          <option value="ignorar">se ignora</option>
          <option value="prospecto">se crea un prospecto (nunca clientes, organismos ni lo masivo)</option>
        </select>
      </label>
      <div style={{ fontSize: 13 }}>
        <div style={{ fontWeight: 600 }}>Reglas por dirección</div>
        <div style={gris}>Lo que llega a esa dirección es de esa persona, y se le contesta desde esa misma dirección (tiene que estar en «Enviar como» de este Gmail).</div>
        {reglas.length === 0 && <div style={gris}>Sin reglas: lo que entra queda para el responsable de la ficha.</div>}
        {reglas.map((r) => (
          <div key={r.id} style={{ ...fila, marginTop: 4 }}>
            <span>{r.direccion} → {r.persona ?? 'sin responsable'}</span>
            <button disabled={ocupado} onClick={() => hacer(() => canal.borrarRegla(r.id))}>Quitar</button>
          </div>
        ))}
        <form style={{ ...fila, marginTop: 6 }} onSubmit={(e) => {
          e.preventDefault()
          void hacer(async () => {
            const t = await canal.guardarRegla(b.id, direccion.trim(), persona.trim() || null)
            setDireccion(''); setPersona('')
            return t
          })
        }}>
          <input placeholder="Dirección (altas@…)" type="email" value={direccion} onChange={(e) => setDireccion(e.target.value)} required />
          <input placeholder="Correo de la persona en Sumied" type="email" value={persona} onChange={(e) => setPersona(e.target.value)} />
          <button type="submit" disabled={ocupado || !direccion.trim()}>Añadir regla</button>
        </form>
      </div>
    </div>
  )
}
