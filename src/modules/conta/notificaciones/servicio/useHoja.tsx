// src/modules/conta/notificaciones/servicio/useHoja.tsx
//
// NOT5 · El nombre y el logo del despacho, y cómo se baja una hoja: se imprime sola (sin menús) y el navegador la guarda como PDF. No se manda a nadie.
import { useState, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { leerDatosDeLaCuenta, useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { nombreDelDespacho } from '@/modules/conta/lib/nombreDespacho'

export interface Despacho { nombre: string; logo: string | null }
export function useDespacho(): Despacho {
  const { accountId, logoCuenta } = useCuentaConta()
  const q = useQuery({ queryKey: ['cyn-despacho', accountId], queryFn: () => leerDatosDeLaCuenta(accountId!), enabled: !!accountId, staleTime: 600_000 })
  return { nombre: nombreDelDespacho(q.data?.nombre ?? q.data?.razonSocial), logo: logoCuenta }
}

/** Imprime solo lo que se le da. El título de la ventana es el nombre con el que el navegador guarda el PDF. */
export function useImprimir(): { papel: ReactNode; imprimir: (nombre: string, hojas: ReactNode) => void } {
  const [hojas, setHojas] = useState<ReactNode>(null)
  const imprimir = (nombre: string, que: ReactNode) => {
    const antes = document.title
    flushSync(() => setHojas(que))
    document.title = nombre
    try { window.print() } finally { document.title = antes; setHojas(null) }
  }
  return { imprimir, papel: hojas ? createPortal(<div className="cx nts-impreso">{hojas}</div>, document.body) : null }
}
