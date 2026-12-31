// src/modules/conta/notificaciones/carta/Papel.tsx
//
// NOT5 · La carta, a la izquierda, tal como llegó; debajo, sus documentos y sus datos. El enlace del archivo es privado y caduca a los diez minutos.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { Boton, Campo } from '@/modules/conta/diseno'
import { useIsMobile } from '@/shell/useIsMobile'
import { borrarArchivo, enlaceArchivo } from '@/modules/conta/crm/tareas/api'
import { fecha, TIPOS_NOTIFICACION } from '@/modules/conta/certificados/modelo'
import { colgar, leerDocumentos, type Hacer } from '../api'
import { ORIGEN, VIAS, type Notificacion } from '../modelo'

export function Papel({ cuenta, n, hacer, ocupado }: { cuenta: string; n: Notificacion; hacer: Hacer; ocupado: boolean }) {
  const movil = useIsMobile()
  const q = useQuery({ queryKey: ['cyn-documentos', n.id], queryFn: () => leerDocumentos(n.id) })
  const [elegido, setElegido] = useState<string | null>(null)
  const pdfs = (q.data ?? []).filter((d) => /\.pdf$/i.test(d.nombre)), visto = pdfs.find((d) => d.id === elegido) ?? pdfs[0]
  const enlace = useQuery({ queryKey: ['cyn-ver', visto?.ruta], queryFn: () => enlaceArchivo(visto!.ruta), enabled: !!visto, staleTime: 8 * 60_000, gcTime: 8 * 60_000 })
  return (
    <div className="ntc-papel">
      {visto && !movil && <>
        {pdfs.length > 1 && <div className="nbz-botones" role="group" aria-label="Qué documento ver">{pdfs.map((d) => <Boton key={d.id} variante={d.id === visto.id ? 'secundario' : 'fantasma'} aria-pressed={d.id === visto.id} onClick={() => setElegido(d.id)}>{d.nombre}</Boton>)}</div>}
        {enlace.data ? <iframe className="ntc-pdf" title={visto.nombre} src={enlace.data} /> : <p className="nbz-nota" role={enlace.isError ? 'alert' : undefined}>{enlace.isError ? (enlace.error as Error).message : 'Abriendo la carta…'}</p>}
      </>}
      {visto && movil && enlace.data && <a className="s-boton" data-variante="secundario" href={enlace.data} target="_blank" rel="noreferrer">Ver la carta</a>}
      {q.data && !visto && <div className="ntc-hoja">
        <p><strong>{n.organismo}</strong></p>
        <p>{n.asunto}</p>
        {n.propuesta?.plazo && <p>Plazo que da: <mark>{n.propuesta.plazo}</mark></p>}
        <p className="nbz-nota">{n.documentos ? 'Sus documentos no son PDF: ábrelos abajo.' : 'Esta carta no tiene su PDF. Añádelo abajo y Sumied la lee.'}</p>
      </div>}
      <Documentos cuenta={cuenta} n={n} hacer={hacer} ocupado={ocupado} />
      <Datos n={n} />
    </div>
  )
}

function Datos({ n }: { n: Notificacion }) {
  return (
    <details className="nbz-bloque ntc-datos">
      <summary>Datos de la notificación</summary>
      <dl className="nbz-datos">
        <dt>Organismo</dt><dd>{n.organismo}</dd>
        <dt>Tipo</dt><dd>{TIPOS_NOTIFICACION[n.tipo] ?? n.tipo}</dd>
        <dt>A disposición</dt><dd>{fecha(n.puesta_at)} · {VIAS[n.via] ?? n.via}</dd>
        {n.referencia && <><dt>Referencia</dt><dd>{n.referencia}</dd></>}
        {n.notificado && <><dt>Va dirigida a</dt><dd>{n.notificado}</dd></>}
        <dt>Cómo llegó</dt><dd>{ORIGEN[n.origen]} el {fecha(n.creado_at)}{n.origen === 'agente' && n.estado_origen ? `. ${n.estado_origen}` : ''}</dd>
        {n.abierta_at && <><dt>Abierta</dt><dd>{fecha(n.abierta_at)}{n.abierta_por ? ` · la apuntó ${n.abierta_por}` : ''}</dd></>}
        {n.contestada_at && <><dt>Contestada</dt><dd>{fecha(n.contestada_at)}</dd></>}
      </dl>
      {n.detalle && <p className="nbz-nota">{n.detalle}</p>}
      {n.party_id && <div className="nbz-botones"><Link to={rutaConta(`crm/clientes/${n.party_id}?s=certificados`)}>Ver la ficha del cliente</Link>
        <Link to={rutaConta('despacho/simulacro?ver=cartas')}>¿Se lo preguntan a más clientes?</Link>
        {n.tarea_id && <Link to={rutaConta(`crm/tareas?tarea=${n.tarea_id}`)}>Ver su tarea</Link>}</div>}
    </details>
  )
}

export function Documentos({ cuenta, n, hacer, ocupado, etiqueta = 'Añadir documentos' }: { cuenta: string; n: Notificacion; hacer: Hacer; ocupado: boolean; etiqueta?: string }) {
  const qc = useQueryClient(), clave = ['cyn-documentos', n.id]
  const q = useQuery({ queryKey: clave, queryFn: () => leerDocumentos(n.id) })
  const [quitar, setQuitar] = useState<string | null>(null)
  const releer = () => { void qc.invalidateQueries({ queryKey: clave }) }
  const abrir = (ruta: string, nombre: string) => void hacer(async () => {
    const enlace = document.createElement('a')
    enlace.href = await enlaceArchivo(ruta, nombre); enlace.download = nombre
    enlace.click()
    return `Descargado «${nombre}».`
  })
  return (
    <section className="nbz-bloque" aria-label="Documentos">
      <h3>Documentos</h3>
      {q.isError && <p role="alert">{(q.error as Error).message}</p>}
      {q.data?.length === 0 && <p>Ninguno todavía.</p>}
      {!!q.data?.length && <ul className="nbz-documentos">{q.data.map((d) => (
        <li key={d.id}><Boton variante="enlace" disabled={ocupado} onClick={() => abrir(d.ruta, d.nombre)}>{d.nombre}</Boton>{' '}
          {quitar === d.id
            ? <Boton variante="enlace" disabled={ocupado} onClick={() => void hacer(async () => { await borrarArchivo(d.id); return `Quitado «${d.nombre}».` }).then(() => { setQuitar(null); releer() })}>Sí, quitarlo</Boton>
            : <Boton variante="fantasma" aria-label={`Quitar ${d.nombre}`} onClick={() => setQuitar(d.id)}>Quitar</Boton>}</li>
      ))}</ul>}
      <Subir cuenta={cuenta} n={n} hacer={hacer} ocupado={ocupado} etiqueta={etiqueta} />
    </section>
  )
}

export function Subir({ cuenta, n, hacer, ocupado, etiqueta }: { cuenta: string; n: Notificacion; hacer: Hacer; ocupado: boolean; etiqueta: string }) {
  const qc = useQueryClient()
  return <Campo etiqueta={etiqueta}>{(c) => <input {...c} type="file" multiple className="nbz-archivo" disabled={ocupado}
    onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void hacer(() => colgar(cuenta, n.id, f)).then(() => qc.invalidateQueries({ queryKey: ['cyn-documentos', n.id] })) }} />}</Campo>
}
