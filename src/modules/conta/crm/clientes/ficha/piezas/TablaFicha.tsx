// FD1 · TablaFicha: tabla densa con columnas tipadas (texto, importe, fecha, chip), fila total, filas «baja» en tenue y
// «Ver las N» si hay más de `limite`. En móvil cada fila pasa a bloque (primera columna en negrita, el resto etiqueta/valor).
import { useState, type ReactNode } from 'react'
import { Chip, type TonoChip } from '@/modules/conta/crm/piel/Piel'
import { LIMITE_FILAS, recortar, textoVerTodas } from '@/modules/conta/crm/clientes/ficha/piezas/tablaFicha'
import '@/modules/conta/crm/clientes/ficha/piezas/piezas.css'

export interface ColumnaFicha<T> {
  id: string
  titulo: string
  tipo: 'texto' | 'importe' | 'fecha' | 'chip'
  /** Lo que se pinta. En `chip`, el texto del chip. */
  valor: (fila: T) => ReactNode
  /** Solo para `chip`. */
  tono?: (fila: T) => TonoChip
}

export function TablaFicha<T>({ etiqueta, columnas, filas, clave, baja, total, limite = LIMITE_FILAS }: {
  etiqueta: string
  columnas: ColumnaFicha<T>[]
  filas: T[]
  clave: (fila: T) => string
  /** Fila «baja»: sale en tenue. */
  baja?: (fila: T) => boolean
  /** Fila total, al final: un valor por id de columna. */
  total?: Record<string, ReactNode>
  limite?: number
}) {
  const [todas, setTodas] = useState(false)
  const { visibles, ocultas } = recortar(filas, limite, todas)
  return (
    <div className="fc-tabla-caja">
      <table className="fc-tabla" aria-label={etiqueta}>
        <thead>
          <tr>{columnas.map((c) => <th key={c.id} scope="col" className={`fc-c-${c.tipo}`}>{c.titulo}</th>)}</tr>
        </thead>
        <tbody>
          {visibles.map((f) => (
            <tr key={clave(f)} className={baja?.(f) ? 'fc-fila-baja' : undefined}>
              {columnas.map((c) => (
                <td key={c.id} data-et={c.titulo} className={`fc-c-${c.tipo}`}>
                  {c.tipo === 'chip' ? <Chip tono={c.tono?.(f) ?? 'gris'}>{c.valor(f)}</Chip> : c.valor(f)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {total && (
          <tfoot>
            <tr>{columnas.map((c) => <td key={c.id} data-et={c.titulo} className={`fc-c-${c.tipo}`}>{total[c.id] ?? null}</td>)}</tr>
          </tfoot>
        )}
      </table>
      {(ocultas > 0 || (todas && filas.length > limite)) && (
        <button type="button" className="fc-ver-todas" onClick={() => setTodas((x) => !x)}>{todas ? 'Ver menos' : textoVerTodas(filas.length)}</button>
      )}
    </div>
  )
}
