// src/modules/conta/crm/clientes/ficha/AsiSeCobra.tsx
//
// CB1 · La tarjeta «Así se le cobra», arriba de «Cobros y facturas»: una frase, los datos que la sostienen, la nota del mes y la
// comprobación del ciclo. CB3: cada fallo con arreglo de un clic lo lleva en su fila, y lo que se hizo se dice en la propia tarjeta.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, CircleAlert, TriangleAlert } from 'lucide-react'
import CuotaAprobada from '@/modules/conta/crm/clientes/ficha/CuotaAprobada'
import BotonesArreglo from '@/modules/conta/crm/clientes/ficha/BotonesArreglo'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, Tarjeta } from '@/modules/conta/crm/clientes/ficha/piezas'
import { useAsiSeCobra } from '@/modules/conta/crm/clientes/ficha/datosAsiSeCobra'
import { chipEstado, cuentaTapada, euros, frase, mesCorto, mesDelCiclo, nombreDelMes, tipoTexto, type FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const Dato = ({ k, children }: { k: string; children: React.ReactNode }) => <div><dt>{k}</dt><dd>{children}</dd></div>
const Vacio = ({ t }: { t: string }) => <span className="fc-serv-detalle">{t}</span>

function Ficha({ f, mes, cuenta, alHecho }: { f: FichaCobro; mes: string; cuenta: string; alHecho: (frase: string) => void }) {
  const chip = chipEstado(f, mes)
  const pag = f.pagador
  return (
    <Tarjeta titulo={`Así se le cobra · ${f.emite}`} sub={<Chip tono={chip.tono}>{chip.texto}</Chip>}>
      <p className="fc-asi-frase">{frase(f)}</p>
      <dl className="fc-cp fc-asi-datos">
        <Dato k="Emite">{f.emite}</Dato>
        <Dato k="Se factura a">{f.nombre}{f.nif ? ` · ${f.nif}` : ''}</Dato>
        <Dato k="Paga (GoCardless)">{pag?.nombre ? `${pag.nombre}${pag.nif ? ` · ${pag.nif}` : ''}` : <Vacio t="Sin pagador" />}</Dato>
        <Dato k="Cuenta y mandato">{pag ? <>{cuentaTapada(pag.cuenta_final) ?? 'Sin cuenta'} · {pag.mandato === 'active' ? 'firmado' : pag.mandato ?? 'sin mandato'}</> : <Vacio t="Sin mandato" />}</Dato>
        <Dato k="Día de cargo">{f.dia_cargo ? `${f.dia_cargo} de cada mes` : <Vacio t="Sin fijar" />}</Dato>
        <Dato k="Retención">{f.retencion ? `${f.retencion.toLocaleString('es-ES')} %` : 'No'}</Dato>
        <Dato k="Factura por correo a">{f.correo ?? <Vacio t="Sin correo" />}</Dato>
        <Dato k="Tipo de cliente">{f.tipo_dicho ? tipoTexto(f) : <Vacio t={f.tipo ? tipoTexto(f) : 'Sin decir'} />}</Dato>
      </dl>
      {f.empresa_id && <CuotaAprobada cuenta={cuenta} partyId={f.party_id} empresaId={f.empresa_id} mes={mes} />}
      {f.nota && (
        <table className="fc-tabla fc-asi-nota" aria-label={`Nota de ${mesCorto(mes)}`}>
          <caption>Nota de {mesCorto(mes)}</caption>
          <thead><tr><th>Concepto</th><th className="fc-c-importe">Base</th><th className="fc-c-importe">IVA</th><th className="fc-c-importe">Ret.</th><th className="fc-c-importe">Total</th></tr></thead>
          <tbody>
            {f.nota.lineas.map((l, i) => (
              <tr key={i}><td>{l.servicio}{l.detalle ? ` · ${l.detalle}` : ''}</td><td className="fc-c-importe">{euros(l.base_cent)}</td><td className="fc-c-importe">{euros(l.iva_cent)}</td><td className="fc-c-importe">{euros(l.ret_cent)}</td><td className="fc-c-importe">{euros(l.total_cent)}</td></tr>
            ))}
          </tbody>
          <tfoot><tr><td>A cobrar</td><td className="fc-c-importe">{euros(f.nota.base_cent)}</td><td className="fc-c-importe">{euros(f.nota.iva_cent)}</td><td className="fc-c-importe">{euros(f.nota.ret_cent)}</td><td className="fc-c-importe">{euros(f.nota.total_cent)}</td></tr></tfoot>
        </table>
      )}
      <h4 className="fc-asi-sub">Comprobación para el ciclo de {nombreDelMes(mes).split(' de ')[0]}</h4>
      <ul className="fc-asi-checks">
        {f.comprobaciones.map((c) => {
          const Icono = c.ok ? Check : c.nivel === 'aviso' ? TriangleAlert : CircleAlert
          return (
            <li key={c.clave} className={c.ok ? 'fc-asi-ok' : c.nivel === 'aviso' ? 'fc-asi-aviso' : 'fc-asi-frena'}>
              <Icono size={15} aria-hidden />
              <span>{c.titulo}{!c.ok && c.detalle && <small>{c.detalle}</small>}{!c.ok && c.arreglo && <small className="fc-asi-arreglo">Qué hacer: {c.arreglo}.</small>}
                <BotonesArreglo ficha={f} comprobacion={c} empresaId={f.empresa_id} mes={mes} alHecho={alHecho} /></span>
              <span className="sr-only">{c.ok ? 'Bien' : c.nivel === 'aviso' ? 'Aviso' : 'Frena'}</span>
            </li>
          )
        })}
      </ul>
    </Tarjeta>
  )
}

/** Una tarjeta por empresa que le factura (casi siempre una). Sin cuotas el mes del ciclo, no sale nada, salvo la frase de lo que se acaba de hacer. */
export default function AsiSeCobra({ ctx }: { ctx: ContextoFicha }) {
  const mes = mesDelCiclo(hoyEnMadrid(ctx.ahora))
  const q = useAsiSeCobra(ctx.cuenta, ctx.partyId, mes)
  const cliente = useQueryClient()
  const [hecho, setHecho] = useState<string | null>(null)
  // Un arreglo puede cambiar el cobro y las facturas de la ficha: se vuelve a leer todo lo del cliente.
  const alHecho = (frase: string) => { setHecho(frase); void cliente.invalidateQueries({ queryKey: ['crm', ctx.cuenta] }) }
  if (q.isLoading) return <Tarjeta titulo="Así se le cobra"><Esqueleto filas={4} etiqueta="Cargando cómo se le cobra…" /></Tarjeta>
  if (q.isError) return <p className="eq-error" role="alert">{(q.error as Error).message}</p>
  const aviso = hecho ? <p className="fc-asi-hecho" role="status">{hecho}</p> : null
  if (!q.data || q.data.length === 0) return hecho ? <Tarjeta titulo="Así se le cobra">{aviso}</Tarjeta> : null
  return <>{aviso}{q.data.map((f) => <Ficha key={f.party_id + f.emite} f={f} mes={mes} cuenta={ctx.cuenta ?? ''} alHecho={alHecho} />)}</>
}
