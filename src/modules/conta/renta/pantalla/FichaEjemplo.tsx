// src/modules/conta/renta/pantalla/FichaEjemplo.tsx
//
// Renta · P1 · La ficha de un ejemplo, de solo lectura: lo que entra, lo que el motor concluye y cada casilla con su traza
// («Cómo»). R4: arriba, el resultado y «Cómo se llega» (piezas/TarjetaResultado, piezas/ComoSeLlega, desde camino.ts). Las casillas a cero, en gris; la casilla sin descripción citable, en ámbar (casillas.ts). Si el ejemplo es un
// matrimonio, antes va la comparación conjunta/individual con la propuesta del motor (#1193).
import { useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Ayuda, Cabecera, Chip, Vacio } from '@/modules/conta/crm/piel/Piel'
import type { Resultado } from '../motor/calcular'
import { calcularEjemplo, EJERCICIO_EJEMPLOS, type CalculoEjemplo, type Ejemplo } from './ejemplos'
import { descripcionDe, FUENTE_DESCRIPCIONES } from './casillas'
import { euros, importeDeCasilla } from './formato'
import { caminoDe, calculosDeEjemplo, frasePorSeparado, paraRevisar } from './camino'
import { TarjetaResultado } from './piezas/TarjetaResultado'
import { ComoSeLlega } from './piezas/ComoSeLlega'

/** Cada cálculo que el ejemplo enseña: uno, o (matrimonio) las dos individuales y la conjunta. */
interface Calculo { clave: string; etiqueta: string; resultado: Resultado }

function calculosDe(e: Ejemplo, c: CalculoEjemplo): Calculo[] {
  if (c.tipo === 'individual') return [{ clave: 'unica', etiqueta: e.quien[0], resultado: c.resultado }]
  const r: Calculo[] = c.comparacion.individuales.map((res, i) => ({ clave: `ind${i}`, etiqueta: `Individual de ${e.quien[i]}`, resultado: res }))
  if (c.comparacion.conjunta) r.push({ clave: 'conj', etiqueta: 'Conjunta', resultado: c.comparacion.conjunta })
  return r
}

function TablaCasillas({ r }: { r: Resultado }) {
  const trazas = new Map(r.traza.map((t) => [t.casilla, t.como]))
  const lista = Object.keys(r.casillas).sort()
  return (
    <table className="renta-tabla renta-casillas">
      <caption className="renta-solo-lector">Casillas del cálculo</caption>
      <thead><tr><th scope="col">Casilla</th><th scope="col">Qué es</th><th scope="col" className="renta-der">Importe</th><th scope="col">Cómo</th></tr></thead>
      <tbody>
        {lista.map((k) => {
          const v = r.casillas[k]
          const desc = descripcionDe(k)
          const como = trazas.get(k)
          return (
            <tr key={k} className={v === 0 ? 'renta-cero' : undefined}>
              <td data-et="Casilla" className="renta-codigo">{k}</td>
              <td data-et="Qué es">
                {desc
                  ? <span title={`Fuente: ${FUENTE_DESCRIPCIONES}`}>{desc.texto}{desc.articulo && <span className="renta-cita"> · {desc.articulo}</span>}</span>
                  : <span className="renta-sin-desc">Sin descripción</span>}
              </td>
              <td data-et="Importe" className="renta-der renta-num">{importeDeCasilla(k, v)}</td>
              <td data-et="Cómo">
                {como
                  ? <details className="renta-como"><summary>Cómo</summary><p>{como}</p></details>
                  : <span className="renta-dato">Dato de entrada</span>}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

export function FichaEjemplo({ ejemplo, alVolver }: { ejemplo: Ejemplo | null; alVolver: () => void }) {
  const [elegido, setElegido] = useState<string | null>(null)
  if (!ejemplo) {
    return (
      <div className="crm-cuerpo">
        <Vacio titulo="Este ejemplo no existe.">Los ejemplos van de E1 a E6.</Vacio>
        <button type="button" className="renta-volver" onClick={alVolver}><ArrowLeft size={14} aria-hidden />Volver a la lista</button>
      </div>
    )
  }
  const c = calcularEjemplo(ejemplo)
  const calculos = calculosDe(ejemplo, c)
  const propuesto = c.tipo === 'unidad' ? (c.comparacion.mejor === 'conjunta' ? 'conj' : 'ind0') : 'unica'
  const activo = calculos.find((x) => x.clave === (elegido ?? propuesto)) ?? calculos[0]
  const u = c.tipo === 'unidad' ? c.comparacion : null
  // R4 · El héroe: el cálculo que da el resultado (el del ejemplo, la conjunta o las dos individuales sumadas).
  const delResultado = calculosDeEjemplo(ejemplo, c)
  const camino = caminoDe(delResultado)
  const revisar = paraRevisar(delResultado, (k) => descripcionDe(k) !== null)
  const irACasillas = () => document.getElementById('renta-casillas')?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <>
      <Cabecera
        titulo={<>{ejemplo.quien.join(' y ')} <Chip tono="violeta">Ejemplo</Chip></>}
        sub={`${ejemplo.titulo} · ejercicio ${EJERCICIO_EJEMPLOS}. ${ejemplo.ensena}`}
        derecha={<button type="button" className="renta-volver" onClick={alVolver}><ArrowLeft size={14} aria-hidden />Volver a la lista</button>} />
      <div className="crm-cuerpo">
        <div className="renta-heroe">
          <TarjetaResultado camino={camino} revisar={revisar} alRevisar={irACasillas}
            sub={!u ? undefined : u.mejor === 'conjunta' ? 'Con la conjunta, la que propone el motor'
              : frasePorSeparado(ejemplo.quien, u.individuales.map((r) => r.casillas['0670'] ?? 0))} />
          <ComoSeLlega camino={camino} />
        </div>

        {u && (
          <section className="renta-seccion" aria-labelledby="renta-comp">
            <h2 id="renta-comp">Conjunta o individual</h2>
            <div className="renta-comp">
              <div className="renta-comp-caja"><span>Suma de las individuales</span><b className="renta-num">{euros(u.totalIndividual)}</b></div>
              <div className="renta-comp-caja">
                <span>Conjunta</span>
                {u.totalConjunta !== undefined ? <b className="renta-num">{euros(u.totalConjunta)}</b> : <b className="renta-sin-desc">No cabe</b>}
                {u.sinConjunta && <small>{u.sinConjunta}</small>}
              </div>
              <div className="renta-comp-caja renta-comp-mejor"><span>Propuesta del motor</span><b>{u.mejor === 'conjunta' ? 'Conjunta' : 'Individual'}</b><small>Ahorra {euros(u.ahorro)} frente a la otra.</small></div>
            </div>
            <Ayuda>Negativo es a devolver. A igualdad, el motor propone la individual: no ata a la responsabilidad solidaria de la conjunta.</Ayuda>
          </section>
        )}

        <section className="renta-seccion" aria-labelledby="renta-casillas">
          <div className="renta-seccion-cab">
            <h2 id="renta-casillas">Casillas calculadas</h2>
            {calculos.length > 1 && (
              <div className="crm-par" role="radiogroup" aria-label="Qué cálculo ver">
                {calculos.map((x) => (
                  <button key={x.clave} type="button" role="radio" aria-checked={x.clave === activo.clave} className="crm-par-op renta-tactil" onClick={() => setElegido(x.clave)}>{x.etiqueta}{x.clave === propuesto ? ' ★' : ''}</button>
                ))}
              </div>
            )}
          </div>
          <TablaCasillas r={activo.resultado} />
          <Ayuda>La casilla «Sin descripción» no tiene un texto que se pueda citar todavía: no es un error del cálculo. Las descripciones salen de la traza del motor.</Ayuda>
        </section>
      </div>
    </>
  )
}
