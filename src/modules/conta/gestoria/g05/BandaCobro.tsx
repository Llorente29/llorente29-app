// src/modules/conta/gestoria/g05/BandaCobro.tsx
//
// CB2 · La banda de «Revisar el cobro»: lista de las fichas que frenan (CB1), cada una con lo que le falla y su enlace a la ficha,
// y «Dejar fuera este mes» con su motivo (en la propia fila, sin ventanas del navegador). Solo pinta; lo que hace llega por props.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import BotonesArreglo from '@/modules/conta/crm/clientes/ficha/BotonesArreglo'
import { fraseBanda, type BandaCobro as Banda } from './bandaCobro'

export interface PropsBandaCobro {
  banda: Banda
  mesTexto: string
  rutaFicha: (partyId: string) => string
  /** Deja el recibo fuera de este mes con su motivo; devuelve su frase (regla 8). */
  alDejarFuera?: (reciboId: string, motivo: string) => Promise<string>
  /** CB3 · La empresa y el mes (AAAA-MM) de los arreglos de un clic, y qué hacer cuando uno está hecho (decirlo y volver a leer). Sin ellos, no hay botones. */
  empresaId?: string
  mes?: string
  alArreglado?: (frase: string) => void
}

/** «Dejar fuera este mes» con motivo: el botón y, al pulsarlo, el campo del motivo. Lo usan la banda y la lista de cambios. */
export function DejarFuera(p: { reciboId: string; alDejarFuera: (reciboId: string, motivo: string) => Promise<string>; ocupado: boolean; alHacer: (que: string, fn: () => Promise<string>) => void }) {
  const [abierto, setAbierto] = useState(false)
  const [motivo, setMotivo] = useState('')
  if (!abierto) return <button type="button" className="g4-boton" disabled={p.ocupado} onClick={() => setAbierto(true)}>Dejar fuera este mes</button>
  const listo = motivo.trim().length >= 3
  return (
    <span data-dejar-fuera="si" className="g4-cabecera-acciones">
      <input type="text" className="g4-campo" aria-label="Por qué se deja fuera este mes" placeholder="Por qué se deja fuera (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />
      <button type="button" className="g4-boton" data-tipo="primario" disabled={p.ocupado || !listo} onClick={() => p.alHacer(p.reciboId, () => p.alDejarFuera(p.reciboId, motivo.trim()))}>Dejar fuera</button>
      <button type="button" className="g4-enlace" disabled={p.ocupado} onClick={() => { setAbierto(false); setMotivo('') }}>Cancelar</button>
    </span>
  )
}

export function BandaCobro(p: PropsBandaCobro & { ocupado: boolean; alHacer: (que: string, fn: () => Promise<string>) => void }) {
  const { banda: b } = p
  if (b.frenan.length === 0) return <p className="g5-frase" data-tono="bien" data-banda="cobro">✓ {fraseBanda(b, p.mesTexto)}{b.avisos > 0 ? ` ${b.avisos} con aviso, que no frena.` : ''}</p>
  return (
    <section className="g4-bloque" aria-labelledby="g5-frenan" data-banda="cobro">
      <div className="g4-bloque-cabecera">
        <h2 id="g5-frenan" className="g4-bloque-titulo">{fraseBanda(b, p.mesTexto)}</h2>
      </div>
      <p className="g5-apoyo">Es la misma comprobación que «Así se le cobra» en cada ficha. Arréglalo en la ficha o deja a la ficha fuera de este mes, con su motivo.</p>
      <ul className="g5-lista">
        {b.frenan.map((f) => (
          <li key={f.partyId} className="g5-cambio" data-frena="si">
            <div className="g5-cambio-textos">
              <div className="g5-cambio-cabeza"><Link to={p.rutaFicha(f.partyId)} className="g5-cambio-nombre">{f.nombre}</Link>
                {f.numero && <span className="g5-etiqueta" data-tono="neutro">{f.numero}</span>}
                {f.yaFuera && <span className="g5-etiqueta" data-tono="aviso">Fuera de este mes</span>}</div>
              {f.motivos.map((m) => <div key={m.titulo} className="g5-cambio-porque">✗ {m.titulo}{m.detalle ? ` · ${m.detalle}` : ''}{m.soloEnvio ? ' (frena el envío de la factura)' : ''}
                  {p.mes && p.alArreglado && <BotonesArreglo ficha={f.ficha} comprobacion={m.comprobacion} empresaId={p.empresaId} mes={p.mes} alHecho={p.alArreglado} ocupadoFuera={p.ocupado} />}</div>)}
            </div>
            <div className="g5-cambio-acciones">
              <Link className="g4-enlace" to={p.rutaFicha(f.partyId)}>Abrir la ficha</Link>
              {p.alDejarFuera && f.reciboId && !f.numero && !f.yaFuera && <DejarFuera reciboId={f.reciboId} alDejarFuera={p.alDejarFuera} ocupado={p.ocupado} alHacer={p.alHacer} />}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
