// src/modules/conta/notificaciones/cliente/EsDeVerdad.tsx
//
// VER1 · «¿Es de verdad?»: se pega el correo o el SMS que ha reenviado un cliente, Sumied dice qué ve y lo cruza con su buzón, y una persona
// decide. Los enlaces del mensaje se enseñan como texto, nunca para pulsar. La respuesta al cliente se copia: no se envía.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Boton, Campo, Chip, Dialogo, Fecha, Texto } from '@/modules/conta/diseno'
import type { Cliente } from '@/modules/conta/certificados/api'
import { leerDehu, type FilaDehu } from '@/modules/conta/certificados/firmas'
import { diaMadrid, fecha } from '@/modules/conta/certificados/modelo'
import { leerBuzon, type Hacer } from '../api'
import { CampoCliente } from '../piezas'
import { apuntarSospecha, borrarSospecha, decidir, leerSospechas, type Sospecha } from './api'
import { DICTAMEN, examinar, repetidas, respuesta } from './sospecha'
import './cliente.css'

const DECIDIDA = { falsa: { texto: 'Falsa', tono: 'falta' }, verdadera: { texto: 'Verdadera', tono: 'seguro' } } as const

export function EsDeVerdad({ cuenta, clientes, hacer, ocupado, cerrar }: { cuenta: string; clientes: readonly Cliente[]; hacer: Hacer; ocupado: boolean; cerrar: () => void }) {
  const qc = useQueryClient(), clave = ['cyn-sospechas', cuenta]
  const [party, setParty] = useState(''), [remitente, setRemitente] = useState(''), [texto, setTexto] = useState('')
  const [dia, setDia] = useState(() => diaMadrid(new Date()))
  const [viendo, setViendo] = useState<string | null>(null)
  const q = useQuery({ queryKey: clave, queryFn: () => leerSospechas(cuenta) })
  const dehu = useQuery({ queryKey: ['cyn-dehu', cuenta], queryFn: () => leerDehu(cuenta), staleTime: 60_000 })
  const filas = q.data?.filas ?? [], vista = filas.find((f) => f.id === viendo)
  const nombre = (id: string | null) => clientes.find((c) => c.party_id === id)?.nombre ?? 'Sin cliente'
  const releer = () => qc.invalidateQueries({ queryKey: clave })

  const mirar = () => void hacer(async () => {
    const buzon = party ? (await leerBuzon(cuenta, true)).filas.filter((f) => f.party_id === party) : []
    const d = examinar({ remitente, texto }, buzon)
    const id = await apuntarSospecha(cuenta, { party_id: party, recibido_el: dia, remitente, texto, ...d })
    await releer(); setViendo(id)
    return `${DICTAMEN[d.propuesta].titulo}. Falta que decidas tú.`
  })

  if (vista) {
    const d = DICTAMEN[vista.propuesta], otros = repetidas(filas, vista)
    return (
      <Dialogo lateral titulo="¿Es de verdad?" alCerrar={cerrar} acciones={<Boton onClick={() => setViendo(null)}>Mirar otra</Boton>}>
        <div className="nbz-chips"><Chip tono={d.tono}>{d.titulo}</Chip><span className="nbz-nota">{nombre(vista.party_id)} · {fecha(vista.recibido_el)}</span></div>
        <p className="nbz-asunto">{d.que}</p>
        {otros > 0 && <p className="nbz-falta">{otros === 1 ? 'Otro cliente ha traído uno' : `Otros ${otros} clientes han traído uno`} del mismo remitente: parece una campaña.</p>}
        {vista.senales.length > 0 && <ul className="ncl-senales" aria-label="Lo que ha visto Sumied">{vista.senales.map((s) => <li key={s.texto} data-peso={s.peso}>{s.texto}</li>)}</ul>}
        {vista.propuesta !== 'en_buzon' && <ComoMirarlo fila={dehu.data?.find((f) => f.party_id === vista.party_id)} />}
        <div className="nbz-bloque" data-destacado={vista.decision ? undefined : ''}>
          <h3>{vista.decision ? 'Lo que habéis decidido' : '¿Qué decides?'}</h3>
          {vista.decision && <div><Chip tono={DECIDIDA[vista.decision].tono}>{DECIDIDA[vista.decision].texto}</Chip></div>}
          <div className="nbz-botones">{(['falsa', 'verdadera'] as const).filter((x) => x !== vista.decision).map((x) => (
            <Boton key={x} disabled={ocupado} variante={vista.decision ? 'enlace' : 'secundario'} onClick={() => void hacer(() => decidir(vista.id, x)).then(releer)}>{vista.decision ? 'Cambiar a ' : 'Es '}{x}</Boton>))}</div>
          {vista.decision && <><p>{respuesta(vista.decision)}</p>
            <div className="nbz-botones"><Boton disabled={ocupado} onClick={() => void hacer(async () => { await navigator.clipboard.writeText(respuesta(vista.decision!)); return 'Respuesta copiada. No se ha enviado.' })}>Copiar la respuesta</Boton></div></>}
        </div>
        <Campo etiqueta="El mensaje">{(c) => <textarea {...c} readOnly className="s-control ncl-texto" data-corto="" value={`${vista.remitente ? `De: ${vista.remitente}\n\n` : ''}${vista.texto}`} />}</Campo>
        <div className="nbz-botones"><Boton variante="enlace" disabled={ocupado} onClick={() => void hacer(() => borrarSospecha(vista.id)).then((ok) => { if (ok) { setViendo(null); void releer() } })}>Borrar esta comprobación</Boton></div>
      </Dialogo>
    )
  }
  return (
    <Dialogo lateral titulo="¿Es de verdad?" alCerrar={cerrar} acciones={<Boton variante="principal" disabled={ocupado || !texto.trim() || !dia} onClick={mirar}>Mirar si es de verdad</Boton>}>
      <p className="nbz-nota">Pega el correo o el SMS que le ha llegado al cliente. No abras sus enlaces para copiarlos.</p>
      <CampoCliente clientes={clientes} elegido={party} alElegir={setParty} />
      <Campo etiqueta="Quién lo envía" ayuda="La dirección completa o el teléfono, si se ve.">{(c) => <Texto {...c} valor={remitente} alCambiar={setRemitente} maxLength={300} autoComplete="off" />}</Campo>
      <Campo etiqueta="Le llegó el">{(c) => <Fecha {...c} valor={dia} alCambiar={setDia} />}</Campo>
      <Campo etiqueta="Qué dice">{(c) => <textarea {...c} className="s-control ncl-texto" data-corto="" maxLength={8000} value={texto} onChange={(e) => setTexto(e.target.value)} />}</Campo>
      {q.isError && <p role="alert">{(q.error as Error).message}</p>}
      {filas.length > 0 && (
        <section className="nbz-bloque" aria-label="Las últimas">
          <h3>Las últimas</h3>
          <ul className="ncl-historial">{filas.map((f: Sospecha) => (
            <li key={f.id}><Boton variante="enlace" onClick={() => setViendo(f.id)}>{nombre(f.party_id)} · {fecha(f.recibido_el)}</Boton>
              <span>{f.decision ? <Chip tono={DECIDIDA[f.decision].tono}>{DECIDIDA[f.decision].texto}</Chip> : <Chip tono="duda">Por decidir</Chip>} {f.remitente}</span></li>))}</ul>
          {q.data!.total > filas.length && <p>Se ven las últimas {filas.length} de {q.data!.total.toLocaleString('es-ES')}.</p>}
        </section>)}
    </Dialogo>
  )
}

/** Hasta dónde llega Sumied con la DEHú de este cliente, y cómo mirarlo a mano. */
function ComoMirarlo({ fila }: { fila: FilaDehu | undefined }) {
  return (
    <div className="nbz-bloque">
      <h3>Cómo comprobarlo</h3>
      <p>{fila?.estado === 'firmada' && fila.correcta_at ? `Sumied miró la DEHú de este cliente el ${fecha(fila.correcta_at)}. Lo que estaba pendiente ese día está en el buzón; lo que ya se había abierto, no.`
        : 'Sumied todavía no puede mirar la DEHú de este cliente: falta su autorización o la primera consulta.'}</p>
      <p>Escribe tú la dirección, <strong>dehu.redsara.es</strong>, y busca ahí la notificación. No todos los organismos pasan por la DEHú: si no aparece, mira también en la sede del que firma el mensaje.</p>
    </div>
  )
}
