// src/modules/conta/notificaciones/respuesta/Respuesta.tsx
//
// REQ1 · La contestación de una carta, repartida en sus pasos (NOT5): qué pide y qué hay en los libros del cliente (Comprobar), y el borrador para
// revisarlo (Contestar). Sumied no la envía ni la presenta: la presenta una persona en la sede del organismo.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Boton, Campo } from '@/modules/conta/diseno'
import type { Hacer } from '../api'
import type { Notificacion } from '../modelo'
import { bajarDocumentos, bajarExcel, guardarBorrador, pedirRespuesta } from './api'
import { euros, frasePedidas, frasePeriodo, nombrePedida, paraBajar, sinDatos, trabajando, type Expediente } from './modelo'
import { claveDe, useRespuesta } from './useRespuesta'

interface Comun { n: Notificacion; hacer: Hacer; ocupado: boolean }

/** Paso «Comprobar»: lo que dice la carta, en sencillo, y lo que hay en los libros del cliente. */
export function QuePiden({ n, hacer, ocupado }: Comun) {
  const q = useRespuesta(n), r = q.data
  if (q.isError) return <p role="alert">{(q.error as Error).message}</p>
  if (!r) return <p className="nbz-nota">Leyendo…</p>
  const l = r.lectura?.estado === 'lista' ? r.lectura.datos : null, e = r.expediente
  const pedidas = frasePedidas(e), sinEncontrar = (e.pedidas ?? []).filter((x) => !x.esta)
  return (
    <section className="nbz-bloque" aria-label="Qué piden">
      {l && <>
        {l.resumen && <p className="ntc-resumen">{l.resumen}</p>}
        {l.pide.length > 0 && <><h3>Qué piden</h3><ul>{l.pide.map((x, i) => <li key={i}><mark>{x}</mark></li>)}</ul></>}
        {l.importes.length > 0 && <><h3>Importes de la carta</h3><ul>{l.importes.map((x, i) => <li key={i}>{x.concepto}: {euros(x.importe)}</li>)}</ul></>}
      </>}
      {l && e.empresa && <>
        <h3>Lo que hay en los libros de {e.empresa.nombre}</h3>
        {e.periodos?.length ? sinDatos(e) ? <p>No hay ningún 303 ni facturas de {e.ejercicio} en Sumied.</p> : <ul>{e.periodos.map((x) => <li key={x.periodo}>{frasePeriodo(x)}</li>)}</ul> : <p>La carta no dice de qué año es: no se han podido buscar sus facturas.</p>}
        {pedidas && <p>{pedidas}</p>}
        {!!e.pedidas?.length && <ul className="ntc-cuadros" aria-label="Las facturas que pide la carta">{e.pedidas.map((p, i) => <li key={i} data-falta={p.esta && p.documento ? undefined : ''} title={nombrePedida(p)}>{i + 1}<span className="s-oculto">{p.esta ? p.documento ? ', está' : ', está sin documento' : ', no está'}</span></li>)}</ul>}
        {sinEncontrar.length > 0 && <ul>{sinEncontrar.map((x, i) => <li key={i}>No está: {nombrePedida(x)}</li>)}</ul>}
        <Bajar e={e} hacer={hacer} ocupado={ocupado} />
      </>}
      {l && !e.empresa && !e.sin_permiso && <p>{n.party_id ? 'Los libros de este cliente no están en Sumied: reúne sus facturas aparte.' : 'Di de qué cliente es para buscar sus facturas.'}</p>}
      {e.sin_permiso && <p>Los libros y el borrador los ve quien lleva los impuestos de este cliente.</p>}
      {!l && !e.sin_permiso && <Preparar n={n} hacer={hacer} ocupado={ocupado} />}
    </section>
  )
}

/** Las facturas en Excel y sus documentos en un zip. No pinta nada si no hay. */
export function Bajar({ e, hacer, ocupado }: { e: Expediente; hacer: Hacer; ocupado: boolean }) {
  const documentos = paraBajar(e).length
  if (!e.facturas?.length && !documentos) return null
  return (
    <div className="nbz-botones">
      {!!e.facturas?.length && <Boton disabled={ocupado} onClick={() => void hacer(() => Promise.resolve().then(() => bajarExcel(e)))}>Bajar las facturas en Excel</Boton>}
      {documentos > 0 && <Boton disabled={ocupado} onClick={() => void hacer(() => bajarDocumentos(e))}>Bajar {documentos === 1 ? 'su documento' : `los ${documentos} documentos`}</Boton>}
    </div>
  )
}

/** Leerla y escribir el borrador: cómo va, si ha fallado, o el botón para pedirlo. */
function Preparar({ n, hacer, ocupado }: Comun) {
  const qc = useQueryClient(), r = useRespuesta(n).data, b = r?.respuesta
  if (!r) return null
  if (trabajando(r)) return <p role="status">Leyendo el documento y preparando el borrador. Tarda uno o dos minutos; puedes salir y volver.</p>
  const fallo = r.lectura?.estado === 'error' || b?.estado === 'error'
  return <>
    {fallo && <p role="alert">{r.lectura?.fallo ?? b?.fallo ?? 'No se ha podido preparar.'}</p>}
    {n.documentos > 0
      ? <><div className="nbz-botones"><Boton disabled={ocupado || !n.party_id} onClick={() => void hacer(() => pedirRespuesta(n.id, false)).then(() => qc.invalidateQueries({ queryKey: claveDe(n.id) }))}>{b || fallo ? 'Volver a intentarlo' : 'Leerla y preparar el borrador'}</Boton></div>
        {!n.party_id && <p>Di primero de qué cliente es.</p>}</>
      : <p>Añade el PDF de la notificación y Sumied la lee y prepara el borrador.</p>}
  </>
}

/** Lo escrito y sin guardar vive en la carta abierta, no aquí: al ir a otro paso y volver, sigue. */
export interface Escrito { texto: string | null; poner: (t: string | null) => void }

/** Paso «Contestar»: el borrador, para leerlo entero y cambiarlo. */
export function Borrador({ n, hacer, ocupado, escrito }: Comun & { escrito: Escrito }) {
  const qc = useQueryClient(), q = useRespuesta(n), r = q.data
  const [seguro, setSeguro] = useState(false)
  if (q.isError) return <p role="alert">{(q.error as Error).message}</p>
  if (!r) return <p className="nbz-nota">Leyendo…</p>
  if (r.expediente.sin_permiso) return <p>Los libros y el borrador los ve quien lleva los impuestos de este cliente.</p>
  const b = r.respuesta, texto = escrito.texto ?? b?.borrador ?? '', cambiado = escrito.texto !== null && escrito.texto !== (b?.borrador ?? '')
  const releer = () => qc.invalidateQueries({ queryKey: claveDe(n.id) })
  if (b?.borrador == null || trabajando(r)) return <section className="nbz-bloque" aria-label="Contestación"><Preparar n={n} hacer={hacer} ocupado={ocupado} /></section>
  return (
    <section aria-label="Contestación" className="ntc-borrador">
      <Campo etiqueta="Borrador" ayuda={b.editado_por ? `Cambiado por ${b.editado_por}.` : 'Escrito por la IA de Sumied: revísalo entero. No se envía ni se presenta.'}>
        {(c) => <textarea {...c} className="s-control nbz-borrador" value={texto} disabled={ocupado} onChange={(x) => escrito.poner(x.target.value)} />}</Campo>
      <div className="nbz-botones">
        <Boton disabled={ocupado || !cambiado || !texto.trim()} onClick={() => void hacer(() => guardarBorrador(n.id, texto)).then((ok) => { if (ok) void releer().then(() => escrito.poner(null)) })}>Guardar el borrador</Boton>
        <Boton disabled={ocupado} onClick={() => void hacer(async () => { await navigator.clipboard.writeText(texto); return 'Borrador copiado.' })}>Copiar</Boton>
        {seguro ? <><Boton disabled={ocupado} onClick={() => void hacer(() => pedirRespuesta(n.id, true)).then((ok) => { setSeguro(false); if (ok) escrito.poner(null); void releer() })}>Sí, escribirlo de nuevo y perder este</Boton><Boton variante="fantasma" onClick={() => setSeguro(false)}>Dejarlo como está</Boton></>
          : <Boton variante="fantasma" disabled={ocupado} onClick={() => setSeguro(true)}>Escribirlo de nuevo</Boton>}
      </div>
    </section>
  )
}
