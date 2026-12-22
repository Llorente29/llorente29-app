// build/soloContabilidad.ts
//
// EL PAQUETE DE SUMIED SIN EL CÓDIGO DE FOLVY (separar, paso 1, 20/12).
//
// Con VITE_MARCA_FIJA=sumied (src/marca/marcaFija.ts), el build cambia unas
// pocas piezas de hostelería por una vacía: las pantallas de kiosco que monta
// App.tsx (cocina, estación, reparto, seguimiento, tienda, TPV), los módulos de
// hostelería del registro del shell y la burbuja de Folvy AI. Así el paquete de
// Sumied no las lleva, ni su código ni sus textos.
//
// Sin la variable, el plugin no hace nada: `folvy-app` construye lo de siempre.
// Todo lo que se cambia es de un módulo que la contabilidad no importa, ni
// directa ni indirectamente (MODULOS_SOLO_FOLVY de scripts/vercel/saltar-build.mjs,
// que vigila tests/unit/scripts/saltarPorMarca.test.ts).

import type { Plugin } from 'vite'
import { resolve } from 'node:path'
import { marcaFijaDelPaquete } from '../src/marca/marcaFija'

/** Una pantalla que no es de este producto: vuelve a la entrada. */
const PANTALLA_FUERA = `import { createElement } from 'react'
import { Navigate } from 'react-router-dom'
export default function FueraDeEsteProducto() { return createElement(Navigate, { to: '/', replace: true }) }
`

/** Las piezas que se cambian, por su fichero (desde src/), y lo que se pone en su lugar. */
export const PIEZAS_FUERA: Record<string, string> = {
  'modules/kds/KdsKioskRoute.tsx': PANTALLA_FUERA,
  'modules/tablet/TabletStationRoute.tsx': PANTALLA_FUERA,
  'modules/repartidor/RepartidorRoute.tsx': PANTALLA_FUERA,
  'modules/seguimiento/SeguimientoRoute.tsx': PANTALLA_FUERA,
  'modules/shop/ShopHubRoute.tsx': PANTALLA_FUERA,
  'modules/pos/TpvSaleRoute.tsx': PANTALLA_FUERA,
  // El registro (src/shell/moduleRegistry.ts) quita los que vienen vacíos.
  // Los de hostelería que la contabilidad sí usa por dentro (personal, compras,
  // cocina…) entran igual por esos imports: aquí solo se quita su entrada en el
  // registro, que con Sumied nunca se pinta (Shell.tsx lleva a /conta todo lo
  // que no es /conta con una marca de solo contabilidad).
  'modules/personal/module.tsx': 'export const personalModule = undefined\n',
  'modules/appcc/module.tsx': 'export const appccModule = undefined\n',
  'modules/kitchen/module.tsx': 'export const kitchenModule = undefined\n',
  'modules/integrations/module.tsx': 'export const integrationsModule = undefined\n',
  'modules/supply/module.tsx': 'export const supplyModule = undefined\n',
  'modules/ventas/module.tsx': 'export const ventasModule = undefined\n',
  'modules/orders/module.tsx': 'export const ordersModule = undefined\n',
  'modules/social/module.tsx': 'export const socialModule = undefined\n',
  'modules/shop/module.tsx': 'export const shopModule = undefined\n',
  'modules/folvy-ai/components/FolvyAIBubble.tsx': 'export function FolvyAIBubble() { return null }\n',
}

const PREFIJO = '\0solo-contabilidad:'

/** Los nombres de fichero (sin extensión) de las piezas: solo esos imports se resuelven, el resto pasa de largo. */
const NOMBRES = new Set(Object.keys(PIEZAS_FUERA).map((r) => r.split('/').pop()!.replace(/\.tsx?$/, '')))

/** ¿Qué pieza es este fichero resuelto? (ruta relativa a src/, o null). */
export function piezaFuera(id: string, src: string): string | null {
  const limpio = id.split('?')[0]
  if (!limpio.startsWith(src + '/')) return null
  const rel = limpio.slice(src.length + 1)
  return Object.prototype.hasOwnProperty.call(PIEZAS_FUERA, rel) ? rel : null
}

export function soloContabilidad(): Plugin {
  let activo = false
  const src = resolve(__dirname, '../src')
  return {
    name: 'solo-contabilidad',
    enforce: 'pre',
    apply: 'build',
    configResolved(c) {
      activo = marcaFijaDelPaquete(c.env.VITE_MARCA_FIJA as string | undefined) === 'sumied'
    },
    async resolveId(fuente, desde, opciones) {
      if (!activo || fuente.startsWith(PREFIJO)) return null
      if (!NOMBRES.has(fuente.split('/').pop()!.replace(/\.tsx?$/, ''))) return null
      const r = await this.resolve(fuente, desde, { ...opciones, skipSelf: true })
      const pieza = r ? piezaFuera(r.id, src) : null
      return pieza ? PREFIJO + pieza : null
    },
    load(id) {
      if (!id.startsWith(PREFIJO)) return null
      return PIEZAS_FUERA[id.slice(PREFIJO.length)] ?? null
    },
  }
}
