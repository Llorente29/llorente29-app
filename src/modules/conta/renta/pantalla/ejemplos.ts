// src/modules/conta/renta/pantalla/ejemplos.ts
//
// Renta · P1 · Los seis ejemplos INVENTADOS de la pestaña «Ejemplos inventados» (diseño de la primera pantalla, §2.6).
// Solo las entradas (casillas en céntimos y `Datos` del motor): lo que sale lo calcula el motor en el navegador, al
// momento, con los parámetros de 2025 (el único ejercicio con parámetros). Nada de esto se guarda ni es de nadie (T11):
// nombres que se ven inventados, sin documento de identidad, importes redondos.
//
// Si un ejemplo pidiera algo que el motor aún no calcula, no se pone (decisión 4 de la ficha: no se enseña lo que no
// existe). Si un ejemplo descubre un fallo del motor, va a su paso del plan del motor, no se arregla aquí.

import { calcular, type Casillas, type Datos, type Resultado } from '../motor/calcular'
import { PARAMETROS_2025 } from '../motor/parametros2025'
import { compararTributacion, type Comparacion, type Unidad } from '../motor/tributacion'

/** El ejercicio de los ejemplos: el único con parámetros en el motor. */
export const EJERCICIO_EJEMPLOS = 2025

interface Base { id: string; quien: string[]; titulo: string; ensena: string }
/** Una persona sola: el motor calcula una declaración. */
export interface EjemploIndividual extends Base { tipo: 'individual'; entrada: Casillas; datos: Datos }
/** Un matrimonio: el motor calcula las dos individuales, la conjunta y dice cuál sale mejor (#1193). */
export interface EjemploUnidad extends Base { tipo: 'unidad'; unidad: Unidad }
export type Ejemplo = EjemploIndividual | EjemploUnidad

const MADRID = 'MADRID'

export const EJEMPLOS: readonly Ejemplo[] = [
  {
    id: 'E1', tipo: 'individual', quien: ['Ana Prueba Uno'], titulo: 'Asalariada en Madrid',
    ensena: 'Trabajo, escala y mínimos; retenciones mayores que la cuota: sale a devolver.',
    // 28.000 € brutos, 1.800 de Seguridad Social, 4.500 retenidos.
    entrada: { '0003': 28_000_00, '0013': 1_800_00, '0596': 4_500_00 },
    datos: { edad: 38, ccaa: MADRID },
  },
  {
    id: 'E2', tipo: 'individual', quien: ['Bruno Ejemplo Dos'], titulo: 'Autónomo en directa simplificada',
    ensena: 'Difícil justificación del 5 %; pagos fraccionados menores que la cuota: sale a ingresar.',
    // Ingresos 30.000, cuotas del RETA 3.000, otros gastos 1.000, pagos fraccionados 2.000.
    entrada: { '0171': 30_000_00, '0186': 3_000_00, '0199': 1_000_00, '0604': 2_000_00 },
    datos: { edad: 35, ccaa: MADRID, modalidad: 'simplificada' },
  },
  {
    id: 'E3', tipo: 'unidad', quien: ['Carla Prueba', 'Dani Prueba'], titulo: 'Matrimonio con un hijo: conjunta o individual',
    ensena: 'El motor calcula las dos individuales y la conjunta, y propone la que menos paga (#1193).',
    unidad: {
      miembros: [
        { entrada: { '0003': 34_000_00, '0013': 2_200_00, '0596': 5_600_00 }, datos: { edad: 45, ccaa: MADRID } },
        // Dani no tuvo rentas en el año.
        { entrada: {}, datos: { edad: 44, ccaa: MADRID } },
      ],
      descendientes: [{ edad: 10, de: 'ambos' }],
    },
  },
  {
    id: 'E4', tipo: 'individual', quien: ['Elena Ejemplo Cuatro'], titulo: 'Alquiler con reducción e imputación',
    ensena: 'Un piso alquilado con reducción del 60 % y la imputación de un segundo inmueble a su disposición.',
    entrada: { '0003': 22_000_00, '0013': 1_400_00, '0596': 2_800_00 },
    datos: {
      edad: 50, ccaa: MADRID,
      inmueblesAlquilados: [{ ingresos: 9_600_00, gastos: 1_200_00, baseAmortizacion: 60_000_00, reduccion: 60 }],
      inmueblesImputados: [{ valorCatastral: 40_000_00, porcentaje: 1.1, dias: 365 }],
    },
  },
  {
    id: 'E5', tipo: 'individual', quien: ['Fran Prueba Cinco'], titulo: 'Venta de un fondo y de acciones',
    ensena: 'Ganancia y pérdida patrimonial por transmisión: base imponible del ahorro.',
    entrada: { '0003': 18_000_00, '0013': 1_100_00, '0596': 1_500_00 },
    datos: {
      edad: 42, ccaa: MADRID,
      transmisiones: [
        { tipo: 'fondo', transmision: 12_000_00, adquisicion: 8_000_00 },
        { tipo: 'accion', transmision: 3_000_00, adquisicion: 4_000_00 },
      ],
    },
  },
  {
    id: 'E6', tipo: 'individual', quien: ['Gema Ejemplo Seis'], titulo: 'Dos hijos, guardería y maternidad',
    ensena: 'Mínimo por descendientes y deducción por maternidad con guardería (Madrid).',
    entrada: { '0003': 26_000_00, '0013': 1_700_00, '0596': 3_900_00 },
    datos: {
      edad: 34, ccaa: MADRID,
      descendientes: [{ edad: 1 }, { edad: 4 }],
      maternidad: [{ meses: 12, guarderia: { gastos: 1_800_00, meses: 10 } }],
    },
  },
]

/** Lo que el motor da de un ejemplo: una declaración, o la comparación de un matrimonio. */
export type CalculoEjemplo =
  | { tipo: 'individual'; resultado: Resultado; resultadoFinal: number }
  | { tipo: 'unidad'; comparacion: Comparacion; resultadoFinal: number; elegida: Resultado[] }

/**
 * Calcula un ejemplo con los parámetros de 2025. `resultadoFinal` es la casilla (0670) de lo que sale mejor: positivo,
 * a ingresar; negativo, a devolver (céntimos).
 */
export function calcularEjemplo(e: Ejemplo): CalculoEjemplo {
  if (e.tipo === 'individual') {
    const resultado = calcular(e.entrada, e.datos, PARAMETROS_2025)
    return { tipo: 'individual', resultado, resultadoFinal: resultado.casillas['0670'] ?? 0 }
  }
  const comparacion = compararTributacion(e.unidad, PARAMETROS_2025)
  const mejorConjunta = comparacion.mejor === 'conjunta' && comparacion.conjunta
  return {
    tipo: 'unidad', comparacion,
    elegida: mejorConjunta ? [comparacion.conjunta!] : comparacion.individuales,
    resultadoFinal: mejorConjunta ? (comparacion.totalConjunta ?? 0) : comparacion.totalIndividual,
  }
}
