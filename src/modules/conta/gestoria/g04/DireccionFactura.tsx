// src/modules/conta/gestoria/g04/DireccionFactura.tsx
//
// R23f · «Dirección de las facturas», en la pestaña Contacto de la ficha del cliente: calle, código postal, ciudad y
// provincia, cada una en su renglón, y lo que falta dicho en una frase. Si Sumied propone la ciudad, un botón grande
// «Sí, es Madrid»; si no es esa (o no hay propuesta), «Escribir la ciudad». Cada uno confirma y dice lo que ha hecho
// (regla 8). Solo pinta: el modelo es direccion.ts.

import { useState } from 'react'
import type { ModeloDireccion } from './direccion'

export function DireccionFactura({ d, alPonerCiudad, error }: {
  d: ModeloDireccion | null
  /** null: la propuesta («Sí, es …»); un texto: la ciudad escrita. Devuelve la frase de la base. */
  alPonerCiudad: (ciudad: string | null) => Promise<string>
  /** Si no se ha podido leer. */
  error?: string | null
}) {
  const [hecho, setHecho] = useState<{ ok: boolean; texto: string } | null>(null)
  const [haciendo, setHaciendo] = useState(false)
  const [escribiendo, setEscribiendo] = useState(false)
  const [ciudad, setCiudad] = useState('')
  if (error) return <p className="g4-hecho" role="alert" data-prueba="direccion-factura">No se ha podido leer la dirección de las facturas: {error}</p>
  if (!d) return <div className="g4-pequeno" data-prueba="direccion-factura">Este cliente aún no tiene datos fiscales en Sumied.</div>
  const poner = async (c: string | null) => {
    setHaciendo(true); setHecho(null)
    try { setHecho({ ok: true, texto: await alPonerCiudad(c) }); setEscribiendo(false) }
    catch (e) { setHecho({ ok: false, texto: `No se ha guardado: ${e instanceof Error ? e.message : String(e)}` }) } finally { setHaciendo(false) }
  }
  const renglon = (titulo: string, valor: string | null) => (
    <div>
      <div className="g4-dato-titulo">{titulo}</div>
      <div className="g4-dato" data-falta={valor ? undefined : ''}>{valor ?? 'Falta'}</div>
    </div>
  )
  const abiertos = !hecho?.ok
  return (
    <section aria-labelledby="g4-direccion" className="g4-direccion" data-prueba="direccion-factura" data-tono={d.tono}>
      <h3 id="g4-direccion" className="g4-seccion-titulo">Dirección de las facturas</h3>
      <div className="g4-datos">
        {renglon('Calle', d.calle)}
        {renglon('Código postal', d.cp)}
        {renglon('Ciudad', d.ciudad)}
        {d.provincia && renglon('Provincia', d.provincia)}
      </div>
      <div role={d.tono === 'falta' ? 'note' : undefined} className={d.tono === 'falta' ? 'g4-nota' : 'g4-donde'} data-prueba="direccion-estado">
        <div className="g4-nota-textos">
          <div className={d.tono === 'falta' ? 'g4-aviso-titulo' : undefined} style={d.tono === 'bien' ? { fontWeight: 600 } : undefined}>{d.titulo}</div>
          <div className={d.tono === 'falta' ? 'g4-aviso-texto' : 'g4-pequeno'}>{d.texto}</div>
        </div>
        {abiertos && d.escribirCiudad && !escribiendo && (
          <div className="g4-aviso-botones">
            {d.propuesta && <button type="button" className="g4-aviso-boton" disabled={haciendo} onClick={() => void poner(null)}>{haciendo ? 'Guardando…' : `Sí, es ${d.propuesta.ciudad}`}</button>}
            <button type="button" className="g4-aviso-boton" data-tipo={d.propuesta ? 'sec' : undefined} disabled={haciendo} onClick={() => setEscribiendo(true)}>
              {d.propuesta ? 'No, es otra' : 'Escribir la ciudad'}
            </button>
          </div>
        )}
        {abiertos && escribiendo && (
          <form className="g4-aviso-botones" onSubmit={(e) => { e.preventDefault(); if (ciudad.trim()) void poner(ciudad.trim()) }}>
            <label className="g4-pequeno" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              Ciudad
              <input value={ciudad} onChange={(e) => setCiudad(e.target.value)} placeholder="Getafe" autoFocus style={{ minHeight: 44, borderRadius: 10, border: '1px solid #C98A3E', padding: '0 12px', fontSize: 15 }} />
            </label>
            <button type="submit" className="g4-aviso-boton" disabled={haciendo || !ciudad.trim()} style={{ alignSelf: 'flex-end' }}>{haciendo ? 'Guardando…' : 'Guardar la ciudad'}</button>
            <button type="button" className="g4-aviso-boton" data-tipo="sec" disabled={haciendo} onClick={() => setEscribiendo(false)} style={{ alignSelf: 'flex-end' }}>Cancelar</button>
          </form>
        )}
      </div>
      {hecho && <p className="g4-hecho" data-ok={hecho.ok ? '' : undefined} role={hecho.ok ? 'status' : 'alert'}>{hecho.texto}</p>}
    </section>
  )
}
