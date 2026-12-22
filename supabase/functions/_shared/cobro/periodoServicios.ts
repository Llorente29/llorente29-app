// supabase/functions/_shared/cobro/periodoServicios.ts
//
// Julio, 22/12/2026 (Anny y QBO): lo que se factura en un mes son los servicios prestados el mes ANTERIOR, y lo que recibe el
// cliente tiene que decirlo para que no haya confusión. La frase se escribe una sola vez, aquí: la usan el aviso de cargo y
// (PR siguiente) el correo de la factura y las reclamaciones. No vale para cargos sueltos ni trabajos extra.

import { mesAnterior, mesEnPalabras } from './recibo.ts'
import type { Mes } from '../tarifa/precio.ts'

/** «los servicios prestados en diciembre de 2026, que se facturan en enero de 2027», del mes de cobro «2027-01». */
export function serviciosDelCobro(mesDeCobro: Mes): string {
  return `los servicios prestados en ${mesEnPalabras(mesAnterior(mesDeCobro))}, que se facturan en ${mesEnPalabras(mesDeCobro)}`
}

/** «Servicios de diciembre 2026», la cabecera del detalle. */
export function tituloDeServicios(mesDeCobro: Mes): string {
  const [mes, , anio] = mesEnPalabras(mesAnterior(mesDeCobro)).split(' ')
  return `Servicios de ${mes} ${anio}`
}
