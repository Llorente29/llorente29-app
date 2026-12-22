// supabase/functions/_shared/cobro/periodoServicios.ts
//
// Julio, 22/12/2026 (Anny y QBO): la cuota de un mes es por los servicios del mes ANTERIOR, y lo que recibe el cliente lo dice.
// La frase se escribe aquí una vez; la usan el aviso de cargo, el correo de la factura y las reclamaciones. Los cargos sueltos,
// los trabajos extra y las cuotas anuales no la llevan.

import { mesAnterior, mesEnPalabras } from './recibo.ts'

/** «diciembre de 2026», del mes de cobro «2027-01». */
export const mesDeLosServicios = (mesDeCobro: string): string => mesEnPalabras(mesAnterior(mesDeCobro))

/** «tu cuota mensual por los servicios de diciembre de 2026», del mes de cobro «2027-01». */
/** A una sociedad, de vosotros; a una persona o un autónomo (o sin clasificar), de tú. La misma vara en el aviso y en la factura. */
export const tratoDe = (entityKind: unknown): 'tu' | 'vosotros' => (entityKind === 'company' ? 'vosotros' : 'tu')

export function cuotaPorServicios(mesDeCobro: string, de: 'tu' | 'su' | 'vuestra' = 'tu'): string {
  return `${de} cuota mensual por los servicios de ${mesDeLosServicios(mesDeCobro)}`
}
