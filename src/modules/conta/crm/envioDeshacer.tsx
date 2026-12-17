// src/modules/conta/crm/envioDeshacer.tsx
//
// CRM P3/P4 · «Deshacer envío», como Gmail, para la bandeja y para Hoy (el mismo comportamiento en las dos): al pulsar
// Enviar, el mensaje espera DESHACER_SEGUNDOS con «Deshacer» a la vista; hasta entonces no se ha mandado nada.
//   · Deshacer: lo escrito (y sus copias) vuelve a quedar como borrador de esa conversación, y la pantalla lo reabre.
//   · Si al salir falla: el aviso lo dice (lo pone la pantalla, con su «hacer») y lo escrito vuelve a ser borrador.
//   · Cerrar o recargar mientras espera: no sale, lo escrito queda como borrador y el navegador pregunta antes.
// Lo puro (el borrador y la cuenta atrás) está en borradorModelo.ts.
import { useCallback, useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { DESHACER_SEGUNDOS, guardarBorrador, quedan, type Almacen, type CopiasEscritas } from '@/modules/conta/crm/borradorModelo'

/** Un envío que espera: salir() lo manda y devuelve el aviso de que salió. */
export interface Envio { conversacion: string; nombre: string; texto: string; copias?: CopiasEscritas; salir: () => Promise<string> }
export type Pendiente = Envio & { desde: number }
export type Programar = (e: Envio) => void

export function useEnvioConDeshacer({ almacen, cuenta, ejecutar, alDeshacer, alVolverABorrador }: {
  almacen: Almacen | null; cuenta: string
  /** Cómo hace la pantalla una acción con su aviso (su «hacer»): true si salió bien. */
  ejecutar: (salir: () => Promise<string>) => Promise<boolean>
  /** Tras deshacer: reabrir la conversación y decirlo. */
  alDeshacer: (p: Pendiente) => void
  /** Cuando lo escrito vuelve a ser borrador (al deshacer o si falla), para refrescar lo que lo enseña. */
  alVolverABorrador: (p: Pendiente) => void
}) {
  const [pendiente, setPendiente] = useState<Pendiente | null>(null)
  const [reloj, setReloj] = useState(() => Date.now())
  const aBorrador = useCallback((p: Pendiente) => {
    guardarBorrador(almacen, cuenta, p.conversacion, p.texto, Date.now(), p.copias)
    alVolverABorrador(p)
  }, [almacen, cuenta, alVolverABorrador])

  const enviarYa = useCallback(async (p: Pendiente) => {
    setPendiente((x) => (x === p ? null : x))
    if (!(await ejecutar(p.salir))) aBorrador(p)
  }, [ejecutar, aBorrador])

  const programar: Programar = useCallback((e) => {
    if (pendiente) void enviarYa(pendiente)
    const ahora = Date.now()
    setReloj(ahora)
    setPendiente({ ...e, desde: ahora })
  }, [pendiente, enviarYa])

  const deshacer = useCallback(() => {
    const p = pendiente
    if (!p) return
    setPendiente(null)
    aBorrador(p)
    alDeshacer(p)
  }, [pendiente, aBorrador, alDeshacer])

  useEffect(() => {
    if (!pendiente) return
    const t = window.setTimeout(() => void enviarYa(pendiente), Math.max(0, pendiente.desde + DESHACER_SEGUNDOS * 1000 - Date.now()))
    const i = window.setInterval(() => setReloj(Date.now()), 250)
    const alSalir = (e: BeforeUnloadEvent) => {
      guardarBorrador(almacen, cuenta, pendiente.conversacion, pendiente.texto, Date.now(), pendiente.copias)
      e.preventDefault(); e.returnValue = ''
    }
    window.addEventListener('beforeunload', alSalir)
    return () => { window.clearTimeout(t); window.clearInterval(i); window.removeEventListener('beforeunload', alSalir) }
  }, [pendiente, enviarYa, almacen, cuenta])

  return { pendiente, reloj, programar, deshacer, enviarYa }
}

/** El aviso del envío que espera: «Se envía a X en 7 s · Deshacer (z) · Enviar ya». */
export function AvisoEnvio({ pendiente, reloj, alDeshacer, alEnviarYa, clase }: {
  pendiente: Pendiente; reloj: number; alDeshacer: () => void; alEnviarYa: () => void; clase: string
}) {
  return (
    <div className={`${clase} envio-pendiente`} role="status" aria-label="Envío pendiente">
      <Send size={16} aria-hidden="true" />
      <span>Se envía a {pendiente.nombre} en {quedan(pendiente.desde, reloj)} s.</span>
      <button type="button" className="envio-deshacer" onClick={alDeshacer}>Deshacer <kbd>z</kbd></button>
      <button type="button" onClick={alEnviarYa}>Enviar ya</button>
    </div>
  )
}
