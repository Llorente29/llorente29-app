// src/modules/conta/renta/mesa/useHacer.ts
//
// REN6 · Hacer algo en Renta y decirlo (regla 8): la frase, cómo deshacerlo si se puede, o el porqué si falla. Lo comparten el inicio, los clientes y la mesa.
import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Hacer } from '@/modules/conta/crm/embudos/PanelEmbudo'
import { useTostada } from '@/modules/conta/crm/tareas/useTostada'
import { claveRenta } from './useMesa'

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function useHacer(cuenta: string) {
  const qc = useQueryClient()
  const { tostada, decir, callar } = useTostada()
  const [ocupado, setOcupado] = useState(false)

  // Primero se corta lo que se esté leyendo: react-query no repite una primera lectura a medias (visto en Tareas).
  const releer = useCallback(async () => {
    const claves = [[...claveRenta(cuenta)], ['crm', 'tareas'], ['crm', 'ficha'], ['crm', cuenta, 'renta']]
    await Promise.all(claves.map((queryKey) => qc.cancelQueries({ queryKey })))
    await Promise.all(claves.map((queryKey) => qc.invalidateQueries({ queryKey })))
  }, [qc, cuenta])

  /** Hace algo y lo dice: su frase, o la frase y cómo deshacerlo. Si falla, el porqué. Al acabar, vuelve a leer. */
  const hacer = useCallback<Hacer>(async (f) => {
    const fallo = (e: unknown) => decir(false, mensaje(e))
    setOcupado(true)
    try {
      const r = await f()
      if (typeof r === 'string') decir(true, r)
      else if (r) decir(true, r.texto, () => void r.deshacer().then((t) => decir(true, t), fallo).then(releer))
      return true
    } catch (e) { fallo(e); return false } finally {
      await releer()
      setOcupado(false)
    }
  }, [decir, releer])
  return { hacer, ocupado, releer, tostada, decir, callar }
}
