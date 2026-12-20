// src/modules/conta/crm/clientes/ficha/CuotaAprobada.tsx
//
// CUO2 · En «Así se le cobra»: el candado de la cuota del mes (aprobada, cambiada tras aprobar o sin aprobar), quién puede cambiarla y el
// «Historial de cambios» de sus cuotas. SOLO lee: conta_cuota_aprobacion_estado (función; estados por cliente), conta_linea y conta_gestoria_cambio (select, siempre por
// account_id; columnas comprobadas contra la migración g01, regla 40). Aprobar se hace en «Lo que se cobrará en el mes».
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { CONTA, rutaConta } from '@/config/navegacion'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'

interface Cambio { cuando: string; quien_name: string | null; accion: string; antes: Record<string, unknown> | null; despues: Record<string, unknown> | null }
interface Datos { estado: 'aprobada' | 'cambiada' | 'sin_aprobar'; aprobadores: string[]; por: string | null; cambios: Cambio[] }

async function leer(cuenta: string, partyId: string, empresa: string, mes: string): Promise<Datos | null> {
  const [v, l] = await Promise.all([
    rpc<{ estados: Record<string, string>; aprobadores: string[]; aprobacion: { por: string | null } | null; hay_aprobadores: boolean }>('conta_cuota_aprobacion_estado', { p_company: empresa, p_mes: mes }),
    tabla('conta_linea').select('id').eq('account_id', cuenta).eq('company_id', empresa).eq('party_id', partyId).eq('tipo', 'cuota').limit(200),
  ])
  if (l.error) throw new Error(mensaje('No se han podido leer sus cuotas', l.error))
  if (!v.hay_aprobadores) return null // el candado no rige en esta empresa: no se enseña nada
  const ids = ((l.data ?? []) as { id: string }[]).map((x) => x.id)
  const e = v.estados[partyId]
  const estado: Datos['estado'] = e === 'cambiada' ? 'cambiada' : e === 'aprobada' ? 'aprobada' : 'sin_aprobar'
  let cambios: Cambio[] = []
  if (ids.length) {
    const c = await tabla('conta_gestoria_cambio').select('cuando, quien_name, accion, antes, despues').eq('account_id', cuenta).in('registro_id', ids).order('cuando', { ascending: false }).limit(8)
    if (c.error) throw new Error(mensaje('No se ha podido leer el historial de cambios', c.error))
    cambios = (c.data ?? []) as Cambio[]
  }
  return { estado, aprobadores: v.aprobadores, por: v.aprobacion?.por ?? null, cambios }
}

export default function CuotaAprobada({ cuenta, partyId, empresaId, mes }: { cuenta: string; partyId: string; empresaId: string; mes: string }) {
  const q = useQuery({ queryKey: ['crm', cuenta, 'cuota-aprobada-cuo2', partyId, empresaId, mes], queryFn: () => leer(cuenta, partyId, empresaId, mes), staleTime: 60_000, retry: false })
  if (q.isLoading || q.isError || !q.data) return null
  const d = q.data
  return (
    <div className="fc-asi-candado" data-prueba="cuota-aprobada">
      <Chip tono={d.estado === 'aprobada' ? 'verde' : d.estado === 'cambiada' ? 'rojo' : 'gris'}>
        {d.estado === 'aprobada' ? '🔒 Cuota aprobada' : d.estado === 'cambiada' ? 'Cuota cambiada tras aprobar' : 'Cuota sin aprobar'}
      </Chip>
      <span className="fc-serv-detalle">
        {d.estado === 'aprobada' ? ` Importe y concepto solo los cambia: ${d.aprobadores.join(', ')}.`
          : d.estado === 'cambiada' ? ' Su nota no se numera, no se avisa ni se carga hasta que se vuelva a aprobar.' : ' Su nota no se numera, no se avisa ni se carga hasta que se apruebe (o ya no coincide con lo aprobado).'}
        {' '}<Link to={rutaConta(CONTA.rutas.cuotasDelMes)}>Ir a aprobar</Link>
      </span>
      {d.cambios.length > 0 && (
        <details>
          <summary>Historial de cambios ({d.cambios.length})</summary>
          <ul>
            {d.cambios.map((c, i) => (
              <li key={i}>{new Date(c.cuando).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })} · {c.quien_name ?? 'Sumied'} · {c.accion}
                {c.antes && c.despues && c.antes.importe_propio !== c.despues.importe_propio ? ` · importe ${String(c.antes.importe_propio ?? 'tarifa')} → ${String(c.despues.importe_propio ?? 'tarifa')}` : ''}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
