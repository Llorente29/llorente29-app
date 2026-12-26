// src/modules/conta/crm/agentes/ParaHoyClientes.tsx
//
// ALM1 · Lo que Alma tiene hoy para aprobar: quién lleva a cada cliente, fichas a las que les faltan datos y clientes con los que hace tiempo
// que no se habla. Se abre con ella, sin preguntarle nada y sin gastar IA. Nada cambia ni sale hasta que una persona aprueba el lote.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { ddmm } from '@/modules/conta/facturacion/recibos/modelo'
import { nombreArea } from '@/modules/conta/crm/clientes/ficha/modeloResponsables'
import { Lote } from '@/modules/conta/crm/agentes/Lote'
import { DE_UNA_VEZ, datosQueFaltan, sinMarcar } from '@/modules/conta/crm/agentes/parteClientes'
import { aceptar, hablar, leerParteClientes, llamarPorDatos, pedirDatos } from '@/modules/conta/crm/agentes/parteClientesDatos'

const Cliente = ({ id, nombre }: { id: string; nombre: string }) => <Link to={rutaConta(`crm/clientes/${id}`)}>{nombre}</Link>
const quien = (x: { para: string | null; para_nombre: string | null }) => (x.para ? ` · para ${x.para_nombre ?? 'quien lleva al cliente'}` : ' · no lo lleva nadie: la tarea será tuya')
const marcados = (n: number) => (n > DE_UNA_VEZ ? ` Van marcados los ${DE_UNA_VEZ} que más pagan; los demás, si los marcas.` : '')
const crear = (n: number) => (n === 1 ? 'Crear la tarea' : `Crear las ${n} tareas`)

export function ParaHoyClientes({ cuenta, yo, nombre }: { cuenta: string; yo: string | null; nombre: string }) {
  const hoy = hoyEnMadrid()
  // Como el de Clara: no se relee solo, y lo aprobado se queda a la vista con su resultado.
  const q = useQuery({ queryKey: ['agentes-parte-clientes', cuenta, hoy], staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, retry: false, queryFn: () => leerParteClientes(cuenta) })
  const [cambiado, setCambiado] = useState(false)
  const p = q.data, releer = () => setCambiado(true)
  return (
    <section className="agt-parte" aria-label={`El parte de hoy de ${nombre}`}>
      <header><h2>Para hoy</h2>{p && <button type="button" className="agt-enlace" disabled={q.isFetching} onClick={() => { setCambiado(false); void q.refetch() }}>{q.isFetching ? 'Comprobando…' : cambiado ? 'Volver a mirar lo que queda' : 'Volver a mirar'}</button>}</header>
      {q.isPending && <p className="agt-nota" role="status">{nombre} está repasando las fichas de todos los clientes…</p>}
      {q.error && <p className="agt-aviso agt-mal" role="alert">{q.error.message.replace(/^conta_\w+: /, '')}</p>}
      {p && (
        <div key={q.dataUpdatedAt}>
          <p className="agt-nota">{p.activos === 1 ? '1 cliente activo' : `${p.activos} clientes activos`}.{p.en_marcha > 0 && ` ${p.en_marcha === 1 ? '1 ya tiene' : `${p.en_marcha} ya tienen`} su tarea en marcha.`}{p.sin_contactos > 0 && ` De ${p.sin_contactos} no hay ningún contacto apuntado en Nexo: no se sabe cuándo se habló por última vez.`}
            {!p.propuestas.length && !p.pedir.length && !p.llamar.length && !p.callados.length && !p.sin_responsable.length && !p.duplicados.length && ' Hoy no hay fichas que completar ni clientes sin atender.'}</p>
          {p.propuestas.length > 0 && (
            <Lote trabajo="clientes.responsables" titulo="Quién lleva a cada cliente" nota="Es lo que decían sus fichas. Al aceptarlo, sus tareas y avisos van a esa persona." boton={(n) => (n === 1 ? 'Aceptar' : `Aceptar los ${n}`)}
              lineas={p.propuestas.map((x) => ({ clave: x.id, nombre: `${x.cliente}, ${nombreArea(x.area)}`, cliente: <Cliente id={x.party_id} nombre={x.cliente} />, que: `${nombreArea(x.area)}: ${x.para_nombre ?? 'sin nombre'}` }))}
              hacer={(k) => aceptar(cuenta, p.propuestas.find((x) => x.id === k)!)} alAcabar={releer} />
          )}
          {p.pedir.length > 0 && (
            <Lote trabajo="clientes.datos" titulo="Datos que pedir por correo" nota={`Se les escribe con lo que falta y queda una tarea para revisar la respuesta el lunes.${marcados(p.pedir.length)}`} boton={(n) => (n === 1 ? 'Pedírselos' : `Pedírselos a los ${n}`)}
              sinMarcar={sinMarcar(p.pedir.map((x) => x.party_id))}
              pregunta={(ks) => (ks.size === 1 ? `¿Escribir a ${p.pedir.find((x) => ks.has(x.party_id))!.cliente} para pedirle lo que falta en su ficha?` : `¿Escribir a ${ks.size} clientes para pedirles lo que falta en su ficha? Sale un correo a cada uno.`)}
              lineas={p.pedir.map((x) => ({ clave: x.party_id, nombre: x.cliente, cliente: <Cliente id={x.party_id} nombre={x.cliente} />, que: `Falta ${datosQueFaltan(x.faltan)} · a ${x.correo}` }))}
              hacer={(k) => pedirDatos(cuenta, yo, p.pedir.find((x) => x.party_id === k)!, hoy)} alAcabar={releer} />
          )}
          {p.llamar.length > 0 && (
            <Lote trabajo="clientes.llamar" titulo="Datos que pedir por teléfono" nota={`No tienen un correo al que escribirles. Cada uno queda como tarea de quien lo lleva.${marcados(p.llamar.length)}`} boton={crear} sinMarcar={sinMarcar(p.llamar.map((x) => x.party_id))}
              lineas={p.llamar.map((x) => ({ clave: x.party_id, nombre: x.cliente, cliente: <Cliente id={x.party_id} nombre={x.cliente} />, que: `Falta ${datosQueFaltan(x.faltan)}${quien(x)}` }))}
              hacer={(k, solo) => llamarPorDatos(cuenta, solo ? null : yo, p.llamar.find((x) => x.party_id === k)!, hoy)} alAcabar={releer} />
          )}
          {p.callados.length > 0 && (
            <Lote trabajo="clientes.callados" titulo="Más de 90 días sin hablar" nota={`Clientes activos sin un correo, un WhatsApp ni una llamada apuntada en ese tiempo.${marcados(p.callados.length)}`} boton={crear} sinMarcar={sinMarcar(p.callados.map((x) => x.party_id))}
              lineas={p.callados.map((x) => ({ clave: x.party_id, nombre: x.cliente, cliente: <Cliente id={x.party_id} nombre={x.cliente} />, que: `Último contacto, el ${ddmm(x.ultimo)}/${x.ultimo.slice(0, 4)}${quien(x)}` }))}
              hacer={(k, solo) => hablar(cuenta, solo ? null : yo, p.callados.find((x) => x.party_id === k)!, hoy)} alAcabar={releer} />
          )}
          {p.sin_responsable.length > 0 && (
            <details className="agt-mas"><summary>{p.sin_responsable.length === 1 ? '1 cliente activo no lo lleva nadie' : `${p.sin_responsable.length} clientes activos no los lleva nadie`}: se decide en su ficha</summary>
              <ul>{p.sin_responsable.map((x) => <li key={x.party_id}><Cliente id={x.party_id} nombre={x.cliente} /></li>)}</ul></details>
          )}
          {p.duplicados.length > 0 && (
            <details className="agt-mas"><summary>{p.duplicados.length === 1 ? '1 pareja de fichas parece repetida' : `${p.duplicados.length} parejas de fichas parecen repetidas`}</summary>
              <p className="agt-nota"><Link to={rutaConta('crm/clientes/duplicados')}>Unirlas o separarlas</Link></p>
              <ul>{p.duplicados.map((x) => <li key={x.id}>{x.a} y {x.b}{!x.seguro && ' · con dudas'}</li>)}</ul></details>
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
