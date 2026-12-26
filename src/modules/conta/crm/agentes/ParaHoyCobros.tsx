// src/modules/conta/crm/agentes/ParaHoyCobros.tsx
//
// CLA1 · Lo que Clara tiene hoy para aprobar: los avisos que tocan, los ingresos del banco que pagan una deuda y lo que necesita a una
// persona. Se abre con ella, sin preguntarle nada y sin gastar IA. Nada sale hasta que una persona aprueba el lote; se puede quitar a quien se
// quiera. Cada uno dice cómo ha acabado (regla 8) y un fallo no para a los demás, salvo que el correo se niegue a mandar más.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta, rutaRecibosCobros } from '@/config/navegacion'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { diaYHora } from '@/lib/fechas'
import { ddmm, euros } from '@/modules/conta/facturacion/recibos/modelo'
import { preguntaDeHoy, totalAPagar } from '@/modules/conta/facturacion/recibos/reclamar'
import { Lote } from '@/modules/conta/crm/agentes/Lote'
import { casarIngreso, encargar, leerParteCobros, mandarAviso, type ParteEmpresa } from '@/modules/conta/crm/agentes/parteCobrosDatos'

function Empresa({ e, cuenta, yo, hoy, tareas, sola, releer }: { e: ParteEmpresa; cuenta: string; yo: string | null; hoy: string; tareas: ReadonlyMap<string, string>; sola: boolean; releer: () => void }) {
  if (!e.parte) return <section><h3>{e.nombre}</h3><p className="agt-aviso agt-mal" role="alert">No he podido repasar los cobros de {e.nombre}: {e.error}</p></section>
  const p = e.parte, ficha = (f: { partyId: string | null; nombre: string }) => (f.partyId ? <Link to={rutaConta(`crm/clientes/${f.partyId}`)}>{f.nombre}</Link> : f.nombre)
  const sinTarea = p.personas.filter((x) => x.f.partyId && !tareas.has(x.f.partyId)), resto = p.personas.filter((x) => !sinTarea.includes(x))
  const nada = !p.avisos.length && !p.ingresos.length && !p.personas.length
  return (
    <section>
      {!sola && <h3>{e.nombre}</h3>}
      <p className="agt-nota">{p.deben ? `Deben ${p.deben === 1 ? '1 cliente' : `${p.deben} clientes`}, ${euros(p.debenCent)} en total.` : 'Hoy no debe nadie.'}{e.leido && ` GoCardless leído el ${diaYHora(e.leido)}.`}{nada && p.deben > 0 && ' Hoy no toca hacer nada: los avisos van en su plazo.'}</p>
      {p.ingresos.length > 0 && (
        <Lote trabajo="cobros.ingresos" parte={e.id} titulo="Ingresos del banco que pagan una deuda" nota="Son de ese cliente y pagan todo lo que debe. Al aprobarlos dejan de reclamarse." boton={(n) => (n === 1 ? 'Apuntar el cobro' : `Apuntar los ${n} cobros`)}
          lineas={p.ingresos.map((x) => ({ clave: x.f.clave, nombre: x.f.nombre, cliente: ficha(x.f), que: `Entró el ${ddmm(x.p.fecha)}${x.p.ordenante ? ` de ${x.p.ordenante}` : ''} · recibo ${x.f.numero}`, importe: euros(x.p.cent) }))}
          hacer={(k) => casarIngreso(e.id, p.ingresos.find((x) => x.f.clave === k)!)} alAcabar={releer} />
      )}
      {p.avisos.length > 0 && (
        <Lote trabajo="cobros.avisos" parte={e.id} titulo="Avisos de cobro que tocan hoy" sinMarcar={p.avisos.filter((x) => x.tipo === 'suspension').map((x) => x.f.clave)}
          nota={`Cada uno con el texto que le toca según las veces que se le ha avisado.${p.avisos.some((x) => x.tipo === 'suspension') ? ' Las suspensiones del servicio se marcan a mano.' : ''}`} boton={(n) => (n === 1 ? 'Enviar el aviso' : `Enviar los ${n} avisos`)}
          pregunta={(ks) => preguntaDeHoy(p.avisos.filter((x) => ks.has(x.f.clave)))}
          parado={e.reclamarSolo ? undefined : <>Los avisos a clientes están apagados en {e.nombre}. Los enciende un administrador en Ajustes, Pagos y TPV.</>}
          lineas={p.avisos.map((x) => ({ clave: x.f.clave, nombre: x.f.nombre, cliente: ficha(x.f), que: `${x.tipo === 'suspension' ? 'Suspensión del servicio' : `Aviso ${x.n}`} · recibo ${x.f.numero} · a ${x.f.correo}`, importe: euros(totalAPagar(x.f)) }))}
          hacer={(k) => mandarAviso(p.avisos.find((x) => x.f.clave === k)!)} alAcabar={releer} />
      )}
      {sinTarea.length > 0 && (
        <Lote trabajo="cobros.personas" parte={e.id} titulo="Necesitan a una persona" nota="Al aprobarlo, cada uno queda como tarea de quien lleva al cliente, o tuya si no lo lleva nadie." boton={(n) => (n === 1 ? 'Crear la tarea' : `Crear las ${n} tareas`)}
          lineas={sinTarea.map((x) => ({ clave: x.f.clave, nombre: x.f.nombre, cliente: ficha(x.f), que: `${x.porque}. ${x.propone}.`, importe: euros(totalAPagar(x.f)) }))}
          hacer={(k, solo) => encargar(cuenta, e.nombre, sinTarea.find((x) => x.f.clave === k)!, solo ? null : yo, hoy)} alAcabar={releer} />
      )}
      {resto.length > 0 && (
        <details className="agt-mas"><summary>{resto.length === 1 ? '1 más, ya con su tarea o sin ficha' : `${resto.length} más, ya con su tarea o sin ficha`}</summary>
          <ul>{resto.map((x) => <li key={x.f.clave}><b>{ficha(x.f)}</b> · {x.porque} · {euros(totalAPagar(x.f))}{x.f.partyId && tareas.has(x.f.partyId) ? <> · <Link to={rutaConta(`crm/tareas?tarea=${tareas.get(x.f.partyId)}`)}>Ver la tarea</Link></> : <> · <Link to={rutaRecibosCobros()}>Verlo en Recibos y cobros</Link></>}</li>)}</ul></details>
      )}
      {p.apartados.length > 0 && (
        <details className="agt-mas"><summary>{p.apartados.length === 1 ? '1 apartado: aún se está subiendo de ERP10' : `${p.apartados.length} apartados: aún se están subiendo de ERP10`}</summary>
          <ul>{p.apartados.map((f) => <li key={f.clave}><b>{ficha(f)}</b> · {euros(totalAPagar(f))}</li>)}</ul></details>
      )}
    </section>
  )
}

export function ParaHoyCobros({ cuenta, yo, nombre }: { cuenta: string; yo: string | null; nombre: string }) {
  const hoy = hoyEnMadrid()
  // Mientras se mira no se relee solo: lo aprobado se queda a la vista con su resultado hasta pulsar «Volver a mirar».
  const q = useQuery({ queryKey: ['agentes-parte-cobros', cuenta, hoy], staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, retry: false, queryFn: () => leerParteCobros(cuenta, hoy) })
  const [cambiado, setCambiado] = useState(false)
  return (
    <section className="agt-parte" aria-label={`El parte de hoy de ${nombre}`}>
      <header><h2>Para hoy</h2>{q.data && <button type="button" className="agt-enlace" disabled={q.isFetching} onClick={() => { setCambiado(false); void q.refetch() }}>{q.isFetching ? 'Comprobando…' : cambiado ? 'Volver a mirar lo que queda' : 'Volver a mirar'}</button>}</header>
      {q.isPending && <p className="agt-nota" role="status">{nombre} está repasando los cobros…</p>}
      {q.error && <p className="agt-aviso agt-mal" role="alert">{q.error.message.replace(/^conta_\w+: /, '')}</p>}
      {q.data && !q.data.empresas.length && <p className="agt-nota">Ninguna empresa del despacho tiene recibos de clientes en los últimos tres meses.</p>}
      {q.data?.empresas.map((e) => <Empresa key={`${e.id}:${q.dataUpdatedAt}`} e={e} cuenta={cuenta} yo={yo} hoy={hoy} tareas={q.data.tareas} sola={q.data.empresas.length === 1} releer={() => setCambiado(true)} />)}
    </section>
  )
}
