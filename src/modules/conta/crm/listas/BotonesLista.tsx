// src/modules/conta/crm/listas/BotonesLista.tsx
//
// CRML1 · Los dos botones de una lista del CRM: «Columnas» (cuáles y en qué orden: se arrastran o se mueven con las
// flechas) y «Excel» (baja lo que se ve, o solo lo elegido).
import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, FileSpreadsheet, GripVertical, SlidersHorizontal } from 'lucide-react'
import { alternar, llevar } from './columnas'
import type { Columnas } from './useColumnas'
import './listas.css'

export function BotonColumnas<K extends string>({ columnas }: { columnas: Columnas<K> }) {
  const [abierto, setAbierto] = useState(false)
  const [lado, setLado] = useState<'izquierda' | 'derecha'>('derecha')
  const [arrastrada, setArrastrada] = useState<K | null>(null)
  const caja = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setAbierto(false); boton.current?.focus() } }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla, true)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla, true) }
  }, [abierto])
  const { todas, tocadas, poner, reponer } = columnas
  return (
    <div className="lst-columnas" ref={caja}>
      <button ref={boton} type="button" className="tl-filtro" aria-expanded={abierto} aria-haspopup="dialog" onClick={(e) => { setLado(e.currentTarget.getBoundingClientRect().left < window.innerWidth / 2 ? 'izquierda' : 'derecha'); setAbierto(!abierto) }}><SlidersHorizontal size={14} aria-hidden />Columnas</button>
      {abierto && (
        <div className="lst-panel" data-lado={lado} role="dialog" aria-label="Columnas de la lista">
          <ul>
            {todas.map((c, i) => (
              <li key={c.clave} draggable data-arrastrada={arrastrada === c.clave || undefined}
                onDragStart={(e) => { setArrastrada(c.clave); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.clave) }}
                onDragEnd={() => setArrastrada(null)}
                onDragOver={(e) => { if (!arrastrada) return; e.preventDefault(); if (arrastrada !== c.clave) poner(llevar(todas, arrastrada, i)) }}
                onDrop={(e) => e.preventDefault()}>
                <GripVertical size={14} aria-hidden />
                <label><input type="checkbox" checked={c.visible} onChange={() => poner(alternar(todas, c.clave))} />{c.nombre}</label>
                <button type="button" disabled={i === 0} aria-label={`Subir ${c.nombre}`} onClick={() => poner(llevar(todas, c.clave, i - 1))}><ArrowUp size={14} aria-hidden /></button>
                <button type="button" disabled={i === todas.length - 1} aria-label={`Bajar ${c.nombre}`} onClick={() => poner(llevar(todas, c.clave, i + 1))}><ArrowDown size={14} aria-hidden /></button>
              </li>
            ))}
          </ul>
          <button type="button" className="lst-reponer" disabled={!tocadas} onClick={reponer}>Dejarlas como venían</button>
        </div>
      )}
    </div>
  )
}

/** Baja la lista en Excel. `cuantas` son las filas que saldrán: las elegidas o, si no hay, todas las que se ven. */
export function BotonExcel({ cuantas, elegidas = false, alBajar, clase = 'tl-filtro' }: { cuantas: number; elegidas?: boolean; alBajar: () => void; clase?: string }) {
  const n = cuantas.toLocaleString('es-ES')
  return (
    <button type="button" className={clase} disabled={!cuantas} onClick={alBajar}
      title={!cuantas ? 'No hay nada que sacar' : elegidas ? `Saca a Excel ${cuantas === 1 ? 'la elegida' : `las ${n} elegidas`}` : `Saca a Excel lo que se ve: ${n} ${cuantas === 1 ? 'fila' : 'filas'}`}>
      <FileSpreadsheet size={14} aria-hidden />Excel
    </button>
  )
}
