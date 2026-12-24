// src/modules/conta/crm/embudos/clientes/ListaClientes.tsx
//
// EMB2 · «Clientes nuevos» en lista: una fila por persona o empresa, con su recorrido, lo siguiente que toca y cómo hablarle.
// CRML1 · Qué columnas y en qué orden lo elige quien mira (columnasClientes.ts).
import { useState } from 'react'
import { BotonQuien, type AbrirPersona } from '../piezas'
import type { PasoEmbudo } from '../modelo'
import type { ColumnaElegida } from '@/modules/conta/crm/listas/columnas'
import { esAncha, type ColCliente } from './columnasClientes'
import { tiempoEnPaso, type ColumnaClientes, type TarjetaCliente } from './modelo'
import type { Eleccion } from './TableroClientes'
import { Contactar, Siguiente, type AbrirCliente } from './piezas'

const FILAS = 100

export default function ListaClientes({ titulo, eleccion, columnas, filas, cols, yo, nombreDe, abrir, abrirPersona }: {
  titulo: string; eleccion: Eleccion | null; columnas: ColumnaElegida<ColCliente>[]; filas: TarjetaCliente[]; cols: ColumnaClientes[]; yo: string | null; nombreDe: (u: string | null) => string; abrir: AbrirCliente; abrirPersona: AbrirPersona | null
}) {
  const [entera, setEntera] = useState(false)
  const pintadas = entera ? filas : filas.slice(0, FILAS)
  const camino = cols.filter((c) => c.paso.cierre !== 'perdido' && c.paso.id !== 'sin-paso')
  const color = (p: PasoEmbudo) => cols.find((c) => c.paso.id === p.id)?.color
  const celda = (col: ColCliente, t: TarjetaCliente, aqui: number) => {
    switch (col) {
      case 'paso': return <td key={col} className="cln-recorrido"><span aria-hidden>{camino.map((c, i) => <i key={c.paso.id} style={{ background: i <= aqui ? color(t.paso) : undefined }} />)}</span>{t.paso.nombre}</td>
      case 'siguiente': return <td key={col}><Siguiente t={t} nombreDe={nombreDe} /></td>
      case 'importe': return <td key={col} className="emb-num"><b>{t.importe}</b></td>
      case 'tipo': return <td key={col} className="cln-ancha">{t.tipo}</td>
      case 'origen': return <td key={col} className="cln-ancha">{t.origen}</td>
      case 'persona': return <td key={col} className="cln-ancha">{abrirPersona ? <BotonQuien t={t} yo={yo} nombreDe={nombreDe} abrir={abrirPersona} /> : nombreDe(t.responsableId)}</td>
      case 'contactar': return <td key={col}><Contactar t={t} abrir={abrir} /></td>
      case 'telefono': return <td key={col} className="cln-ancha">{t.telefono}</td>
      case 'correo': return <td key={col} className="cln-ancha">{t.correo}</td>
      case 'entro': return <td key={col} className="cln-ancha">{new Date(t.ficha.creado_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: '2-digit' })}</td>
      case 'dias': return <td key={col} className="emb-num cln-ancha">{t.dias}</td>
    }
  }
  return (
    <div className="cln-lista" data-eligiendo="true">
      <table aria-label={`Lista de ${titulo}`}>
        <thead><tr>{eleccion && <th><input type="checkbox" className="cln-elegir" aria-label="Elegir todos los que se ven" checked={pintadas.length > 0 && pintadas.every((t) => eleccion.elegidos.has(t.id))} onChange={(e) => eleccion.alElegir(pintadas.map((t) => t.id), e.target.checked)} /></th>}<th>Nombre</th>{columnas.map((c) => <th key={c.clave} className={c.clave === 'importe' || c.clave === 'dias' ? `emb-num${esAncha(c.clave) ? ' cln-ancha' : ''}` : esAncha(c.clave) ? 'cln-ancha' : undefined}>{c.nombre}</th>)}</tr></thead>
        <tbody>
          {pintadas.map((t) => {
            const aqui = camino.findIndex((c) => c.paso.id === t.paso.id)
            return (
              <tr key={t.id} data-elegida={!!eleccion?.elegidos.has(t.id)}>
                {eleccion && <td><input type="checkbox" className="cln-elegir" aria-label={`Elegir ${t.nombre}`} checked={eleccion.elegidos.has(t.id)} onChange={(e) => eleccion.alElegir([t.id], e.target.checked)} /></td>}
                <td><button type="button" className="cln-nombre" onClick={() => abrir(t.id)}>{t.nombre}</button>
                  <small data-parado={t.parada}>{t.paso.cierre ? '' : tiempoEnPaso(t)}{t.sinContestar && <span className="cln-nuevo">Sin contestar</span>}</small></td>
                {columnas.map((c) => celda(c.clave, t, aqui))}
              </tr>
            )
          })}
        </tbody>
      </table>
      {pintadas.length < filas.length && <button type="button" className="tl-mas" onClick={() => setEntera(true)}>Ver los {filas.length.toLocaleString('es-ES')}</button>}
    </div>
  )
}
