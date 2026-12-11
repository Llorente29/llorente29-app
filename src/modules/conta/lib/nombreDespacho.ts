// src/modules/conta/lib/nombreDespacho.ts
//
// E9b · paso 5 (Julio, 10/12): Sumied se vende a otros despachos, así que ninguna pantalla escribe «QBO» a mano. Donde
// hablaba de QBO como quien decide o recibe algo, sale el nombre del despacho de la cuenta (accounts.name, el mismo que
// se edita en Configuración › Datos e imagen del despacho) o, si no lo hay, «el despacho». Puro: se prueba sin base
// (tests/unit/modules/conta/e9b/despacho.test.ts).

/** Lo que se dice cuando la cuenta no tiene nombre de despacho. */
export const DESPACHO_SIN_NOMBRE = 'el despacho'

/** El nombre del despacho, tal como está guardado (sin espacios de más), o «el despacho». */
export function nombreDelDespacho(nombre: unknown): string {
  const t = typeof nombre === 'string' ? nombre.replace(/\s+/g, ' ').trim() : ''
  return t || DESPACHO_SIN_NOMBRE
}

/** «Lo decide <despacho>»: la última fase del recobro (maqueta E9), cuando ya no salen más avisos. */
export function loDecide(despacho: string): string {
  return `Lo decide ${nombreDelDespacho(despacho)}`
}
