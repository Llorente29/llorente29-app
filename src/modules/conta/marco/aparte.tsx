// src/modules/conta/marco/aparte.tsx
//
// TIEMPOS (26/12) · Cada pantalla de contabilidad en su propio fichero, que se baja al abrirla. Antes module.tsx las traía todas (unas 150) y la
// primera carga, y la de después de cada versión, bajaba 3,1 MB comprimidos aunque solo se mirara una.
//
// Después de publicar una versión, los ficheros de la anterior dejan de existir: quien tenía Sumied abierto y va a una pantalla que aún no había
// abierto no la encuentra. No se recarga sola (en otra pestaña de trabajo puede haber algo a medias): se dice, con su botón.
import { Component, Suspense, lazy, type ComponentProps, type ComponentType, type ReactNode } from 'react'

class SiNoLlega extends Component<{ children: ReactNode }, { falla: unknown }> {
  state: { falla: unknown } = { falla: null }
  static getDerivedStateFromError(falla: unknown) { return { falla } }
  render() {
    const { falla } = this.state
    if (!falla) return this.props.children
    // Lo que falla dentro de la pantalla (no al bajarla) sigue su camino de siempre: RootErrorBoundary.
    if (!noSeHaBajado(falla)) throw falla
    return (
      <div className="cx" role="alert" data-prueba="pantalla-sin-bajar" style={{ padding: 24, display: 'grid', gap: 12, justifyItems: 'start' }}>
        <p>No he podido abrir esta pantalla. Puede que haya una versión nueva de Sumied o que se haya cortado la conexión. Guarda lo que tengas a medias y vuelve a cargar.</p>
        <button type="button" className="cx-boton" onClick={() => window.location.reload()}>Volver a cargar</button>
      </div>
    )
  }
}

/** ¿Es el fallo de no haber podido bajar el fichero de una pantalla? (Chrome, Firefox y Safari lo dicen cada uno a su manera.) */
export const noSeHaBajado = (e: unknown): boolean =>
  /dynamically imported module|importing a module script failed|unable to preload|error loading/i.test(e instanceof Error ? e.message : String(e))

/** Una pantalla que se baja al abrirla: `const X = aparte(() => import('…/X'))`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- la misma firma que React.lazy: vale para una pantalla con las props que sean.
export function aparte<C extends ComponentType<any>>(traer: () => Promise<{ default: C }>): (props: ComponentProps<C>) => ReactNode {
  const Pantalla = lazy(traer)
  return function Aparte(props: ComponentProps<C>) {
    return <SiNoLlega><Suspense fallback={<div aria-busy="true" data-prueba="pantalla-bajando" />}><Pantalla {...props} /></Suspense></SiNoLlega>
  }
}
