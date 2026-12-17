// src/modules/conta/renta/pantalla/ListaEjemplos.tsx
//
// Renta · P1 · La lista de la pestaña «Ejemplos inventados»: una fila por ejemplo con lo que el motor calcula al momento.
// Ninguna fila escondida (regla 7); ningún texto promete futuro. Teclado: flechas para recorrer, Intro abre la ficha.
import { useMemo, type KeyboardEvent } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, FlaskConical, Scale } from 'lucide-react'
import { Cabecera, Chip, Total } from '@/modules/conta/crm/piel/Piel'
import { EJEMPLOS, EJERCICIO_EJEMPLOS, calcularEjemplo, type Ejemplo } from './ejemplos'
import { ETIQUETA_SENTIDO, euros, sentido } from './formato'
import { Importe } from './piezas/Importe'
import { Avatar } from './piezas/Avatar'

function textoTributacion(e: Ejemplo, mejor?: 'individual' | 'conjunta'): string {
  if (e.tipo === 'individual') return 'Individual'
  return mejor === 'conjunta' ? 'Conjunta (la propuesta)' : 'Individual (la propuesta)'
}

export function ListaEjemplos({ alAbrir }: { alAbrir: (id: string) => void }) {
  const filas = useMemo(() => EJEMPLOS.map((e) => ({ e, c: calcularEjemplo(e) })), [])
  const devolver = filas.filter((f) => sentido(f.c.resultadoFinal) === 'devolver')
  const ingresar = filas.filter((f) => sentido(f.c.resultadoFinal) === 'ingresar')
  const suma = (l: typeof filas) => l.reduce((a, f) => a + f.c.resultadoFinal, 0)

  const teclas = (ev: KeyboardEvent<HTMLTableRowElement>, id: string) => {
    if (ev.key === 'Enter') { ev.preventDefault(); alAbrir(id); return }
    const salto = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0
    if (!salto) return
    ev.preventDefault()
    const filaSig = (salto > 0 ? ev.currentTarget.nextElementSibling : ev.currentTarget.previousElementSibling) as HTMLElement | null
    filaSig?.focus()
  }

  return (
    <>
      <Cabecera titulo={`Declaraciones de la renta ${EJERCICIO_EJEMPLOS}`}
        sub="Pestaña «Ejemplos inventados»: seis declaraciones que se calculan aquí, con el motor, para ver cómo trabaja." />
      <div className="renta-pestanas" role="tablist" aria-label="Pestañas de Renta">
        <button type="button" role="tab" aria-selected="true" className="renta-pestana">Ejemplos inventados <span className="renta-pestana-n">{filas.length}</span></button>
      </div>
      <div className="crm-cuerpo">
        <div className="crm-totales">
          <Total icono={FlaskConical} color="violeta" etiqueta="Ejemplos" cifra={filas.length} sub={`Ejercicio ${EJERCICIO_EJEMPLOS}`} />
          <Total icono={ArrowDownToLine} color="verde" etiqueta="A devolver" cifra={devolver.length} sub={euros(-suma(devolver))} />
          <Total icono={ArrowUpFromLine} color="ambar" etiqueta="A ingresar" cifra={ingresar.length} sub={euros(suma(ingresar))} />
          <Total icono={Scale} color="azul" etiqueta="Conjunta o individual" cifra={filas.filter((f) => f.c.tipo === 'unidad').length} sub="El motor propone la mejor" />
        </div>
        <table className="renta-tabla">
          <caption className="renta-solo-lector">Ejemplos inventados de declaraciones de la renta {EJERCICIO_EJEMPLOS}</caption>
          <thead>
            <tr><th scope="col">Ejemplo</th><th scope="col">Quién</th><th scope="col">Qué enseña del motor</th><th scope="col">Tributación</th><th scope="col" className="renta-der">Resultado</th></tr>
          </thead>
          <tbody>
            {filas.map(({ e, c }) => {
              const s = sentido(c.resultadoFinal)
              return (
                <tr key={e.id} tabIndex={0} className="renta-fila" onClick={() => alAbrir(e.id)} onKeyDown={(ev) => teclas(ev, e.id)}
                  aria-label={`${e.quien.join(' y ')}: ${ETIQUETA_SENTIDO[s]} ${euros(Math.abs(c.resultadoFinal))}`}>
                  <td data-et="Ejemplo"><Chip tono="violeta" titulo="Ejemplo inventado">{e.id} · Ejemplo</Chip></td>
                  <td data-et="Quién"><div className="renta-quien-con"><span className="renta-ava-hueco"><Avatar nombres={e.quien} /></span><div className="renta-quien"><button type="button" className="renta-enlace" onClick={(ev) => { ev.stopPropagation(); alAbrir(e.id) }}>{e.quien.join(' y ')}</button><span className="renta-titulo">{e.titulo}</span></div></div></td>
                  <td data-et="Qué enseña" className="renta-ensena">{e.ensena}</td>
                  <td data-et="Tributación">{textoTributacion(e, c.tipo === 'unidad' ? c.comparacion.mejor : undefined)}</td>
                  <td data-et="Resultado" className="renta-der">
                    <span className="renta-importe"><Importe cents={c.resultadoFinal} talla="fila" /></span>
                    <Chip tono={s === 'devolver' ? 'verde' : s === 'ingresar' ? 'ambar' : 'gris'}>{ETIQUETA_SENTIDO[s]}</Chip>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
