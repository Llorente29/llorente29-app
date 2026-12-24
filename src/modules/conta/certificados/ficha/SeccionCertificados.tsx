// FD15 · Sección «Certificados y notificaciones» (§4.13) de la ficha del cliente. Se ve en
// /conta/crm/clientes/<cliente> › «Certificados y notificaciones» (índice; «Ver como» Despacho o Fiscal). Solo lectura, por
// conta_cyn_ficha del módulo Certificados. Regla 7: cada fila sale siempre (sin dato, dice «Sin dato»), caducado en rojo y arriba.
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { useQuery } from '@tanstack/react-query'
import { Esqueleto, TablaFicha, Tarjeta, VacioConAccion, type ColumnaFicha } from '@/modules/conta/crm/clientes/ficha/piezas'
import { leerFicha } from '@/modules/conta/certificados/api'
import { filasEstado, resumenCyn, ultimasNotificaciones, type FilaEstado, type FilaNotificacion } from '@/modules/conta/certificados/ficha/modeloFicha'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const ESTADO: ColumnaFicha<FilaEstado>[] = [
  { id: 'que', titulo: 'Qué', tipo: 'texto', valor: (f) => <b>{f.que}</b> },
  { id: 'estado', titulo: 'Estado', tipo: 'chip', valor: (f) => f.estado, tono: (f) => f.tono },
  { id: 'dato', titulo: 'Dato', tipo: 'texto', valor: (f) => f.dato },
]
const NOTIFICACIONES: ColumnaFicha<FilaNotificacion>[] = [
  { id: 'cual', titulo: 'Notificación', tipo: 'texto', valor: (f) => <Link to={`${rutaConta('despacho/notificaciones')}?n=${f.id}`}><b>{f.titulo}</b></Link> },
  { id: 'estado', titulo: 'Estado', tipo: 'chip', valor: (f) => f.estado, tono: (f) => f.tono },
  { id: 'plazo', titulo: 'Plazo', tipo: 'texto', valor: (f) => f.plazo },
]

export default function SeccionCertificados({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, partyId } = ctx
  const q = useQuery({ queryKey: ['crm', cuenta, 'certificados', partyId], staleTime: 60_000, queryFn: () => leerFicha(cuenta, partyId) })
  const estado = useMemo(() => (q.data ? filasEstado(q.data, ctx.ahora) : []), [q.data, ctx.ahora])
  const notif = useMemo(() => (q.data ? ultimasNotificaciones(q.data, ctx.ahora) : null), [q.data, ctx.ahora])
  const enlace = <><Link className="eq-boton eq-boton-chico" to={rutaConta('despacho/notificaciones')}>Abrir Notificaciones</Link> <Link className="eq-boton eq-boton-chico" to={rutaConta('despacho/certificados')}>Abrir Certificados</Link></>

  if (q.isLoading) return <Tarjeta titulo="Certificados y notificaciones" etiqueta="Detalle de certificados"><Esqueleto filas={3} /></Tarjeta>
  if (q.isError) return <Tarjeta titulo="Certificados y notificaciones" etiqueta="Detalle de certificados"><div className="ftr-aviso" role="alert">No se ha podido leer: {(q.error as Error).message}</div></Tarjeta>
  const r = resumenCyn(estado, notif?.sinAbrir ?? 0)
  return (
    <Tarjeta titulo="Certificados y notificaciones" etiqueta="Detalle de certificados" sub={<span style={r.rojo ? { color: 'var(--rojo, #b42318)', fontWeight: 600 } : undefined}>{r.texto}</span>} derecha={enlace}>
      <TablaFicha etiqueta="Estado de certificados, vigilancia y apoderamiento" columnas={ESTADO} filas={estado} clave={(f) => f.id} />
      <h4 style={{ margin: '14px 0 6px', fontSize: 12.5 }}>Notificaciones recibidas{notif && notif.total > notif.filas.length ? ` · las últimas ${notif.filas.length} de ${notif.total}` : ''}</h4>
      {!notif || notif.filas.length === 0
        ? <VacioConAccion texto="Sin notificaciones recibidas de este cliente." />
        : <TablaFicha etiqueta="Últimas notificaciones recibidas" columnas={NOTIFICACIONES} filas={notif.filas} clave={(f) => f.id} />}
    </Tarjeta>
  )
}
