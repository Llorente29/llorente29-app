// src/modules/conta/crm/whatsapp/EscribirPlantilla.tsx
//
// WAPL · Escribir primero por WhatsApp: se elige una plantilla aprobada, se rellenan sus huecos y se ve el mensaje tal y como llegará, con lo
// que cobra Meta, antes de enviarlo. Sale en la ficha de los embudos, en la del cliente y en Conversaciones cuando han pasado las 24 horas.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { mandarPlantilla, type DestinoWa } from './api'
import { faltan, nombreHueco, precioDe, rellenar, trozos } from './modelo'
import { usePlantillas } from './usePlantillas'
import './wa.css'

type Hacer = (f: () => Promise<string | void>) => Promise<boolean>

export default function EscribirPlantilla({ cuenta, destino, nombre, telefono, porque, hacer, alEnviar, alAjustes }: {
  cuenta: string; destino: DestinoWa; nombre: string; telefono: string | null; porque: string; hacer: Hacer; alEnviar?: () => unknown
  /** Dentro de Conversaciones, los ajustes se abren encima; fuera, con el enlace. */
  alAjustes?: () => void
}) {
  const { q } = usePlantillas(cuenta)
  const [elegida, setElegida] = useState<string | null>(null)
  const [escrito, setEscrito] = useState<Record<string, string>>({})
  const [enviando, setEnviando] = useState(false)
  const d = q.data
  const listas = d?.plantillas.filter((p) => p.lista) ?? []
  const p = listas.find((x) => x.id === elegida) ?? (listas.length === 1 ? listas[0] : null)
  const valores = p ? { ...rellenar(p.huecos, { nombre, quien: d?.yo }), ...escrito } : {}
  const sinRellenar = p ? faltan(p.huecos, valores) : []
  const aDonde = d?.conectado ? 'Preparar plantillas' : 'Conectar WhatsApp'
  const ajustes = alAjustes ? <button type="button" className="wapl-enlace" onClick={alAjustes}>{aDonde}</button> : <Link className="wapl-enlace" to={rutaConta('crm?ajustes=whatsapp')}>{aDonde}</Link>

  const enviar = async () => {
    if (!p || enviando || sinRellenar.length) return
    setEnviando(true)
    const ok = await hacer(async () => { const r = await mandarPlantilla(destino, p.id, valores); return `«${p.titulo}» en camino a ${nombre}, al +${r.contacto}.` })
    if (ok) { setElegida(null); setEscrito({}); await alEnviar?.() }
    setEnviando(false)
  }

  if (q.isPending) return <p className="wapl-gris">Mirando tus plantillas…</p>
  if (q.isError) return <p className="wapl-error" role="alert">{(q.error as Error).message}</p>
  if (!listas.length) {
    const revisando = d!.plantillas.filter((x) => x.estado === 'en_revision').length
    return (
      <p className="wapl-porque">{!d!.conectado ? 'El despacho no tiene WhatsApp conectado.' : <>{porque} WhatsApp solo deja mandarle una plantilla aprobada por Meta, y aún no tienes ninguna{revisando ? `: está revisando ${revisando}` : ''}.</>}{' '}{ajustes}</p>
    )
  }
  return (
    <div className="wapl-escribir" role="group" aria-label="Enviar una plantilla de WhatsApp">
      <p className="wapl-gris">{porque} WhatsApp solo deja mandarle una plantilla aprobada. Cuando conteste, podrás escribirle con normalidad.</p>
      <label className="wapl-campo"><span>Plantilla</span>
        <select value={p?.id ?? ''} onChange={(e) => { setElegida(e.target.value); setEscrito({}) }}>
          <option value="" disabled>Elige una…</option>{listas.map((x) => <option key={x.id} value={x.id}>{x.titulo}</option>)}
        </select></label>
      {p && (
        <>
          {p.huecos.length > 0 && <div className="wapl-huecos">{p.huecos.map((h) => (
            <label key={h.clave} className="wapl-campo"><span>{nombreHueco(h.clave)}</span>
              <input value={valores[h.clave] ?? ''} maxLength={300} placeholder={h.ejemplo ? `Por ejemplo: ${h.ejemplo}` : undefined} onChange={(e) => setEscrito((s) => ({ ...s, [h.clave]: e.target.value }))} /></label>
          ))}</div>}
          <Globo texto={p.texto} valores={valores} />
          {p.categoria === 'marketing' && <p className="wapl-porque">Es de marketing: mándala solo a quien te haya dado permiso para recibir publicidad.</p>}
        </>
      )}
      <div className="wapl-pie">
        <span className="wapl-gris">{p ? `${precioDe(p.categoria, telefono)}${d!.de_prueba ? ' Sale del número de pruebas de Meta.' : ''}` : ''}</span>
        <button type="button" className="wapl-boton principal" onClick={() => void enviar()} disabled={!p || enviando || sinRellenar.length > 0}
          title={sinRellenar.length ? `Falta: ${sinRellenar.map(nombreHueco).join(', ')}` : undefined}>{enviando ? 'Enviando…' : 'Enviar WhatsApp'}</button>
      </div>
    </div>
  )
}

/** El mensaje como lo verá el cliente; lo que falta por rellenar, marcado. */
export function Globo({ texto, valores }: { texto: string; valores: Record<string, string> }) {
  return (
    <div className="wapl-globo" role="group" aria-label="Así lo verá el cliente">
      {trozos(texto, valores).map((t, i) => (t.hueco && !valores[t.hueco]?.trim() ? <mark key={i}>{t.texto}</mark> : <span key={i}>{t.texto}</span>))}
    </div>
  )
}
