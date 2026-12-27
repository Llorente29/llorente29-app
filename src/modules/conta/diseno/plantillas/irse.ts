// src/modules/conta/diseno/plantillas/irse.ts
//
// 27/12 · Irse de una pantalla sin perder lo escrito, cuando quien se va es el marco con un botón y no con un enlace
// (avisoSalir.ts solo coge los enlaces): «También abiertas», «Buscar todo», cambiar de empresa, F8. En el marco de antes no
// hacía falta: cada pantalla se quedaba viva en su pestaña; en el menú nuevo se va.
//
// La pantalla que tiene algo sin guardar se apunta (useAvisoSalir); el marco pide paso con `irse`. Sin nadie apuntado, se
// va directo.

type Pregunta = (accion: () => void) => void

const conCambios: Pregunta[] = []

/** Apunta la pregunta de una pantalla con cambios. Devuelve cómo quitarla. */
export function preguntarAlIrse(pregunta: Pregunta): () => void {
  conCambios.push(pregunta)
  return () => {
    const i = conCambios.indexOf(pregunta)
    if (i >= 0) conCambios.splice(i, 1)
  }
}

/** Hace `accion`; si la pantalla tiene cambios sin guardar, pregunta antes («¿Salir sin guardar?»). */
export function irse(accion: () => void): void {
  const ultima = conCambios[conCambios.length - 1]
  if (ultima) ultima(accion)
  else accion()
}
