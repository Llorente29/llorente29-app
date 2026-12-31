// src/modules/conta/notificaciones/cliente/CartaSencilla.tsx
//
// CAR1 · La notificación explicada al cliente, dentro de su panel. Sumied propone el texto; una persona lo cambia, lo da por bueno y lo copia.
// Si después cambia la notificación (se abre, se le pone plazo), se dice. No se envía nada.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Boton, Campo, Chip } from '@/modules/conta/diseno'
import { fecha } from '@/modules/conta/certificados/modelo'
import type { Hacer } from '../api'
import type { Notificacion } from '../modelo'
import { leerRespuesta } from '../respuesta/api'
import type { DatosLectura } from '../respuesta/modelo'
import { guardarCarta, leerCarta, type Carta } from './api'
import { redactarCarta } from './carta'
import './cliente.css'

export function CartaSencilla({ n, hacer, ocupado }: { n: Notificacion; hacer: Hacer; ocupado: boolean }) {
  const q = useQuery({ queryKey: ['cyn-carta', n.id], queryFn: () => leerCarta(n.id), enabled: !!n.party_id })
  // La misma lectura que usa «Contestación», con su misma clave: se pide una vez. Si falla, lo dice aquella y la carta sale con lo del buzón.
  const lectura = useQuery({ queryKey: ['cyn-respuesta', n.id], queryFn: () => leerRespuesta(n.id), enabled: !!n.party_id })
  const l = lectura.data?.lectura?.estado === 'lista' ? lectura.data.lectura.datos : null
  if (!n.party_id) return null
  return (
    <section className="nbz-bloque" aria-label="Explicada al cliente">
      <h3>Explicada al cliente</h3>
      {q.isError ? <p role="alert">{(q.error as Error).message}</p> : q.data === undefined || lectura.isPending ? <p>Leyendo…</p>
        : <Editor key={q.data?.cambiada_at ?? 'nueva'} n={n} lectura={l} carta={q.data} hacer={hacer} ocupado={ocupado} />}
    </section>
  )
}

function Editor({ n, lectura, carta, hacer, ocupado }: { n: Notificacion; lectura: DatosLectura | null; carta: Carta | null; hacer: Hacer; ocupado: boolean }) {
  const qc = useQueryClient(), propuesta = redactarCarta(n, lectura)
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState(carta?.texto ?? propuesta)
  const [base, setBase] = useState(carta?.propuesta ?? propuesta)
  const vieja = base !== propuesta, tocada = !carta || texto.trim() !== carta.texto || base !== carta.propuesta
  const guardar = (revisada: boolean) => void hacer(() => guardarCarta(n.id, base, texto, revisada)).then((ok) => { if (ok) void qc.invalidateQueries({ queryKey: ['cyn-carta', n.id] }) })
  const estado = !carta ? <span className="nbz-nota">Sin escribir todavía</span> : <><Chip tono={carta.revisada_at ? 'seguro' : 'duda'}>{carta.revisada_at ? 'Revisada' : 'Borrador'}</Chip><span className="nbz-nota">{fecha(carta.revisada_at ?? carta.cambiada_at)}</span></>
  return (
    <>
      <div className="nbz-chips">{estado}</div>
      {vieja && <div className="nbz-chips"><span className="nbz-falta">La notificación ha cambiado desde que se escribió.</span>
        <Boton variante="enlace" onClick={() => { setTexto(propuesta); setBase(propuesta); setAbierto(true) }}>Volver a escribirla</Boton></div>}
      {!abierto ? <div className="nbz-botones"><Boton onClick={() => setAbierto(true)}>{carta ? 'Ver la carta' : 'Preparar la carta'}</Boton></div> : <>
        <Campo etiqueta="Carta para el cliente" ayuda="Compruébala con el documento. Sumied no la envía.">{(c) => <textarea {...c} className="s-control ncl-texto" value={texto} onChange={(e) => setTexto(e.target.value)} />}</Campo>
        <div className="nbz-botones">
          {(tocada || !carta?.revisada_at) && <Boton variante="principal" disabled={ocupado || !texto.trim()} onClick={() => guardar(true)}>Dar por buena</Boton>}
          {tocada && <Boton disabled={ocupado || !texto.trim()} onClick={() => guardar(false)}>Guardar borrador</Boton>}
          {carta?.revisada_at && !tocada && !vieja && <Boton disabled={ocupado} onClick={() => void hacer(async () => { await navigator.clipboard.writeText(carta.texto); return 'Carta copiada. No se ha enviado.' })}>Copiar</Boton>}
        </div></>}
    </>
  )
}
