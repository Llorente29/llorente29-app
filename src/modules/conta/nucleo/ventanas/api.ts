// src/modules/conta/nucleo/ventanas/api.ts
//
// E1 · Abrir una ventana desde cualquier pantalla del núcleo (para el E2, el E3 y lo que venga):
//
//   const ventanas = useVentanas()
//   ventanas?.abrirVentana({ ruta: rutaEmitidaAMano() })
//
// Cada ventana es una pantalla con su dirección (rutas.ts): así se recuerda al recargar, sale en la lista de las abiertas
// de la barra de arriba y se trae al frente con un clic. Si ya está abierta, viene al frente (no se abre otra). El título
// de la ventana es el nombre que pone la pantalla (usePestana().ponerNombre) o, si trae la pieza Ventana, su barra de
// título de ERP10, que pasa a ser la de la ventana (se arrastra por ella y lleva minimizar, maximizar y cerrar).

import { createContext, useContext } from 'react'

export interface ApiVentanas {
  /** Abre (o trae al frente) la ventana de esta dirección: absoluta («/conta/…») o relativa al módulo («ventas/facturas/a-mano»). */
  abrirVentana: (v: { ruta: string }) => void
}

export const VentanasContexto = createContext<ApiVentanas | null>(null)
/** null fuera del núcleo (móvil, o con el interruptor apagado): ahí se navega como siempre. */
export const useVentanas = () => useContext(VentanasContexto)
