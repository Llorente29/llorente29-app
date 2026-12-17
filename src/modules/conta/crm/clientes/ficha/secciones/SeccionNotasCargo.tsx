// C7b · «Notas de cargo» de la ficha (solo lectura): nota, mes, importe, estado, factura y lo que debe. La marca
// «Factura pendiente» sale en la fila; con más de un día hábil de retraso, también un aviso arriba.
import { Link } from 'react-router-dom'
import { rutaCobroGestoria } from '@/config/navegacion'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, TablaFicha, VacioConAccion } from '@/modules/conta/crm/clientes/ficha/piezas'
import { useNotasFicha } from '@/modules/conta/crm/clientes/ficha/datosNotasFicha'
import { deudaCent, estadoNota, facturaPendiente, facturaTarde, importeNota, mesLargo } from '@/modules/conta/crm/clientes/ficha/modeloNotas'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export default function SeccionNotasCargo({ ctx }: { ctx: ContextoFicha }) {
  const q = useNotasFicha(ctx.cuenta, ctx.partyId)
  const hoy = hoyEnMadrid(ctx.ahora)
  if (q.isLoading) return <Esqueleto filas={3} etiqueta="Cargando las notas de cargo…" />
  if (q.isError) return <p className="eq-error" role="alert">{(q.error as Error).message}</p>
  const notas = q.data ?? []
  if (notas.length === 0) return <VacioConAccion texto="Este cliente no tiene notas de cargo." />
  const tarde = notas.filter((n) => facturaTarde(n, hoy))
  const debe = deudaCent(notas)
  return (
    <>
      {tarde.length > 0 && (
        <p className="eq-error" role="alert">
          {tarde.length === 1 ? `La nota ${tarde[0].numero} está cobrada y lleva más de un día hábil sin factura.` : `${tarde.length} notas cobradas llevan más de un día hábil sin factura.`}
        </p>
      )}
      <TablaFicha etiqueta="Notas de cargo" filas={notas} clave={(n) => n.id} baja={(n) => n.estado === 'cancelado'}
        columnas={[
          { id: 'nota', titulo: 'Nota', tipo: 'texto', valor: (n) => n.numero },
          { id: 'mes', titulo: 'Mes', tipo: 'texto', valor: (n) => mesLargo(n.mes) },
          { id: 'importe', titulo: 'Importe', tipo: 'importe', valor: (n) => eur2(importeNota(n)) },
          { id: 'estado', titulo: 'Estado', tipo: 'chip', valor: (n) => estadoNota(n).texto, tono: (n) => estadoNota(n).tono },
          { id: 'factura', titulo: 'Factura', tipo: 'texto', valor: (n) => n.invoiceId ? 'Emitida' : facturaPendiente(n) ? <Chip tono={facturaTarde(n, hoy) ? 'rojo' : 'ambar'}>Factura pendiente</Chip> : '—' },
        ]} />
      <p className="fc-serv-detalle">
        {debe > 0 ? `Debe ahora ${eur2(debe)} en notas devueltas. ` : 'No debe nada en notas. '}
        <Link to={rutaCobroGestoria()}>Ver el Cuadre del cobro</Link>
      </p>
    </>
  )
}
