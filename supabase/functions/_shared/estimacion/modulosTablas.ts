// supabase/functions/_shared/estimacion/modulosTablas.ts
//
// M131 (19/12) · LAS TABLAS DE LA ORDEN DE MÓDULOS, como datos, por año y epígrafe. Las lee el motor (modulos.ts) en el
// navegador y en las funciones. Solo se cargan los epígrafes que usa algún cliente: un epígrafe sin tabla da «falta la tabla»,
// nunca un cero.
//
// Fuente 2026: Orden HAC/1425/2025, de 9 de diciembre (BOE 11/12/2025, BOE-A-2025-25272), leída en boe.es el 19/12/2026:
//   · Anexo II, «Transporte de mercancías por carretera», epígrafe IAE 722 (IRPF): personal asalariado 2.728,59 €/persona,
//     personal no asalariado 10.090,99 €/persona, carga de vehículos 126,21 €/tonelada.
//   · Anexo II, instrucción 2.3 b.3) índice de exceso: «Transporte de mercancías por carretera» 33.640,86 €.
//   · Anexo II, IVA, «Transporte de mercancías por carretera, excepto residuos», 722: personal empleado 4.149,99 €, carga
//     388,55 €/t; cuota mínima 10 %; ingreso a cuenta de los tres primeros trimestres (instrucción 3 del IVA): 5 %.
//   · Disposición adicional primera: reducción del rendimiento neto de módulos de 2026 del 5 %, también en los pagos fraccionados.
// Importes en céntimos.

export type ClaveModulo = 'asalariado' | 'no_asalariado' | 'carga'
/** Índices correctores especiales de la instrucción 2.3 a) que puede llevar el epígrafe. */
export type FamiliaIndices = 'transporte_mercancias' | null

export interface ModuloOrden { clave: ClaveModulo; texto: string; unidad: string; importe: number }
export interface TablaEpigrafe {
  epigrafe: string
  nombre: string
  /** IRPF: rendimiento anual por unidad antes de amortización (Anexo II). */
  modulos: readonly ModuloOrden[]
  /** IRPF: cuantía del índice corrector de exceso (instrucción 2.3 b.3), o null si el epígrafe no lo tiene. */
  exceso: number | null
  indicesEspeciales: FamiliaIndices
  /** IVA simplificado: cuota devengada anual por unidad (M303S); 'empleado' = asalariados + no asalariados. */
  iva: { modulos: readonly { clave: 'empleado' | 'carga'; importe: number }[]; cuotaMinimaPct: number; ingresoCuentaPct: number } | null
  fuente: string
}

const ORDEN_2026 = 'Orden HAC/1425/2025 (BOE-A-2025-25272), Anexo II'

export const TABLAS_MODULOS: Readonly<Record<number, Readonly<Record<string, TablaEpigrafe>>>> = {
  2026: {
    '722': {
      epigrafe: '722',
      nombre: 'Transporte de mercancías por carretera',
      modulos: [
        { clave: 'asalariado', texto: 'Personal asalariado', unidad: 'persona', importe: 272859 },
        { clave: 'no_asalariado', texto: 'Personal no asalariado', unidad: 'persona', importe: 1009099 },
        { clave: 'carga', texto: 'Carga de vehículos', unidad: 'tonelada', importe: 12621 },
      ],
      exceso: 3364086,
      indicesEspeciales: 'transporte_mercancias',
      iva: { modulos: [{ clave: 'empleado', importe: 414999 }, { clave: 'carga', importe: 38855 }], cuotaMinimaPct: 10, ingresoCuentaPct: 5 },
      fuente: `${ORDEN_2026}, epígrafe 722`,
    },
  },
}

/** Reducción general del rendimiento neto de módulos por la Orden del año (sin el RDL 43/2026). */
export const REDUCCION_GENERAL_ORDEN: Readonly<Record<number, number>> = { 2026: 5 }

/** Coeficientes por tramos del incentivo al empleo (instrucción 2.2 a 2.º): «hasta» en centésimas de persona, coeficiente en centésimas; se aplica tramo a tramo. */
export const TRAMOS_EMPLEO: readonly { hasta: number; coef: number }[] = [
  { hasta: 100, coef: 10 }, { hasta: 300, coef: 15 }, { hasta: 500, coef: 20 }, { hasta: 800, coef: 25 }, { hasta: Infinity, coef: 30 },
]
/** Coeficiente por incremento de personas asalariadas frente al año anterior (instrucción 2.2 a 1.º), en centésimas. */
export const COEF_INCREMENTO_EMPLEO = 40

export function tablaDe(ejercicio: number, epigrafe: string): TablaEpigrafe | null {
  return TABLAS_MODULOS[ejercicio]?.[epigrafe.trim()] ?? null
}
