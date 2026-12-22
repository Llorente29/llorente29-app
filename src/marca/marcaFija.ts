// src/marca/marcaFija.ts
//
// UN PAQUETE POR MARCA (separar Sumied de Folvy, paso 1, 20/12).
//
// Hoy un solo paquete lleva las dos marcas y la elige por el dominio al cargar
// (resolverMarca). Para que el proyecto de Vercel `sumied-app` sirva solo
// Sumied, su build fija la marca con la variable VITE_MARCA_FIJA=sumied:
//   · la app no mira el dominio ni ?marca=: es Sumied en cualquier URL, también
//     en las vistas previas *.vercel.app del proyecto nuevo;
//   · dist/index.html sale ya con las metas de la marca (build/indexDeMarca.ts).
//
// Sin la variable (lo de hoy, `folvy-app`), nada cambia. Un valor que no es una
// marca hace FALLAR el build: un paquete de Sumied que saliera con Folvy por
// una errata no lo notaría nadie hasta que lo viera un cliente.

import { MARCAS, type IdMarca } from '../../supabase/functions/_shared/marcas.ts'

/** La marca fijada por el build, o null si el paquete decide por el dominio. */
export function marcaFijaDelPaquete(valor: string | undefined | null): IdMarca | null {
  const v = (valor ?? '').trim()
  if (v === '') return null
  if (!Object.prototype.hasOwnProperty.call(MARCAS, v)) {
    throw new Error(`VITE_MARCA_FIJA=«${v}» no es una marca (${Object.keys(MARCAS).join(', ')}).`)
  }
  return v as IdMarca
}
