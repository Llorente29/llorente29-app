// supabase/functions/_shared/cobro/periodoServicios.ts
//
// Julio, 22/12/2026 (Anny y QBO): la cuota de un mes es por los servicios del mes ANTERIOR, y lo que recibe el cliente lo dice.
// La frase se escribe aquí una vez; la usan el aviso de cargo, el correo de la factura y las reclamaciones. Los cargos sueltos,
// los trabajos extra y las cuotas anuales no la llevan.

import { mesAnterior, mesEnPalabras } from './recibo.ts'

/** Lo que imprime la factura de una cuota mensual: por qué mes es y, si se sabe, el día del cargo. */
export interface CuotaEnFactura { mesServicios: string; frases: string[] }

/** Desde el cobro de enero de 2027: las facturas anteriores se quedan como están. */
export const PRIMER_MES_CON_FRASE = '2027-01'

export function cuotaEnFactura(mesDeCobro: string, cargoEl: string | null): CuotaEnFactura {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(cargoEl ?? '')
  const vence = m ? `vencimiento ${Number(m[3])} de ${mesEnPalabras(`${m[1]}-${m[2]}`)}` : null
  return {
    mesServicios: mesAnterior(mesDeCobro),
    frases: [`Cuota mensual por los servicios de ${mesDeLosServicios(mesDeCobro)}${vence ? ',' : ''}`, ...(vence ? [vence] : [])],
  }
}

/** «diciembre de 2026», del mes de cobro «2027-01». */
export const mesDeLosServicios = (mesDeCobro: string): string => mesEnPalabras(mesAnterior(mesDeCobro))

/** «tu cuota mensual por los servicios de diciembre de 2026», del mes de cobro «2027-01». */
/** A una sociedad, de vosotros; a una persona o un autónomo (o sin clasificar), de tú. La misma vara en el aviso y en la factura. */
export const tratoDe = (entityKind: unknown): 'tu' | 'vosotros' => (entityKind === 'company' ? 'vosotros' : 'tu')

export function cuotaPorServicios(mesDeCobro: string, de: 'tu' | 'su' | 'vuestra' = 'tu'): string {
  return `${de} cuota mensual por los servicios de ${mesDeLosServicios(mesDeCobro)}`
}
