// src/modules/conta/estimacion/envioFraccionado.ts
//
// Lo que el 130 y el 131 dicen antes de presentarse, sin red: hasta cuándo hay plazo, qué trimestres anteriores faltan y lo que se enseña al
// confirmar el envío a Hacienda. Lo mismo para subir el fichero a mano.

import type { Resultado } from '@/modules/conta/impuestos/calendario'
import { eur, type Trimestre } from './libro'
import { TEXTO_TIPO } from './modelo130'

const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/**
 * El plazo (RIRPF, art. 110.1: los 20 primeros días de abril, julio y octubre, y los 30 primeros de enero). Si acaba en fin de semana, pasa
 * al lunes: el 4T de 2026 acaba el 1 de febrero de 2027, no el 30 de enero.
 */
export function plazoFraccionado(anio: number, t: Trimestre): string {
  const mes = t === 4 ? 0 : t * 3, a = t === 4 ? anio + 1 : anio
  const fin = new Date(Date.UTC(a, mes, t === 4 ? 30 : 20))
  while (fin.getUTCDay() === 0 || fin.getUTCDay() === 6) fin.setUTCDate(fin.getUTCDate() + 1)
  const otro = fin.getUTCMonth() !== mes
  return `del 1${otro ? ` de ${MES[mes]}` : ''} al ${fin.getUTCDate()} de ${MES[fin.getUTCMonth()]} de ${a}`
}

/** De los trimestres que no constan presentados, los que sí tocaba presentar: los de antes de empezar la actividad, no. */
export function faltanPresentados(faltan: readonly Trimestre[], anio: number, inicios: readonly (string | null)[]): Trimestre[] {
  return faltan.filter((q) => {
    const siguiente = q === 4 ? `${anio + 1}-01-01` : `${anio}-${String(q * 3 + 1).padStart(2, '0')}-01`
    return inicios.length === 0 || inicios.some((i) => !i || i.slice(0, 10) < siguiente)
  })
}

/** Por qué no se manda un 130 al que le faltan trimestres; también se dice al bajar su fichero. */
export const textoFaltan = (faltan: readonly Trimestre[], anio: number) =>
  `Faltan en Sumied los 130 presentados de ${anio} (${faltan.map((q) => `${q}T`).join(', ')}): sin ellos la casilla 05 no descuenta lo ya pagado y se pagaría de más.`

type Tipo = keyof typeof TEXTO_TIPO

/** Lo que se enseña al confirmar: cuánto y cómo se paga. `cent`: la última casilla. */
export function pagoDelEnvio(cent: number, tipo: Tipo, iban: string): { resultado: Resultado; importe: number; textoImporte: string; pago: string } {
  const resultado: Resultado = cent > 0 ? 'to_pay' : tipo === 'B' ? 'to_offset' : 'zero'
  return {
    resultado, importe: Math.abs(cent) / 100,
    textoImporte: cent > 0 ? `${eur(cent)} € a ingresar` : tipo === 'B' ? `${eur(cent)} €, a deducir en los siguientes trimestres` : cent < 0 ? `${eur(cent)} €, negativa: no se paga nada` : '0,00 €: no se paga nada',
    pago: cent > 0 ? (tipo === 'U' ? `Domiciliado en la cuenta acabada en ${iban.slice(-4)}.` : `${TEXTO_TIPO[tipo]}.`) : 'No hay que pagar nada.',
  }
}

/** El aviso de que a ingresar solo va domiciliado, o null. */
export const faltaDomiciliar = (modelo: '130' | '131', cent: number, tipo: Tipo) =>
  cent > 0 && tipo !== 'U' ? `Desde Sumied, el ${modelo} a ingresar se presenta domiciliado: elige «Domiciliación» y su cuenta, o descarga el fichero y súbelo tú.` : null
