// src/modules/conta/notificaciones/carta/CartaAbierta.tsx
//
// NOT5 · Una carta abierta: a un lado, la carta; al otro, el paso en el que se está, con un solo botón azul para seguir. Los cinco pasos son los
// mismos en todas y se puede ir a cualquiera. Abrirla en la sede, ponerle el plazo y presentar la contestación lo hace siempre una persona:
// Sumied solo apunta lo que ella dice. Nada de aquí escribe a un cliente ni a un organismo.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AvisoHecho, Boton, Campo, Chip, Selector } from '@/modules/conta/diseno'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import type { Persona } from '@/modules/conta/crm/canal'
import type { Cliente } from '@/modules/conta/certificados/api'
import { diaMadrid, fecha } from '@/modules/conta/certificados/modelo'
import { archivar, asignar, contestar, ponerPlazo, type Hacer } from '../api'
import { ESTADO, pendiente, plazo, plazoInicial, plazoListo, type Notificacion, type Plazo } from '../modelo'
import { CampoCliente, CamposPlazo } from '../piezas'
import { CartaSencilla } from '../cliente/CartaSencilla'
import { Comprobar } from '../comprobar/Comprobar'
import { apuntarTarea } from '../comprobar/api'
import { Bajar, Borrador, QuePiden } from '../respuesta/Respuesta'
import { useRespuesta } from '../respuesta/useRespuesta'
import { guardarBorrador } from '../respuesta/api'
import { trabajando } from '../respuesta/modelo'
import type { Ausencias } from '../trabajo/modelo'
import { Documentos, Papel, Subir } from './Papel'
import { PASOS, pasoInicial, pedirAlCliente, queFalta, sede, type Paso } from './pasos'
import './carta.css'

interface Props {
  cuenta: string; n: Notificacion; clientes: readonly Cliente[]; personas: readonly Persona[]; hacer: Hacer; ocupado: boolean; ahora: Date
  /** De dónde se viene («Mi trabajo», «Cartas»). */
  de: string; cerrar: () => void
  /** La que va después, para seguir sin volver a la lista. */
  siguiente: Notificacion | null; fuera: Ausencias; abrir: (id: string) => void
}

export function CartaAbierta(p: Props) {
  const { cuenta, n, personas, hacer, ocupado, ahora, de, cerrar } = p
  const qc = useQueryClient(), r = useRespuesta(n), ausente = n.responsable_id ? p.fuera.get(n.responsable_id) : undefined
  const [elegido, setPaso] = useState<Paso | null>(null)
  const [contar, setContar] = useState(false)
  const [texto, setTexto] = useState<string | null>(null)
  const inicial = pasoInicial(n, r.data), viva = pendiente(n.estado), abierta = n.estado === 'abierta', q = plazo(n, ahora)
  // Lo que se pueda hacer manda sobre lo elegido: sin plazo no hay más que el primero para seguir, y una cerrada está hecha.
  const paso: Paso = elegido ?? inicial
  const titulo = useRef<HTMLDivElement | null>(null)
  useEffect(() => { titulo.current?.focus({ preventScroll: true }) }, [n.id])
  const ir = (x: Paso | null) => { setContar(false); setPaso(x) }
  const comun = { cuenta, n, hacer, ocupado }
  const sin = !abierta ? 'Pon antes el plazo en el primer paso.' : null

  const darPorBueno = () => {
    const b = r.data?.respuesta?.borrador ?? null
    if (texto === null || texto === b) return ir(5)
    void hacer(() => guardarBorrador(n.id, texto)).then((ok) => { if (ok) void qc.invalidateQueries({ queryKey: ['cyn-respuesta', n.id] }).then(() => { setTexto(null); ir(5) }) })
  }
  const seguir: Partial<Record<Paso, ReactNode>> = {
    2: <Boton variante="principal" disabled={ocupado || !abierta} onClick={() => ir(3)}>Lo he comprobado</Boton>,
    3: <Boton variante="principal" disabled={ocupado || !abierta} onClick={() => ir(4)}>{queFalta(r.data).length ? 'Ya lo tengo, seguir' : 'Seguir'}</Boton>,
    4: <Boton variante="principal" disabled={ocupado || !abierta || trabajando(r.data) || texto?.trim() === ''} onClick={darPorBueno}>{r.data?.respuesta?.borrador != null ? 'Dar por buena' : 'La he escrito aparte, seguir'}</Boton>,
    5: <Boton variante="principal" disabled={ocupado || !abierta} onClick={() => void hacer(() => contestar(n.id)).then((ok) => { if (ok) ir(null) })}>Marcar contestada</Boton>,
  }
  return (
    <article className="ntc" aria-label={n.cliente ?? 'Cliente por identificar'}>
      <div ref={titulo} tabIndex={-1} className="ntc-arriba">
        <Boton variante="enlace" onClick={cerrar}>‹ {de}</Boton>
        <EncabezadoPagina sinMigas titulo={n.asunto} estado={{ texto: ESTADO[n.estado].nombre, tono: ESTADO[n.estado].tono }} frase={`${n.cliente ?? 'Cliente por identificar'} · ${n.organismo}`}
          derecha={<span className="nbz-dos nbz-plazo" data-prisa={q.prisa}><strong>{q.texto}</strong><small>{q.detalle}</small></span>}
          secundarios={n.party_id ? <Boton aria-pressed={contar} onClick={() => setContar(!contar)}>Contárselo al cliente</Boton> : undefined} />
      </div>
      {viva && <div className="ntc-barra">
        <ol className="ntc-pasos" aria-label="Los pasos de esta carta">{PASOS.map((x, i) => { const k = (i + 1) as Paso; return (
          <li key={x}><button type="button" aria-current={k === paso ? 'step' : undefined} data-hecho={k < paso ? '' : undefined} onClick={() => ir(k)}><b aria-hidden="true">{k < paso ? '✓' : k}</b>{x}</button></li>) })}</ol>
        <div className="nbz-botones">{paso > 1 && paso < 6 && <Boton onClick={() => ir((paso - 1) as Paso)}>Atrás</Boton>}{!contar && seguir[paso]}</div>
      </div>}
      <div className="ntc-dos">
        <Papel {...comun} />
        <div className="ntc-paso">
          {contar ? <CartaSencilla n={n} hacer={hacer} ocupado={ocupado} /> : <>
            {paso > 1 && paso < 6 && sin && <AvisoHecho tono="falta">{sin}</AvisoHecho>}
            {paso === 1 && <PasoPlazo key={`${n.party_id}-${n.estado}-${n.plazo_hasta}`} {...p} seguir={() => ir(2)} />}
            {paso === 2 && <>
              <Titulo t="¿Es verdad lo que dice la carta?" d="Sumied la compara con lo que hay de este cliente. Míralo y sigue." />
              <Comprobar {...comun} /><QuePiden {...comun} />
            </>}
            {paso === 3 && <Completar {...comun} hoy={diaMadrid(ahora)} />}
            {paso === 4 && <><Titulo t="Lee la contestación entera" d="Cambia lo que haga falta. Al darla por buena se guarda en Sumied; no se envía." /><Borrador {...comun} escrito={{ texto, poner: setTexto }} /></>}
            {paso === 5 && <Presentar {...comun} />}
            {paso === 6 && <Hecha {...p} ver={() => ir(2)} />}
          </>}
          <Campo etiqueta="Quién la lleva" ayuda={ausente ? `${ausente.texto}. ${ausente.cubre ? `Le cubre ${personas.find((x) => x.user_id === ausente.cubre)?.nombre ?? 'su suplente'}, que también la ve en su trabajo.` : 'Nadie le cubre: cámbiala de persona o ponle suplente en Equipo.'}` : n.origen === 'correo' ? 'Las recogidas del correo no avisan a nadie por ahora.' : 'Recibe los avisos antes de que venza.'}>
            {(c) => <Selector {...c} valor={n.responsable_id ?? ''} textoGuardado={n.responsable ?? undefined} disabled={ocupado}
              opciones={[...(n.responsable_id ? [] : [{ valor: '', texto: 'Nadie todavía' }]), ...personas.map((x) => ({ valor: x.user_id, texto: x.nombre }))]}
              alCambiar={(v) => { if (v) void hacer(() => asignar(n.id, { responsable: v })) }} />}
          </Campo>
          {viva && <div className="nbz-botones"><Boton variante="enlace" disabled={ocupado} onClick={() => void hacer(() => archivar(n.id, true)).then((ok) => { if (ok) ir(null) })}>Archivar sin contestar</Boton></div>}
        </div>
      </div>
    </article>
  )
}

const Titulo = ({ t, d }: { t: string; d?: ReactNode }) => <div className="ntc-titulo"><h2>{t}</h2>{d && <p>{d}</p>}</div>

/** 1 · De quién es y hasta cuándo. */
function PasoPlazo({ cuenta, n, clientes, hacer, ocupado, ahora, seguir }: Props & { seguir: () => void }) {
  const [p, setP] = useState<Plazo>(() => plazoInicial(n, diaMadrid(ahora)))
  const [cliente, setCliente] = useState(n.party_id ?? ''), [moviendo, setMoviendo] = useState(!n.party_id), [cambiando, setCambiando] = useState(false)
  const abierta = n.estado === 'abierta'
  if (moviendo) return (
    <>
      <Titulo t={n.party_id ? 'Cambiar de cliente' : '¿De qué cliente es?'} d={n.notificado ? `Va dirigida a ${n.notificado}.` : 'Míralo en el documento.'} />
      <CampoCliente clientes={clientes} elegido={cliente} alElegir={setCliente} />
      <div className="nbz-botones">
        <Boton variante="principal" disabled={ocupado || !cliente || cliente === n.party_id} onClick={() => void hacer(() => asignar(n.id, { party: cliente })).then((ok) => { if (ok) setMoviendo(false) })}>Es de este cliente</Boton>
        {n.party_id && <Boton variante="fantasma" onClick={() => { setCliente(n.party_id!); setMoviendo(false) }}>Dejarlo como está</Boton>}
      </div>
    </>
  )
  const deQuien = <div className="nbz-botones"><Boton variante="enlace" onClick={() => setMoviendo(true)}>No es de este cliente</Boton></div>
  if (abierta && !cambiando) return (
    <>
      <Titulo t={n.plazo_hasta ? `El plazo acaba el ${fecha(n.plazo_hasta)}` : 'No hay que contestarla'} d={n.abierta_at ? `Se abrió el ${fecha(n.abierta_at)}.` : undefined} />
      <div className="nbz-botones"><Boton variante="principal" onClick={seguir}>{n.plazo_hasta ? 'El plazo está bien' : 'Verla'}</Boton><Boton onClick={() => setCambiando(true)}>Cambiar el plazo</Boton></div>
      {deQuien}
    </>
  )
  return (
    <>
      <Titulo t={abierta ? 'Cambiar el plazo' : n.estado === 'por_revisar' ? '¿Hasta cuándo se puede contestar?' : 'Cuando la abras, apúntalo aquí'}
        d={abierta ? undefined : n.estado === 'por_revisar' ? 'Ya está recogida. Mira en el documento qué día se notificó y hasta cuándo se puede contestar.'
          : n.estado === 'caducada' ? 'Pasaron los diez días y se da por notificada: el plazo para contestar ya corre desde el último de esos diez.'
            : 'Sumied no la abre: ábrela tú en la sede del organismo. Desde ese día corre el plazo para contestar, que es distinto de los diez días que hay para abrirla.'} />
      <div className="nbz-bloque">
        {!abierta && n.propuesta && <p>Leído por Sumied, compruébalo{n.propuesta.abierta ? `: notificada el ${fecha(n.propuesta.abierta)}` : ''}{n.propuesta.plazo ? `${n.propuesta.abierta ? ', con plazo' : ': plazo'} «${n.propuesta.plazo}»` : ''}.</p>}
        {!abierta && n.origen === 'correo' && !n.calculo?.segura && <p>No consta qué día se notificó: se cuenta desde que llegó el correo, así que el plazo de verdad puede acabar antes. Si ves la fecha en la sede, ponla aquí.</p>}
        <CamposPlazo cuenta={cuenta} tipo={n.tipo} carta={n.propuesta?.plazo} leida={n.origen === 'correo' && !/no ha podido leer/.test(n.detalle ?? '')} valor={p} alCambiar={setP} />
      </div>
      <div className="nbz-botones">
        <Boton variante="principal" disabled={ocupado || !plazoListo(p)} onClick={() => void hacer(() => ponerPlazo(n.id, p.sin ? null : p.hasta, p.origen, p.abierta)).then((ok) => { if (ok) setCambiando(false) })}>Guardar el plazo</Boton>
        {abierta && <Boton variante="fantasma" onClick={() => setCambiando(false)}>Dejarlo como está</Boton>}
      </div>
      {deQuien}
    </>
  )
}

interface Comun { cuenta: string; n: Notificacion; hacer: Hacer; ocupado: boolean }

/** 3 · Lo que falta y cómo conseguirlo. */
function Completar({ cuenta, n, hacer, ocupado, hoy }: Comun & { hoy: string }) {
  const r = useRespuesta(n), falta = queFalta(r.data), mensaje = pedirAlCliente(n, falta)
  if (r.isLoading) return <p className="nbz-nota">Leyendo…</p>
  if (!falta.length) return <><Titulo t={r.data?.lectura?.estado === 'lista' ? 'Sumied no ve que falte nada' : 'Reúne lo que pide la carta'} d="Si quieres añadir algún documento más, súbelo aquí." /><Documentos cuenta={cuenta} n={n} hacer={hacer} ocupado={ocupado} etiqueta="Subir lo que falta" /></>
  return (
    <>
      <Titulo t={falta.length === 1 ? 'Falta una cosa' : `Faltan ${falta.length} cosas`} d="Pídesela al cliente o súbela tú. Si no aparece, dilo en la contestación." />
      <ul className="ntc-falta" aria-label="Lo que falta">{falta.map((x, i) => <li key={i}>{x}</li>)}</ul>
      <section className="nbz-bloque" aria-label="Mensaje para el cliente">
        <h3>Mensaje para el cliente</h3>
        <p className="ntc-mensaje">{mensaje}</p>
        <div className="nbz-botones">
          <Boton disabled={ocupado} onClick={() => void hacer(async () => { await navigator.clipboard.writeText(mensaje); return 'Mensaje copiado. No se ha enviado.' })}>Copiar el mensaje</Boton>
          <Boton disabled={ocupado} onClick={() => void hacer(() => apuntarTarea(cuenta, n.party_id, `Pedir lo que falta · ${n.asunto} · ${n.cliente ?? ''}`, `Para contestar a ${n.organismo}${n.plazo_hasta ? ` antes del ${fecha(n.plazo_hasta)}` : ''}.`, falta, hoy))}>Apuntarme pedirlo</Boton>
        </div>
      </section>
      <Subir cuenta={cuenta} n={n} hacer={hacer} ocupado={ocupado} etiqueta="Lo tengo yo: subirlo" />
    </>
  )
}

/** 5 · Llevarla a la sede y guardar el justificante. */
function Presentar({ cuenta, n, hacer, ocupado }: Comun) {
  const r = useRespuesta(n).data, b = r?.respuesta?.borrador, s = sede(n.organismo)
  return (
    <>
      <Titulo t="Solo falta presentarla" d="Esto lo haces tú en la sede del organismo. Aquí tienes todo junto." />
      <ol className="ntc-presentar">
        <li><strong>Llévate la contestación y las facturas</strong>
          {b ? <div className="nbz-botones"><Boton disabled={ocupado} onClick={() => void hacer(async () => { await navigator.clipboard.writeText(b); return 'Contestación copiada.' })}>Copiar la contestación</Boton></div> : <p>No hay contestación guardada en Sumied: usa la que hayas escrito aparte.</p>}
          {r && <Bajar e={r.expediente} hacer={hacer} ocupado={ocupado} />}</li>
        <li><strong>Preséntala en la sede</strong>{n.referencia && <p>Con la referencia {n.referencia}.</p>}
          {s ? <div className="nbz-botones"><a className="s-boton" data-variante="secundario" href={s.enlace} target="_blank" rel="noreferrer">Abrir la sede de {s.nombre}</a></div> : <p>Entra en la sede de {n.organismo} escribiendo tú la dirección.</p>}</li>
        <li><strong>Guarda el justificante</strong><Subir cuenta={cuenta} n={n} hacer={hacer} ocupado={ocupado} etiqueta="Subir el justificante" /></li>
      </ol>
    </>
  )
}

/** Hecha: y la siguiente, sin volver a la lista. */
function Hecha({ n, hacer, ocupado, siguiente, abrir, ahora, cerrar, de, ver }: Props & { ver: () => void }) {
  return (
    <>
      <div className="ntc-chip"><Chip tono={ESTADO[n.estado].tono}>{ESTADO[n.estado].nombre}</Chip></div>
      <Titulo t={n.estado === 'contestada' ? 'Contestada' : 'Archivada sin contestar'} d={n.estado === 'contestada' ? `El ${fecha(n.contestada_at)}${n.plazo_hasta ? `; el plazo era el ${fecha(n.plazo_hasta)}` : ''}. Queda en la ficha del cliente.` : 'Ya no avisa. Sigue en «Cerradas» y en la ficha del cliente.'} />
      {siguiente ? <section className="nbz-bloque" aria-label="La siguiente"><h3>La siguiente</h3>
        <span className="nbz-dos"><strong>{siguiente.cliente ?? '¿De quién es?'}</strong><small>{siguiente.asunto} · {plazo(siguiente, ahora).texto}</small></span>
        <div className="nbz-botones"><Boton variante="principal" onClick={() => abrir(siguiente.id)}>Seguir con esta</Boton></div></section>
        : <div className="nbz-botones"><Boton onClick={cerrar}>Volver a {de}</Boton></div>}
      <div className="nbz-botones"><Boton variante="enlace" onClick={ver}>Ver lo que se comprobó</Boton><Boton variante="enlace" disabled={ocupado} onClick={() => void hacer(() => archivar(n.id, false))}>Recuperar</Boton></div>
    </>
  )
}
