// El desplegable «Mes en que entra» de «Trabajo extra» y de «Añadir cargo» (useMesDelCobro).
import { mesLargo } from '@/modules/conta/crm/clientes/ficha/modeloNotas'
import type { MesDelCobro } from '@/modules/conta/crm/clientes/ficha/useMesDelCobro'

export default function ElegirMes({ mes, plazos = 1 }: { mes: MesDelCobro; plazos?: number }) {
  if (mes.error) return <p className="eq-error" role="alert">{mes.error.message}</p>
  if (!mes.calendario) return <p className="fc-tenue">Mirando en qué meses se puede cobrar…</p>
  const mal = mes.suyos.mal
  return (
    <>
      <div><label>{plazos > 1 ? 'Primer mes' : 'Mes en que entra'}{' '}
        <select className="fc-esc-caja" value={mes.primerMes ?? ''} onChange={(e) => mes.elegir(e.target.value)} aria-label="Mes en que entra">
          {mes.primerMes === null && <option value="">Elige…</option>}
          {mes.meses.map((m) => <option key={m.mes} value={m.mes} disabled={m.porque !== null}>{mesLargo(m.mes)}{m.porque ? ` · ${m.porque}` : ''}</option>)}
        </select>
      </label></div>
      {!mes.vale && (
        <p className="eq-error" role="alert">{mal ? `En ${mesLargo(mal.mes)} no puede entrar: ${mal.porque}. Elige otro mes.`
          : plazos > 1 ? 'No hay meses libres para cobrarlo así. Elige otro mes o menos plazos.' : 'No hay ningún mes libre para cobrarlo. Elige otro mes.'}</p>
      )}
    </>
  )
}
