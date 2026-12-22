// src/modules/conta/bandeja/useAprobarConDeshacer.ts
//
// Sumied (21/12) · «Aprobar N» con su rato para «Deshacer» (colaAprobar.ts), para una pantalla que aprueba fuera de la
// Bandeja (la ficha del cliente). Al salir de la pantalla, lo que espera se hace; al cerrar la pestaña, se avisa.

import { useEffect, useRef, useState } from 'react'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { aprobar, type Quien } from '@/modules/conta/services/bandejaService'
import { abrirCola, type EstadoAprobar } from './colaAprobar'
import type { ItemBandeja, TipoBandeja } from './bandeja'

const VACIO: EstadoAprobar = { fuera: new Set(), aviso: null, esperando: new Set() }

export function useAprobarConDeshacer(q: Quien) {
  const [estado, setEstado] = useState<EstadoAprobar>(VACIO)
  const quien = useRef<Quien>(q)
  useEffect(() => { quien.current = q }, [q])
  const cola = useRef<ReturnType<typeof abrirCola> | null>(null)

  useEffect(() => {
    const c = abrirCola((tipo, xs) => aprobar(tipo, xs, quien.current).finally(refrescarCuentasMenu), setEstado)
    cola.current = c
    setEstado(c.inicial)
    return () => { cola.current = null; c.salir() }
  }, [])

  const hayEspera = estado.esperando.size > 0
  useEffect(() => {
    if (!hayEspera) return
    const antes = (ev: BeforeUnloadEvent) => { ev.preventDefault(); ev.returnValue = '' }
    window.addEventListener('beforeunload', antes)
    return () => window.removeEventListener('beforeunload', antes)
  }, [hayEspera])

  const { aviso, esperando } = estado
  return {
    fuera: estado.fuera,
    aviso,
    /** El número de lo que se puede deshacer desde el aviso, o null. */
    deshacible: aviso?.deshacer !== undefined && esperando.has(aviso.deshacer) ? aviso.deshacer : null,
    aprobarEstos: (tipo: TipoBandeja, xs: ItemBandeja[]) => cola.current?.aprobar(tipo, xs),
    deshacer: (id: number) => cola.current?.deshacer(id),
    cerrarAviso: () => cola.current?.cerrarAviso(),
  }
}
