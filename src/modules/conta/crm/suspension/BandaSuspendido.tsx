// src/modules/conta/crm/suspension/BandaSuspendido.tsx
//
// SUS1 · La banda roja de un cliente suspendido por impago: qué pasa, cuánto debe HOY, desde cuándo y quién lo confirmó,
// con «Mandar enlace de pago» (prepara el enlace de su recibo por lo que debe, para copiarlo o mandarlo por correo: lo
// manda la persona, Sumied no manda nada solo), «Levantar suspensión» (solo con el permiso, y con motivo) y su línea de
// tiempo. Sale en la lista de clientes, en la ficha que abre Ctrl K y en la conversación de la bandeja. Regla 8: cada
// botón confirma o falla en pantalla, con contenido.
import { useId, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, Check, Copy, History, Link2, Mail, Unlock } from 'lucide-react'
import { leerHistorial, levantarSuspension, prepararEnlacePago } from '@/modules/conta/crm/suspension/api'
import { errorMotivo, fraseBanda, fraseFicha, nombreEvento, urlPago, type Suspendido } from '@/modules/conta/crm/suspension/modelo'
import { claveSuspendidos, useSuspendidos } from '@/modules/conta/crm/suspension/useSuspendidos'
import './suspension.css'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Por cliente (party) o por ficha del CRM (registro). Sin suspensión, no pinta nada. */
export function BandaSuspendido({ cuenta, partyId, registroId, compacta, ficha, sinRecargosCent }: {
  cuenta: string; partyId?: string | null; registroId?: string | null; compacta?: boolean
  /** Ficha v4 · PR 2: la frase de la maqueta («Cliente suspendido desde el …» y «Motivo: impago · …»), solo en la ficha. */
  ficha?: boolean
  /** CLI29 · Lo que debe sin recargos (el «Debe» de la ficha), para decir de dónde sale la diferencia. */
  sinRecargosCent?: number | null
}) {
  const { indice } = useSuspendidos(cuenta)
  const lista = (partyId ? indice.porCliente.get(partyId) : registroId ? indice.porFicha.get(registroId) : undefined) ?? []
  if (!lista.length) return null
  return <>{lista.map((s) => <Banda key={s.id} cuenta={cuenta} s={s} compacta={compacta} ficha={ficha} sinRecargosCent={lista.length === 1 ? sinRecargosCent : null} />)}</>
}

function Banda({ cuenta, s, compacta, ficha, sinRecargosCent }: { cuenta: string; s: Suspendido; compacta?: boolean; ficha?: boolean; sinRecargosCent?: number | null }) {
  const qc = useQueryClient()
  const [abierto, setAbierto] = useState<null | 'enlace' | 'levantar' | 'historial'>(null)
  const [enlace, setEnlace] = useState<{ ok: boolean; texto: string; url?: string } | null>(null)
  const [motivo, setMotivo] = useState('')
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const idMotivo = useId()
  const historial = useQuery({ queryKey: ['crm', cuenta, 'suspension', s.party_id, 'historial'], enabled: abierto === 'historial', queryFn: () => leerHistorial(cuenta, s.party_id) })

  async function mandarEnlace() {
    setAbierto('enlace'); setEnlace(null)
    const recibo = s.recibo_pago_id ?? s.recibo_id
    if (!recibo || s.deuda_cent <= 0) { setEnlace({ ok: false, texto: 'No hay nada vencido que pedir: no se prepara enlace.' }); return }
    setOcupado(true)
    try {
      const token = await prepararEnlacePago(recibo, s.deuda_cent)
      if (!token) setEnlace({ ok: false, texto: `${s.empresa ?? 'Esta empresa'} no tiene pasarela de pago (TPV o Stripe): el cliente paga por transferencia con la referencia de su recibo. Se configura en Ajustes › Pagos y TPV.` })
      else setEnlace({ ok: true, texto: 'Enlace preparado. Cópialo o mándalo tú: Sumied no lo envía solo.', url: urlPago(window.location.origin, token) })
    } catch (e) { setEnlace({ ok: false, texto: msg(e) }) } finally { setOcupado(false) }
  }

  async function copiar(url: string) {
    try { await navigator.clipboard.writeText(url); setEnlace((x) => x && { ...x, texto: 'Copiado. Pégalo en el correo o el WhatsApp del cliente.' }) }
    catch { setEnlace((x) => x && { ...x, texto: 'No he podido copiarlo: selecciónalo y cópialo a mano.' }) }
  }

  async function levantar() {
    const e = errorMotivo(motivo)
    if (e) { setResultado({ ok: false, texto: e }); return }
    setOcupado(true); setResultado(null)
    try {
      const r = await levantarSuspension(s.id, motivo.trim())
      setResultado({ ok: true, texto: `Suspensión de ${r.cliente} levantada. Avisadas ${r.avisadas} ${r.avisadas === 1 ? 'persona' : 'personas'}; queda en su línea de tiempo.` })
      await qc.invalidateQueries({ queryKey: claveSuspendidos(cuenta) })
    } catch (err) { setResultado({ ok: false, texto: msg(err) }) } finally { setOcupado(false) }
  }

  const correo = enlace?.url
    ? `mailto:?subject=${encodeURIComponent(`Enlace de pago · ${s.empresa ?? ''}`.trim())}&body=${encodeURIComponent(`Hola,\n\nPuedes pagar lo pendiente aquí: ${enlace.url}\n\nGracias.`)}`
    : undefined

  return (
    <section className={`sus-banda${compacta ? ' sus-compacta' : ''}`} role="region" aria-label={`${s.cliente}: suspendido por impago`}>
      <div className="sus-cab">
        <Ban size={16} aria-hidden />
        {ficha ? (
          <p className="sus-frase sus-frase-ficha"><b>{fraseFicha(s).titulo}</b><span>{fraseFicha(s, sinRecargosCent).detalle}</span></p>
        ) : <p className="sus-frase"><b>{s.cliente}</b> · {fraseBanda(s)}</p>}
      </div>
      <div className="sus-botones">
        {ficha && <span className="sus-candado" title="La suspensión no se puede posponer: se levanta al pagar o con «Levantar suspensión»">No se pospone</span>}
        <button className="sus-boton sus-principal" onClick={mandarEnlace} disabled={ocupado}><Link2 size={14} aria-hidden />Mandar enlace de pago</button>
        {s.puedo_levantar && <button className="sus-boton" onClick={() => { setAbierto(abierto === 'levantar' ? null : 'levantar'); setResultado(null) }} aria-expanded={abierto === 'levantar'}><Unlock size={14} aria-hidden />Levantar suspensión</button>}
        <button className="sus-boton" onClick={() => setAbierto(abierto === 'historial' ? null : 'historial')} aria-expanded={abierto === 'historial'}><History size={14} aria-hidden />Línea de tiempo</button>
      </div>

      {abierto === 'enlace' && (
        <div className="sus-panel" role="status">
          {ocupado && !enlace && <p>Preparando el enlace…</p>}
          {enlace && <p className={enlace.ok ? 'sus-ok' : 'sus-falla'}>{enlace.texto}</p>}
          {enlace?.url && (
            <div className="sus-enlace">
              <input readOnly value={enlace.url} aria-label="Enlace de pago" onFocus={(e) => e.currentTarget.select()} />
              <button className="sus-boton" onClick={() => copiar(enlace.url!)}><Copy size={14} aria-hidden />Copiar</button>
              <a className="sus-boton" href={correo}><Mail size={14} aria-hidden />Abrir correo</a>
            </div>
          )}
        </div>
      )}

      {abierto === 'levantar' && (
        <div className="sus-panel">
          <label htmlFor={idMotivo}>Motivo (queda en su línea de tiempo y se avisa al equipo)</label>
          <textarea id={idMotivo} rows={2} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: ha pagado en efectivo en el despacho" />
          <div className="sus-botones">
            <button className="sus-boton sus-principal" onClick={levantar} disabled={ocupado}><Check size={14} aria-hidden />{ocupado ? 'Levantando…' : 'Levantar ahora'}</button>
          </div>
          {resultado && <p className={resultado.ok ? 'sus-ok' : 'sus-falla'} role={resultado.ok ? 'status' : 'alert'}>{resultado.texto}</p>}
        </div>
      )}

      {abierto === 'historial' && (
        <div className="sus-panel">
          {historial.isLoading && <p>Leyendo…</p>}
          {historial.isError && <p className="sus-falla" role="alert">{msg(historial.error)}</p>}
          {historial.data && (
            <ol className="sus-linea" aria-label="Línea de tiempo de la suspensión">
              {historial.data.map((e, i) => (
                <li key={i} data-tipo={e.tipo}>
                  <span className="sus-cuando">{new Date(e.cuando).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })}</span>
                  <span className="sus-tipo">{nombreEvento(e.tipo)}</span>
                  <span>{e.texto}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  )
}
