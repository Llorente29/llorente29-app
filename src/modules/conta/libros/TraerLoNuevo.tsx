// src/modules/conta/libros/TraerLoNuevo.tsx
//
// A21e · «Traer lo nuevo de ERP10», en el paso 3 de «Salida a ERP10» cuando quedan diferencias. Mientras QBO trabaje en
// ERP10, ERP10 manda (Julio, 04/12): lo que se mete allí a mano desde el día de inicio también tiene que estar en Sumied.
//
// Para una persona de oficina, sin jerga:
//   1. Una franja: «¿Se ha metido algo a mano en ERP10?» y el botón «Traer lo nuevo de ERP10».
//   2. Sumied lee ERP10 (dice qué está leyendo) y enseña la lista ANTES de que entre nada: fecha, número de ERP10, qué es,
//      cliente o proveedor e importe; arriba, cuántos y cuánto; lo que ya estaba en Sumied no sale en la lista y se dice
//      cuántos son; lo que no se puede traer, dicho uno a uno.
//   3. «No, déjalo» o «Traerlo a Sumied». Entra validado, por trozos («Metiendo en Sumied: 10 de 23…»).
//   4. Dice lo que ha entrado (la frase de la base) y vuelve a comparar sola.

import { useState } from 'react'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { importe } from '@/modules/conta/erp10/salida'
import { leerEntre } from '@/modules/conta/erp10/leerLoNuevo'
import { fraseAlAcabar, fraseDeLaLista, loNuevo, queEsTexto, type LoNuevo } from '@/modules/conta/lib/traer/loNuevo'
import { leerConocidos, meterTrozo } from '@/modules/conta/services/loNuevoService'
import { traerPaginaErp10 } from '@/modules/conta/services/erp10ApiService'

type Estado =
  | { que: 'quieto' }
  | { que: 'leyendo'; texto: string }
  | { que: 'lista'; x: LoNuevo }
  | { que: 'metiendo'; x: LoNuevo; hechos: number }
  | { que: 'hecho'; texto: string; mirar: string[] }
  | { que: 'fallo'; texto: string; x: LoNuevo | null }

const euros = (cent: number) => `${importe(cent / 100)} €`

export function TraerLoNuevo(p: {
  companyId: string
  quien: string | null
  /** Desde qué día lleva Sumied la empresa (el día de inicio): lo de antes no se trae aquí. */
  desde: string
  /** Hasta qué día se ha comparado. */
  hasta: string
  /** Después de traer: vuelve a comparar. */
  alTraer: () => void
  /** Otra cosa está en marcha en la pantalla. */
  ocupado: boolean
}) {
  const [e, setE] = useState<Estado>({ que: 'quieto' })
  const ocupado = p.ocupado || e.que === 'leyendo' || e.que === 'metiendo'

  async function leer() {
    setE({ que: 'leyendo', texto: 'Entrando en ERP10…' })
    try {
      const [conocidos, leido] = await Promise.all([
        leerConocidos(p.companyId, p.desde, p.hasta),
        leerEntre((q) => traerPaginaErp10(p.companyId, q), p.desde, p.hasta, { avance: (texto) => setE({ que: 'leyendo', texto }) }),
      ])
      setE({ que: 'lista', x: loNuevo(leido, conocidos, p.desde, p.hasta) })
    } catch (err) {
      setE({ que: 'fallo', texto: `No se ha podido leer ERP10: ${err instanceof Error ? err.message : 'no ha contestado'}`, x: null })
    }
  }

  async function traer(x: LoNuevo) {
    const suma = { asientos: 0, emitidas: 0, recibidas: 0, saltados: 0, cuentas: 0, proveedores: 0, clientes: 0 }
    const mirar: string[] = []
    let hechos = 0
    setE({ que: 'metiendo', x, hechos })
    try {
      for (const t of x.trozos) {
        const r = await meterTrozo(p.companyId, p.desde, p.hasta, t, p.quien)
        suma.asientos += r.asientos; suma.emitidas += r.emitidas; suma.recibidas += r.recibidas; suma.saltados += r.saltados
        suma.cuentas += r.cuentas; suma.proveedores += r.proveedores; suma.clientes += r.clientes
        mirar.push(...r.mirar)
        hechos += t.asientos.length
        setE({ que: 'metiendo', x, hechos })
      }
      setE({ que: 'hecho', texto: fraseAlAcabar(suma), mirar })
      p.alTraer()
    } catch (err) {
      const ya = suma.asientos ? ` Antes del fallo ya habían entrado ${suma.asientos} (${fraseAlAcabar(suma).replace(/^Traído de ERP10 y validado: /, '')})` : ' No ha entrado nada.'
      setE({ que: 'fallo', texto: `No se ha podido traer: ${err instanceof Error ? err.message : 'no ha contestado'}.${ya}`, x })
      if (suma.asientos) p.alTraer()
    }
  }

  if (e.que === 'quieto' || e.que === 'leyendo') {
    return (
      <div className="cxe-nuevo" role="region" aria-label="Traer lo nuevo de ERP10" data-prueba="traer-lo-nuevo">
        <p className="cxe-nuevo-texto">
          <strong>¿Se ha metido algo a mano en ERP10?</strong>{' '}
          {e.que === 'leyendo' ? <span role="status">{e.texto}</span> : <span className="cxe-pie-gris">Sumied lo busca desde el {fechaLarga(p.desde)} y te lo enseña antes de traerlo.</span>}
        </p>
        <button type="button" className="cxe-grande" disabled={ocupado} onClick={() => { void leer() }}>Traer lo nuevo de ERP10</button>
      </div>
    )
  }

  if (e.que === 'hecho') {
    return (
      <div className="cxe-nuevo cxe-nuevo-bien" role="status" data-prueba="traer-lo-nuevo-hecho">
        <p className="cxe-nuevo-texto"><strong>{e.texto}</strong> Comparando otra vez…</p>
        {e.mirar.length > 0 && <ul className="cxe-nuevo-mirar">{e.mirar.map((m) => <li key={m}>{m}</li>)}</ul>}
        <button type="button" className="cxe-enlace" onClick={() => setE({ que: 'quieto' })}>Cerrar</button>
      </div>
    )
  }

  const x = e.x
  if (!x) {
    return (
      <div className="cxe-nuevo cxe-nuevo-mal" role="alert">
        <p className="cxe-nuevo-texto">{e.que === 'fallo' ? e.texto : ''}</p>
        <button type="button" className="cxe-sec" onClick={() => { void leer() }} disabled={ocupado}>Volver a intentarlo</button>
      </div>
    )
  }
  const frase = fraseDeLaLista(x)
  const metiendo = e.que === 'metiendo'
  return (
    <div className="cxe-nuevo cxe-nuevo-lista" role="dialog" aria-label="Lo nuevo de ERP10" data-prueba="lo-nuevo-lista">
      <p className="cxe-nuevo-titulo"><strong>{frase.titulo}</strong>{x.filas.length > 0 && <> Suman {euros(x.total)}.</>}</p>
      {frase.saltados && <p className="cxe-pie-gris cxe-nuevo-nota">{frase.saltados}</p>}
      {x.filas.length > 0 && (
        <div className="cxe-nuevo-rueda">
          <table className="cxe-tabla cxe-sub" aria-label="Lo que se va a traer">
            <thead><tr><th>Fecha</th><th>En ERP10</th><th>Qué es</th><th>Cliente o proveedor</th><th className="cxe-num">Importe</th></tr></thead>
            <tbody>
              {x.filas.map((f) => (
                <tr key={f.clave} data-prueba="lo-nuevo-fila" data-que={f.que}>
                  <td>{fechaLarga(f.fecha)}</td>
                  <td>{f.numero}</td>
                  <td>{queEsTexto[f.que]}{f.factura ? <span className="cxe-pie-gris"> · {f.factura}</span> : null}</td>
                  <td>{f.tercero}</td>
                  <td className="cxe-num">{euros(f.importe)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {x.noSe.length > 0 && (
        <div className="cxe-aviso" role="note">
          <strong>{x.noSe.length === 1 ? 'Esto no se puede traer:' : `Estos ${x.noSe.length} no se pueden traer:`}</strong>
          <ul className="cxe-nuevo-mirar">{x.noSe.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {e.que === 'fallo' && <p className="cxe-mal" role="alert">{e.texto}</p>}
      <div className="cxe-confirmar-botones">
        <span className="cxe-nuevo-estado" role="status">{metiendo ? `Metiendo en Sumied: ${e.hechos} de ${x.filas.length}…` : ''}</span>
        <button type="button" className="cxe-sec" disabled={metiendo} onClick={() => setE({ que: 'quieto' })}>{x.filas.length ? 'No, déjalo' : 'Cerrar'}</button>
        {x.filas.length > 0 && (
          <button type="button" className="cxe-grande" disabled={metiendo || p.ocupado} onClick={() => { void traer(x) }}>
            {x.filas.length === 1 ? 'Traerlo a Sumied' : `Traer los ${x.filas.length} a Sumied`}
          </button>
        )}
      </div>
    </div>
  )
}
