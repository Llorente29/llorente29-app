// src/modules/conta/crm/agentes/ParaHoyTramites.tsx
//
// GIL1 · Lo que Gil tiene hoy para aprobar: tareas que repartir (sin nadie, o de alguien que está fuera), papeles que volver a pedir y trámites
// parados. Se abre con él, sin preguntarle nada y sin gastar IA. Nada cambia ni sale hasta que una persona aprueba el lote.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { ddmm } from '@/modules/conta/facturacion/recibos/modelo'
import { Lote } from '@/modules/conta/crm/agentes/Lote'
import { empujar, leerParteTramites, repartir, volverAPedir } from '@/modules/conta/crm/agentes/parteTramitesDatos'

const Cliente = ({ id, nombre }: { id: string | null; nombre: string | null }) => (id ? <Link to={rutaConta(`crm/clientes/${id}`)}>{nombre}</Link> : null)
const Tarea = ({ id, titulo }: { id: string; titulo: string }) => <Link to={rutaConta(`crm/tareas?tarea=${id}`)}>{titulo}</Link>

export function ParaHoyTramites({ cuenta, yo, nombre }: { cuenta: string; yo: string | null; nombre: string }) {
  const hoy = hoyEnMadrid()
  // Como el de Clara: no se relee solo, y lo aprobado se queda a la vista con su resultado.
  const q = useQuery({ queryKey: ['agentes-parte-tramites', cuenta, hoy], staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, retry: false, queryFn: () => leerParteTramites(cuenta) })
  const [cambiado, setCambiado] = useState(false)
  const p = q.data, releer = () => setCambiado(true), vencidas = p?.vencidas.reduce((t, x) => t + x.cuantas, 0) ?? 0
  return (
    <section className="agt-parte" aria-label={`El parte de hoy de ${nombre}`}>
      <header><h2>Para hoy</h2>{p && <button type="button" className="agt-enlace" disabled={q.isFetching} onClick={() => { setCambiado(false); void q.refetch() }}>{q.isFetching ? 'Comprobando…' : cambiado ? 'Volver a mirar lo que queda' : 'Volver a mirar'}</button>}</header>
      {q.isPending && <p className="agt-nota" role="status">{nombre} está repasando las tareas y los trámites…</p>}
      {q.error && <p className="agt-aviso agt-mal" role="alert">{q.error.message.replace(/^conta_\w+: /, '')}</p>}
      {p && (
        <div key={q.dataUpdatedAt}>
          <p className="agt-nota">{vencidas ? `Hay ${vencidas === 1 ? '1 tarea vencida' : `${vencidas} tareas vencidas`}: ${p.vencidas.map((x) => `${x.persona ?? 'sin responsable'}, ${x.cuantas}`).join('; ')}. ` : 'No hay tareas vencidas. '}
            {vencidas > 0 && <Link to={rutaConta('crm/tareas')}>Ver las tareas</Link>}</p>
          {!p.repartir.length && !p.papeles.length && !p.parados.length && !p.sinSuplente.length && <p className="agt-nota">Hoy no hay nada que repartir, ni documentos que volver a pedir, ni trámites pasados de plazo.</p>}
          {p.repartir.length > 0 && (
            <Lote trabajo="tramites.repartir" titulo="Tareas que repartir" nota="A quien lleva al cliente, o al suplente si su responsable está fuera. A cada persona le llega su aviso." boton={(n) => (n === 1 ? 'Repartir la tarea' : `Repartir las ${n} tareas`)}
              lineas={p.repartir.map((x) => ({ clave: x.id, nombre: x.titulo, cliente: <Tarea id={x.id} titulo={x.titulo} />, que: <>{x.cliente && <><Cliente id={x.party_id} nombre={x.cliente} /> · </>}{x.porque}. Para {x.paraNombre}.</> }))}
              hacer={(k) => repartir(p.repartir.find((x) => x.id === k)!)} alAcabar={releer} />
          )}
          {p.papeles.length > 0 && (
            <Lote trabajo="tramites.documentos" titulo="Documentos que no han llegado" nota="Se les vuelve a escribir solo con lo que falta, y se recuerda otra vez el lunes que toque." boton={(n) => (n === 1 ? 'Volver a pedirlos' : `Volver a pedirlos a los ${n}`)}
              pregunta={(ks) => (ks.size === 1 ? `¿Escribir a ${p.papeles.find((x) => ks.has(x.id))!.cliente} para pedirle otra vez lo que falta?` : `¿Escribir a ${ks.size} clientes para pedirles otra vez lo que falta? Sale un correo a cada uno.`)}
              lineas={p.papeles.map((x) => ({ clave: x.id, nombre: x.cliente, cliente: <Cliente id={x.party_id} nombre={x.cliente} />, que: `Pedido el ${ddmm(x.pedido_el)} a ${x.para} · ${(x.faltan ?? x.requeridos).length === 1 ? '1 documento' : `${(x.faltan ?? x.requeridos).length} documentos`}` }))}
              hacer={(k) => volverAPedir(cuenta, p.papeles.find((x) => x.id === k)!, hoy)} alAcabar={releer} />
          )}
          {p.parados.length > 0 && (
            <Lote trabajo="tramites.parados" titulo="Trámites parados" nota="Llevan en su paso más días de los que admite. Al aprobarlo, cada uno queda como tarea de quien lo lleva, o tuya si no lo lleva nadie." boton={(n) => (n === 1 ? 'Crear la tarea' : `Crear las ${n} tareas`)}
              lineas={p.parados.map((x) => ({ clave: x.id, nombre: x.titulo, cliente: x.titulo, que: <>{x.cliente && x.cliente !== x.titulo && <><Cliente id={x.party_id} nombre={x.cliente} /> · </>}{x.dias} días en «{x.paso}», que admite {x.limite}{x.para_nombre ? ` · lo lleva ${x.para_nombre}` : ' · no lo lleva nadie'}</> }))}
              hacer={(k, solo) => empujar(cuenta, p.parados.find((x) => x.id === k)!, solo ? null : yo, hoy)} alAcabar={releer} />
          )}
          {p.sinSuplente.length > 0 && (
            <details className="agt-mas" open><summary>{p.sinSuplente.length === 1 ? '1 tarea vence con su responsable fuera y sin suplente' : `${p.sinSuplente.length} tareas vencen con su responsable fuera y sin suplente`}</summary>
              <ul>{p.sinSuplente.map((x) => <li key={x.id}><Tarea id={x.id} titulo={x.titulo} /> · {x.de} vuelve después del {ddmm(x.hasta)}{x.vence && ` · vence el ${ddmm(x.vence)}`}</li>)}</ul></details>
          )}
          {p.apartados.length > 0 && (
            <details className="agt-mas"><summary>{p.apartados.length === 1 ? '1 apartado: aún se está subiendo de ERP10' : `${p.apartados.length} apartados: aún se están subiendo de ERP10`}</summary>
              <ul>{p.apartados.map((x) => <li key={x.id}><Cliente id={x.party_id} nombre={x.cliente} /> · documentos pedidos el {ddmm(x.pedido_el)}</li>)}</ul></details>
          )}
        </div>
      )}
    </section>
  )
}
