// src/modules/conta/crm/clientes/ficha/alta/CuotaEnEspera.tsx
//
// En Cobros: la cuota de un presupuesto aceptado que aún no se cobra, y lo que ya ha pagado. Desaparece cuando entra en «Su tarifa»; lo que
// Sumied no puede poner solo se queda aquí, diciendo por qué.
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Tarjeta } from '@/modules/conta/crm/clientes/ficha/piezas'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { useAltas } from './api'
import { comoPago, euros, mesDe, type Alta } from './modelo'
import './alta.css'

function Una({ a }: { a: Alta }) {
  const cubre = a.cuota.every((l) => l.periodo === 'mes') ? 'su primer mes' : a.cuota.every((l) => l.periodo === 'anio') ? 'su primer año' : 'lo primero de cada servicio'
  const pago = comoPago(a), lineas = a.cuota_at ? a.cuota.filter((l) => l.modo === 'a_mano') : a.cuota
  return (
    <Tarjeta titulo={a.cuota_at ? 'Falta poner a mano' : 'Cuota en espera'} sub={`del presupuesto ${a.presupuesto.referencia}`} derecha={<Chip tono="ambar">{a.cuota_at ? 'Por poner' : 'No se cobra todavía'}</Chip>}>
      <ul className="f4-prox-lineas" aria-label={a.cuota_at ? 'Lo que hay que poner a mano' : 'Lo que se cobrará'}>
        {lineas.map((l, i) => (
          <li key={i}><span><span className="f4-prox-concepto">{l.nombre}</span><small>{l.modo === 'cuota' ? `Desde ${mesDe(l.desde)}, si hoy queda todo listo` : `Hay que ponerlo a mano. ${l.porque}`}</small></span>
            <b>{euros(l.importe)}{l.con_iva ? '' : ' + IVA'} {l.periodo === 'mes' ? 'al mes' : 'al año'}</b></li>
        ))}
      </ul>
      {!a.cuota_at && <p className="alta-pie">{a.cuota_fallo ?? (a.estado === 'identificado' ? 'Empieza en cuanto llegue el primer pago.' : 'Empieza cuando su identificación esté dada por buena y haya llegado el primer pago.')}{pago ? ` Ya ha pagado ${pago}, que cubre ${cubre}.` : ''}</p>}
    </Tarjeta>
  )
}

export default function CuotaEnEspera({ ctx }: { ctx: ContextoFicha }) {
  const q = useAltas(ctx.cuenta, ctx.partyId)
  const altas = (q.data ?? []).filter((a) => a.estado !== 'rechazado' && a.cuota.length > 0 && (!a.cuota_at || a.cuota.some((l) => l.modo === 'a_mano')))
  return <>{altas.map((a) => <Una key={a.id} a={a} />)}</>
}
