// src/modules/conta/crm/AjustesCorreo.tsx
//
// CW6 · Los ajustes del correo de la bandeja, en un panel aparte (la bandeja es para trabajar, no para configurar):
//   · Tu correo: conectarlo o desconectarlo y qué hacer cuando escribe alguien sin ficha.
//   · Los buzones compartidos del despacho y sus reglas por dirección (BuzonesCanal, CW4).
//   · Reglas desde las etiquetas de Gmail: de cada etiqueta, a qué dirección del despacho va y qué persona de Sumied
//     tiene ese correo; se revisan y se guardan de una vez.
//   · Los ignorados siempre (CW5).
//   · CW7 · El WhatsApp del despacho: el alta guiada de Meta (WhatsAppCanal).
//   · CW8 · El número inteligente: colas, reglas de entrada, firma, horario y avisos (NumeroInteligente).
// Cada botón dice en pantalla lo que ha pasado (regla 8).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { diaYHora } from '@/lib/fechas'
import * as canal from '@/modules/conta/crm/canal'
import { EJEMPLO_FIRMA, errorFirma, MAX_FIRMA, pintarFirma, SEPARADOR } from '@/modules/conta/crm/firmaModelo'
import BuzonesCanal from '@/modules/conta/crm/BuzonesCanal'
import WhatsAppCanal from '@/modules/conta/crm/WhatsAppCanal'
import NumeroInteligente from '@/modules/conta/crm/NumeroInteligente'
import { Bloqueados } from '@/modules/conta/crm/ClasificarCanal'

type Hacer = (f: () => Promise<string | void>) => Promise<boolean>
const caja = { background: 'var(--s-superficie)', border: '1px solid var(--s-borde-decorativo)', borderRadius: 'var(--s-radio-bloque)', padding: 'var(--s-4)', display: 'grid', gap: 'var(--s-2)' } as const
const gris = { fontSize: 'var(--s-t-s)', color: 'var(--s-apoyo)' } as const

export default function AjustesCorreo({ cuenta, personas, hacer, ocupado, alCerrar }: {
  cuenta: string; personas: canal.Persona[]; hacer: Hacer; ocupado: boolean; alCerrar: () => void
}) {
  const buzonQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'buzon'], queryFn: () => canal.miBuzon(cuenta) })
  const compartidosQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'compartidos'], queryFn: () => canal.buzonesCompartidos(cuenta) })
  const buzon = buzonQ.isPending ? undefined : (buzonQ.data ?? null)
  const compartidos = (compartidosQ.data ?? []).filter((b) => b.estado === 'conectada')

  return (
    <div className="bdj-ajustes" role="dialog" aria-modal="true" aria-label="Ajustes del correo" onClick={(e) => { if (e.target === e.currentTarget) alCerrar() }}
      onKeyDown={(e) => { if (e.key === 'Escape') alCerrar() }}>
      <div className="bdj-ajustes-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>Ajustes del correo</h2>
          <button className="bdj-boton fantasma" onClick={alCerrar} aria-label="Cerrar los ajustes" autoFocus><X size={16} /></button>
        </div>

        <div style={caja}>
          <strong>Tu correo</strong>
          <span style={gris}>
            {buzon === undefined ? 'Mirando tu correo…'
              : buzon?.estado === 'conectada' ? `${buzon.correo}${buzon.sincro_at ? ` · leído ${diaYHora(buzon.sincro_at)}` : ' · aún sin leer'}${buzon.sincro_error ? ` · ${buzon.sincro_error}` : ''}`
              : buzon?.estado === 'reconectar' ? `Hay que volver a conectarlo: ${buzon.motivo ?? ''}`
              : 'No está conectado. Conéctalo si trabajas con tu propio correo; si el despacho usa un buzón común, basta con el compartido de abajo.'}
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {buzon?.estado === 'conectada' ? (
              <button className="bdj-boton" disabled={ocupado} onClick={() => void hacer(async () => (await canal.desconectarCorreo(cuenta)).texto)}>Desconectar mi correo</button>
            ) : (
              <button className="bdj-boton principal" disabled={ocupado} onClick={() => void hacer(async () => {
                const r = await canal.conectarCorreo(cuenta)
                if (r.ok && r.url) { window.location.href = r.url; return r.texto }
                throw new Error(r.texto)
              })}>Conectar mi correo (Gmail)</button>
            )}
            {buzon?.estado === 'conectada' && (
              <label style={{ ...gris, display: 'flex', gap: 6, alignItems: 'center' }}>
                Si escribe alguien sin ficha:
                <select className="bdj-select" value={buzon.desconocidos ?? 'ignorar'} disabled={ocupado}
                  onChange={(e) => void hacer(() => canal.ajustarBuzon(buzon.id, e.target.value as canal.Desconocidos))}>
                  <option value="clasificar">va a «Por clasificar» y decides tú</option>
                  <option value="ignorar">se ignora</option>
                  <option value="prospecto">se crea un prospecto (nunca clientes, organismos ni lo masivo)</option>
                </select>
              </label>
            )}
          </div>
        </div>

        <FirmaDespacho cuenta={cuenta} hacer={hacer} ocupado={ocupado} />

        <WhatsAppCanal cuenta={cuenta} hacer={hacer} ocupado={ocupado} />
        <NumeroInteligente cuenta={cuenta} hacer={hacer} ocupado={ocupado} />

        <BuzonesCanal cuenta={cuenta} hacer={hacer} ocupado={ocupado} />

        {compartidos.map((b) => <ReglasDeEtiquetas key={b.id} cuenta={cuenta} buzon={b} personas={personas} hacer={hacer} ocupado={ocupado} />)}

        <div style={caja}><Bloqueados cuenta={cuenta} hacer={hacer} ocupado={ocupado} /></div>
      </div>
    </div>
  )
}

/**
 * CRM P2 · La firma del despacho: una para todos, con el nombre (y el cargo) de quien escribe. La cambia quien puede
 * «Cambiar ajustes» del CRM; los demás la ven. Debajo, cómo la verá el cliente si escribes tú.
 */
function FirmaDespacho({ cuenta, hacer, ocupado }: { cuenta: string; hacer: Hacer; ocupado: boolean }) {
  const firmaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'firma'], queryFn: () => canal.firma(cuenta), staleTime: 300_000 })
  const f = firmaQ.data
  const [texto, setTexto] = useState(() => f?.texto ?? '')
  const [activa, setActiva] = useState(() => (f?.texto ? f.activa : true))
  // Al llegar una firma nueva (otra lectura), se reinicia lo escrito: se compara con la anterior en el render, sin efecto.
  const [previa, setPrevia] = useState(f)
  if (f !== previa) {
    setPrevia(f)
    if (f) { setTexto(f.texto || ''); setActiva(f.texto ? f.activa : true) }
  }
  const error = errorFirma(texto, activa)
  const cambiada = !!f && (texto.trim() !== f.texto || activa !== f.activa)
  const muestra = pintarFirma(texto, f?.nombre ?? null, f?.cargo ?? null)

  return (
    <section style={caja} aria-label="Firma del despacho">
      <strong>Firma del despacho</strong>
      <span style={gris}>Una para todo el despacho, al final de cada correo que sale de la bandeja. Escribe <code>{'{nombre}'}</code> y <code>{'{cargo}'}</code> donde vayan los de quien escribe.</span>
      {firmaQ.isPending ? <span style={gris}>Mirando la firma…</span>
        : firmaQ.error ? <span style={{ ...gris, color: 'var(--s-falta)' }}>{(firmaQ.error as Error).message}</span>
        : !f ? null
        : (
          <>
            <textarea className="bdj-select" rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} disabled={!f.puedo || ocupado}
              placeholder={EJEMPLO_FIRMA} aria-label="Firma del despacho" maxLength={MAX_FIRMA + 200}
              style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }} />
            <label style={{ ...gris, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={activa} disabled={!f.puedo || ocupado} onChange={(e) => setActiva(e.target.checked)} />
              Ponerla en los correos
            </label>
            {texto.trim() && (
              <div className="bdj-firma" aria-label="Así la verá el cliente si escribes tú">
                <span aria-hidden="true">{SEPARADOR}</span>
                <span className="bdj-firma-texto">{muestra || '(vacía con tus datos)'}</span>
              </div>
            )}
            {error && <span style={{ ...gris, color: 'var(--s-falta)' }} role="alert">{error}</span>}
            {f.puedo ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {cambiada ? (
                  <button className="bdj-boton principal" disabled={ocupado || !!error}
                    onClick={() => void hacer(() => canal.guardarFirma(cuenta, texto, activa))}>Guardar la firma</button>
                ) : <button className="bdj-boton bdj-sin-cambios" disabled>Sin cambios</button>}
                {f.actualizado_at && <span style={gris}>Cambiada {diaYHora(f.actualizado_at)}</span>}
              </div>
            ) : <span style={gris}>La cambia quien puede cambiar los ajustes de Nexo.</span>}
          </>
        )}
    </section>
  )
}

/** De las etiquetas de un buzón compartido, las reglas «lo que llega a X es de Y» ya hechas, para revisar y guardar. */
function ReglasDeEtiquetas({ cuenta, buzon, personas, hacer, ocupado }: {
  cuenta: string; buzon: canal.Buzon; personas: canal.Persona[]; hacer: Hacer; ocupado: boolean
}) {
  const [pedir, setPedir] = useState(false)
  const q = useQuery({ queryKey: ['crm', cuenta, 'canal', 'propuestas', buzon.id], queryFn: () => canal.reglasPropuestas(cuenta, buzon.id), enabled: pedir, staleTime: Infinity, retry: false })
  const [elegidas, setElegidas] = useState<Record<string, string>>({})
  const [quitadas, setQuitadas] = useState<Set<string>>(new Set())
  const propuestas = (q.data?.propuestas ?? []).filter((p) => !p.ya_hay_regla)
  const persona = (p: canal.ReglaPropuesta) => elegidas[p.direccion] ?? p.persona ?? ''
  const aGuardar = propuestas.filter((p) => !quitadas.has(p.direccion))

  return (
    <div style={caja}>
      <strong>Reglas desde las etiquetas de {buzon.correo}</strong>
      <span style={gris}>
        Miro las etiquetas de Gmail de este buzón y a qué dirección del despacho llega cada una, y te propongo quién la lleva: la persona de Sumied
        con ese mismo correo. Revisa y guarda; puedes cambiar a la persona o dejar la dirección sin nadie (entonces la lleva quien la coja).
      </span>
      {!pedir ? (
        <div><button className="bdj-boton principal" onClick={() => setPedir(true)}>Proponer reglas desde las etiquetas</button></div>
      ) : q.isPending ? (
        <span style={gris}>Leyendo las etiquetas en Gmail (puede tardar un minuto)…</span>
      ) : q.error ? (
        <div className="bdj-aviso" data-tono="falta">{(q.error as Error).message}</div>
      ) : propuestas.length === 0 ? (
        <span style={gris}>
          {q.data!.etiquetas === 0 ? 'Este buzón no tiene etiquetas propias.' : `He mirado ${q.data!.etiquetas} etiquetas: no hay ninguna regla nueva que proponer (o ya están todas puestas).`}
        </span>
      ) : (
        <>
          <table className="bdj-tabla">
            <thead><tr><th /><th>Etiqueta</th><th>Llega a</th><th>La lleva</th><th>Visto en</th></tr></thead>
            <tbody>
              {propuestas.map((p) => (
                <tr key={p.direccion}>
                  <td><input type="checkbox" checked={!quitadas.has(p.direccion)} aria-label={`Guardar la regla de ${p.direccion}`}
                    onChange={(e) => setQuitadas((s) => { const n = new Set(s); if (e.target.checked) n.delete(p.direccion); else n.add(p.direccion); return n })} /></td>
                  <td>{p.etiqueta}</td>
                  <td>{p.direccion}</td>
                  <td>
                    <select className="bdj-select" value={persona(p)} onChange={(e) => setElegidas((s) => ({ ...s, [p.direccion]: e.target.value }))}>
                      <option value="">Sin nadie</option>
                      {personas.map((x) => <option key={x.user_id} value={x.correo}>{x.nombre}</option>)}
                    </select>
                    {!p.persona && <div style={{ ...gris, fontSize: 'var(--s-t-xs)' }}>Nadie en Sumied tiene este correo</div>}
                  </td>
                  <td style={gris}>{p.mensajes} de {p.de}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div>
            <button className="bdj-boton principal" disabled={ocupado || aGuardar.length === 0} onClick={() => void hacer(async () => {
              for (const p of aGuardar) await canal.guardarRegla(buzon.id, p.direccion, persona(p) || null)
              await q.refetch()
              return `Guardadas ${aGuardar.length} ${aGuardar.length === 1 ? 'regla' : 'reglas'}: desde ahora, lo que llegue a esas direcciones es de quien has dicho y se contesta desde ellas.`
            })}>Guardar {aGuardar.length} {aGuardar.length === 1 ? 'regla' : 'reglas'}</button>
          </div>
        </>
      )}
    </div>
  )
}
