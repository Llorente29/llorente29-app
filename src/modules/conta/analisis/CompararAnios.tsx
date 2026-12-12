// src/modules/conta/analisis/CompararAnios.tsx
//
// E6ci · «Análisis» › «Comparar años» (maqueta E6, estado 14, aprobada por Julio el 07/12): lo que va de año de este
// año y de los dos de antes (Ventas, Margen bruto, Personal, EBITDA, Resultado y dos %), y los ingresos mes a mes del
// año pasado (claro) frente a este (oscuro). Lee aparte el informe del mismo mes del año pasado (E6d); las cuentas, en
// lib/analisisAnios.ts. Un clic en Ventas o en Personal abre el mayor de ese año.

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import type { InformeCliente } from '@/modules/conta/lib/informeCliente'
import { cifra, nombreMes } from '@/modules/conta/lib/analisis'
import { cambio, comparar, ingresosMesAMes, valorComparar } from '@/modules/conta/lib/analisisAnios'
import { leerAnioAnterior } from '@/modules/conta/services/analisisService'
import './e6ci.css'

const MAS_ES_MEJOR: ReadonlySet<string> = new Set(['ventas', 'margen', 'ebitda', 'resultado'])

/** Lee el informe del año pasado y pinta la pestaña. */
export default function CompararAniosConDatos({ inf }: { inf: InformeCliente }) {
  const clave = `${inf.empresa.id}|${inf.mes}`
  const [r, setR] = useState<{ clave: string; anterior: InformeCliente | null } | null>(null)
  useEffect(() => {
    let vivo = true
    leerAnioAnterior(inf.empresa.id, inf.mes).then((anterior) => { if (vivo) setR({ clave, anterior }) })
    return () => { vivo = false }
  }, [inf.empresa.id, inf.mes, clave])
  if (!r || r.clave !== clave) return <p className="an-vacio" role="status">Leyendo {nombreMes(`${Number(inf.mes.slice(0, 4)) - 1}${inf.mes.slice(4)}`)} para comparar…</p>
  return <CompararAnios inf={inf} anterior={r.anterior} />
}

/** Lo que se ve, sin leer nada (se prueba pintado: tests/unit/modules/conta/e6ci/pestanas.test.tsx). */
export function CompararAnios({ inf, anterior }: { inf: InformeCliente; anterior: InformeCliente | null }) {
  const navegar = useNavigate()
  const c = comparar(inf, anterior)
  const meses = ingresosMesAMes(inf, anterior)
  const ahora = c.anios[c.anios.length - 1]
  const antes = c.anios.length > 1 ? c.anios[c.anios.length - 2] : null
  const mayor = (cuenta: string, anio: number) =>
    navegar(`${rutaConta(`${CONTA.rutas.libros}/mayor/libro-mayor`)}?cuenta=${encodeURIComponent(cuenta)}&ejercicio=${anio}`)
  const y = Number(inf.mes.slice(0, 4))
  const alto = 96

  return (
    <>
      <section className="an-caja an-caja-pyg" aria-label="Comparar años">
        <div className="an-desliza">
          <table className="an-pyg e6ci-cmp" aria-label={`Comparar años: ${c.tramo.toLowerCase()}`}>
            <thead>
              <tr>
                <th scope="col">{c.tramo}</th>
                {c.anios.map((a) => <th key={a} scope="col">{a}</th>)}
                {antes !== null && <th scope="col">{ahora} vs {antes}</th>}
              </tr>
            </thead>
            <tbody>
              {c.filas.map((f) => {
                const ya = f.valores[f.valores.length - 1], antesV = f.valores[f.valores.length - 2]
                const v = antes !== null ? cambio(f, ya, antesV) : ''
                // Lo que cuanto más, mejor (ventas, margen, EBITDA, resultado): en rojo si va a peor, aunque el cambio sea
                // «×7,2» (de −5.411 a −39.158). Lo demás, en rojo si baja, como la maqueta.
                const peor = MAS_ES_MEJOR.has(f.id) ? ya !== null && antesV !== null && ya < antesV : v.startsWith('−')
                return (
                  <tr key={f.id} data-clase={f.clase}>
                    <td>{f.texto}</td>
                    {f.valores.map((x, i) => {
                      const texto = valorComparar(f, x)
                      const anio = c.anios[i]
                      return (
                        <td key={anio} data-neg={x !== null && f.unidad === 'euros' && x < 0 ? 'si' : undefined}>
                          {f.cuenta && x !== null && Math.round(x) !== 0
                            ? <button type="button" className="an-cifra" title={`Abrir el mayor de ${f.texto.toLowerCase()} de ${anio}`} onClick={() => mayor(f.cuenta!, anio)}>{texto}</button>
                            : texto}
                        </td>
                      )
                    })}
                    {antes !== null && <td data-neg={v && peor ? 'si' : undefined}>{v}</td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
      {c.sinApuntes.length > 0 && (
        <p className="an-nota e6ci-pie">{c.sinApuntes.join(' y ')}: sin apuntes de {c.tramo.toLowerCase()}, no sale{c.sinApuntes.length > 1 ? 'n' : ''}.</p>
      )}
      {!anterior && <p className="an-nota e6ci-pie">No se ha podido leer {y - 1} entero para sacar {y - 2}: salen solo {y - 1} y {y}.</p>}

      <section className="an-caja" aria-label="Ingresos mes a mes">
        <h3>Ingresos mes a mes<small>{y - 1} claro · {y} oscuro</small></h3>
        <div className="an-dentro">
          <div className="e6ci-barras" role="img" style={{ height: alto + 16 }}
            aria-label={`Ingresos de cada mes: ${meses.map((m) => `${m.etiqueta} ${y - 1} ${m.antes === null ? 'sin dato' : cifra(m.antes)}, ${y} ${m.ahora === null ? 'sin dato' : cifra(m.ahora)}`).join('; ')}`}>
            {meses.map((m) => (
              <div key={m.mes} className="e6ci-par">
                <div className="e6ci-dos" style={{ height: alto }}>
                  <i data-anio="antes" style={{ height: `${m.altoAntes * 100}%` }} title={`${m.etiqueta} ${y - 1}: ${m.antes === null ? 'sin dato' : `${cifra(m.antes)} €`}`} />
                  <i data-anio="ahora" style={{ height: `${m.altoAhora * 100}%` }} title={`${m.etiqueta} ${y}: ${m.ahora === null ? 'sin dato' : `${cifra(m.ahora)} €`}`} />
                </div>
                <span>{m.etiqueta}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
