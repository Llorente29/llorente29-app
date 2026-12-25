// supabase/functions/_shared/cobro/conceptoDelCargo.ts
//
// Julio, 25/12/2026 («no quiero correos a los clientes, pero necesito tener orden»). LO QUE LEE EL CLIENTE EN EL CARGO de su nota
// (el «description» de GoCardless, que sale también en el correo que GoCardless le manda): los MISMOS conceptos que su nota y su factura,
// y el mes de los SERVICIOS, no el del cobro. Antes decía «Servicios de <empresa> · enero de 2027» y la factura, «servicios de diciembre».
//
//   · Cuotas mensuales: «Gestoría mensual · diciembre de 2026» en el cobro de enero (la vara de periodoServicios.ts).
//   · Con un trabajo extra, un cargo suelto o una cuota anual, la nota no es solo de un mes: «facturación de enero de 2027», como el aviso.
//   · GoCardless admite 100 letras: si no caben todos los conceptos se quitan los últimos y se dice cuántos («y 2 más»). El mes no se corta.
//
// Solo afecta a los cargos que se crean desde ahora: el texto de uno ya creado no se puede cambiar. Puro.

import { lineaAparte } from './avisoDeCargo.ts'
import { mesDeLosServicios } from './periodoServicios.ts'
import { mesEnPalabras } from './recibo.ts'

/** El tope de GoCardless para el texto de un cobro. */
export const LETRAS_DEL_CARGO = 100

/** «Gestión laboral · 3 trabajadores» → «Gestión laboral (3 trabajadores)»: el punto medio ya separa la nota, el concepto y el mes. */
const enUnaPieza = (texto: string): string => texto.trim().replace(/\s+/g, ' ').replace(/ · (\d+ trabajador(?:es)?)$/, ' ($1)')

/** «A», «A y B», «A, B y C». */
const enFila = (xs: string[]): string => xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`

/**
 * El concepto y el mes del cargo de una nota, sin el número de la nota y sin pasar de `letras`.
 * `lineas`: las guardadas en la nota (conta_recibo.lineas). `sueltos`: ids de conta_linea de tipo «suelto». `mes`: el del cobro.
 */
export function conceptoDelCargo(lineas: readonly object[], sueltos: ReadonlySet<string>, mes: string, letras: number): string {
  const filas = lineas as readonly Record<string, unknown>[]
  const conceptos = [...new Set(filas.map((l) => enUnaPieza(String(l.texto ?? ''))).filter(Boolean))]
  if (!conceptos.length) throw new Error('La nota no tiene conceptos: no se envía.')
  const cuando = filas.some((l) => lineaAparte(l, sueltos)) ? `facturación de ${mesEnPalabras(mes)}` : mesDeLosServicios(mes)
  const sitio = letras - ` · ${cuando}`.length
  for (let n = conceptos.length; n > 0; n--) {
    const deMas = conceptos.length - n
    const texto = enFila(deMas ? [...conceptos.slice(0, n), `${deMas} más`] : conceptos)
    if (texto.length <= sitio) return `${texto} · ${cuando}`
  }
  // Ni el primero cabe entero: se corta él, no el mes ni cuántos quedan.
  const cola = conceptos.length > 1 ? `… y ${conceptos.length - 1} más` : '…'
  return `${conceptos[0].slice(0, sitio - cola.length).trimEnd()}${cola} · ${cuando}`
}
