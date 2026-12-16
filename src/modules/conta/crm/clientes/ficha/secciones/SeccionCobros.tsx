// CRM27 · F1 · Sección «Cobros y facturas»: recibos, próximos cargos y cobrado por mes.
import { Recibos } from '@/modules/conta/crm/clientes/ficha/LoQuePaga'
import { cobradoPorMes, diaCorto } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { euros } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export default function SeccionCobros({ ctx }: { ctx: ContextoFicha }) {
  const meses = cobradoPorMes(ctx.paga.data?.cobros ?? [], 12)
  const cargos = ctx.resumen?.cargos ?? []
  return (
    <div className="fc-cobros">
      <section className="crm-tarjeta fc-panel" aria-label="Próximos cargos">
        <header className="fc-panel-cab"><b>Próximos cargos</b><span className="fc-tenue">{cargos.length}</span></header>
        {cargos.length === 0 && <p className="fc-tenue">Ningún cargo programado en GoCardless.</p>}
        <ul className="fc-lista">
          {cargos.map((c) => (
            <li key={c.gcId} className="fc-servicio-fila"><span>{diaCorto(c.fecha)}</span><span className="fc-servicio-nombre">{c.nombre}</span><span className="fc-der fc-importe">{euros(c.importe)}</span></li>
          ))}
        </ul>
      </section>
      <section className="crm-tarjeta fc-panel" aria-label="Cobrado por mes">
        <header className="fc-panel-cab"><b>Cobrado por mes</b><span className="fc-tenue">últimos 12 meses</span></header>
        {meses.length === 0 && <p className="fc-tenue">Sin cobros en los últimos 12 meses.</p>}
        <ul className="fc-lista">
          {[...meses].reverse().map((m) => (
            <li key={m.clave} className="fc-servicio-fila">
              <span>{m.etiqueta}</span>
              {m.devuelto > 0 && <span className="fc-rojo fc-tenue">{euros(m.devuelto)} devuelto</span>}
              <span className="fc-der fc-importe">{euros(m.cobrado)}</span>
            </li>
          ))}
        </ul>
      </section>
      <Recibos q={ctx.paga} />
    </div>
  )
}
