// src/modules/conta/notificaciones/respuesta/Respuesta.tsx
//
// REQ1 · La contestación de una notificación, dentro de su panel: qué pide, qué hay en los libros del cliente, qué falta y el borrador para revisarlo.
// Sumied no la envía ni la presenta: se copia y la presenta una persona en la sede del organismo.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Boton, Campo } from '@/modules/conta/diseno'
import type { Hacer } from '../api'
import type { Notificacion } from '../modelo'
import { bajarDocumentos, bajarExcel, guardarBorrador, leerRespuesta, pedirRespuesta } from './api'
import { euros, frasePedidas, frasePeriodo, nombrePedida, paraBajar, sinDatos, trabajando } from './modelo'

export function Respuesta({ n, hacer, ocupado }: { n: Notificacion; hacer: Hacer; ocupado: boolean }) {
  const qc = useQueryClient(), clave = ['cyn-respuesta', n.id]
  const q = useQuery({ queryKey: clave, queryFn: () => leerRespuesta(n.id), refetchInterval: (x) => (trabajando(x.state.data) ? 6000 : false) })
  const [texto, setTexto] = useState<string | null>(null)
  const [seguro, setSeguro] = useState(false)
  const r = q.data
  if (q.isError) return <p role="alert">{(q.error as Error).message}</p>
  if (!r) return null
  const l = r.lectura?.estado === 'lista' ? r.lectura.datos : null, e = r.expediente, b = r.respuesta, enMarcha = trabajando(r)
  const escrito = texto ?? b?.borrador ?? '', cambiado = texto !== null && texto !== (b?.borrador ?? '')
  const releer = () => qc.invalidateQueries({ queryKey: clave })
  const pedir = (rehacer: boolean) => void hacer(() => pedirRespuesta(n.id, rehacer)).then((ok) => { setSeguro(false); if (ok) setTexto(null); void releer() })
  const pedidas = frasePedidas(e), sinEncontrar = (e.pedidas ?? []).filter((x) => !x.esta), documentos = paraBajar(e).length

  return (
    <section className="nbz-bloque" aria-label="Contestación">
      <h3>Contestación</h3>
      {l && <>
        {l.resumen && <p>{l.resumen}</p>}
        {l.pide.length > 0 && <><h4>Qué piden</h4><ul>{l.pide.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
        {l.importes.length > 0 && <><h4>Importes de la carta</h4><ul>{l.importes.map((x, i) => <li key={i}>{x.concepto}: {euros(x.importe)}</li>)}</ul></>}
      </>}
      {l && e.empresa && <>
        <h4>Lo que hay en los libros de {e.empresa.nombre}</h4>
        {e.periodos?.length ? sinDatos(e) ? <p>No hay ningún 303 ni facturas de {e.ejercicio} en Sumied.</p> : <ul>{e.periodos.map((x) => <li key={x.periodo}>{frasePeriodo(x)}</li>)}</ul> : <p>La carta no dice de qué año es: no se han podido buscar sus facturas.</p>}
        {pedidas && <p>{pedidas}</p>}
        {sinEncontrar.length > 0 && <ul>{sinEncontrar.map((x, i) => <li key={i}>No está: {nombrePedida(x)}</li>)}</ul>}
        <div className="nbz-botones">
          {!!e.facturas?.length && <Boton disabled={ocupado} onClick={() => void hacer(() => Promise.resolve().then(() => bajarExcel(e)))}>Bajar las facturas en Excel</Boton>}
          {documentos > 0 && <Boton disabled={ocupado} onClick={() => void hacer(() => bajarDocumentos(e))}>Bajar {documentos === 1 ? 'su documento' : `los ${documentos} documentos`}</Boton>}
        </div>
      </>}
      {l && !e.empresa && !e.sin_permiso && <p>{n.party_id ? 'Los libros de este cliente no están en Sumied: reúne sus facturas aparte.' : 'Di de qué cliente es para buscar sus facturas.'}</p>}
      {e.sin_permiso ? <p>Los libros y el borrador los ve quien lleva los impuestos de este cliente.</p> : <>
        {enMarcha && <p role="status">Leyendo el documento y preparando el borrador. Tarda uno o dos minutos; puedes salir y volver.</p>}
        {!enMarcha && (r.lectura?.estado === 'error' || b?.estado === 'error') && <p role="alert">{r.lectura?.fallo ?? b?.fallo ?? 'No se ha podido preparar.'}</p>}
        {!!b?.faltan.length && <><h4>Antes de presentarla</h4><ul>{b.faltan.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
        {b?.borrador != null && !enMarcha && <>
          <Campo etiqueta="Borrador" ayuda={b.editado_por ? `Cambiado por ${b.editado_por}.` : 'Escrito por la IA de Sumied: revísalo entero. No se envía ni se presenta.'}>
            {(c) => <textarea {...c} className="s-control nbz-borrador" value={escrito} disabled={ocupado} onChange={(x) => setTexto(x.target.value)} />}</Campo>
          <div className="nbz-botones">
            <Boton variante={cambiado ? 'principal' : undefined} disabled={ocupado || !cambiado || !escrito.trim()} onClick={() => void hacer(() => guardarBorrador(n.id, escrito)).then((ok) => { if (ok) { setTexto(null); void releer() } })}>Guardar el borrador</Boton>
            <Boton disabled={ocupado} onClick={() => void hacer(async () => { await navigator.clipboard.writeText(escrito); return 'Borrador copiado.' })}>Copiar</Boton>
            {seguro ? <><Boton disabled={ocupado} onClick={() => pedir(true)}>Sí, escribirlo de nuevo y perder este</Boton><Boton variante="fantasma" onClick={() => setSeguro(false)}>Dejarlo como está</Boton></>
              : <Boton variante="fantasma" disabled={ocupado} onClick={() => setSeguro(true)}>Escribirlo de nuevo</Boton>}
          </div>
        </>}
        {!enMarcha && b?.borrador == null && (n.documentos > 0
          ? <><div className="nbz-botones"><Boton disabled={ocupado || !n.party_id} onClick={() => pedir(false)}>{b || r.lectura?.estado === 'error' ? 'Volver a intentarlo' : 'Preparar el borrador'}</Boton></div>
            {!n.party_id && <p>Di primero de qué cliente es.</p>}</>
          : <p>Añade el PDF de la notificación y Sumied prepara el borrador.</p>)}
      </>}
    </section>
  )
}
