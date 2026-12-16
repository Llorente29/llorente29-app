// src/modules/conta/facturacion/recibos/DeudaAnteriorDialogo.tsx
//
// DA1 (16/12) · El diálogo «Deuda anterior» de «Recibos y cobros»: la lista de la empresa (lo que se debe, lo cobrado y
// lo quitado) y apuntar una nueva (cliente, concepto, de cuándo, importe y, si la tiene, su factura de ERP10). Cada
// botón confirma en pantalla con contenido (regla 8). Lo que se calcula está en deudaAnterior.ts.

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, History, Info, Plus, Search } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { euros, fechaLarga } from './modelo'
import {
  DEUDA_HASTA, buscarClientes, deshacerCobro, deudaCobrada, estadoDeuda, faltaParaGuardar, guardarDeuda, leerDeuda, quitarDeuda, totalDebe,
  type ClienteDeuda, type DeudaAnterior, type ListaDeuda,
} from './deudaAnterior'

const VACIO = { cliente: null as ClienteDeuda | null, buscar: '', concepto: '', origen: '', importe: '', factura: '', nota: '' }
const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`

export default function DeudaAnteriorDialogo({ empresa, cerrar }: { empresa: string; cerrar: (cambio: boolean) => void }) {
  const hoy = hoyEnMadrid()
  const [lista, setLista] = useState<ListaDeuda | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [cambio, setCambio] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [nueva, setNueva] = useState<typeof VACIO | null>(null)
  const [cobro, setCobro] = useState<{ d: DeudaAnterior; via: 'transferencia' | 'efectivo'; fecha: string; nota: string } | null>(null)
  const [quitar, setQuitar] = useState<{ d: DeudaAnterior; motivo: string } | null>(null)

  const leer = () => leerDeuda(empresa).then(setLista, (e: unknown) => setFallo(e instanceof Error ? e.message : String(e)))
  useEffect(() => { void leer() }, [empresa]) // eslint-disable-line react-hooks/exhaustive-deps

  const candidatos = useMemo(() => (nueva && !nueva.cliente && lista ? buscarClientes(lista.clientes, nueva.buscar) : []), [nueva, lista])
  const falta = nueva ? faltaParaGuardar({ cliente: nueva.cliente?.id ?? null, concepto: nueva.concepto, origen: nueva.origen, importe: nueva.importe }) : null
  const debe = lista ? totalDebe(lista.deudas) : 0

  async function hacer(accion: () => Promise<string>, despues: () => void) {
    setGuardando(true); setFallo(null); setHecho(null)
    try {
      setHecho(await accion())
      setCambio(true)
      despues()
      await leer()
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e))
    } finally { setGuardando(false) }
  }

  return (
    <>
      <div className="velo" onClick={() => !guardando && cerrar(cambio)} />
      <div className="dlg dlg-deuda" role="dialog" aria-modal="true" aria-label="Deuda anterior" data-deuda-anterior="">
        <header>
          <History aria-hidden="true" />
          <h2>Deuda anterior a noviembre</h2>
          {lista && <span className="nchip" data-deuda-total="">{debe > 0 ? `Deben ${euros(debe)}` : 'Nada pendiente'}</span>}
        </header>
        <div className="dlg-c">
          <p className="otro">Lo que un cliente debe de antes del 01/11/2026 (meses que Sumied no tiene, un impuesto, un IRPF…). Se suma a lo devuelto en «Te deben», en el informe y en sus avisos, hasta que se cobra.</p>
          {hecho && <p className="bien" role="status"><CheckCircle2 aria-hidden="true" />{hecho}</p>}
          {fallo && <p className="fallo" role="alert"><AlertTriangle aria-hidden="true" />{fallo}</p>}

          {nueva ? (
            <div className="da-form" data-deuda-nueva="">
              <h3>Apuntar deuda anterior</h3>
              <div className="da-campo">
                <label htmlFor="da-cliente">Cliente</label>
                {nueva.cliente ? (
                  <div className="da-elegido"><b>{nueva.cliente.nombre}</b>{nueva.cliente.nif ? <span className="mono"> · {nueva.cliente.nif}</span> : null}
                    <button type="button" className="lk" onClick={() => setNueva({ ...nueva, cliente: null })}>Cambiar</button></div>
                ) : (
                  <>
                    <div className="in buscar"><input id="da-cliente" placeholder="Nombre o NIF" value={nueva.buscar} autoFocus onChange={(e) => setNueva({ ...nueva, buscar: e.target.value })} /><span className="lupa"><Search aria-hidden="true" /></span></div>
                    {candidatos.length > 0 && (
                      <div className="da-cands" role="listbox" aria-label="Clientes">
                        {candidatos.map((c) => <button type="button" role="option" aria-selected={false} key={c.id} onClick={() => setNueva({ ...nueva, cliente: c })}>{c.nombre}{c.nif ? <span className="mono"> · {c.nif}</span> : null}</button>)}
                      </div>
                    )}
                    {nueva.buscar.trim() && !candidatos.length && <p className="otro">Ningún cliente de esta empresa se llama así.</p>}
                  </>
                )}
              </div>
              <div className="da-fila">
                <div className="da-campo ancho"><label htmlFor="da-concepto">Concepto</label><div className="in"><input id="da-concepto" maxLength={200} placeholder="Cuotas de julio a octubre, Impuesto de Sociedades 2024…" value={nueva.concepto} onChange={(e) => setNueva({ ...nueva, concepto: e.target.value })} /></div></div>
                <div className="da-campo"><label htmlFor="da-origen">De cuándo</label><div className="in"><input id="da-origen" className="mono" type="date" max="2026-10-31" value={nueva.origen} onChange={(e) => setNueva({ ...nueva, origen: e.target.value })} /></div></div>
                <div className="da-campo"><label htmlFor="da-importe">Importe (€)</label><div className="in"><input id="da-importe" className="mono" inputMode="decimal" placeholder="0,00" value={nueva.importe} onChange={(e) => setNueva({ ...nueva, importe: e.target.value })} /></div></div>
              </div>
              <div className="da-fila">
                <div className="da-campo"><label htmlFor="da-factura">Factura de ERP10 (si la hay)</label><div className="in"><input id="da-factura" className="mono" maxLength={40} placeholder="1/364" value={nueva.factura} onChange={(e) => setNueva({ ...nueva, factura: e.target.value })} /></div></div>
                <div className="da-campo ancho"><label htmlFor="da-nota">Nota</label><div className="in"><input id="da-nota" maxLength={500} value={nueva.nota} onChange={(e) => setNueva({ ...nueva, nota: e.target.value })} /></div></div>
              </div>
              {falta && (nueva.concepto || nueva.importe || nueva.origen) ? <p className="otro" data-falta="">{falta}</p> : null}
              <div className="da-botones">
                <button type="button" className="btn" onClick={() => setNueva(null)} disabled={guardando}>Cancelar</button>
                <button type="button" className="prim" disabled={guardando || !!falta}
                  onClick={() => nueva.cliente && void hacer(() => guardarDeuda(empresa, { ...nueva, cliente: nueva.cliente!.id }), () => setNueva(null))}>{guardando ? 'Guardando…' : 'Apuntar la deuda'}</button>
              </div>
            </div>
          ) : (
            <p><button type="button" className="btn" onClick={() => { setHecho(null); setNueva({ ...VACIO }) }} data-deuda-anadir=""><Plus aria-hidden="true" />Apuntar deuda anterior</button></p>
          )}

          {cobro && (
            <div className="da-form" data-deuda-cobro="">
              <h3>Cobrada · {cobro.d.cliente} · {euros(cobro.d.cent)}</h3>
              <div className="da-fila">
                <div className="da-campo"><label htmlFor="da-via">Cómo</label><div className="in"><select id="da-via" value={cobro.via} onChange={(e) => setCobro({ ...cobro, via: e.target.value as 'transferencia' | 'efectivo' })}><option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option></select></div></div>
                <div className="da-campo"><label htmlFor="da-fecha">Qué día</label><div className="in"><input id="da-fecha" className="mono" type="date" max={hoy} value={cobro.fecha} onChange={(e) => setCobro({ ...cobro, fecha: e.target.value })} /></div></div>
                <div className="da-campo ancho"><label htmlFor="da-cnota">Nota</label><div className="in"><input id="da-cnota" value={cobro.nota} onChange={(e) => setCobro({ ...cobro, nota: e.target.value })} /></div></div>
              </div>
              <p className="otro">No hace factura: la de su día está en ERP10. Deja de reclamarse y de contar en «Te deben».</p>
              <div className="da-botones">
                <button type="button" className="btn" onClick={() => setCobro(null)} disabled={guardando}>Cancelar</button>
                <button type="button" className="prim" disabled={guardando || !cobro.fecha} onClick={() => void hacer(() => deudaCobrada(empresa, cobro.d.id, cobro.via, cobro.fecha, cobro.nota), () => setCobro(null))}>{guardando ? 'Guardando…' : 'Guardar: cobrada'}</button>
              </div>
            </div>
          )}
          {quitar && (
            <div className="da-form" data-deuda-quitar="">
              <h3>Quitar · {quitar.d.cliente} · {euros(quitar.d.cent)}</h3>
              <div className="da-campo ancho"><label htmlFor="da-motivo">Por qué</label><div className="in"><input id="da-motivo" autoFocus placeholder="Apuntada por error, ya estaba pagada…" value={quitar.motivo} onChange={(e) => setQuitar({ ...quitar, motivo: e.target.value })} /></div></div>
              <div className="da-botones">
                <button type="button" className="btn" onClick={() => setQuitar(null)} disabled={guardando}>Cancelar</button>
                <button type="button" className="prim" disabled={guardando || !quitar.motivo.trim()} onClick={() => void hacer(() => quitarDeuda(empresa, quitar.d.id, quitar.motivo), () => setQuitar(null))}>{guardando ? 'Quitando…' : 'Quitar la deuda'}</button>
              </div>
            </div>
          )}

          {!lista ? (!fallo && <p>Leyendo…</p>) : lista.deudas.length === 0 ? <p className="otro">Aún no hay deuda anterior apuntada en esta empresa.</p> : (
            <table className="da-tabla" aria-label="Deuda anterior apuntada">
              <thead><tr><th>Cliente</th><th>Concepto</th><th>De</th><th className="num">Importe</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {lista.deudas.map((d) => {
                  const e = estadoDeuda(d)
                  return (
                    <tr key={d.id} data-deuda={e} className={e}>
                      <td>{d.cliente}</td>
                      <td>{d.concepto}{d.factura ? <span className="mono otro"> · fra. {d.factura}</span> : null}</td>
                      <td className="mono">{d.origen.slice(5, 7)}/{d.origen.slice(0, 4)}</td>
                      <td className="num mono">{euros(d.cent)}</td>
                      <td>{e === 'debe' ? 'Debe' : e === 'cobrada' ? `Cobrada el ${ddmmaaaa(d.cobradaEl!)}` : `Quitada: ${d.quitadaMotivo ?? ''}`}</td>
                      <td className="da-acc">
                        {e === 'debe' && <>
                          <button type="button" className="lk" disabled={guardando} onClick={() => { setQuitar(null); setCobro({ d, via: 'transferencia', fecha: hoy, nota: '' }) }}>Cobrada</button>
                          <button type="button" className="lk" disabled={guardando} onClick={() => { setCobro(null); setQuitar({ d, motivo: '' }) }}>Quitar</button>
                        </>}
                        {e === 'cobrada' && <button type="button" className="lk" disabled={guardando} onClick={() => void hacer(() => deshacerCobro(empresa, d.id), () => undefined)}>Deshacer</button>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
        <footer>
          <span className="izq"><Info aria-hidden="true" />No se manda nada al cliente. Solo cuenta lo de antes del {fechaLarga(DEUDA_HASTA)}.</span>
          <button type="button" className="btn" onClick={() => cerrar(cambio)} disabled={guardando}>Cerrar</button>
        </footer>
      </div>
    </>
  )
}
