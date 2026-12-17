// src/modules/conta/crm/envioDeshacer.tsx
//
// CRM P3/P4 · «Deshacer envío», como Gmail, para la bandeja y para Hoy (el mismo comportamiento en las dos): al pulsar
// Enviar, el mensaje espera DESHACER_SEGUNDOS con «Deshacer» a la vista; hasta entonces no se ha mandado nada.
//   · Deshacer: lo escrito (y sus copias) vuelve a quedar como borrador de esa conversación, y la pantalla lo reabre.
//   · Si al salir falla: el aviso lo dice (lo pone la pantalla, con su «hacer») y lo escrito vuelve a ser borrador.
//   · Cerrar o recargar mientras espera: no sale, lo escrito queda como borrador y el navegador pregunta antes.
// Lo puro (el borrador y la cuenta atrás) está en borradorModelo.ts.
import { Send } from 'lucide-react'
import { quedan } from '@/modules/conta/crm/borradorModelo'
import type { Pendiente } from '@/modules/conta/crm/envioDeshacerHook'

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
