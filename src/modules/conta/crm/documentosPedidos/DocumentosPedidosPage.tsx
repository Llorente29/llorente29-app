// src/modules/conta/crm/documentosPedidos/DocumentosPedidosPage.tsx
//
// RECL1 · «Documentos pedidos» (/conta/crm/documentos): quién debe documentos, qué le pasa a cada petición y los recordatorios que se mandan solos. Nacen
// APAGADOS; los enciende un administrador, que antes ve qué dicen y a cuántos les llegarían. Se pide desde la ficha del cliente y desde «Pedírselo al
// cliente». Regla 7: se ven todas las peticiones abiertas. Regla 8: cada botón dice lo que ha hecho o por qué no.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileClock } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Cabecera, Chip, MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import { rutaFichaCliente } from '@/modules/conta/crm/clientes/ficha/cobros'
import Tostada from '@/modules/conta/crm/tareas/Tostada'
import { useTostada } from '@/modules/conta/crm/tareas/useTostada'
import { comoHaIdo, cuantosClientes, leerAjuste, type Ajuste } from '@/modules/conta/renta/recordatorios/modelo'
import * as api from './api'
import { comoVa, cuantoFalta, diaEs, repartir, type Falta, type Pendientes, type PeticionAbierta } from './modelo'
import '@/modules/conta/crm/tareas/tareas.css'
import '@/modules/conta/crm/tareas/lista.css'
import './documentosPedidos.css'

type Hacer = (f: () => Promise<string>) => Promise<void>
const enDocumentos = (party: string) => `${rutaFichaCliente(party)}?s=documentos`

export default function DocumentosPedidosPage() {
  const { accountId: cuenta } = useCuentaConta()
  return <MarcoCrm actual="documentosPedidos">{cuenta ? <Pantalla key={cuenta} cuenta={cuenta} /> : <p className="ppd-nada">Cargando la cuenta…</p>}</MarcoCrm>
}

function Pantalla({ cuenta }: { cuenta: string }) {
  const qc = useQueryClient()
  const { tostada, decir, callar } = useTostada()
  const [ocupado, setOcupado] = useState(false)
  const [ahora] = useState(() => Date.now())
  const q = useQuery({ queryKey: api.clavePapeles(cuenta), queryFn: () => api.leer(cuenta) })
  const hacer: Hacer = async (f) => {
    setOcupado(true)
    try { decir(true, await f()) } catch (e) { decir(false, e instanceof Error ? e.message : String(e)) } finally {
      await Promise.all([api.clavePapeles(cuenta), ['crm', cuenta, 'documentos'], ['crm', 'tareas']].map((queryKey) => qc.invalidateQueries({ queryKey })))
      setOcupado(false)
    }
  }
  const d = q.data, r = d ? repartir(d) : null
  const fila = (p: PeticionAbierta) => <Peticion key={p.id} d={d!} p={p} ahora={ahora} ocupado={ocupado} hacer={hacer} />
  return (
    <>
      <Cabecera titulo="Documentos pedidos" sub="Lo que han de mandar los clientes y los recordatorios para que lo manden." />
      <div className="ppd">
        {q.isError && <div className="tar-aviso" data-tono="falta" role="alert">{(q.error as Error).message} <button type="button" className="tar-boton" onClick={() => void q.refetch()}>Reintentar</button></div>}
        {q.isPending && <p className="ppd-nada">Cargando los documentos pedidos…</p>}
        {d && r && <>
          <Ajustes key={`${d.encendido}-${d.cambiado_at}`} cuenta={cuenta} d={d} ocupado={ocupado} hacer={hacer} />
          {!d.peticiones.length && <Vacio icono={FileClock} titulo="Nadie te debe ningún documento">Para pedir algo, abre la ficha del cliente, ve a Documentos y pulsa «Pedir al cliente». <Link to={rutaConta('crm/clientes')}>Ir a los clientes</Link></Vacio>}
          {r.tuyas.length > 0 && <section aria-labelledby="ppd-tuyas"><h2 id="ppd-tuyas">Te toca a ti <small>{r.tuyas.length.toLocaleString('es-ES')}</small></h2><ul className="ppd-lista">{r.tuyas.map(fila)}</ul></section>}
          {r.deSumied.length > 0 && <section aria-labelledby="ppd-sumied"><h2 id="ppd-sumied">Lo reclama Sumied <small>{r.deSumied.length.toLocaleString('es-ES')}</small></h2><ul className="ppd-lista">{r.deSumied.map(fila)}</ul></section>}
          {d.hechos.length > 0 && <section aria-labelledby="ppd-hechos"><h2 id="ppd-hechos">Recordatorios enviados</h2><ul className="ppd-hechos">
            {d.hechos.map((x) => <li key={x.id}><Link to={enDocumentos(x.party_id)}>{x.nombre}</Link><span>{x.para}</span><span data-mal={x.estado === 'fallido'}>{comoHaIdo(x)} · {diaEs(x.at)}</span></li>)}</ul></section>}
        </>}
      </div>
      <div className="tar3-encima">{tostada && <Tostada tostada={tostada} cerrar={callar} />}</div>
    </>
  )
}

const CHIP = { contestado: ['azul', 'Ha contestado'], fallido: ['rojo', 'No ha salido'], agotado: ['ambar', 'No contesta'], parado: ['gris', 'Sin recordatorios'], esperando: ['gris', 'Esperando'] } as const

function Peticion({ d, p, ahora, ocupado, hacer }: { d: Pendientes; p: PeticionAbierta; ahora: number; ocupado: boolean; hacer: Hacer }) {
  const [dejando, setDejando] = useState(false)
  const [tono, etiqueta] = CHIP[p.estado]
  const recibido = (f: Falta) => void hacer(async () => (await api.recibido(f.clave)) ? `Recibido. Ya está todo lo de ${p.nombre}.` : `Recibido: ${f.nombre}.`)
  const sale = d.encendido && d.hay_correo
  return (
    <li className="ppd-fila" aria-label={p.nombre}>
      <div className="ppd-quien"><Link to={enDocumentos(p.party_id)}>{p.nombre}</Link><Chip tono={tono}>{etiqueta}</Chip><small>{cuantoFalta(p)} · pedido el {diaEs(p.creada_at)} a {p.para}</small></div>
      <ul className="ppd-faltan">{p.faltan.map((f) => <li key={f.clave}><span>{f.nombre}</span>
        {f.suelto ? <button type="button" className="tar-boton" disabled={ocupado} aria-label={`Recibido: ${f.nombre}`} onClick={() => recibido(f)}>Recibido</button>
          : <Link className="tar-boton" to={enDocumentos(p.party_id)} aria-label={`Guardar en su ficha: ${f.nombre}`}>Guardar en su ficha</Link>}</li>)}</ul>
      <p className="ppd-como">{comoVa(d, p, ahora)}</p>
      <div className="ppd-botones">
        {dejando ? <><span>¿Dejar de pedírselo?</span>
          <button type="button" className="tar-boton principal" disabled={ocupado} onClick={() => void hacer(async () => { await api.dejar(p.id); return `Ya no se le pide nada de esto a ${p.nombre}.` })}>Sí, dejar de pedirlo</button>
          <button type="button" className="tar-boton" onClick={() => setDejando(false)}>No</button></>
          : <>
            {p.estado === 'contestado' && p.conversacion_id && <Link className="tar-boton principal" to={rutaConta(`crm?conversacion=${p.conversacion_id}`)}>Ver lo que ha contestado</Link>}
            {p.estado !== 'esperando' && <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await api.reclamar(p.id, true); return sale ? `Se le volverá a recordar a ${p.nombre} a los ${d.a_los_dias} días.` : `Se le recordará a ${p.nombre} cuando enciendas los recordatorios.` })}>Volver a recordárselo</button>}
            {p.estado === 'esperando' && <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await api.reclamar(p.id, false); return `A ${p.nombre} no se le mandará ningún recordatorio.` })}>No recordárselo</button>}
            <button type="button" className="tar-boton" disabled={ocupado} onClick={() => setDejando(true)}>Ya no hace falta</button>
          </>}
      </div>
    </li>
  )
}

function Ajustes({ cuenta, d, ocupado, hacer }: { cuenta: string; d: Pendientes; ocupado: boolean; hacer: Hacer }) {
  const [b, setB] = useState<Record<keyof Ajuste, string>>({ a_los_dias: String(d.a_los_dias), cada_dias: String(d.cada_dias), veces: String(d.veces) })
  const [confirmar, setConfirmar] = useState(false)
  const leido = leerAjuste(b), ajuste = 'ajuste' in leido ? leido.ajuste : null
  const cambiado = !ajuste || ajuste.a_los_dias !== d.a_los_dias || ajuste.cada_dias !== d.cada_dias || ajuste.veces !== d.veces
  const nQ = useQuery({ queryKey: [...api.clavePapeles(cuenta), 'cuantos', ajuste], queryFn: () => api.cuantos(cuenta, ajuste!), enabled: !!ajuste && d.puedo_encender })
  const n = nQ.data ?? null
  const guardar = (encendido: boolean) => void hacer(async () => {
    await api.poner(cuenta, encendido, ajuste!, encendido ? n : null)
    if (encendido === d.encendido) return 'Guardados los días y las veces.'
    return encendido ? `Recordatorios encendidos.${n ? ` En el próximo reparto llega a ${cuantosClientes(n)}.` : ' Ahora mismo no le toca a nadie.'}` : 'Recordatorios apagados. No sale ninguno más.'
  })
  const cuadro = (k: keyof Ajuste, antes: string, despues: string) => <label>{antes}<input className="tar-input" inputMode="numeric" autoComplete="off" disabled={!d.puedo_encender} value={b[k]} onChange={(e) => { setB({ ...b, [k]: e.target.value }); setConfirmar(false) }} />{despues}</label>
  return (
    <section className="ppd-ajustes" aria-label="Recordatorios automáticos">
      <div className="ppd-estado"><h2>Recordatorios automáticos</h2><Chip tono={d.encendido ? 'verde' : 'gris'}>{d.encendido ? 'Encendidos' : 'Apagados'}</Chip>
        <p>{d.encendido ? 'Salen solos, los días laborables de 10 a 13. Paran cuando el cliente lo sube o contesta.' : 'No sale ningún correo solo. A los clientes solo les llega lo que mandáis vosotros.'}</p></div>
      <div className="ppd-dias">{cuadro('a_los_dias', 'El primero, a los', 'días')}{cuadro('cada_dias', 'Los siguientes, cada', 'días')}{cuadro('veces', 'Como mucho', 'veces')}</div>
      {'error' in leido && <div className="tar-aviso" data-tono="falta" role="alert">{leido.error}</div>}
      <details><summary>Ver el correo</summary><div className="ppd-correo"><b>{d.texto.asunto}</b><p>{d.texto.texto}</p></div></details>
      {!d.hay_correo && <div className="tar-aviso" data-tono="duda" role="status">No hay ningún correo conectado a Nexo: sin él no pueden salir.</div>}
      {!d.puedo_encender ? <p className="tar-gris">Los enciende y los cambia un administrador de Nexo.</p>
        : confirmar && ajuste ? <div className="ppd-botones" role="group" aria-label="Confirmar">
          <span>{n ? `En el próximo reparto llegará un correo a ${cuantosClientes(n)}. Después salen solos.` : 'Ahora no le toca a nadie. Después salen solos.'}</span>
          <button type="button" className="tar-boton principal" disabled={ocupado || n === null} onClick={() => guardar(true)}>Sí, encenderlos</button><button type="button" className="tar-boton" onClick={() => setConfirmar(false)}>No</button></div>
        : <div className="ppd-botones">
          {d.encendido ? <button type="button" className="tar-boton" disabled={ocupado || !ajuste} onClick={() => guardar(false)}>Apagarlos</button>
            : <button type="button" className="tar-boton principal" disabled={ocupado || !ajuste || n === null || !d.hay_correo} onClick={() => setConfirmar(true)}>Encenderlos…</button>}
          {cambiado && <button type="button" className="tar-boton" disabled={ocupado || !ajuste || (d.encendido && n === null)} onClick={() => guardar(d.encendido)}>Guardar los cambios</button>}
          {ajuste && n !== null && <span className="tar-gris">{d.encendido ? (n ? `Pendientes de salir: ${cuantosClientes(n)}.` : 'Hoy no le toca a nadie.') : `Si los enciendes ahora: ${n ? `sale un correo a ${cuantosClientes(n)}` : 'no le toca a nadie todavía'}.`}</span>}
        </div>}
      {nQ.isError && <p className="tar-error" role="alert">{(nQ.error as Error).message}</p>}
    </section>
  )
}
