// src/modules/conta/conector/peticiones.ts
//
// IAN2 · «Qué puedo pedir»: lo que la persona puede pedirle a su IA con Sumied, con una frase de ejemplo. Una por consulta del conector
// (supabase/functions/_shared/conector/mcp.ts); la prueba comprueba que están todas y que no se promete ninguna que no exista.
import type { IdConsulta } from '../../../../supabase/functions/_shared/conector/mcp.ts'

export interface Peticion { id: IdConsulta; titulo: string; que: string; ejemplo: string }

export const PETICIONES: readonly Peticion[] = [
  { id: 'correo_cobro_pendiente', titulo: 'Correo de cobro pendiente', que: 'Sus trámites, los suplidos y honorarios sin pagar, lo entregado a cuenta, el total y cómo pagar. Lo revisas y lo envías tú.', ejemplo: 'Prepárame el correo de cobro pendiente de Peluquería Ejemplo' },
  { id: 'ver_lo_que_debe', titulo: 'Lo que debe', que: 'Los recibos devueltos y la deuda anterior, línea a línea.', ejemplo: '¿Qué nos debe Peluquería Ejemplo?' },
  { id: 'ver_quien_debe', titulo: 'Quién debe', que: 'La lista de clientes que deben, de más a menos: los de todo el despacho o los que lleva una persona.', ejemplo: 'Dame la lista de lo que deben los clientes que lleva Ana' },
  { id: 'ver_facturas', titulo: 'Facturas de compra y de venta', que: 'Las de su contabilidad, hasta un año cada vez, con la suma hecha. Los particulares salen con un código y los nombres de los conceptos, tapados.', ejemplo: 'Dame las facturas de compra de Peluquería Ejemplo de noviembre' },
  { id: 'ver_ficha', titulo: 'Ficha del cliente', que: 'Lo que tiene contratado, sus trámites, sus tareas y las últimas notas.', ejemplo: 'Hazme un resumen de la ficha de Peluquería Ejemplo' },
  { id: 'buscar_cliente', titulo: 'Buscar un cliente', que: 'Por su nombre o una parte.', ejemplo: 'Busca en Sumied los clientes que se llamen Ejemplo' },
]
