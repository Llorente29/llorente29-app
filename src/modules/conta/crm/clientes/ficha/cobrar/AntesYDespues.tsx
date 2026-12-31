// src/modules/conta/crm/clientes/ficha/cobrar/AntesYDespues.tsx
//
// El recibo de un mes, línea a línea, como está y como quedaría con el cambio que se está escribiendo. Se ve antes de guardar.
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { lineasConIva, type Comparacion, type ReciboDelMes } from '@/modules/conta/crm/clientes/ficha/cobrar/antesDespues'
import { mesEnPalabras } from '../../../../../../../supabase/functions/_shared/cobro/recibo'

const eur = (c: number | null | undefined) => (c == null ? '—' : eur2(c))
/** Sin líneas no se cobra nada: cero, no «no se sabe». */
const de = (r: ReciboDelMes, que: 'baseCent' | 'ivaCent' | 'retencionCent' | 'totalCent') => (r.cifras ? r.cifras[que] : r.lineas.length === 0 ? 0 : null)

export default function AntesYDespues({ c, soloGoCardless }: { c: Comparacion; soloGoCardless: boolean }) {
  const retencion = !!(c.antes.cifras?.retencionCent || c.despues.cifras?.retencionCent)
  const fila = (que: string, k: Parameters<typeof de>[1], signo = 1) => {
    const a = de(c.antes, k), d = de(c.despues, k)
    return <tr><th scope="row">{que}</th><td>{eur(a == null ? a : a * signo)}</td><td>{eur(d == null ? d : d * signo)}</td></tr>
  }
  const conIva = lineasConIva([c.antes, c.despues])
  const total = <tr className="f4-ayd-total"><th scope="row">Total</th><td>{eur(de(c.antes, 'totalCent'))}</td><td>{eur(de(c.despues, 'totalCent'))}</td></tr>
  const porque = c.despues.cifras || c.despues.lineas.length === 0 ? null : c.despues.porque
  return (
    <div className="f4-ayd" role="status">
      <table>
        <caption>{soloGoCardless ? 'Su cuota en Sumied, ' : 'Su recibo de '}{mesEnPalabras(c.mes)}</caption>
        <thead><tr><th scope="col">Concepto{conIva ? ', IVA incluido' : ''}</th><th scope="col">Ahora</th><th scope="col">Con el cambio</th></tr></thead>
        <tbody>{c.filas.map((f) => <tr key={f.clave} data-cambia={f.cambia ? 'si' : undefined}><th scope="row">{f.texto}</th><td>{eur(f.antes)}</td><td>{eur(f.despues)}</td></tr>)}</tbody>
        <tfoot>
          {conIva && total}
          {fila('Base', 'baseCent')}
          {fila('IVA', 'ivaCent')}
          {retencion && fila('Retención', 'retencionCent', -1)}
          {!conIva && total}
        </tfoot>
      </table>
      <p>
        {porque ? `Con el cambio no se podría cobrar: ${porque}`
          : c.difCent === null ? 'No se puede comparar con lo de ahora.'
          : c.difCent === 0 ? (soloGoCardless ? 'Su cuota en Sumied queda igual.' : 'Ese mes paga lo mismo.')
          : soloGoCardless ? <>Su cuota en Sumied {c.difCent > 0 ? 'sube' : 'baja'} <b>{eur2(Math.abs(c.difCent))}</b>.</>
          : <>Ese mes paga <b>{eur2(Math.abs(c.difCent))} {c.difCent > 0 ? 'más' : 'menos'}</b>.</>}
        {' '}{soloGoCardless ? 'Lo que le cobra GoCardless no cambia.' : 'Si el cobro de ese mes ya está aprobado, hay que volver a aprobarlo.'}
      </p>
    </div>
  )
}
