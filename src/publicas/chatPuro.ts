// src/publicas/chatPuro.ts
//
// CHW1 · Lo que decide la página del chat, sin nada de la página: tests/unit/modules/conta/crm/embudos/paginaChat.test.ts.
export interface MensajeChat { id: string; mio: boolean; texto: string; at: string; quien: string | null }

/** Cada cuánto se pregunta si hay respuesta: con el chat a la vista, enseguida; escondido, menos; y a la media hora de no pasar nada, se para
 *  hasta que vuelva a abrirlo. En milisegundos; null, no se pregunta. */
export function cadaCuanto(aLaVista: boolean, quietoMs: number): number | null {
  if (quietoMs > 30 * 60_000) return null
  if (!aLaVista) return 20_000
  return quietoMs > 5 * 60_000 ? 8_000 : 3_000
}

/** Las respuestas del despacho que aún no ha visto. `vistos`: cuántas había la última vez que miró. */
export const sinVer = (ms: readonly MensajeChat[], vistos: number): number => Math.max(0, ms.filter((m) => !m.mio).length - vistos)

/** «10:32», y con el día delante si no es de hoy. */
export function cuando(iso: string, ahora: Date): string {
  const d = new Date(iso), hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === ahora.toDateString() ? hora : `${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}, ${hora}`
}

/** Lo que falta para empezar, y en qué caja. Lo demás lo valida la base. */
export function faltaParaEmpezar(d: { nombre: string; contacto: string; texto: string; acepto: boolean }): { caja: 'nombre' | 'contacto' | 'texto' | 'acepto'; dice: string } | null {
  if (d.nombre.trim().length < 2) return { caja: 'nombre', dice: 'Escribe tu nombre.' }
  const c = d.contacto.trim()
  if (c.includes('@') ? !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(c) : c.replace(/\D/g, '').length < 9) return { caja: 'contacto', dice: 'Escribe tu correo o tu teléfono, para poder contestarte si te vas.' }
  if (!d.texto.trim()) return { caja: 'texto', dice: 'Escribe tu mensaje.' }
  if (!d.acepto) return { caja: 'acepto', dice: 'Marca que aceptas que tratemos tus datos para atenderte.' }
  return null
}
