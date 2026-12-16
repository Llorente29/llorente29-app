// CRM27 · F1 · Sección «Cobros y facturas»: recibos, próximos cargos y cobrado por mes. FD1: con la piel común (Tarjeta, TablaFicha,
// VacioConAccion, Esqueleto), sin datos nuevos.
import { Recibos } from '@/modules/conta/crm/clientes/ficha/LoQuePaga'
import { cobradoPorMes, diaCorto } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { Esqueleto, Tarjeta, TablaFicha, VacioConAccion } from '@/modules/conta/crm/clientes/ficha/piezas'
import { euros } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export default function SeccionCobros({ ctx }: { ctx: ContextoFicha }) {
  const meses = [...cobradoPorMes(ctx.paga.data?.cobros ?? [], 12)].reverse()
  const cargos = ctx.resumen?.cargos ?? []
  const cargando = !ctx.cobros && ctx.paga.isLoading
  return (
    <div className="fc-cobros">
      <Tarjeta titulo="Próximos cargos" sub={cargos.length} sinCuerpo={cargos.length > 0}>
        {cargando ? <Esqueleto filas={2} etiqueta="Cargando los próximos cargos…" />
          : cargos.length === 0 ? <VacioConAccion texto="Ningún cargo programado en GoCardless." />
          : <TablaFicha etiqueta="Próximos cargos" filas={cargos} clave={(c) => c.gcId}
              columnas={[
                { id: 'fecha', titulo: 'Fecha', tipo: 'fecha', valor: (c) => diaCorto(c.fecha) },
                { id: 'nombre', titulo: 'Concepto', tipo: 'texto', valor: (c) => c.nombre },
                { id: 'importe', titulo: 'Importe', tipo: 'importe', valor: (c) => euros(c.importe) },
              ]} />}
      </Tarjeta>
      <Tarjeta titulo="Cobrado por mes" sub="últimos 12 meses" sinCuerpo={meses.length > 0}>
        {cargando ? <Esqueleto filas={3} etiqueta="Cargando lo cobrado…" />
          : meses.length === 0 ? <VacioConAccion texto="Sin cobros en los últimos 12 meses." />
          : <TablaFicha etiqueta="Cobrado por mes" filas={meses} clave={(m) => m.clave} limite={12}
              columnas={[
                { id: 'mes', titulo: 'Mes', tipo: 'texto', valor: (m) => m.etiqueta },
                { id: 'devuelto', titulo: 'Devuelto', tipo: 'importe', valor: (m) => (m.devuelto > 0 ? <span className="fc-rojo">{euros(m.devuelto)}</span> : null) },
                { id: 'cobrado', titulo: 'Cobrado', tipo: 'importe', valor: (m) => euros(m.cobrado) },
              ]} />}
      </Tarjeta>
      <Recibos q={ctx.paga} />
    </div>
  )
}
