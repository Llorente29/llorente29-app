// src/modules/conta/gestoria/r23n/SimplificadasQbo.tsx
//
// R23n (Julio, 30/11) · «Facturas simplificadas · serie S» dentro de «Emitir las facturas»: los cobros que van en una factura
// simplificada (sin destinatario), cada uno con el número que llevará, su cobro (día, vía e importe), lo que sale en su línea
// y la nota interna de QBO sobre quién pagó (no sale en la factura; se puede cambiar, también después de emitir).
//   · «Emitir N simplificadas»: PREGUNTA en una frase («Vas a emitir 4 facturas simplificadas, de la 2026/S/1 a la 2026/S/4,
//     por 382,80 €. ¿Emitir?») y, con el sí, la base las emite de una vez (todo o nada), comprobando que son exactamente las
//     que se ven. Después, su PDF («Factura simplificada», sin el recuadro del cliente), con lo guardado en cada una.
//   · Emitir no manda nada a nadie ni a Hacienda.
// Cada botón confirma o falla en pantalla, con su contenido (regla 8).

import { useCallback, useEffect, useState } from 'react'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { emitirSimplificadas, guardarPdfQbo, leerSimplificadas } from '@/modules/conta/services/emitirQboService'
import { notaSimplificada } from '@/modules/conta/services/cegidService'
import { datosDeSimplificada, fraseConfirmarSimplificadas, numeroPrevisto, porEmitir, type SimplificadasMes } from './simplificadas'
import { cobroEnPalabras } from '../r23/relacion'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export interface PropsSimplificadasQbo {
  empresaId: string
  accountId: string
  mes: string
  emisor: DatosFacturaQbo['emisor']
  quien: string | null
  /** «Facturar con Sumied» encendido: sin él, no se emite. */
  encendido: boolean
}

export function SimplificadasQbo(p: PropsSimplificadasQbo) {
  const [s, setS] = useState<SimplificadasMes | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [confirmar, setConfirmar] = useState<string | null>(null)
  const [frase, setFrase] = useState<{ tono: 'bien' | 'mal' | 'trabajando'; texto: string } | null>(null)
  const [notas, setNotas] = useState<Record<string, string>>({})

  useEffect(() => {
    let sigue = true
    leerSimplificadas(p.empresaId, p.mes).then((x) => { if (sigue) { setS(x); setError(null) } }, (e: unknown) => { if (sigue) setError(msg(e)) })
    return () => { sigue = false }
  }, [p.empresaId, p.mes, vuelta])

  const hacerPdfs = useCallback(async (x: SimplificadasMes) => {
    const faltan = x.lista.filter((y) => y.invoiceId && !y.conPdf)
    for (const [i, y] of faltan.entries()) {
      setFrase({ tono: 'trabajando', texto: `Haciendo el PDF de la ${y.numero} (${i + 1} de ${faltan.length})…` })
      await guardarPdfQbo(p.accountId, y.invoiceId!, datosDeSimplificada(y, p.emisor))
    }
    return faltan.length
  }, [p.accountId, p.emisor])

  if (error) return <p className="cxt-ambar" role="alert" data-prueba="simplificadas-error">No se han podido leer las facturas simplificadas: {error}</p>
  if (!s) return <p role="status">Leyendo las facturas simplificadas…</p>
  if (!s.lista.length) return null

  const quedan = porEmitir(s)
  const sinPdf = s.lista.filter((y) => y.invoiceId && !y.conPdf).length
  const bloqueo = !p.encendido ? 'Para emitirlas, «Facturar con Sumied» tiene que estar encendido (Ajustes › Ejercicio).'
    : !s.serieLista ? 'La serie S de simplificadas no está lista en Sumied.' : null

  async function emitir() {
    setOcupado(true); setConfirmar(null)
    try {
      setFrase({ tono: 'trabajando', texto: 'Emitiendo las facturas simplificadas…' })
      const dicho = await emitirSimplificadas(p.empresaId, p.mes, quedan.map((x) => x.clave), p.quien)
      const x = await leerSimplificadas(p.empresaId, p.mes)
      const n = await hacerPdfs(x)
      setFrase({ tono: 'bien', texto: `${dicho} PDF hecho de ${n}.` })
    } catch (e) { setFrase({ tono: 'mal', texto: msg(e) }) } finally { setOcupado(false); setVuelta((v) => v + 1) }
  }
  async function pdfsQueFaltan() {
    setOcupado(true)
    try { const n = await hacerPdfs(s!); setFrase({ tono: 'bien', texto: `PDF hecho de ${n} ${n === 1 ? 'factura simplificada' : 'facturas simplificadas'}.` }) }
    catch (e) { setFrase({ tono: 'mal', texto: msg(e) }) } finally { setOcupado(false); setVuelta((v) => v + 1) }
  }
  async function guardarNota(clave: string) {
    setOcupado(true)
    try { setFrase({ tono: 'bien', texto: await notaSimplificada(p.empresaId, clave, (notas[clave] ?? '').trim() || null) }); setNotas((m) => { const n = { ...m }; delete n[clave]; return n }) }
    catch (e) { setFrase({ tono: 'mal', texto: msg(e) }) } finally { setOcupado(false); setVuelta((v) => v + 1) }
  }

  return (
    <div style={{ marginTop: 20 }} data-prueba="tabla-simplificadas">
      <h2 style={{ fontSize: 18 }}>Facturas simplificadas · serie S · {s.lista.length}</h2>
      <p style={{ margin: '0 0 8px', color: 'var(--g-64748b, #64748b)', fontSize: 13 }}>
        Cobros que van en una factura simplificada, sin destinatario: nadie sabe de quién son o quien pagó no da su NIF. La nota interna dice lo que
        se sabe de quién pagó; no sale en la factura. Se emiten de una vez, aparte de las demás.
      </p>
      <table className="cxl-tabla" aria-label="Facturas simplificadas">
        <thead><tr><th>Número</th><th>Cobro</th><th>Lo que sale en la factura</th><th className="cxl-der">Importe</th><th>Nota interna (no sale en la factura)</th><th>PDF</th></tr></thead>
        <tbody>{s.lista.map((x) => {
          const editando = notas[x.clave] !== undefined
          return (
            <tr key={x.clave} data-prueba="simplificada" data-emitida={x.invoiceId ? 'si' : 'no'}>
              <td>{x.numero ?? (x.abonado ? <span title="El número que llevará al emitirla">{numeroPrevisto(s, x.clave)} (previsto)</span> : 'Sin abono aún')}</td>
              <td>{cobroEnPalabras({ fecha: x.fecha, via: x.via, cent: x.cent })}</td>
              <td>{x.texto}</td>
              <td className="cxl-der">{euros(x.cent)}</td>
              <td>
                {editando ? (
                  <span style={{ display: 'flex', gap: 6 }}>
                    <input type="text" aria-label="Nota interna" data-prueba="nota-simplificada" maxLength={300} value={notas[x.clave]} disabled={ocupado} style={{ flex: 1 }}
                      onChange={(e) => setNotas((m) => ({ ...m, [x.clave]: e.target.value }))} />
                    <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => { void guardarNota(x.clave) }}>Guardar</button>
                  </span>
                ) : (
                  <>{x.nota ?? <span style={{ color: 'var(--g-64748b, #64748b)' }}>Sin nota</span>} <button type="button" className="cx-enlace" disabled={ocupado} data-prueba="cambiar-nota"
                    onClick={() => setNotas((m) => ({ ...m, [x.clave]: x.nota ?? '' }))}>Cambiar</button></>
                )}
              </td>
              <td>{x.invoiceId ? (x.conPdf ? 'Hecho' : 'Falta') : '—'}</td>
            </tr>
          )
        })}</tbody>
      </table>
      {quedan.length > 0 && !confirmar && (
        <button type="button" className="cx-boton" style={{ marginTop: 10 }} disabled={ocupado || !!bloqueo} data-prueba="emitir-simplificadas"
          onClick={() => setConfirmar(fraseConfirmarSimplificadas(s))}>
          Emitir {quedan.length} {quedan.length === 1 ? 'factura simplificada' : 'facturas simplificadas'}
        </button>
      )}
      {confirmar && (
        <div role="alertdialog" aria-label="Confirmar las simplificadas" data-prueba="confirmar-simplificadas"
          style={{ marginTop: 12, padding: 16, borderRadius: 10, background: 'var(--g-f2f7f6, #f2f7f6)', border: '1px solid var(--g-dce6e5, #dce6e5)' }}>
          <p style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 600 }}>{confirmar}</p>
          <p style={{ margin: '0 0 12px', color: 'var(--g-475569, #475569)', fontSize: 14 }}>Sin destinatario y a la 430 de «Clientes varios». Emitir no manda nada a nadie ni a Hacienda.</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="cx-boton" disabled={ocupado} onClick={() => { void emitir() }}>Sí, emitir</button>
            <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => setConfirmar(null)}>No, todavía no</button>
          </div>
        </div>
      )}
      {sinPdf > 0 && <button type="button" className="cx-boton-sec" style={{ marginTop: 10 }} disabled={ocupado} onClick={() => { void pdfsQueFaltan() }}>Hacer los {sinPdf} PDF que faltan</button>}
      {bloqueo && quedan.length > 0 && <p className="cxt-ambar" role="note" style={{ margin: '10px 0 0' }} data-prueba="bloqueo-simplificadas">{bloqueo}</p>}
      {frase && <p role="status" className={frase.tono === 'mal' ? 'cxt-ambar' : frase.tono === 'bien' ? 'cxt-verde' : undefined} style={{ marginTop: 10 }} data-prueba="frase-simplificadas">{frase.texto}</p>}
    </div>
  )
}
