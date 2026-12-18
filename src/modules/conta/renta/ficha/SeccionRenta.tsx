// FD15 · Sección «Renta» (§4.12) de la ficha del cliente. Se ve en /conta/crm/clientes/<cliente> › «Renta» (índice de la
// izquierda; «Ver como» Renta o Despacho). Solo lectura: una fila por persona y ejercicio (la del cliente y la de sus
// socios y administradores). Regla 7: salen todas; sin ninguna, el estado vacío lo dice. «Hacer la renta» abre el módulo.
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Esqueleto, TablaFicha, Tarjeta, VacioConAccion, type ColumnaFicha } from '@/modules/conta/crm/clientes/ficha/piezas'
import { leerRentaDelCliente } from '@/modules/conta/renta/ficha/apiFicha'
import { ejercicioDeHoy, hayDelEjercicio, lineaEstado, ordenarRenta, papelDe, resumenRenta, textoResultado, tonoEstado, type FilaRentaFicha } from '@/modules/conta/renta/ficha/modeloFicha'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const COLUMNAS: ColumnaFicha<FilaRentaFicha>[] = [
  { id: 'quien', titulo: 'Quién', tipo: 'texto', valor: (f) => <><b>{f.quien}</b> <small>{papelDe(f.papel)}</small></> },
  { id: 'ejercicio', titulo: 'Ejercicio', tipo: 'texto', valor: (f) => f.ejercicio },
  { id: 'estado', titulo: 'Estado', tipo: 'chip', valor: (f) => lineaEstado(f), tono: (f) => tonoEstado(f.estado) },
  { id: 'resultado', titulo: 'Resultado', tipo: 'importe', valor: (f) => textoResultado(f.resultado_cents) },
]

export default function SeccionRenta({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, partyId } = ctx
  const q = useQuery({ queryKey: ['crm', cuenta, 'renta', partyId], staleTime: 60_000, queryFn: () => leerRentaDelCliente(cuenta, partyId) })
  const filas = useMemo(() => ordenarRenta(q.data ?? []), [q.data])
  const ejercicio = ejercicioDeHoy(ctx.ahora)
  const abrir = <Link className="eq-boton eq-boton-accion" to="/conta/renta">{`Hacer la renta ${ejercicio}`}</Link>

  if (q.isLoading) return <Tarjeta titulo="Renta" etiqueta="Rentas del cliente"><Esqueleto filas={3} /></Tarjeta>
  if (q.isError) return <Tarjeta titulo="Renta" etiqueta="Rentas del cliente"><div className="ftr-aviso" role="alert">No se ha podido leer la renta: {(q.error as Error).message}</div></Tarjeta>
  return (
    <Tarjeta titulo="Renta" etiqueta="Rentas del cliente" sub={resumenRenta(filas)} derecha={filas.length > 0 && !hayDelEjercicio(filas, ejercicio) ? abrir : undefined}>
      {filas.length === 0
        ? <VacioConAccion texto={`Sin rentas hechas por el despacho. Cuando se abra la de ${ejercicio}, saldrá aquí con su estado.`} accion={{ etiqueta: `Hacer la renta ${ejercicio}`, a: '/conta/renta' }} />
        : <TablaFicha etiqueta="Rentas del cliente y de sus socios y administradores" columnas={COLUMNAS} filas={filas} clave={(f) => f.declaracion_id} />}
    </Tarjeta>
  )
}
