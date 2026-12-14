// src/modules/conta/crm/suspension/pedirMotivo.ts
//
// SUS2 · pedirMotivo() abre el aviso del motivo encima de cualquier pantalla y devuelve el motivo escrito (o null si la
// persona vuelve atrás). conMotivoSiSuspendido() hace la pregunta a la base, abre el aviso si toca, hace lo pedido y
// apunta el motivo después. Sin JSX: así este fichero no exporta componentes (react-refresh).
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { DialogoMotivo } from '@/modules/conta/crm/suspension/DialogoMotivo'
import { apuntarMotivo, pedirMotivoDeFicha, type QuePide, type SuspensionAPreguntar } from '@/modules/conta/crm/suspension/motivo'

/** Abre el aviso encima de todo. El motivo escrito, o null si la persona vuelve atrás. */
export function pedirMotivo(que: QuePide, lista: readonly SuspensionAPreguntar[], detalle?: string | null): Promise<string | null> {
  return new Promise((resolver) => {
    const caja = document.createElement('div')
    document.body.appendChild(caja)
    const raiz = createRoot(caja)
    const antes = document.activeElement as HTMLElement | null
    const cerrar = (r: string | null) => { raiz.unmount(); caja.remove(); antes?.focus?.(); resolver(r) }
    raiz.render(createElement(DialogoMotivo, { que, lista, detalle, alSeguir: (m: string) => cerrar(m), alVolver: () => cerrar(null) }))
  })
}

/** La persona volvió atrás: no se hizo nada. Lo dice la pantalla que lo llamó (regla 8). */
export class MotivoCancelado extends Error {
  constructor(que: QuePide) {
    super(que === 'tarea' ? 'No se ha creado la tarea: el cliente está suspendido y no se ha escrito el motivo.'
      : que === 'etapa' ? 'No se ha cambiado la etapa: el cliente está suspendido y no se ha escrito el motivo.'
      : 'No se ha presentado: el cliente está suspendido y no se ha escrito el motivo.')
    this.name = 'MotivoCancelado'
  }
}

/**
 * Si la ficha es de un cliente suspendido y su empresa pide motivo para esto, lo pide antes; hace lo pedido; y apunta el
 * motivo después (solo si salió bien). Sin ficha o sin nada que preguntar, hace lo pedido sin más. Si la pregunta a la base
 * falla, NO bloquea: hace lo pedido (nada se bloquea por estar suspendido) y lo deja en la consola.
 */
export async function conMotivoSiSuspendido<T>(o: { cuenta: string; que: 'tarea' | 'etapa'; registro?: string | null; detalle?: string | null },
  hacer: () => Promise<T>): Promise<T> {
  if (!o.registro) return hacer()
  let lista: SuspensionAPreguntar[] = []
  try { lista = await pedirMotivoDeFicha(o.cuenta, o.que, o.registro) } catch (e) { console.warn('SUS2 · no he podido mirar si el cliente está suspendido:', e) }
  if (!lista.length) return hacer()
  const motivo = await pedirMotivo(o.que, lista, o.detalle)
  if (motivo === null) throw new MotivoCancelado(o.que)
  const r = await hacer()
  try {
    await apuntarMotivo(lista.map((s) => s.suspension_id), o.que, motivo, o.detalle)
  } catch (e) {
    throw new Error(`Hecho, pero el motivo no ha quedado en la línea de tiempo del cliente: ${e instanceof Error ? e.message : String(e)}`, { cause: e })
  }
  return r
}
