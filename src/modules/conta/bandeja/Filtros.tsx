// src/modules/conta/bandeja/Filtros.tsx
//
// Sumied (26/12) · Los filtros de Revisar: de qué cliente, cuáles (las listas o las que hay que mirar) y un texto. Con un
// despacho de muchos clientes, la lista entera no se puede recorrer. El filtro es de quien mira y se quita con un botón
// (regla 7: nada se esconde solo).

import { Search, X } from 'lucide-react'
import { hayFiltro, numeroEs, SIN_FILTRO, type ClienteBandeja, type EstadoFiltro, type Filtro } from './bandeja'

const ESTADOS: readonly { id: EstadoFiltro; nombre: string }[] = [
  { id: 'todas', nombre: 'Todas' }, { id: 'listas', nombre: 'Listas para aprobar' }, { id: 'mirar', nombre: 'Para mirar yo' },
]

export function Filtros({ filtro, poner, clientes, elegida }: {
  filtro: Filtro; poner: (f: Filtro) => void; clientes: readonly ClienteBandeja[]
  /** El cliente del filtro, aunque ya no le quede nada: sigue en la lista. */
  elegida: { id: string; nombre: string } | null
}) {
  const orden = [...clientes].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const falta = elegida && !clientes.some((c) => c.id === elegida.id) ? elegida : null
  return (
    <div className="bj-filtros" role="search" aria-label="Filtrar lo que espera" data-prueba="bandeja-filtros">
      <select aria-label="Cliente" data-prueba="bandeja-filtro-cliente" value={filtro.cliente ?? ''} data-puesto={filtro.cliente !== null || undefined}
        onChange={(e) => poner({ ...filtro, cliente: e.target.value || null })}>
        <option value="">Todos los clientes</option>
        {falta && <option value={falta.id}>{falta.nombre} (0)</option>}
        {orden.map((c) => <option key={c.id} value={c.id}>{c.nombre} ({numeroEs(c.total)})</option>)}
      </select>
      <div className="bj-filtro-estado" role="group" aria-label="Cuáles">
        {ESTADOS.map((e) => <button key={e.id} type="button" aria-pressed={filtro.estado === e.id} onClick={() => poner({ ...filtro, estado: e.id })}>{e.nombre}</button>)}
      </div>
      <label className="bj-filtro-texto">
        <Search size={16} aria-hidden="true" />
        <input type="search" aria-label="Buscar en lo que espera" placeholder="Proveedor, número o importe" value={filtro.texto} onChange={(e) => poner({ ...filtro, texto: e.target.value })} />
      </label>
      {hayFiltro(filtro) && <button type="button" className="bj-quitar" data-prueba="bandeja-quitar-filtros" onClick={() => poner(SIN_FILTRO)}><X size={15} aria-hidden="true" />Quitar filtros</button>}
    </div>
  )
}
