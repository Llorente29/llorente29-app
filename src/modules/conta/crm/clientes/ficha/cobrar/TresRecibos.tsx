// src/modules/conta/crm/clientes/ficha/cobrar/TresRecibos.tsx
//
// Los tres próximos recibos de este cliente, concepto a concepto, con lo que hay puesto hoy: su cuota, los precios por meses y los
// cobros puntuales de cada mes. Se calcula con el mismo núcleo que prepara el cobro (antesDespues.ts); no guarda nada.
import { useMemo } from 'react'
import { Esqueleto, Tarjeta } from '@/modules/conta/crm/clientes/ficha/piezas'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { useQuienCobra } from '@/modules/conta/crm/clientes/ficha/cobrar/datosCobrar'
import { lineasConIva, proximosRecibos } from '@/modules/conta/crm/clientes/ficha/cobrar/antesDespues'
import { mesEnPalabras } from '../../../../../../../supabase/functions/_shared/cobro/recibo'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const soloMes = (m: string) => { const t = mesEnPalabras(m).replace(/ de \d{4}$/, ''); return t.charAt(0).toUpperCase() + t.slice(1) }

export default function TresRecibos({ ctx }: { ctx: ContextoFicha }) {
  const { empresa, mes, quien, catalogo } = useQuienCobra(ctx)
  const d = useMemo(() => (quien && mes ? proximosRecibos(quien, mes) : null), [quien, mes])
  if (catalogo.isError) return <Tarjeta titulo="Los tres próximos meses"><p className="eq-error" role="alert">{(catalogo.error as Error).message}</p></Tarjeta>
  if (!d) return !empresa && !ctx.paga.isLoading ? null : <Tarjeta titulo="Los tres próximos meses"><Esqueleto filas={4} etiqueta="Calculando sus próximos recibos…" /></Tarjeta>
  if (quien?.soloGoCardless) return <Tarjeta titulo="Los tres próximos meses"><p>A este cliente le cobra GoCardless con sus propias suscripciones, y sus cargos son los de arriba. Lo apuntado en Sumied no sirve para saber qué se le cobrará, y por eso no se enseña aquí.</p></Tarjeta>
  const conIva = lineasConIva(d.recibos)
  const porques = [...new Set(d.recibos.filter((r) => !r.cifras).map((r) => `${soloMes(r.mes)}: ${r.porque ?? 'sin recibo.'}`))]
  const pie = (que: string, k: 'baseCent' | 'ivaCent' | 'retencionCent' | 'totalCent', signo = 1) => (
    <tr className={k === 'totalCent' ? 'f4-ayd-total' : undefined}><th scope="row">{que}</th>{d.recibos.map((r) => <td key={r.mes}>{r.cifras ? eur2(r.cifras[k] * signo) : '—'}</td>)}</tr>
  )
  return (
    <Tarjeta titulo="Los tres próximos meses" sub="con lo que hay puesto hoy">
      <div className="f4-ayd f4-ayd-suelta">
        <table>
          <caption className="vc-oculto">Sus tres próximos recibos, por conceptos</caption>
          <thead><tr><th scope="col">Concepto{conIva ? ', IVA incluido' : ''}</th>{d.recibos.map((r) => <th key={r.mes} scope="col">{soloMes(r.mes)}</th>)}</tr></thead>
          <tbody>
            {d.conceptos.length === 0 && <tr><th scope="row">Nada que cobrar</th>{d.recibos.map((r) => <td key={r.mes}>—</td>)}</tr>}
            {d.conceptos.map((c) => <tr key={c.clave}><th scope="row">{c.texto}</th>{d.recibos.map((r) => { const l = r.lineas.find((x) => x.clave === c.clave); return <td key={r.mes}>{!l ? '—' : l.cent === null ? 'Sin precio' : eur2(l.cent)}</td> })}</tr>)}
          </tbody>
          <tfoot>{conIva && pie('Total', 'totalCent')}{pie('Base', 'baseCent')}{pie('IVA', 'ivaCent')}{d.recibos.some((r) => r.cifras?.retencionCent) && pie('Retención', 'retencionCent', -1)}{!conIva && pie('Total', 'totalCent')}</tfoot>
        </table>
        {porques.length > 0 && <p>{porques.join(' ')}</p>}
      </div>
    </Tarjeta>
  )
}
