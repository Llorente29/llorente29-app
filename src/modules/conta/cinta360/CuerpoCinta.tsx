// src/modules/conta/cinta360/CuerpoCinta.tsx
//
// La pantalla abierta, dentro del menú nuevo (menu/MarcoMenu.tsx): con las clases y los estilos que cada una espera.

import type { ReactNode } from 'react'
import { FranjaDemo } from '@/modules/conta/cuenta/FranjaDemo'
import { SiEstaInactiva } from '@/modules/conta/empresa/ActivarEmpresa'
import { SalidasDeLaVentana, type CualesSalidas } from '@/modules/conta/nucleo/listado/salidas'
import { AccionesDePagina } from '@/modules/conta/marco/AccionesDePagina'
import { FueraDeLaPiel } from '@/modules/conta/piel/useAspecto'
import type { useMarcoDeLaCinta } from './useMarcoDeLaCinta'

type Lado = Pick<ReturnType<typeof useMarcoDeLaCinta>, 'grupos' | 'propias' | 'setHuecoAcciones' | 'nombrePagina' | 'esInicio'>

export function CuerpoCinta({ children, entera, densidad, movil = false, lado, deLaEmpresa = false, salidas }: { children: ReactNode; entera: boolean; densidad: string; movil?: boolean; lado: Lado
  /** Es de la empresa abierta: si está inactiva (la traída de ERP10), se mira y no se toca. */
  deLaEmpresa?: boolean
  /** El nombre del listado que no lleva sus propias salidas, y cuáles le faltan de Pantalla, Imprimir, PDF, XLS y Correo. */
  salidas?: { titulo: string; cuales: CualesSalidas } }) {
  const dentro = deLaEmpresa ? <SiEstaInactiva>{children}</SiEstaInactiva> : children
  if (entera) return <div className="c360-entera">{children}</div>
  // 21/12 · El Inicio de la cinta es Hoy del despacho, que pinta con las fichas del sistema (--s-*): sin esta caja
  // no las tiene (fuera de .cx no existen) y sale sin estilos.
  if (lado.esInicio) return <div className="cx-colores s-despacho c360-fichas" data-tema="claro" data-densidad="comoda">{children}</div>
  // Las pantallas de siempre, con sus clases de siempre (sus estilos cuelgan de ellas) y el aspecto de siempre.
  return (
    <FueraDeLaPiel.Provider value={true}>
      <div className={`cx cxm s-esqueleto s-marco c360-pagina${movil ? ' cxm-es-movil' : ''}`} data-densidad={densidad}>
        <main className="cx-principal cxm-principal s-principal">
          {/* En una cuenta de demostración, arriba de cada pantalla. */}
          <FranjaDemo />
          {lado.propias !== 'encabezado' && (
            <AccionesDePagina grupos={lado.grupos} conBarra={lado.propias === 'barra'} hueco={lado.setHuecoAcciones} etiqueta={`Acciones de ${lado.nombrePagina}`} />
          )}
          {salidas ? <SalidasDeLaVentana titulo={salidas.titulo} cuales={salidas.cuales}>{dentro}</SalidasDeLaVentana> : dentro}
        </main>
      </div>
    </FueraDeLaPiel.Provider>
  )
}
