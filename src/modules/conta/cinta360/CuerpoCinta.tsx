// src/modules/conta/cinta360/CuerpoCinta.tsx
//
// La pantalla abierta, dentro del marco (la cinta o el menú nuevo): con las clases y los estilos que cada una espera. Lo
// comparten los dos marcos para que ninguna pantalla cambie al cambiar de menú.

import type { ReactNode } from 'react'
import { AccionesDePagina } from '@/modules/conta/marco/AccionesDePagina'
import { FueraDeLaPiel } from '@/modules/conta/piel/useAspecto'
import type { useMarcoDeLaCinta } from './useMarcoDeLaCinta'

type Lado = Pick<ReturnType<typeof useMarcoDeLaCinta>, 'grupos' | 'propias' | 'setHuecoAcciones' | 'nombrePagina' | 'esInicio'>

export function CuerpoCinta({ children, entera, densidad, movil = false, lado }: { children: ReactNode; entera: boolean; densidad: string; movil?: boolean; lado: Lado }) {
  if (entera) return <div className="c360-entera">{children}</div>
  // 21/12 · El Inicio de la cinta es Hoy del despacho, que pinta con las fichas del sistema (--s-*): sin esta caja
  // no las tiene (fuera de .cx no existen) y sale sin estilos. Las mismas que le da la barra clara.
  if (lado.esInicio) return <div className="cx-colores s-despacho c360-fichas" data-tema="claro" data-densidad="comoda">{children}</div>
  // Las pantallas de siempre, con sus clases de siempre (sus estilos cuelgan de ellas) y el aspecto de siempre.
  return (
    <FueraDeLaPiel.Provider value={true}>
      <div className={`cx cxm s-esqueleto s-marco c360-pagina${movil ? ' cxm-es-movil' : ''}`} data-densidad={densidad}>
        <main className="cx-principal cxm-principal s-principal">
          {lado.propias !== 'encabezado' && (
            <AccionesDePagina grupos={lado.grupos} conBarra={lado.propias === 'barra'} hueco={lado.setHuecoAcciones} etiqueta={`Acciones de ${lado.nombrePagina}`} />
          )}
          {children}
        </main>
      </div>
    </FueraDeLaPiel.Provider>
  )
}
