// src/modules/conta/administracion/useMiAcceso.ts
// Permisos (05/12) · Los míos en el despacho abierto, para que la cinta apague lo que no puedo y la barra esconda los
// módulos en los que no entro. Si no se pueden leer, sin límites en pantalla: lo que manda es el servidor.
import { useEffect, useState } from 'react'
import { leerMio, type AccesoMio } from './permisos'

export function useMiAcceso(cuenta: string | null): AccesoMio {
  const [leido, setLeido] = useState<{ cuenta: string; mio: AccesoMio } | null>(null)
  useEffect(() => {
    if (!cuenta) return
    let vivo = true
    leerMio().then((mio) => { if (vivo) setLeido({ cuenta, mio }) }).catch(() => { if (vivo) setLeido({ cuenta, mio: null }) })
    return () => { vivo = false }
  }, [cuenta])
  return leido && leido.cuenta === cuenta ? leido.mio : null
}
