// La pestaña Cobros de la ficha: el próximo cobro y una línea por cada parte, que abre la ventana de cobros en el centro, encima de
// la ficha (cobrar/VentanaCobros.tsx). Aquí se lee; lo que se cambia, en la ventana, y al volver la ficha ya está al día.
// Las cifras salen del mismo sitio que las de arriba (cobrar/useResumenVentana.ts).
import { recibosDevueltos } from '@/modules/conta/crm/clientes/ficha/loQueDebe'
import { ChevronRight } from 'lucide-react'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Tarjeta } from '@/modules/conta/crm/clientes/ficha/piezas'
import ProximoCobro from '@/modules/conta/crm/clientes/ficha/cobrar/ProximoCobro'
import CuotaEnEspera from '@/modules/conta/crm/clientes/ficha/alta/CuotaEnEspera'
import { estadoCobros } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { useResumenVentana } from '@/modules/conta/crm/clientes/ficha/cobrar/useResumenVentana'
import { ZONAS, useVentanaCobros } from '@/modules/conta/crm/clientes/ficha/cobrar/ventana'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/cobrosFicha.css'

export default function SeccionCobros({ ctx }: { ctx: ContextoFicha }) {
  const { abrir } = useVentanaCobros()
  const r = useResumenVentana(ctx)
  const m = ctx.paga.data ?? null
  const estado = estadoCobros(m)
  return (
    <div className="fc-cobros">
      {estado?.tono === 'mal' && (
        <div className="fc-estado-cobros" role="status">
          <Chip tono="rojo">{estado.texto}</Chip>
          <span className="fc-estado-detalle">{m && recibosDevueltos(m).length > 0 ? `${recibosDevueltos(m).length} ${recibosDevueltos(m).length === 1 ? 'recibo devuelto' : 'recibos devueltos'} sin cobrar por otra vía` : 'Ningún recibo devuelto pendiente'}</span>
        </div>
      )}
      <CuotaEnEspera ctx={ctx} />
      <ProximoCobro ctx={ctx} alAnadir={() => abrir('puntuales', true)} alCambiarPrecio={() => abrir('cuota')} />
      <Tarjeta titulo="Todo lo de sus cobros" sinCuerpo>
        <ul className="f4-puertas">
          {ZONAS.map((z) => {
            const l = r.lineas[z.id]
            return <li key={z.id}><button type="button" aria-haspopup="dialog" onClick={() => abrir(z.id)}><b>{z.titulo}</b>{l && <span data-mal={l.mal ? 'si' : undefined}>{l.texto}</span>}<ChevronRight size={16} aria-hidden /></button></li>
          })}
        </ul>
      </Tarjeta>
    </div>
  )
}
