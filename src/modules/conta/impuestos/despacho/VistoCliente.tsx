// src/modules/conta/impuestos/despacho/VistoCliente.tsx
//
// Sumied (26/12) · El visto bueno del cliente en «Impuestos de tus clientes», por Nexo: la línea de cada cliente, mandar el
// resultado (a uno, con el texto a la vista para cambiarlo, o a los elegidos) y apuntar lo que ha contestado. Nada sale hasta
// que se pulsa «Enviar», y cada envío dice a quién ha salido y a quién no (regla 8). Lo que se decide, en vistoCliente.ts.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { Boton, Campo, Chip, Dialogo, Texto } from '@/modules/conta/diseno'
import * as canal from '@/modules/conta/crm/canal'
import { rutaFichaCliente } from '@/modules/conta/crm/clientes/ficha/cobros'
import { conFirma, firmaDe } from '@/modules/conta/crm/firmaModelo'
import { aQuienSeLePide, type Destino } from '@/modules/conta/nexo/pedir/pedirClienteService'
import { apuntarVisto, pedirVisto } from '@/modules/conta/services/despachoService'
import { ddmm, nombreTrimestre, type ClienteDespacho } from './despacho'
import { cifrasDe, correoResultado, estadoVisto, haCambiado, lineaVisto, revisados, type Visto, type Vistos } from './vistoCliente'

interface Trimestre { ejercicio: number; periodo: string }
type Aviso = { tono: 'ok' | 'falta'; texto: string }

/** La línea del cliente: qué se sabe de su respuesta. Al pulsar, se manda o se apunta. */
export function LineaVisto({ c, v, hoy, alPulsar }: { c: ClienteDespacho; v: Visto | undefined; hoy: string; alPulsar: () => void }) {
  const l = lineaVisto(v, c, hoy)
  if (!l) return null
  return (
    <button type="button" className="s-despacho-visto" data-prueba="visto-cliente" data-estado={estadoVisto(v, c)} onClick={alPulsar}
      aria-label={`${c.nombre}: ${l.texto}`} title={v ? `Mandado a ${v.para} el ${ddmm(v.pedido_at)}` : 'Por Nexo, pidiéndole su visto bueno'}>
      {v ? <Chip tono={l.tono}>{l.texto}</Chip> : l.texto}
    </button>
  )
}

const POR_QUE: Record<Extract<Destino, { hay: false }>['porque'], string> = {
  sin_ficha: 'no está unido a una ficha de Nexo', sin_correo: 'no tiene correo en su ficha de Nexo', la_lleva_otro: 'su conversación la lleva otra persona',
}

interface Fila { c: ClienteDespacho; destino: Destino | null; error: string | null }

/** Mandar el resultado y pedir el visto bueno: a uno (se puede cambiar el texto) o a varios (cada uno con lo suyo). */
export function MandarResultado({ cuenta, clientes, vistos, trimestre, alCerrar, alTerminar }: {
  cuenta: string; clientes: ClienteDespacho[]; vistos: Vistos; trimestre: Trimestre; alCerrar: () => void; alTerminar: (a: Aviso) => void
}) {
  // A quien ya lo tiene igual no se le vuelve a mandar al elegir varios; a uno solo, sí, si se pide a propósito.
  const [van] = useState(() => {
    const conAlgo = clientes.filter((c) => revisados(c).length > 0)
    return clientes.length === 1 ? conAlgo : conAlgo.filter((c) => { const v = vistos[c.empresa]; return !v || v.fallo || haCambiado(v, c) })
  })
  const uno = van.length === 1 ? van[0] : null
  const [filas, setFilas] = useState<Fila[]>(() => van.map((c) => ({ c, destino: null, error: null })))
  const [inicial] = useState(() => (uno ? correoResultado(uno, trimestre) : null))
  const [asunto, setAsunto] = useState(inicial?.asunto ?? '')
  const [texto, setTexto] = useState(inicial?.texto ?? '')
  const [enviando, setEnviando] = useState<string | null>(null)
  const firmaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'firma'], staleTime: 300_000, queryFn: () => canal.firma(cuenta) })
  const firma = firmaDe(firmaQ.data)

  // A quién va cada uno, de tres en tres.
  useEffect(() => {
    let vivo = true
    const cola = van.map((c, i) => ({ c, i }))
    const mirar = async () => {
      for (let x = cola.shift(); x && vivo; x = cola.shift()) {
        const { c, i } = x
        const r = await aQuienSeLePide(cuenta, c.empresa).then((destino) => ({ c, destino, error: null }), (e: Error) => ({ c, destino: null, error: e.message }))
        if (vivo) setFilas((f) => f.map((y, j) => (j === i ? r : y)))
      }
    }
    void Promise.all([mirar(), mirar(), mirar()])
    return () => { vivo = false }
  }, [van, cuenta])

  const mirando = filas.some((f) => !f.destino && !f.error)
  const listas = filas.filter((f) => f.destino?.hay)
  const quedan = clientes.length - van.length

  const enviar = async () => {
    const hechos: string[] = []
    const fallos: string[] = []
    for (const f of listas) {
      if (!f.destino?.hay) continue
      setEnviando(f.c.nombre)
      const m = uno ? { asunto, texto } : correoResultado(f.c, trimestre)
      try {
        const r = await pedirVisto(cuenta, f.c.empresa, trimestre, f.destino.registro, m.asunto.trim(), conFirma(m.texto, firma), cifrasDe(f.c))
        hechos.push(uno ? `${f.c.nombre} (${r.para})` : f.c.nombre)
      } catch (e) { fallos.push(`${f.c.nombre}: ${e instanceof Error ? e.message : String(e)}`) }
    }
    setEnviando(null)
    const bien = hechos.length ? `El resultado sale ahora a ${hechos.join(', ')}. Aquí verás quién contesta.` : 'No ha salido ningún correo.'
    alTerminar({ tono: fallos.length ? 'falta' : 'ok', texto: fallos.length ? `${bien} No se ha podido mandar a: ${fallos.join(' · ')}` : bien })
  }

  return (
    <Dialogo titulo={uno ? `Mandar el resultado a ${uno.razon_social ?? uno.nombre}` : 'Mandar el resultado a los clientes'} alCerrar={enviando ? () => undefined : alCerrar}
      explicacion={`El resultado revisado del ${nombreTrimestre(trimestre.ejercicio, trimestre.periodo)}, pidiéndole ${uno ? 'su' : 'a cada uno su'} visto bueno. Sale desde tu correo de Nexo, y nada se envía hasta que pulses «Enviar».`}
      acciones={<>
        <Boton variante="secundario" onClick={alCerrar} disabled={!!enviando}>Cancelar</Boton>
        <Boton variante="principal" data-prueba="visto-enviar" onClick={() => void enviar()}
          disabled={mirando || !!enviando || firmaQ.isPending || listas.length === 0 || (!!uno && (!asunto.trim() || !texto.trim()))}>
          {enviando ? `Enviando a ${enviando}…` : listas.length > 1 ? `Enviar a ${listas.length} clientes` : 'Enviar'}
        </Boton>
      </>}>
      {van.length === 0 ? (
        <p>{clientes.some((c) => revisados(c).length > 0) ? 'Todos los elegidos tienen ya su resultado, y no ha cambiado.' : 'Ninguno de los elegidos tiene un modelo revisado: solo se manda lo revisado.'}</p>
      ) : uno ? (
        <Uno fila={filas[0]} asunto={asunto} texto={texto} setAsunto={setAsunto} setTexto={setTexto} firma={!!firma} />
      ) : (
        <ul className="s-despacho-confirmar" aria-label="A quién se manda">
          {filas.map((f) => (
            <li key={f.c.empresa} className="s-despacho-visto-fila">
              <details>
                <summary>{f.c.razon_social ?? f.c.nombre}</summary>
                <p className="s-despacho-visto-texto">{correoResultado(f.c, trimestre).texto}</p>
              </details>
              <span className="s-apoyo" data-tono={f.destino && !f.destino.hay || f.error ? 'falta' : undefined}><Aquien f={f} /></span>
            </li>
          ))}
        </ul>
      )}
      {quedan > 0 && van.length > 0 && <p className="s-despacho-confirmar-nota">{quedan === 1 ? 'Uno de los elegidos no entra' : `${quedan} de los elegidos no entran`}: no tienen nada revisado, o ya lo tienen y no ha cambiado.</p>}
      {!uno && firma && van.length > 0 && <p className="s-despacho-confirmar-nota">Debajo de cada correo irá la firma del despacho.</p>}
    </Dialogo>
  )
}

function Aquien({ f }: { f: Fila }) {
  if (f.error) return <>No sale: {f.error}</>
  if (!f.destino) return <>Buscando su correo…</>
  return f.destino.hay ? <>{f.destino.para}</> : <>No sale: {POR_QUE[f.destino.porque]}</>
}

function Uno({ fila, asunto, texto, setAsunto, setTexto, firma }: {
  fila: Fila; asunto: string; texto: string; setAsunto: (x: string) => void; setTexto: (x: string) => void; firma: boolean
}) {
  const d = fila.destino
  if (fila.error || !d || !d.hay) {
    const party = d && !d.hay ? d.party : null
    return <p role="status"><Aquien f={fila} />{d && !d.hay && <>. <Link to={party ? rutaFichaCliente(party) : rutaConta('crm/clientes')}>{party ? 'Abrir su ficha' : 'Ver los contactos'}</Link></>}</p>
  }
  return (
    <>
      <p>Sale a <strong>{d.para}</strong>.</p>
      <Campo etiqueta="Asunto">{(p) => <Texto {...p} valor={asunto} alCambiar={setAsunto} />}</Campo>
      <Campo etiqueta="Correo" ayuda={firma ? 'Debajo irá la firma del despacho.' : undefined}>
        {(p) => <textarea {...p} className="s-control s-despacho-visto-correo" value={texto} onChange={(e) => setTexto(e.target.value)} />}
      </Campo>
    </>
  )
}

/** Lo mandado a un cliente y su respuesta: se lee en Nexo y se apunta aquí. */
export function RespuestaCliente({ cuenta, c, v, trimestre, alCerrar, alMandar, alTerminar }: {
  cuenta: string; c: ClienteDespacho; v: Visto; trimestre: Trimestre; alCerrar: () => void; alMandar: () => void; alTerminar: (a: Aviso) => void
}) {
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const destino = useQuery({ queryKey: ['crm', cuenta, 'pedir-a', c.empresa], queryFn: () => aQuienSeLePide(cuenta, c.empresa), retry: 1 })
  const cambio = haCambiado(v, c)
  const apuntar = async (r: Visto['respuesta']) => {
    setOcupado(true); setFallo(null)
    try {
      await apuntarVisto(cuenta, c.empresa, trimestre, r)
      alTerminar({ tono: 'ok', texto: r === 'conforme' ? `${c.nombre} está conforme. Apuntado.` : r ? `Apuntado: ${c.nombre} no está conforme.` : `Quitada la respuesta de ${c.nombre}.` })
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)); setOcupado(false) }
  }
  const party = destino.data?.party ?? null
  return (
    <Dialogo titulo={c.razon_social ?? c.nombre} alCerrar={alCerrar}
      explicacion={`Se le mandó el resultado del ${nombreTrimestre(trimestre.ejercicio, trimestre.periodo)} a ${v.para} el ${ddmm(v.pedido_at)}${v.pedido_nombre ? ` (${v.pedido_nombre})` : ''}.`}
      acciones={<>
        {revisados(c).length > 0 && <Boton variante="secundario" onClick={alMandar} disabled={ocupado}>Volver a mandarlo</Boton>}
        {v.respuesta ? <Boton variante="secundario" onClick={() => void apuntar(null)} disabled={ocupado}>Quitar la respuesta</Boton> : !v.fallo && (
          <>
            <Boton variante="secundario" onClick={() => void apuntar('no_conforme')} disabled={ocupado}>No está conforme</Boton>
            <Boton variante="principal" data-prueba="visto-conforme" onClick={() => void apuntar('conforme')} disabled={ocupado}>Está conforme</Boton>
          </>
        )}
      </>}>
      {v.fallo && <p role="alert">El correo no ha podido salir. Mira su dirección en la ficha y vuelve a mandarlo.</p>}
      {cambio && <p role="note">Alguna cifra ha cambiado, o hay un modelo revisado que no vio. Conviene volver a mandárselo.</p>}
      {v.respuesta ? <p>{v.respuesta === 'conforme' ? 'Está conforme' : 'No está conforme'}. Lo apuntó {v.respuesta_nombre ?? 'alguien del despacho'} el {ddmm(v.respuesta_at)}.</p>
        : v.escribio_at ? <p>Escribió el {ddmm(v.escribio_at)}. Lee lo que dice y apúntalo aquí.</p>
        : !v.fallo && <p>Aún no ha contestado. Si te lo dice por teléfono, apúntalo aquí.</p>}
      {party && <p><Link to={rutaFichaCliente(party)}>Ver su conversación en Nexo</Link></p>}
      {fallo && <p className="s-despacho-motivo" role="alert">No se ha apuntado: {fallo}</p>}
    </Dialogo>
  )
}
