// src/modules/conta/diseno/plantillas/atras.ts
//
// «Atrás» y «Adelante» del navegador con cambios sin guardar. El navegador ya se ha movido cuando avisa (popstate), así que
// se vuelve al sitio y se pregunta; si se sale, se da el paso otra vez.
//
// Se escucha al cargar este fichero, no al abrir la ficha: en Chrome los que escuchan en `window` van por orden de llegada, y
// react-router (que escucha al montar la app) desmontaría la ficha antes de poder preguntar.

type Preguntar = (accion: () => void) => void

/** El número de orden de la página abierta en el historial (lo pone react-router); null si no lo hay. */
const orden = (): number | null => {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx
  return typeof idx === 'number' ? idx : null
}
const direccion = () => `${window.location.pathname}${window.location.search}`

let guarda: { preguntar: Preguntar; orden: number | null; url: string } | null = null
/** El movimiento que hacemos nosotros: volver al sitio (react-router no se entera) o salir (sí). */
let nuestro: 'volver' | 'salir' | null = null

function alMoverse(ev: PopStateEvent) {
  const mio = nuestro
  nuestro = null
  if (mio === 'volver') { ev.stopImmediatePropagation(); return }
  if (mio === 'salir' || !guarda) return
  const { preguntar, orden: estaba, url } = guarda
  const va = orden()
  if (estaba === null || va === null || va === estaba || direccion() === url) return
  ev.stopImmediatePropagation()
  nuestro = 'volver'
  window.history.go(estaba - va)
  preguntar(() => { nuestro = 'salir'; window.history.go(va - estaba) })
}
if (typeof window !== 'undefined') window.addEventListener('popstate', alMoverse)

/** Mientras haya cambios en la página abierta, «Atrás» y «Adelante» pasan por `preguntar`. Devuelve cómo dejarlo. */
export function preguntarAlMoverse(preguntar: Preguntar): () => void {
  const esta = { preguntar, orden: orden(), url: direccion() }
  guarda = esta
  return () => { if (guarda === esta) guarda = null }
}
