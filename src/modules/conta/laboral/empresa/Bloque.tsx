// src/modules/conta/laboral/empresa/Bloque.tsx
//
// Una tarjeta de la ficha de empresa: enseña sus datos y, con «Cambiar», sus casillas. Guardar manda solo lo que ha cambiado.

import { useState, type ReactNode } from 'react'
import { Boton, Campo as Casilla, Selector, Tarjeta, Texto } from '@/modules/conta/diseno'
import { cambiosDe, casillaDe, conRepresentanteEntero, textoDe, type Campo, type Convenio, type Fila } from '../equipo/datosEmpresa'

/** Guarda y dice qué pasó: null si fue bien; si no, el porqué. */
export type Guardar = (cambios: Fila) => Promise<string | null>

export function Dato({ etiqueta, valor }: { etiqueta: string; valor: ReactNode }) {
  return <div><dt>{etiqueta}</dt><dd>{valor || <span className="ficha-vacio">Sin poner</span>}</dd></div>
}

/** Un bloque que enseña sus datos y, con «Cambiar», sus casillas. Guardar manda solo lo que ha cambiado. */
export function Bloque({ titulo, que, prueba, campos, fila, convenios, puede, guardar, antes, despues, pistas, children }: {
  titulo: string; que?: string; prueba: string; campos: Campo[]; fila: Fila; convenios: Convenio[]; puede: boolean; guardar: Guardar
  antes?: ReactNode; despues?: ReactNode; pistas?: Record<string, string>; children?: ReactNode
}) {
  const [casillas, setCasillas] = useState<Record<string, string> | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState('')
  async function enviar() {
    const cambios = conRepresentanteEntero(cambiosDe(campos, fila, casillas ?? {}), fila)
    if (Object.keys(cambios).length === 0) { setCasillas(null); return }
    setOcupado(true); setFallo('')
    const porque = await guardar(cambios)
    setOcupado(false)
    if (porque === null) setCasillas(null)
    else setFallo(porque)
  }
  return (
    <div data-prueba={prueba}>
      <Tarjeta titulo={titulo} apoyo={que}
        accion={puede && !casillas ? <Boton onClick={() => { setFallo(''); setCasillas({}) }} data-prueba={`${prueba}-cambiar`}>Cambiar</Boton> : undefined}>
        {!casillas ? (
          <dl className="ficha-datos">
            {antes}
            {campos.map((c) => <Dato key={c.col} etiqueta={c.etiqueta} valor={textoDe(c, fila[c.col], convenios)} />)}
            {despues}
          </dl>
        ) : (
          <form className="ficha-form" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
            <div className="ficha-casillas">
              {campos.map((c) => {
                const v = casillas[c.col] ?? casillaDe(c, fila[c.col])
                const poner = (n: string) => setCasillas((x) => ({ ...x, [c.col]: n }))
                const opciones = c.clase === 'sino' ? [{ valor: 'si', texto: 'Sí' }, { valor: 'no', texto: 'No' }] : c.opciones
                return (
                  <Casilla key={c.col} etiqueta={c.etiqueta}>
                    {(x) => opciones
                      ? <Selector {...x} valor={v} alCambiar={poner} opciones={[{ valor: '', texto: '—' }, ...opciones]} data-prueba={`${prueba}-${c.col}`} />
                      : <>
                          <Texto {...x} valor={v} alCambiar={poner} inputMode={c.clase === 'numero' ? 'numeric' : undefined} data-prueba={`${prueba}-${c.col}`}
                            list={c.clase === 'convenio' ? `${prueba}-convenios` : undefined} placeholder={c.clase === 'convenio' ? 'Código del convenio' : pistas?.[c.col]} />
                          {c.clase === 'convenio' && <datalist id={`${prueba}-convenios`}>{convenios.map((o) => <option key={o.codigo} value={o.codigo}>{o.nombre ?? o.codigo}</option>)}</datalist>}
                        </>}
                  </Casilla>
                )
              })}
            </div>
            {fallo && <p className="s-aviso-lista" data-tono="falta" role="alert">{fallo}</p>}
            <div className="ficha-botones">
              <Boton variante="principal" type="submit" disabled={ocupado} data-prueba={`${prueba}-guardar`}>{ocupado ? 'Guardando…' : 'Guardar'}</Boton>
              <Boton variante="fantasma" onClick={() => setCasillas(null)}>Cancelar</Boton>
            </div>
          </form>
        )}
        {children}
      </Tarjeta>
    </div>
  )
}
