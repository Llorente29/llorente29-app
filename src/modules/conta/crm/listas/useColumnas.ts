// CRML1 · Las columnas elegidas de una lista, recordadas en este navegador (como la forma de ver las tareas).
import { useCallback, useMemo, useState } from 'react'
import { aGuardar, aplicar, leer, type Columna, type ColumnaElegida, type Eleccion } from './columnas'

export interface Columnas<K extends string> { todas: ColumnaElegida<K>[]; visibles: ColumnaElegida<K>[]; tocadas: boolean; poner: (cols: ColumnaElegida<K>[]) => void; reponer: () => void }

export function useColumnas<K extends string>(clave: string, defs: readonly Columna<K>[]): Columnas<K> {
  const [eleccion, setEleccion] = useState<Eleccion | null>(() => { try { return leer(window.localStorage.getItem(clave)) } catch { return null } })
  const todas = useMemo(() => aplicar(defs, eleccion), [defs, eleccion])
  const visibles = useMemo(() => todas.filter((c) => c.visible), [todas])
  const poner = useCallback((cols: ColumnaElegida<K>[]) => {
    const e = aGuardar(cols)
    setEleccion(e)
    try { window.localStorage.setItem(clave, JSON.stringify(e)) } catch { /* sin almacén: vale hasta recargar */ }
  }, [clave])
  const reponer = useCallback(() => { setEleccion(null); try { window.localStorage.removeItem(clave) } catch { /* igual */ } }, [clave])
  return { todas, visibles, tocadas: !!eleccion, poner, reponer }
}
