// src/modules/conta/nexo/pedir/PedirAlCliente.tsx
//
// Sumied (26/12) · «Pedírselo al cliente», desde donde falta algo: Revisar, un documento por aclarar y el banco sin
// justificante. Enseña a quién va y lo que dice; la persona lo cambia si quiere y NADA sale hasta que pulsa «Enviar».
// Queda en «Documentos pedidos» (RECL1): se reclama solo si está encendido y, si no llega, se crea una tarea en su ficha. Confirma con contenido o falla en pantalla (regla 8).

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { Boton, Campo, Dialogo, Fecha, Texto } from '@/modules/conta/diseno'
import { fechaEs } from '@/modules/conta/documentos/fichaRecibida'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import * as canal from '@/modules/conta/crm/canal'
import { rutaFichaCliente } from '@/modules/conta/crm/clientes/ficha/cobros'
import { proximoLunes } from '@/modules/conta/crm/clientes/ficha/modeloDocumentos'
import { conFirma, firmaDe } from '@/modules/conta/crm/firmaModelo'
import { clavePapeles, leerComo, pedirPapeles } from '@/modules/conta/crm/documentosPedidos/api'
import { fraseReclamar } from '@/modules/conta/crm/documentosPedidos/modelo'
import { lineaDe, loQueSePide, textoDelCorreo, type QuePedir } from './pedirCliente'
import { aQuienSeLePide, type Destino } from './pedirClienteService'
import './pedir.css'

export interface APedir { cuenta: string; empresaId: string; empresa: string; que: QuePedir }

export function PedirAlCliente({ cuenta, empresaId, empresa, que, alCerrar }: APedir & { alCerrar: () => void }) {
  const destino = useQuery({ queryKey: ['crm', cuenta, 'pedir-a', empresaId], queryFn: () => aQuienSeLePide(cuenta, empresaId), retry: 1 })
  const firmaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'firma'], staleTime: 300_000, queryFn: () => canal.firma(cuenta) })
  const [inicial] = useState(() => textoDelCorreo(que, empresa))
  const [asunto, setAsunto] = useState(inicial.asunto)
  const [texto, setTexto] = useState(inicial.texto)
  const [recordar, setRecordar] = useState(() => proximoLunes(hoyEnMadrid()))
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string[] | null>(null)
  const [reclamar, setReclamar] = useState(true)
  const comoQ = useQuery({ queryKey: [...clavePapeles(cuenta), 'como'], staleTime: 60_000, queryFn: () => leerComo(cuenta) })
  const como = comoQ.data
  const firma = firmaDe(firmaQ.data)
  const d = destino.data

  const enviar = async () => {
    if (!d?.hay || enviando) return
    setEnviando(true); setFallo(null)
    try {
      const r = await pedirPapeles(cuenta, d.party, { requeridos: [], sueltos: [loQueSePide(que)], asunto, texto: conFirma(texto, firma), recordar, reclamar })
      setHecho([
        `El correo sale ahora a ${r.para}. Cuando conteste, lo verás en Nexo.`,
        como?.encendido && como.hay_correo && reclamar ? 'Sumied se lo recordará hasta que llegue.' : `Si no ha llegado el ${fechaEs(recordar)}, se crea una tarea en su ficha.`,
      ])
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e))
    } finally { setEnviando(false) }
  }

  if (hecho) {
    return (
      <Dialogo titulo="Pedido al cliente" alCerrar={alCerrar} acciones={<Boton variante="principal" onClick={alCerrar}>Seguir</Boton>}>
        <div role="status" data-prueba="pedir-hecho">{hecho.map((x) => <p key={x} className="s-dialogo-explicacion">{x}</p>)}</div>
      </Dialogo>
    )
  }
  return (
    <Dialogo titulo="Pedírselo al cliente" explicacion={`${empresa} · ${lineaDe(que)}`} alCerrar={alCerrar}
      acciones={(
        <>
          <Boton variante="secundario" onClick={alCerrar}>Cancelar</Boton>
          {d?.hay && (
            <Boton variante="principal" data-prueba="pedir-enviar" disabled={enviando || firmaQ.isPending || !recordar || !asunto.trim() || !texto.trim()} onClick={() => void enviar()}>
              {enviando ? 'Enviando…' : 'Enviar'}
            </Boton>
          )}
        </>
      )}>
      <div className="pedir" data-prueba="pedir-al-cliente">
        {destino.isPending ? <p role="status">Buscando a quién escribir…</p>
          : destino.isError ? <p className="cx-error" role="alert">No he podido leer su ficha de Nexo. <button type="button" className="s-boton s-boton-enlace" onClick={() => void destino.refetch()}>Reintentar</button></p>
          : !d?.hay ? <SinDestino d={d!} />
          : (
            <>
              <p>Sale a <strong>{d.para}</strong> desde tu correo de Nexo. Nada se envía hasta que pulses «Enviar».</p>
              <Campo etiqueta="Asunto">{(p) => <Texto {...p} valor={asunto} alCambiar={setAsunto} />}</Campo>
              <Campo etiqueta="Correo" ayuda={`Donde pone {enlace} irá su enlace para subirlo.${firma ? ' Debajo irá la firma del despacho.' : ''}`}>
                {(p) => <textarea {...p} className="s-control pedir-texto" value={texto} onChange={(e) => setTexto(e.target.value)} />}
              </Campo>
              {como?.encendido && <label className="pedir-solo"><input type="checkbox" checked={reclamar && como.hay_correo} disabled={!como.hay_correo} onChange={(e) => setReclamar(e.target.checked)} /><span>Recordárselo solo hasta que llegue<small>{fraseReclamar(como)}</small></span></label>}
              <Campo etiqueta="Si no llega, crear una tarea el" ayuda={como?.encendido && reclamar ? 'Mientras Sumied se lo recuerda al cliente, la tarea espera.' : undefined}>
                {(p) => <Fecha {...p} valor={recordar} alCambiar={setRecordar} />}
              </Campo>
              {fallo && <p className="cx-error" role="alert">No se ha enviado: {fallo}</p>}
            </>
          )}
      </div>
    </Dialogo>
  )
}

function SinDestino({ d }: { d: Extract<Destino, { hay: false }> }) {
  const ficha = d.party ? rutaFichaCliente(d.party) : null
  if (d.porque === 'sin_ficha' || !ficha) return <p>Esta empresa aún no está unida a una ficha de Nexo, y no sé a quién escribir. <Link to={rutaConta('crm/clientes')}>Ver los contactos</Link></p>
  if (d.porque === 'sin_correo') return <p>Este cliente no tiene correo en su ficha de Nexo. Añádelo y vuelve. <Link to={ficha}>Abrir su ficha</Link></p>
  return <p>La conversación con este cliente la lleva otra persona del despacho y tu permiso no te deja escribir en ella. <Link to={ficha}>Abrir su ficha</Link></p>
}
