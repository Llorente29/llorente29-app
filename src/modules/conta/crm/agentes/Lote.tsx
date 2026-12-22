// src/modules/conta/crm/agentes/Lote.tsx
//
// CLA1 y GIL1 · El lote que un agente deja para aprobar de una vez, igual para todos. Se puede quitar a quien se quiera; cada línea dice cómo
// ha acabado (regla 8) y un fallo no para a las demás, salvo que quien lo hace pida parar.
import { useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'

/** Qué ha pasado con una línea: `seguir` false para el lote (un límite del correo, por ejemplo). */
export interface Hecho { bien: boolean; texto: string; seguir: boolean }
export interface Linea { clave: string; nombre: string; cliente: ReactNode; que: ReactNode; importe?: string }

/** Un lote: sus líneas con su casilla, el botón que lo aprueba entero (con pregunta si sale fuera) y cómo ha acabado cada una. */
export function Lote({ titulo, nota, lineas, sinMarcar = [], boton, pregunta, parado, hacer, alAcabar }: {
  titulo: string; nota: string; lineas: Linea[]; /** Las que hay que marcar a propósito. */ sinMarcar?: string[]; boton: (n: number) => string; pregunta?: (claves: ReadonlySet<string>) => string; parado?: ReactNode
  hacer: (clave: string) => Promise<Hecho>; alAcabar: () => void
}) {
  const [fuera, setFuera] = useState<ReadonlySet<string>>(() => new Set(sinMarcar))
  const [hechos, setHechos] = useState<ReadonlyMap<string, Hecho>>(new Map())
  const [estado, setEstado] = useState<'quieto' | 'pregunta' | 'haciendo'>('quieto')
  const [aviso, setAviso] = useState('')
  const quedan = lineas.filter((l) => !hechos.get(l.clave)?.bien), van = quedan.filter((l) => !fuera.has(l.clave))

  async function aprobar() {
    setEstado('haciendo'); setAviso('')
    let bien = 0, vistos = 0
    for (const l of van) {
      const h = await hacer(l.clave)
      vistos++; if (h.bien) bien++
      setHechos((m) => new Map(m).set(l.clave, h))
      if (!h.seguir) break
    }
    setAviso(bien === van.length ? (bien === 1 ? 'Hecho.' : `Hechos los ${bien}.`) : `Hechos ${bien} de ${van.length}.${vistos < van.length ? ' Se ha parado aquí: el resto no se ha intentado.' : ' Los que faltan dicen por qué.'}`)
    setEstado('quieto'); alAcabar()
  }

  return (
    <section className="agt-lote" aria-label={titulo}>
      <header><div><h4>{titulo}</h4><p>{nota}</p></div>
        {!parado && van.length > 0 && estado !== 'pregunta' && <button type="button" className="agt-boton agt-principal" disabled={estado === 'haciendo'} onClick={() => (pregunta ? setEstado('pregunta') : void aprobar())}>{estado === 'haciendo' ? 'Haciéndolo…' : boton(van.length)}</button>}</header>
      {parado && <p className="agt-aviso">{parado}</p>}
      {estado === 'pregunta' && pregunta && (
        <div className="agt-confirmar" role="alertdialog" aria-label="Confirmar">
          <p>{pregunta(new Set(van.map((l) => l.clave)))}</p>
          <div className="agt-fila agt-fila-izq"><button type="button" className="agt-boton agt-principal" autoFocus onClick={() => void aprobar()}>{boton(van.length)}</button>
            <button type="button" className="agt-enlace" onClick={() => setEstado('quieto')}>Cancelar</button></div>
        </div>
      )}
      {aviso && <p className="agt-aviso" role="status">{aviso}</p>}
      <ul>
        {lineas.map((l) => {
          const h = hechos.get(l.clave)
          return (
            <li key={l.clave}>
              {h?.bien ? <Check size={16} className="agt-bien" aria-label="Hecho" />
                : <input type="checkbox" aria-label={`Incluir a ${l.nombre}`} disabled={!!parado || estado !== 'quieto'} checked={!parado && !fuera.has(l.clave)}
                    onChange={() => setFuera((s) => { const n = new Set(s); if (!n.delete(l.clave)) n.add(l.clave); return n })} />}
              <span><b>{l.cliente}</b><small>{l.que}</small>{h && <small className={h.bien ? 'agt-bien' : 'agt-mal'} role={h.bien ? undefined : 'alert'}>{h.texto}</small>}</span>
              <span className="agt-importe">{l.importe}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
