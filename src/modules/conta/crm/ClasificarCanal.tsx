// src/modules/conta/crm/ClasificarCanal.tsx
//
// CW5 · Lo que llega sin ficha, en la bandeja de prueba del CRM: los botones para clasificar una conversación (crear
// prospecto, «es de esta ficha», ignorar a la persona o a su dominio) y la lista de bloqueados del despacho.
// No es el diseño final. Cada botón dice en pantalla lo que ha pasado (regla 8).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as canal from '@/modules/conta/crm/canal'

const fila = { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } as const
const gris = { fontSize: 13, color: 'var(--s-apoyo)' } as const
const PUBLICOS = /^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|gmx|protonmail|proton)\./i

type Hacer = (f: () => Promise<string | void>) => Promise<unknown>

/** Los botones de una conversación sin ficha. */
export function AccionesSinFicha(props: { cuenta: string; c: canal.Conversacion; hacer: Hacer; ocupado: boolean }) {
  const { cuenta, c, hacer, ocupado } = props
  const [buscando, setBuscando] = useState(false)
  const [texto, setTexto] = useState('')
  const fichasQ = useQuery({
    queryKey: ['crm', cuenta, 'canal', 'fichas', texto.trim()],
    queryFn: () => canal.buscarFichas(cuenta, texto),
    enabled: buscando && texto.trim().length >= 2,
  })
  const dominio = c.contacto.split('@')[1] ?? ''
  if (c.canal !== 'correo') return null
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <div style={fila}>
        <button disabled={ocupado} onClick={() => hacer(() => canal.clasificar(c.id, 'prospecto'))}>
          {c.cliente_nombre ? 'Crear ficha' : 'Crear prospecto'}
        </button>
        <button disabled={ocupado} onClick={() => setBuscando((v) => !v)}>Es de una ficha…</button>
        <button disabled={ocupado} onClick={() => hacer(() => canal.clasificar(c.id, 'ignorar'))}>Ignorar a {c.contacto}</button>
        {dominio && !PUBLICOS.test(dominio) && (
          <button disabled={ocupado} onClick={() => hacer(() => canal.clasificar(c.id, 'ignorar_dominio'))}>Ignorar todo @{dominio}</button>
        )}
      </div>
      {buscando && (
        <div style={{ display: 'grid', gap: 4 }}>
          <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre o correo de la ficha" />
          {fichasQ.error && <div style={{ fontSize: 13, color: 'var(--crm-mal-tinta)' }}>{(fichasQ.error as Error).message}</div>}
          {texto.trim().length >= 2 && fichasQ.data?.length === 0 && <div style={gris}>Ninguna ficha encaja con «{texto.trim()}».</div>}
          {(fichasQ.data ?? []).map((f) => (
            <button key={f.id} disabled={ocupado} style={{ textAlign: 'left' }}
              onClick={() => hacer(async () => { const t = await canal.clasificar(c.id, 'ficha', f.id); setBuscando(false); return t })}>
              {f.titulo}{f.correo ? ` · ${f.correo}` : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Los remitentes y dominios que el despacho ha dejado fuera, con «Quitar». */
export function Bloqueados(props: { cuenta: string; hacer: Hacer; ocupado: boolean }) {
  const { cuenta, hacer, ocupado } = props
  const [ver, setVer] = useState(false)
  const q = useQuery({ queryKey: ['crm', cuenta, 'canal', 'bloqueos'], queryFn: () => canal.bloqueos(cuenta) })
  const lista = q.data ?? []
  return (
    <div style={{ fontSize: 13 }}>
      <div style={fila}>
        <span style={gris}>
          Ignorados siempre: {q.isPending ? '…' : lista.length === 0 ? 'ninguno' : `${lista.length}`}
          {' '}(además, de serie: organismos, bancos, plataformas y avisos automáticos).
        </span>
        {lista.length > 0 && <button onClick={() => setVer((v) => !v)}>{ver ? 'Ocultar' : 'Ver'}</button>}
      </div>
      {q.error && <div style={{ color: 'var(--crm-mal-tinta)' }}>{(q.error as Error).message}</div>}
      {ver && lista.map((b) => (
        <div key={b.id} style={{ ...fila, marginTop: 4 }}>
          <span>{b.patron}</span>
          <button disabled={ocupado} onClick={() => hacer(() => canal.borrarBloqueo(b.id))}>Quitar</button>
        </div>
      ))}
    </div>
  )
}
