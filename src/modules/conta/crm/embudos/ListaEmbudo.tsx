// src/modules/conta/crm/embudos/ListaEmbudo.tsx
//
// EMB1 · El mismo embudo en lista: en el orden elegido, con lo cerrado siempre al final.
import { useState } from 'react'
import { loQueFalta, type TarjetaEmbudo } from './modelo'
import { BotonQuien, Proxima, Tiempo, type AbrirPersona } from './piezas'

const FILAS = 100

export default function ListaEmbudo({ nombre, filas, yo, nombreDe, abierta, alAbrir, abrirPersona }: {
  nombre: string; filas: TarjetaEmbudo[]; yo: string | null; nombreDe: (u: string | null) => string; abierta: string | null
  alAbrir: (id: string) => void; abrirPersona: AbrirPersona
}) {
  const [entera, setEntera] = useState(false)
  const pintadas = entera ? filas : filas.slice(0, FILAS)
  const conPuntos = filas.some((t) => t.puntos.length > 0)
  const conImporte = filas.some((t) => t.importe)
  return (
    <>
      <table className="emb-lista" aria-label={`Lista de ${nombre}`}>
        <thead><tr><th>Nombre</th><th>Paso</th>{conPuntos && <th className="emb-ancha">Falta</th>}{conImporte && <th className="emb-num">Importe</th>}<th>Próxima tarea</th><th className="emb-ancha">La lleva</th><th>Lleva ahí</th></tr></thead>
        <tbody>
          {pintadas.map((t) => (
            <tr key={t.id} data-abierta={abierta === t.id}>
              <td><button type="button" className="emb-abrir" onClick={() => alAbrir(t.id)}><strong>{t.nombre}</strong>{t.apoyo && <small>{t.apoyo}</small>}</button></td>
              <td>{t.paso.nombre}</td>
              {conPuntos && <td className="emb-ancha">{t.puntos.length ? loQueFalta(t) ?? 'Nada' : ''}</td>}
              {conImporte && <td className="emb-num">{t.importe}</td>}
              <td><Proxima t={t} nombreDe={nombreDe} /></td>
              <td className="emb-ancha"><BotonQuien t={t} yo={yo} nombreDe={nombreDe} abrir={abrirPersona} /></td>
              <td>{t.paso.cierre ? null : <Tiempo t={t} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pintadas.length < filas.length && <button type="button" className="tl-mas" onClick={() => setEntera(true)}>Ver las {filas.length.toLocaleString('es-ES')}</button>}
    </>
  )
}
