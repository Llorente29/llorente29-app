// src/modules/conta/crm/embudos/clientes/ListaClientes.tsx
//
// EMB2 · «Clientes nuevos» en lista: una fila por persona o empresa, con su recorrido, lo siguiente que toca y cómo hablarle.
import { useState } from 'react'
import { BotonQuien, type AbrirPersona } from '../piezas'
import type { PasoEmbudo } from '../modelo'
import { tiempoEnPaso, type ColumnaClientes, type TarjetaCliente } from './modelo'
import type { Eleccion } from './TableroClientes'
import { Contactar, Siguiente, type AbrirCliente } from './piezas'

const FILAS = 100

export default function ListaClientes({ titulo, eleccion, filas, cols, yo, nombreDe, abrir, abrirPersona }: {
  titulo: string; eleccion: Eleccion | null; filas: TarjetaCliente[]; cols: ColumnaClientes[]; yo: string | null; nombreDe: (u: string | null) => string; abrir: AbrirCliente; abrirPersona: AbrirPersona | null
}) {
  const [entera, setEntera] = useState(false)
  const pintadas = entera ? filas : filas.slice(0, FILAS)
  const camino = cols.filter((c) => c.paso.cierre !== 'perdido' && c.paso.id !== 'sin-paso')
  const color = (p: PasoEmbudo) => cols.find((c) => c.paso.id === p.id)?.color
  return (
    <div className="cln-lista" data-eligiendo="true">
      <table aria-label={`Lista de ${titulo}`}>
        <thead><tr>{eleccion && <th><input type="checkbox" className="cln-elegir" aria-label="Elegir todos los que se ven" checked={pintadas.length > 0 && pintadas.every((t) => eleccion.elegidos.has(t.id))} onChange={(e) => eleccion.alElegir(pintadas.map((t) => t.id), e.target.checked)} /></th>}<th>Nombre</th><th>Paso</th><th>Lo siguiente</th><th className="emb-num">Importe</th><th className="cln-ancha">Tipo</th><th className="cln-ancha">Origen</th><th className="cln-ancha">Lo lleva</th><th>Contactar</th></tr></thead>
        <tbody>
          {pintadas.map((t) => {
            const aqui = camino.findIndex((c) => c.paso.id === t.paso.id)
            return (
              <tr key={t.id} data-elegida={!!eleccion?.elegidos.has(t.id)}>
                {eleccion && <td><input type="checkbox" className="cln-elegir" aria-label={`Elegir ${t.nombre}`} checked={eleccion.elegidos.has(t.id)} onChange={(e) => eleccion.alElegir([t.id], e.target.checked)} /></td>}
                <td><button type="button" className="cln-nombre" onClick={() => abrir(t.id)}>{t.nombre}</button>
                  <small data-parado={t.parada}>{t.paso.cierre ? '' : tiempoEnPaso(t)}{t.sinContestar && <span className="cln-nuevo">Sin contestar</span>}</small></td>
                <td className="cln-recorrido"><span aria-hidden>{camino.map((c, i) => <i key={c.paso.id} style={{ background: i <= aqui ? color(t.paso) : undefined }} />)}</span>{t.paso.nombre}</td>
                <td><Siguiente t={t} nombreDe={nombreDe} /></td>
                <td className="emb-num"><b>{t.importe}</b></td>
                <td className="cln-ancha">{t.tipo}</td><td className="cln-ancha">{t.origen}</td>
                <td className="cln-ancha">{abrirPersona ? <BotonQuien t={t} yo={yo} nombreDe={nombreDe} abrir={abrirPersona} /> : nombreDe(t.responsableId)}</td>
                <td><Contactar t={t} abrir={abrir} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {pintadas.length < filas.length && <button type="button" className="tl-mas" onClick={() => setEntera(true)}>Ver los {filas.length.toLocaleString('es-ES')}</button>}
    </div>
  )
}
