// src/modules/conta/despacho/PorConfirmarSeccion.tsx
//
// AUT3 (27/12) · «Por confirmar en las fichas», arriba en el Semáforo de autónomos: con nombre y código, qué tienen los libros de ERP10 que la
// ficha de Sumied no dice, y quién lleva la simplificada puesta de serie. Solo enseña y lleva a sus impuestos: aquí no se cambia ninguna ficha.
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { clasesBoton } from '@/modules/conta/diseno/valores'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { avisoDePlazo, cuentaPorMotivo, porConfirmar, type FichaImpuestos, type PorConfirmar } from '@/modules/conta/despacho/porConfirmar'
import type { FilaAutonomo, Marca } from '@/modules/conta/despacho/semaforo'

const TRAMO_ALTO = 6

export function PorConfirmarSeccion({ filas, fichas, empresaDeCodigo, marcas, hoy, quien, alAbrir }: {
  filas: readonly FilaAutonomo[]; fichas: readonly FichaImpuestos[]; empresaDeCodigo: Readonly<Record<string, string>>; marcas: readonly Marca[]
  hoy: Date; quien: (id: string | null) => string; alAbrir: (codigo: string) => void
}) {
  const navegar = useNavigate()
  const { elegir } = useEmpresas()
  const { lista, simplificada } = useMemo(() => porConfirmar(filas, fichas, empresaDeCodigo, marcas, hoy.getFullYear()), [filas, fichas, empresaDeCodigo, marcas, hoy])
  if (!lista.length && !simplificada.length) return null
  const cuenta = cuentaPorMotivo(lista)
  const plazo = cuenta.some((c) => c.texto.includes('115')) ? avisoDePlazo(hoy) : null
  const abrirImpuestos = (x: PorConfirmar) => { elegir(x.empresa); navegar(rutaConta('ajustes/impuestos')) }
  const altos = simplificada.filter((x) => x.tramo === TRAMO_ALTO).length

  return (
    <section className="s-sem-caja" aria-label="Por confirmar en las fichas" data-prueba="por-confirmar">
      <h2>Por confirmar en las fichas</h2>
      <p className="s-sem-apoyo">Al dar de alta en bloque, Sumied rellenó datos que ERP10 no dice. Aquí está lo que sus libros contradicen. No se ha cambiado nada: míralo y ponlo en sus impuestos.</p>
      {plazo && <p className="s-sem-aviso" data-tono="duda" role="status">{plazo}</p>}
      {cuenta.length > 0 && <p data-prueba="por-confirmar-cuenta">{cuenta.map((c) => `${c.texto}: ${c.n}`).join(' · ')}</p>}
      {lista.length > 0 && (
        <div className="s-sem-tabla-envoltura">
          <table className="s-sem-tabla">
            <thead><tr><th>Código</th><th>Nombre</th><th>Qué no cuadra</th><th aria-label="Abrir" /></tr></thead>
            <tbody>
              {lista.map((x) => (
                <tr key={x.codigo}>
                  <td><button type="button" className={clasesBoton({ variante: 'enlace' })} title="Ver sus situaciones y marcar si lo usa o no" onClick={() => alAbrir(x.codigo)}>{x.codigo}</button></td>
                  <td>{x.nombre ?? '(sin leer)'}</td>
                  <td>
                    <span className="s-sem-chips">
                      {x.motivos.map((m) => (
                        <span key={m.clave} className="s-sem-chip" data-color={m.mirado ? 'verde' : m.clave === '115' ? 'rojo' : 'ambar'} title={m.detalle}>
                          {m.texto}{m.mirado ? ` · ${quien(m.mirado.marcado_por)} dijo que no` : ''}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td><button type="button" className={clasesBoton({})} onClick={() => abrirImpuestos(x)}>Abrir sus impuestos</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {simplificada.length > 0 && (
        <details data-prueba="por-confirmar-simplificada">
          <summary>Directa simplificada o normal ({simplificada.length})</summary>
          <p className="s-sem-apoyo">ERP10 solo dice «estimación directa». La simplificada es la que toca salvo renuncia o más de 600.000 € de ventas, y por eso se puso de serie. Se confirma con su última Renta.
            {altos > 0 ? ` Los ${altos} primeros pasan de 300.000 €: empieza por ellos.` : ''}</p>
          <p className="s-sem-apoyo">{simplificada.map((x) => `${x.codigo} ${x.nombre ?? '(sin leer)'}`).join(' · ')}</p>
        </details>
      )}
    </section>
  )
}
