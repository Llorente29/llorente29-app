// tests/e2e/conta/menuDeAntes.ts
//
// 26/12 · Las pruebas que aún entran con el menú de antes (sesion.ts las busca aquí por su fichero, dentro de
// tests/e2e/conta/). Todas las demás entran con el menú nuevo, que es el de todos.
//
// Esta lista es lo que falta: el día que se retire «Volver al menú de antes», cada fichero de aquí se pasa al menú nuevo o
// se borra con el marco que mira. Para probar uno: E2E_MENU=nuevo; si sale en verde, se quita de la lista. No se añade
// ninguno: una prueba nueva va por el menú nuevo (menuNuevo.ts).

/** Miran el marco de antes: la cinta, la barra lateral de colores, «Estás en», las pestañas de trabajo o la lista y la ficha viejas. */
const MIRAN_EL_MARCO: readonly string[] = [
  'alt5/alta-desde-erp10.spec.ts',
  'alt7d/alta-en-bloque.spec.ts',
  'aut1/estimacion.spec.ts',
  'b01/conciliar.spec.ts',
  'b01/justificante.spec.ts',
  'b01/pantallas.spec.ts',
  'c02/plan.spec.ts',
  'c04/conDiez.spec.ts',
  'c04/libro.spec.ts',
  'c05/libros.spec.ts',
  'c06/diezTodo.spec.ts',
  'c06/fichaQuieta.spec.ts',
  'c06/pendientesDiez.spec.ts',
  'cierre/cierre.spec.ts',
  'compras/compras.spec.ts',
  'crm/fichaV4.spec.ts',
  'd01/catcher.spec.ts',
  'd01/documentos.spec.ts',
  'd01/ficha-recibida.spec.ts',
  'd01/validar-en-bloque.spec.ts',
  'dm1/usuarios.spec.ts',
  'e3/expedida.spec.ts',
  'e6p/analisis.spec.ts',
  'e7a/seleccion.spec.ts',
  'e7b/lista-erp10.spec.ts',
  'fix2/tu-empresa-baja.spec.ts',
  'i01b/plazo.spec.ts',
  'k04/ficha.spec.ts',
  'k04b/emisor.spec.ts',
  'k05/emitida.spec.ts',
  'k08/arreglos.spec.ts',
  'k10/cuenta-de-pago.spec.ts',
  'k13/calco.spec.ts',
  'n10/diario.spec.ts',
  'q05/pantallas-nuevas.spec.ts',
  'q06/listados.spec.ts',
  'q10/facturas-noviembre.spec.ts',
  's01b/alta-desde-factura.spec.ts',
  's01d/flujos.spec.ts',
  's01d/tableros.spec.ts',
  's01e/ficha.spec.ts',
  's01h/abono.spec.ts',
  'sem1b/semaforo.spec.ts',
  'serie18e2/expedida.spec.ts',
  'v01/cierres.spec.ts',
  'v01/facturas.spec.ts',
  'x28/bancos-de-hoy.spec.ts',
]

/** Estaban en rojo en main antes de pasar las demás (la entera de la noche del 26/12): primero se arreglan, y después se pasan. */
const YA_EN_ROJO: readonly string[] = [
  'b01/motor.spec.ts',
  'c00/alta.spec.ts',
  'c02/ficha.spec.ts',
  'crm/campos.spec.ts',
  'crm/chat3.spec.ts',
  'crm/colaBandeja.spec.ts',
  'd6/aspecto-de-serie.spec.ts',
  'e9b/otra_via.spec.ts',
  'gb/pestana.spec.ts',
  'k05/guarda-lo-mismo.spec.ts',
  'k07/una-ficha.spec.ts',
  'k09/validar.spec.ts',
  'k10b/cabecera.spec.ts',
  'k11b/recibida.spec.ts',
  'r06/subir.spec.ts',
  'r07/factura-del-dia.spec.ts',
  'r18/pestana-solo-lectura.spec.ts',
  'r21/facturar-mes.spec.ts',
  'x30/conciliar-solo.spec.ts',
  'x33/qbo-a-erp10.spec.ts',
]

/**
 * Solo prueban cómo es el menú de antes: no se pasan al nuevo, se borran con él. Lo que miran de paso y no es del menú (en m01 y en
 * s01/esqueleto) se saca antes a su propio fichero.
 */
const SE_BORRAN_CON_EL_MENU: readonly string[] = [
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

export const CON_EL_MENU_DE_ANTES: ReadonlySet<string> = new Set([...MIRAN_EL_MARCO, ...YA_EN_ROJO, ...SE_BORRAN_CON_EL_MENU])
