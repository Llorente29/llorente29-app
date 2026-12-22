// supabase/functions/_shared/estimacion/dificilJustificacion.ts
//
// DJ1 (18/12) · PROVISIONES Y GASTOS DE DIFÍCIL JUSTIFICACIÓN POR EJERCICIO, en un solo sitio. Lo leen el modelo 130
// (estimacion/modelo130.ts) y el motor de Renta (renta/motor/parametros*.ts). Vive en _shared para que la función del cuadre
// con ERP10 lea lo mismo que el navegador.
//
// La regla general es el art. 30.2.4.ª del Reglamento del IRPF: en estimación directa simplificada, un porcentaje del
// rendimiento neto positivo (antes de esta deducción), con un tope anual por contribuyente. Las leyes la cambian por años
// sueltos, sin tocar el Reglamento, y esos años son las excepciones de esta tabla:
//   · Regla general: 5 %, máximo 2.000 € (el tope lo puso el RD 1003/2014 desde 2015; Sumied no calcula años anteriores).
//   · 2023: 7 %, máximo 2.000 € (Ley 31/2022, de Presupuestos Generales del Estado para 2023; solo ese año).
//   · 2026: 10 %, máximo 3.000 € (art. 2.Dos del RDL 43/2026, BOE 25/11/2026: DA 67.ª de la Ley 35/2006; solo 2026). En el
//     130 cuenta SOLO en el pago del 4T (su apartado 3): el 1T–3T de 2026 se calcularon con el 5 % y así se quedan.
//   · 2027 en adelante: vuelve la regla general (5 %, 2.000 €) mientras no salga otra norma.
// La fila de 2026 solo vale con el RDL convalidado (RDL_43_2026_CONVALIDADO de pagoFraccionado130.ts, el mismo interruptor que
// el 19 % del 130 y la reducción de módulos): Julio quiere los cambios fiscales solo obligatorios y 100 % aprobados, y además
// iguales que ERP10 (REGLA 1). Si se deroga, se quita la fila y nada más.
//
// Importes en céntimos. Puro: sin red ni base.

import { RDL_43_2026_CONVALIDADO } from './pagoFraccionado130.ts'

export interface DificilJustificacion {
  /** Porcentaje sobre el rendimiento neto positivo, en tanto por cien (10 = 10 %). */
  porcentaje: number
  /** Tope anual por contribuyente, en céntimos. */
  tope: number
  /** La norma que lo fija, para enseñarla junto a la cifra. */
  norma: string
}

interface Fila extends DificilJustificacion {
  ejercicio: number
  /** En el 130, el primer trimestre que lo aplica (las leyes de mitad de año solo valen desde ese pago). Sin poner: el 1T. */
  desdeTrimestre130?: 1 | 2 | 3 | 4
  /** Solo vale si la norma está convalidada (un real decreto-ley hasta que el Congreso lo convalida). */
  rdl?: true
}

const GENERAL: DificilJustificacion = { porcentaje: 5, tope: 200000, norma: 'art. 30.2.4.ª del Reglamento del IRPF' }

/** Los años que se apartan de la regla general. */
export const EXCEPCIONES_DIFICIL: readonly Fila[] = [
  { ejercicio: 2023, porcentaje: 7, tope: 200000, norma: 'Ley 31/2022, de Presupuestos para 2023 (solo 2023)' },
  { ejercicio: 2026, porcentaje: 10, tope: 300000, norma: 'RDL 43/2026, DA 67.ª de la Ley del IRPF (solo 2026)', desdeTrimestre130: 4, rdl: true },
]

/** La excepción del año que vale hoy: la de un real decreto-ley, solo convalidado. */
const excepcion = (ejercicio: number, convalidado: boolean = RDL_43_2026_CONVALIDADO) => EXCEPCIONES_DIFICIL.find((x) => x.ejercicio === ejercicio && (!x.rdl || convalidado))

/** El porcentaje y el tope del año entero: lo que usa la Renta de ese ejercicio. */
export function dificilJustificacionDe(ejercicio: number, convalidado: boolean = RDL_43_2026_CONVALIDADO): DificilJustificacion {
  const f = excepcion(ejercicio, convalidado)
  return f ? { porcentaje: f.porcentaje, tope: f.tope, norma: f.norma } : GENERAL
}

/** Lo que usa el 130 de un trimestre: el del año, salvo que la norma solo valga desde un trimestre posterior. */
export function dificilJustificacion130(ejercicio: number, trimestre: 1 | 2 | 3 | 4, convalidado?: boolean): DificilJustificacion {
  const f = excepcion(ejercicio, convalidado)
  if (!f || trimestre < (f.desdeTrimestre130 ?? 1)) return GENERAL
  return { porcentaje: f.porcentaje, tope: f.tope, norma: f.norma }
}
