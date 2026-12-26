// src/modules/conta/crm/agentes/ParaHoyFiscal.tsx
//
// JUS1 · Lo que Justo tiene hoy para aprobar: modelos atrasados, modelos que vencen, notificaciones con el plazo encima y modelos con la tarea
// hecha y sin marcar. Se abre con él, sin preguntarle nada y sin gastar IA. No presenta nada: deja el trabajo en su sitio y a su hora.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { ddmm } from '@/modules/conta/facturacion/recibos/modelo'
import { Lote } from '@/modules/conta/crm/agentes/Lote'
import type { ModeloPendiente, TareaFiscal } from '@/modules/conta/crm/agentes/parteFiscal'
import { atenderNotificacion, crearTareaFiscal, leerParteFiscal, marcarPresentado } from '@/modules/conta/crm/agentes/parteFiscalDatos'

const Cliente = ({ id, nombre }: { id: string; nombre: string }) => <Link to={rutaConta(`crm/clientes/${id}`)}>{nombre}</Link>
const quien = (x: { para: string | null; para_nombre: string | null }) => (x.para ? ` · para ${x.para_nombre ?? 'quien lleva al cliente'}` : ' · no lo lleva nadie: la tarea será tuya')
const dia = (m: ModeloPendiente) => `${m.clave}, el ${ddmm(m.presentacion)}${m.preparada ? ' (ya preparado)' : ''}`
const cuantos = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`)

export function ParaHoyFiscal({ cuenta, yo, nombre }: { cuenta: string; yo: string | null; nombre: string }) {
  const hoy = hoyEnMadrid()
  // Como el de Clara: no se relee solo, y lo aprobado se queda a la vista con su resultado.
  const q = useQuery({ queryKey: ['agentes-parte-fiscal', cuenta, hoy], staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, retry: false, queryFn: () => leerParteFiscal(cuenta, hoy) })
  const [cambiado, setCambiado] = useState(false)
  const p = q.data, releer = () => setCambiado(true)
  const lote = (trabajo: 'fiscal.tarde' | 'fiscal.vencen', titulo: string, nota: string, xs: TareaFiscal[]) => xs.length > 0 && (
    <Lote trabajo={trabajo} titulo={titulo} nota={nota} boton={(n) => (n === 1 ? 'Crear la tarea' : `Crear las ${n} tareas`)}
      lineas={xs.map((x) => ({ clave: x.clave, nombre: x.cliente, cliente: <Cliente id={x.party_id} nombre={x.cliente} />, que: `${x.modelos.map(dia).join('; ')}${quien(x)}` }))}
      hacer={(k, solo) => crearTareaFiscal(cuenta, solo ? null : yo, xs.find((x) => x.clave === k)!)} alAcabar={releer} />
  )
  return (
    <section className="agt-parte" aria-label={`El parte de hoy de ${nombre}`}>
      <header><h2>Para hoy</h2>{p && <button type="button" className="agt-enlace" disabled={q.isFetching} onClick={() => { setCambiado(false); void q.refetch() }}>{q.isFetching ? 'Comprobando…' : cambiado ? 'Volver a mirar lo que queda' : 'Volver a mirar'}</button>}</header>
      {q.isPending && <p className="agt-nota" role="status">{nombre} está repasando los plazos de todos los clientes…</p>}
      {q.error && <p className="agt-aviso agt-mal" role="alert">{q.error.message.replace(/^conta_\w+: /, '')}</p>}
      {p && (
        <div key={q.dataUpdatedAt}>
          {p.clientes > 0 && p.sinModelos.length === p.clientes
            ? <p className="agt-nota">Ningún cliente tiene apuntado qué modelos presenta, así que {nombre} aún no puede vigilar sus plazos. Se apuntan en la ficha de cada cliente, en «Obligaciones».</p>
            : <p className="agt-nota">{p.enMarcha > 0 ? `${cuantos(p.enMarcha, 'modelo ya tiene', 'modelos ya tienen')} su tarea en marcha. ` : ''}
                {!p.atrasados.length && !p.vencen.length && !p.porMarcar.length && !p.notificaciones.length ? 'No hay modelos atrasados, ni nuevos que venzan en 30 días, ni notificaciones con el plazo encima.' : ''}</p>}
          {lote('fiscal.tarde', 'Modelos atrasados', 'Su plazo ha pasado y no constan como presentados. Cada cliente queda como tarea de quien lleva lo fiscal.', p.atrasados)}
          {p.notificaciones.length > 0 && (
            <Lote trabajo="fiscal.notificaciones" titulo="Notificaciones con el plazo encima" nota="Vencen en 10 días o menos y nadie tiene la tarea." boton={(n) => (n === 1 ? 'Crear la tarea' : `Crear las ${n} tareas`)}
              lineas={p.notificaciones.map((x) => ({ clave: x.id, nombre: x.cliente, cliente: <Cliente id={x.party_id} nombre={x.cliente} />, que: `${x.organismo}: ${x.asunto} · ${x.abierta ? 'contestar' : 'abrir'} hasta el ${ddmm(x.hasta)}${quien(x)}` }))}
              hacer={(k, solo) => atenderNotificacion(cuenta, solo ? null : yo, p.notificaciones.find((x) => x.id === k)!, hoy)} alAcabar={releer} />
          )}
          {lote('fiscal.vencen', 'Modelos que vencen en 30 días', 'Una tarea por cliente, con todos sus modelos y tres días laborables de margen.', p.vencen)}
          {p.porMarcar.length > 0 && (
            <Lote trabajo="fiscal.marcar" titulo="Tarea hecha y modelo sin marcar" nota="Marca solo los que se presentaron de verdad: se apuntan como presentados el día en que se cerró la tarea." boton={(n) => (n === 1 ? 'Marcarlo como presentado' : `Marcar los ${n} como presentados`)}
              sinMarcar={p.porMarcar.map((x) => x.clave)} pregunta={(ks) => (ks.size === 1 ? '¿Seguro que este modelo ya se presentó?' : `¿Seguro que estos ${ks.size} modelos ya se presentaron?`)}
              lineas={p.porMarcar.map((x) => ({ clave: x.clave, nombre: `${x.cliente}, ${x.modelo.clave}`, cliente: <Cliente id={x.party_id} nombre={x.cliente} />, que: `${x.modelo.clave} · la tarea se cerró el ${ddmm(x.el)}` }))}
              hacer={(k) => marcarPresentado(cuenta, p.porMarcar.find((x) => x.clave === k)!)} alAcabar={releer} />
          )}
          {p.sinModelos.length > 0 && (
            <details className="agt-mas"><summary>{cuantos(p.sinModelos.length, 'cliente', 'clientes')} de {p.clientes} sin modelos apuntados: sus plazos no se vigilan</summary>
              <ul>{p.sinModelos.map((x) => <li key={x.party_id}><Cliente id={x.party_id} nombre={x.cliente} /></li>)}</ul></details>
          )}
          {p.apartados.length > 0 && (
            <details className="agt-mas"><summary>{p.apartados.length === 1 ? '1 apartado: aún se está subiendo de ERP10' : `${p.apartados.length} apartados: aún se están subiendo de ERP10`}</summary>
              <ul>{p.apartados.map((x) => <li key={x.party_id}><Cliente id={x.party_id} nombre={x.cliente} /></li>)}</ul></details>
          )}
        </div>
      )}
    </section>
  )
}
