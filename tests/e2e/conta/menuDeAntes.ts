// tests/e2e/conta/menuDeAntes.ts
//
// 26/12 · Las pruebas que aún entran con el menú de antes (sesion.ts las busca aquí por su fichero, dentro de
// tests/e2e/conta/). Todas las demás entran con el menú nuevo, que es el de todos.
//
// Esta lista es lo que falta: el día que se retire «Volver al menú de antes», cada fichero de aquí se pasa al menú nuevo o
// se borra con el marco que mira. Para probar uno: E2E_MENU=nuevo; si sale en verde, se quita de la lista. No se añade
// ninguno: una prueba nueva va por el menú nuevo (menuNuevo.ts).

/**
 * Solo prueban cómo es el menú de antes: no se pasan al nuevo, se borran con él. Lo que miraban y no es del menú ya tiene su
 * prueba con el nuevo (s01/de-la-empresa, c00/barra-de-folvy, e5b, e5d, k04b/emisor, n10/diario).
 */
const SE_BORRAN_CON_EL_MENU: readonly string[] = [
  'd6/aspecto-de-serie.spec.ts',
  'q05/pantallas-nuevas.spec.ts',
  'k13/calco.spec.ts',
  'e3/expedida.spec.ts',
  'c00/marco.spec.ts',
  'd5/inicio-administracion.spec.ts',
  'd5/inicio-despacho.spec.ts',
  'd5/inicio-facturacion.spec.ts',
  'd5/inicio-laboral.spec.ts',
  'd5/inicio-obligaciones.spec.ts',
  'e1/ventanas.spec.ts',
  'k02/marco.spec.ts',
  'k03/pestanas.spec.ts',
  'm01/marco.spec.ts',
  'n09a/cinta-erp10.spec.ts',
  'n5/anchos-compras.spec.ts',
  's01/diseno.spec.ts',
  's01/esqueleto.spec.ts',
  's01f/pestanas.spec.ts',
]

/** Aún sin pasar: van en la PR siguiente. Se vacía con ella. */
const FALTAN_POR_PASAR: readonly string[] = [
  'b01/conciliar.spec.ts',
  'b01/pantallas.spec.ts',
  'c00/alta.spec.ts',
  'c04/libro.spec.ts',
  'c05/libros.spec.ts',
  'c06/pendientesDiez.spec.ts',
  'e7a/seleccion.spec.ts',
  'e9b/otra_via.spec.ts',
  'i01b/plazo.spec.ts',
  'k07/una-ficha.spec.ts',
  'k09/validar.spec.ts',
  'k10b/cabecera.spec.ts',
  'k12/asiento.spec.ts',
  'n08/asiento.spec.ts',
  'q06/listados.spec.ts',
  's01d/flujos.spec.ts',
  's01g/ancho.spec.ts',
  'v01/cierres.spec.ts',
  'v01/facturas.spec.ts',
]

export const CON_EL_MENU_DE_ANTES: ReadonlySet<string> = new Set([...SE_BORRAN_CON_EL_MENU, ...FALTAN_POR_PASAR])
