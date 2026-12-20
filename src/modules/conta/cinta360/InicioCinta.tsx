// src/modules/conta/cinta360/InicioCinta.tsx
//
// Paso 2 de Sumied (20/12) · El Inicio con la piel de la cinta (maqueta «Hoy en el despacho»): tres cifras arriba, lo que
// vence en dos semanas y, al lado, «Esta noche he hecho». Cada cifra se abre en la pantalla que la forma. Lo que dice, y de
// dónde sale, está en inicioCinta.ts; aquí solo se lee y se pinta. Lo que no se ha podido leer lo dice, con «Reintentar»:
// nunca un 0 que no es.

import { Link } from 'react-router-dom'
import { CONTA, rutaConta, rutaDocumentos, rutaImpuestos } from '@/config/navegacion'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { avisosDeImpuestos, frasePlazo } from '@/modules/conta/lib/plazosImpuestos'
import { ayerEnMadrid, hechoDesdeAyer, perfilFiscal, recibidasPorEstado } from '@/modules/conta/services/inicioService'
import { fechaVista } from '@/modules/conta/nucleo/ficha/teclas'
import { AUN_NO_EN_EL_INICIO, cifraEmpresas, cifraPorMirar, cifraVencimientos, lineasDeHecho, type CifraInicio } from './inicioCinta'

export function InicioCinta() {
  const { empresas, inactivas, activa, cargando } = useEmpresas()
  const hoy = hoyEnMadrid()
  const id = activa?.id ?? null
  // Envuelto: `datos` null es «leyendo»; `perfil: null`, que la empresa no tiene sus impuestos dados de alta.
  const perfil = useLeer(id ? () => perfilFiscal(id).then((p) => ({ p })) : null, `${id}:c360-perfil`)
  const porMirar = useLeer(id ? () => recibidasPorEstado(id, hoy) : null, `${id}:${hoy}:c360-por-mirar`)
  const hecho = useLeer(id ? () => hechoDesdeAyer(id, ayerEnMadrid(hoy)) : null, `${id}:${hoy}:c360-hecho`)

  if (cargando) return <div className="c360-pantalla"><p className="c360-nota">Leyendo las empresas…</p></div>
  if (!activa) {
    return (
      <div className="c360-pantalla">
        <p>Aún no hay ninguna empresa en el despacho. <Link className="c360-enlace" to={rutaConta(CONTA.rutas.alta)}>Dar de alta la primera</Link></p>
      </div>
    )
  }

  const avisos = perfil.datos?.p ? avisosDeImpuestos(perfil.datos.p, hoy) : []
  const cifras: (CifraInicio | { id: string; fallo: string; reintentar: () => void } | null)[] = [
    cifraEmpresas(empresas.length, inactivas?.length ?? 0, rutaConta(CONTA.rutas.despachoEmpresas)),
    perfil.error ? { id: 'vencen', fallo: 'No se han podido leer los plazos de impuestos.', reintentar: perfil.recargar }
      : perfil.datos ? cifraVencimientos(avisos, activa.nombre, rutaImpuestos()) : null,
    porMirar.error ? { id: 'por-mirar', fallo: 'No se han podido contar las facturas por mirar.', reintentar: porMirar.recargar }
      : porMirar.datos ? cifraPorMirar(porMirar.datos, rutaDocumentos()) : null,
  ]

  return (
    <div className="c360-pantalla" data-prueba="inicio-cinta">
      <div className="c360-cifras">
        {cifras.map((c, i) => c === null ? <div key={i} className="c360-cifra" aria-busy="true"><span className="c360-cifra-titulo">Leyendo…</span></div>
          : 'fallo' in c ? <div key={c.id} className="c360-cifra c360-fallo" role="alert">{c.fallo}<button type="button" onClick={c.reintentar}>Reintentar</button></div>
          : (
            <Link key={c.id} to={c.ruta} className="c360-cifra" data-tono={c.tono} data-prueba={`inicio-cifra-${c.id}`}>
              <span className="c360-cifra-titulo">{c.titulo}</span>
              <span className="c360-cifra-valor">{c.valor}</span>
              <span className="c360-cifra-pie">{c.pie}</span>
            </Link>
          ))}
      </div>

      <div className="c360-fila">
        <section className="c360-caja" aria-labelledby="c360-vence">
          <div className="c360-caja-cabeza">
            <h2 id="c360-vence">Lo que vence en las próximas dos semanas · {activa.nombre}</h2>
            <Link to={rutaImpuestos()}>Ver los impuestos</Link>
          </div>
          {perfil.error ? <p className="c360-caja-vacia c360-fallo">No se han podido leer los plazos.<button type="button" onClick={perfil.recargar}>Reintentar</button></p>
            : !perfil.datos ? <p className="c360-caja-vacia">Leyendo…</p>
            : !perfil.datos.p ? <p className="c360-caja-vacia">{activa.nombre} aún no tiene sus impuestos dados de alta.</p>
            : avisos.length === 0 ? <p className="c360-caja-vacia">Nada de {activa.nombre} vence en las próximas dos semanas.</p>
            : (
              <div style={{ overflowX: 'auto' }}>
                <table className="c360-tabla">
                  <thead><tr><th scope="col">Qué</th><th scope="col">Vence</th><th scope="col">Plazos</th></tr></thead>
                  <tbody>
                    {avisos.map((a) => (
                      <tr key={`${a.modelo}-${a.hasta}`}>
                        <th scope="row">Modelo {a.modelo} · {a.que}</th>
                        <td>{fechaVista(a.hasta)}</td>
                        <td>{frasePlazo(a, hoy)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </section>

        <div className="c360-caja-lado">
          <section className="c360-noche" aria-labelledby="c360-noche">
            <h2 id="c360-noche">Esta noche he hecho</h2>
            {hecho.error ? <p className="c360-fallo">No se ha podido leer lo que he hecho.<button type="button" onClick={hecho.recargar}>Reintentar</button></p>
              : !hecho.datos ? <p>Leyendo…</p>
              : lineasDeHecho(hecho.datos).length === 0 ? <p>Desde ayer no he hecho nada solo en {activa.nombre}.</p>
              : <ul>{lineasDeHecho(hecho.datos).map((l) => <li key={l}>{l}</li>)}</ul>}
            {hecho.datos && hecho.datos.asientosParaRevisar > 0 && <Link className="c360-enlace" to={rutaConta(CONTA.rutas.libroDiario)}>Revisar los asientos</Link>}
          </section>
        </div>
      </div>

      <p className="c360-nota">{AUN_NO_EN_EL_INICIO}</p>
    </div>
  )
}
