// src/modules/conta/notificaciones/PanelNotificacion.tsx
//
// NOT1 · Una notificación, al lado de la lista: de quién es, quién la lleva, sus documentos y lo que toca. Abrirla o ponerle el plazo lo hace
// siempre una persona: Sumied solo apunta lo que ella dice. Nada de aquí escribe a un cliente.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { Boton, Campo, Chip, Dialogo, Selector } from '@/modules/conta/diseno'
import { borrarArchivo, enlaceArchivo } from '@/modules/conta/crm/tareas/api'
import type { Persona } from '@/modules/conta/crm/canal'
import type { Cliente } from '@/modules/conta/certificados/api'
import { diaMadrid, fecha, TIPOS_NOTIFICACION } from '@/modules/conta/certificados/modelo'
import { archivar, asignar, colgar, contestar, leerDocumentos, ponerPlazo, type Hacer } from './api'
import { ESTADO, ORIGEN, pendiente, plazo, plazoInicial, plazoListo, VIAS, type Notificacion, type Plazo } from './modelo'
import { CampoCliente, CamposPlazo } from './piezas'
import { Comprobar } from './comprobar/Comprobar'
import { CartaSencilla } from './cliente/CartaSencilla'
import { Respuesta } from './respuesta/Respuesta'

export function PanelNotificacion({ cuenta, n, clientes, personas, hacer, ocupado, cerrar }: {
  cuenta: string; n: Notificacion; clientes: readonly Cliente[]; personas: readonly Persona[]; hacer: Hacer; ocupado: boolean; cerrar: () => void
}) {
  const hoy = diaMadrid(new Date()), q = plazo(n, new Date()), abierta = n.estado === 'abierta', viva = pendiente(n.estado)
  const [cambiando, setCambiando] = useState(false)
  const [p, setP] = useState<Plazo>(() => plazoInicial(n, hoy))
  const [moviendo, setMoviendo] = useState(!n.party_id)
  const [cliente, setCliente] = useState(n.party_id ?? '')
  const poner = viva && (!abierta || cambiando)

  return (
    <Dialogo lateral titulo={n.cliente ?? 'Cliente por identificar'} alCerrar={cerrar}
      acciones={viva && !poner
        ? <Boton variante="principal" disabled={ocupado} onClick={() => void hacer(() => contestar(n.id)).then((ok) => { if (ok) cerrar() })}>Marcar contestada</Boton>
        : poner ? <Boton variante="principal" disabled={ocupado || !n.party_id || !plazoListo(p)}
          onClick={() => void hacer(() => ponerPlazo(n.id, p.sin ? null : p.hasta, p.origen, p.abierta)).then((ok) => { if (ok) setCambiando(false) })}>Guardar el plazo</Boton> : undefined}>
      <div className="nbz-chips"><Chip tono={ESTADO[n.estado].tono}>{ESTADO[n.estado].nombre}</Chip><strong>{q.texto}</strong><span className="nbz-nota">{q.detalle}</span></div>
      <p className="nbz-asunto">{n.asunto}</p>
      <dl className="nbz-datos">
        <dt>Organismo</dt><dd>{n.organismo}</dd>
        <dt>Tipo</dt><dd>{TIPOS_NOTIFICACION[n.tipo] ?? n.tipo}</dd>
        <dt>A disposición</dt><dd>{fecha(n.puesta_at)} · {VIAS[n.via] ?? n.via}</dd>
        {n.referencia && <><dt>Referencia</dt><dd>{n.referencia}</dd></>}
        {n.abierta_at && <><dt>Abierta</dt><dd>{fecha(n.abierta_at)}{n.abierta_por ? ` · la apuntó ${n.abierta_por}` : ''}</dd></>}
        {n.notificado && <><dt>Va dirigida a</dt><dd>{n.notificado}</dd></>}
        <dt>Cómo llegó</dt><dd>{ORIGEN[n.origen]} el {fecha(n.creado_at)}{n.origen === 'agente' && n.estado_origen ? `. ${n.estado_origen}` : ''}</dd>
      </dl>

      {moviendo ? (
        <div className="nbz-bloque" data-destacado={n.party_id ? undefined : ''}>
          <h3>{n.party_id ? 'Cambiar de cliente' : '¿De qué cliente es?'}</h3>
          <CampoCliente clientes={clientes} elegido={cliente} alElegir={setCliente} />
          <div className="nbz-botones">
            <Boton disabled={ocupado || !cliente || cliente === n.party_id} onClick={() => void hacer(() => asignar(n.id, { party: cliente })).then((ok) => { if (ok) setMoviendo(false) })}>Es de este cliente</Boton>
            {n.party_id && <Boton variante="fantasma" onClick={() => { setCliente(n.party_id!); setMoviendo(false) }}>Dejarlo como está</Boton>}
          </div>
        </div>
      ) : (
        <div className="nbz-botones"><Link to={rutaConta(`crm/clientes/${n.party_id}?s=certificados`)}>Ver la ficha del cliente</Link>
          <Boton variante="enlace" onClick={() => setMoviendo(true)}>No es de este cliente</Boton>
          <Link to={rutaConta('despacho/simulacro?ver=cartas')}>¿Se lo preguntan a más clientes?</Link></div>
      )}

      {poner && (
        <div className="nbz-bloque" data-destacado={n.party_id ? '' : undefined}>
          <h3>{abierta ? 'Cambiar el plazo' : n.estado === 'por_revisar' ? 'Ponle el plazo' : 'Cuando la abras, apúntalo aquí'}</h3>
          {!abierta && <p>{!n.party_id ? 'Di primero de qué cliente es.' : n.estado === 'por_revisar' ? 'Ya está recogida. Mira en el documento qué día se notificó y hasta cuándo se puede contestar.'
            : n.estado === 'caducada' ? 'Pasaron los diez días y se da por notificada: el plazo para contestar ya corre desde el último de esos diez.'
              : 'Sumied no la abre: ábrela tú en la sede del organismo. Desde ese día corre el plazo para contestar.'}</p>}
          {!abierta && n.propuesta && <p>Leído por Sumied, compruébalo{n.propuesta.abierta ? `: notificada el ${fecha(n.propuesta.abierta)}` : ''}{n.propuesta.plazo ? `${n.propuesta.abierta ? ', con plazo' : ': plazo'} «${n.propuesta.plazo}»` : ''}.</p>}
          <CamposPlazo cuenta={cuenta} tipo={n.tipo} carta={n.propuesta?.plazo} valor={p} alCambiar={setP} />
          {abierta && <div className="nbz-botones"><Boton variante="fantasma" onClick={() => setCambiando(false)}>Dejarlo como está</Boton></div>}
        </div>
      )}
      {abierta && !cambiando && <div className="nbz-botones"><Boton onClick={() => setCambiando(true)}>Cambiar el plazo</Boton></div>}

      <Campo etiqueta="Quién la lleva" ayuda={n.origen === 'correo' ? 'Las recogidas del correo no avisan a nadie por ahora.' : 'Recibe los avisos antes de que venza.'}>
        {(c) => <Selector {...c} valor={n.responsable_id ?? ''} textoGuardado={n.responsable ?? undefined} disabled={ocupado}
          opciones={[...(n.responsable_id ? [] : [{ valor: '', texto: 'Nadie todavía' }]), ...personas.map((x) => ({ valor: x.user_id, texto: x.nombre }))]}
          alCambiar={(v) => { if (v) void hacer(() => asignar(n.id, { responsable: v })) }} />}
      </Campo>

      <Comprobar cuenta={cuenta} n={n} hacer={hacer} ocupado={ocupado} />
      <Documentos cuenta={cuenta} n={n} hacer={hacer} ocupado={ocupado} />
      <CartaSencilla n={n} hacer={hacer} ocupado={ocupado} />
      <Respuesta n={n} hacer={hacer} ocupado={ocupado} />
      {n.detalle && <p className="nbz-nota">{n.detalle}</p>}
      <div className="nbz-botones">
        {n.tarea_id && <Link to={rutaConta(`crm/tareas?tarea=${n.tarea_id}`)}>Ver su tarea</Link>}
        {viva ? <Boton variante="enlace" disabled={ocupado} onClick={() => void hacer(() => archivar(n.id, true)).then((ok) => { if (ok) cerrar() })}>Archivar sin contestar</Boton>
          : <Boton disabled={ocupado} onClick={() => void hacer(() => archivar(n.id, false))}>Recuperar</Boton>}
      </div>
    </Dialogo>
  )
}

function Documentos({ cuenta, n, hacer, ocupado }: { cuenta: string; n: Notificacion; hacer: Hacer; ocupado: boolean }) {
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
      <Campo etiqueta="Añadir documentos">{(c) => <input {...c} type="file" multiple className="nbz-archivo" disabled={ocupado}
        onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void hacer(() => colgar(cuenta, n.id, f)).then(releer) }} />}</Campo>
    </section>
  )
}
