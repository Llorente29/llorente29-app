// src/modules/conta/crm/borradorModelo.ts
//
// CRM P3 · El borrador que no se pierde y «Deshacer envío», como Gmail (tests/unit/modules/conta/crm/borradorModelo.test.ts).
// Sin pintar nada:
//   · el borrador de cada conversación se guarda en el navegador de quien escribe (por cuenta y conversación) mientras
//     escribe: aguanta cambiar de conversación, recargar o cerrar la pestaña. Se borra al enviarse de verdad. Los de
//     hace más de 30 días se tiran solos;
//   · al pulsar Enviar, el mensaje espera unos segundos (DESHACER_SEGUNDOS) antes de salir, con «Deshacer» a la vista.
//
// Todo acceso al almacén va protegido: en una ventana privada o con los datos del sitio bloqueados, el borrador
// simplemente no se guarda (y la pantalla sigue funcionando).

export const DESHACER_SEGUNDOS = 10
export const DIAS_BORRADOR = 30
const PREFIJO = 'sumied.crm.borrador.'

/** Lo que hace falta del localStorage (en las pruebas, uno de mentira). */
export type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

interface Guardado { texto: string; at: number }

export const claveBorrador = (cuenta: string, conversacion: string) => `${PREFIJO}${cuenta}.${conversacion}`

function leer(a: Almacen | null, clave: string): Guardado | null {
  if (!a) return null
  try {
    const crudo = a.getItem(clave)
    if (!crudo) return null
    const g = JSON.parse(crudo) as Partial<Guardado>
    return typeof g.texto === 'string' && typeof g.at === 'number' ? { texto: g.texto, at: g.at } : null
  } catch { return null }
}

/** El borrador guardado de esta conversación ('' si no hay). */
export function leerBorrador(a: Almacen | null, cuenta: string, conversacion: string): string {
  return leer(a, claveBorrador(cuenta, conversacion))?.texto ?? ''
}

/** Guarda lo escrito; si está en blanco, quita el borrador. Devuelve si quedó guardado. */
export function guardarBorrador(a: Almacen | null, cuenta: string, conversacion: string, texto: string, ahora = Date.now()): boolean {
  if (!a) return false
  try {
    if (!texto.trim()) { a.removeItem(claveBorrador(cuenta, conversacion)); return false }
    a.setItem(claveBorrador(cuenta, conversacion), JSON.stringify({ texto, at: ahora } satisfies Guardado))
    return true
  } catch { return false }
}

export function quitarBorrador(a: Almacen | null, cuenta: string, conversacion: string): void {
  if (!a) return
  try { a.removeItem(claveBorrador(cuenta, conversacion)) } catch { /* sin almacén, nada que quitar */ }
}

/**
 * Las conversaciones de esta cuenta con borrador (para la marca «Borrador» de la lista), tirando de paso los de hace
 * más de DIAS_BORRADOR días.
 */
export function conBorrador(a: Almacen | null, cuenta: string, ahora = Date.now()): Set<string> {
  const r = new Set<string>()
  if (!a) return r
  const prefijo = `${PREFIJO}${cuenta}.`
  try {
    const claves: string[] = []
    for (let i = 0; i < a.length; i++) { const k = a.key(i); if (k?.startsWith(prefijo)) claves.push(k) }
    for (const k of claves) {
      const g = leer(a, k)
      if (!g || !g.texto.trim() || ahora - g.at > DIAS_BORRADOR * 86_400_000) { a.removeItem(k); continue }
      r.add(k.slice(prefijo.length))
    }
  } catch { /* sin almacén: ninguno */ }
  return r
}

/** Los segundos que quedan para que salga (para «Se envía en 7 s»): entre 0 y el total, aunque el reloj vaya atrasado. */
export function quedan(desde: number, ahora: number, total = DESHACER_SEGUNDOS): number {
  return Math.min(total, Math.max(0, Math.ceil(total - (ahora - desde) / 1000)))
}
