// src/modules/conta/libros/CambiosErp10.tsx
//
// ESP7 · Lo que alguien ha corregido o borrado en ERP10 después de haber entrado en Sumied, en el paso 3 de «Salida a ERP10»: lo que hay que decidir, con
// su importe en los dos lados (la cifra de arriba es lo que suma cada columna), lo que se iguala solo y lo ya igualado. Nace en «solo mirar»: con la llave
// de aquí apagada no se cambia ningún asiento. Si la traída sola está apagada y no hay nada, no enseña nada.

import { useCallback, useEffect, useState } from 'react'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { importe } from '@/modules/conta/erp10/salida'
import { cuando } from '@/modules/conta/erp10/traidaSola'
import { sumaCambios, tituloPorDecidir, tituloSolos, type CambioPorDecidir, type CambiosErp10 as Cambios } from '@/modules/conta/erp10/cambiosErp10'
import { decidirCambio, leerCambios, ponerIgualar } from '@/modules/conta/services/cambiosErp10Service'

const texto = (e: unknown) => (e instanceof Error ? e.message : String(e))
const euros = (x: number | null) => (x === null ? 'No está' : `${importe(x)} €`)

export function CambiosErp10({ companyId, quien }: { companyId: string; quien: string | null }) {
  const [c, setC] = useState<Cambios | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [dicho, setDicho] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const leer = useCallback(() => leerCambios(companyId).then((x) => { setC(x); setFallo(null) }, (e: unknown) => { setC(null); setFallo(texto(e)) }), [companyId])
  useEffect(() => { void leer() }, [leer])

  async function hacer(cual: string, que: () => Promise<string>, siFalla: string) {
    setOcupado(cual); setDicho(null); setError(null)
    try { setDicho(await que()); await leer() }
    catch (e) { setError(`${siFalla}: ${texto(e)}`) }
    finally { setOcupado(null) }
  }
  const decidir = (x: CambioPorDecidir, que: 'igualar' | 'dejar') => hacer(x.clave, () => decidirCambio(companyId, x.clave, que, quien), `No se ha podido con el ${x.numero}`)

  if (fallo) return <p className="cxe-pie-gris" role="note">No he podido leer lo que ha cambiado en ERP10: {fallo}</p>
  if (!c || (!c.traida && !c.porDecidir.length && !c.igualados.length && !c.esperan.length && !dicho)) return null
  const suma = sumaCambios(c.porDecidir), solos = sumaCambios(c.esperan)
  return (
    <div className={`cxe-nuevo${c.porDecidir.length ? ' cxe-nuevo-mal' : ''} cxe-nuevo-lista`} role="region" aria-label="Lo que ha cambiado en ERP10" data-prueba="cambios-erp10">
      <div className="cxe-cambio-llave">
        <p className="cxe-nuevo-nota">{c.encendida
          ? <><strong>Lo que se corrige o se borra en ERP10 se iguala solo en Sumied.</strong> Lo delicado se pregunta aquí.</>
          : <><strong>Sumied solo mira lo que se corrige o se borra en ERP10.</strong> Lo enseña aquí y no cambia ningún asiento.</>}</p>
        {(c.traida || c.encendida) && (
          <button type="button" className="cx-boton-sec" disabled={!!ocupado} data-prueba="cambios-llave"
            onClick={() => void hacer('llave', () => ponerIgualar(companyId, !c.encendida, quien), 'No se ha podido cambiar')}>{c.encendida ? 'Solo mirar' : 'Igualar solo'}</button>
        )}
      </div>
      {c.porDecidir.length > 0 ? (
        <>
          <p className="cxe-nuevo-titulo"><strong>{tituloPorDecidir(c.porDecidir.length)}: {importe(suma.sumied)} € en Sumied y {importe(suma.erp10)} € en ERP10.</strong></p>
          <p className="cxe-nuevo-nota">Sumied no los cambia sin preguntar. {c.encendida ? 'Di en cada uno si se queda como en ERP10 o como está.' : 'Puedes dejar cada uno como está; para dejarlo como en ERP10, enciende antes que se igualen.'}</p>
          <div className="cxe-nuevo-rueda">
            <table className="cxe-tabla cxe-sub" aria-label="Lo que hay que decidir">
              <thead><tr><th>Fecha</th><th>En ERP10</th><th>Qué es distinto</th><th>Por qué se pregunta</th><th className="cxe-num">Sumied</th><th className="cxe-num">ERP10</th><th>Qué se hace</th></tr></thead>
              <tbody>
                {c.porDecidir.map((x) => (
                  <tr key={x.clave} data-prueba="cambio-erp10">
                    <td>{fechaLarga(x.fecha)}</td>
                    <td>{x.numero}</td>
                    <td>{x.que}</td>
                    <td>{x.motivo}</td>
                    <td className="cxe-num">{euros(x.sumied)}</td>
                    <td className="cxe-num">{euros(x.erp10)}</td>
                    <td>
                      {x.pedido ? <span className="cxe-pie-gris">Se iguala en la próxima vuelta.</span> : (
                        <span className="cxe-cambio-botones">
                          {x.sePuede && c.encendida && <button type="button" className="cx-boton-sec" disabled={!!ocupado} onClick={() => void decidir(x, 'igualar')} aria-label={`Dejar el ${x.numero} como en ERP10`}>Como en ERP10</button>}
                          <button type="button" className="cx-boton-sec" disabled={!!ocupado} onClick={() => void decidir(x, 'dejar')} aria-label={`Dejar el ${x.numero} como está en Sumied`}>Dejarlo así</button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : <p className="cxe-nuevo-titulo"><strong>Nada que decidir de lo que ha cambiado en ERP10.</strong></p>}
      {c.esperan.length > 0 && (
        <details>
          <summary>{tituloSolos(c)}: {importe(solos.sumied)} € en Sumied y {importe(solos.erp10)} € en ERP10</summary>
          <div className="cxe-nuevo-rueda">
            <table className="cxe-tabla cxe-sub" aria-label="Lo que se iguala sin preguntar">
              <thead><tr><th>Fecha</th><th>En ERP10</th><th>Qué es distinto</th><th className="cxe-num">Sumied</th><th className="cxe-num">ERP10</th></tr></thead>
              <tbody>
                {c.esperan.map((x) => (
                  <tr key={x.clave} data-prueba="cambio-solo">
                    <td>{fechaLarga(x.fecha)}</td>
                    <td>{x.numero}</td>
                    <td>{x.que}</td>
                    <td className="cxe-num">{euros(x.sumied)}</td>
                    <td className="cxe-num">{euros(x.erp10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {dicho && <p className="cxe-nuevo-nota" role="status">{dicho}</p>}
      {error && <p className="cxe-nuevo-nota" role="alert">{error}</p>}
      {c.igualados.length > 0 && (
        <details>
          <summary>{c.igualados.length === 1 ? '1 documento igualado con ERP10' : `${c.igualados.length} documentos igualados con ERP10`} en los últimos 30 días</summary>
          <div className="cxe-nuevo-rueda">
            <table className="cxe-tabla cxe-sub" aria-label="Lo que se ha igualado con ERP10">
              <thead><tr><th>Igualado</th><th>Fecha</th><th>En ERP10</th><th>Qué ha cambiado</th><th className="cxe-num">Antes</th><th className="cxe-num">Ahora</th></tr></thead>
              <tbody>
                {c.igualados.map((x) => (
                  <tr key={x.id} data-prueba="cambio-igualado">
                    <td>{cuando(x.hechoEn)}</td>
                    <td>{fechaLarga(x.fecha)}</td>
                    <td>{x.numero}</td>
                    <td>{x.que}</td>
                    <td className="cxe-num">{euros(x.antes)}</td>
                    <td className="cxe-num">{x.despues === null ? 'Borrado' : euros(x.despues)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  )
}
