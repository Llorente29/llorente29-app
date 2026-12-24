// supabase/functions/_shared/estimacion/modulosTablas.ts
//
// M131 (19/12) · LAS TABLAS DE LA ORDEN DE MÓDULOS, como datos, por año y epígrafe. Las lee el motor (modulos.ts) en el
// navegador y en las funciones. Solo se cargan los epígrafes que usa algún cliente: un epígrafe sin tabla da «falta la tabla»,
// nunca un cero.
//
// Fuente 2026: Orden HAC/1425/2025, de 9 de diciembre (BOE 11/12/2025, BOE-A-2025-25272), Anexo II.
//   · 722: leído en boe.es el 19/12/2026.
//   · Los demás (M131T, 23/12): del manual práctico de Renta 2025 de la AEAT (capítulo 8, apéndice, una página por epígrafe, con su
//     cuantía de exceso), cuyas cuantías son las de 2026: la AEAT dice de la Orden de 2026 que «se mantienen la cuantía de los signos,
//     índices o módulos, así como las instrucciones de aplicación» (Sede, principales novedades de la Orden HAC/1425/2025). Contrastados:
//     642.1, 673.2 y 691.2 con el proyecto de la Orden de 2026 (hacienda.gob.es); 699 y 691.2 con el manual de 2024; 721.2 y 849.5 con el de 2022.
//   · Las del I.V.A. simplificado van aparte, en modulosIva.ts (M303S).
//   · Disposición adicional primera: reducción del rendimiento neto de módulos de 2026 del 5 %, también en los pagos fraccionados.
// Importes en céntimos. Los módulos, en el orden de la Orden: es el del fichero del 131.

export type ClaveModulo =
  | 'asalariado' | 'no_asalariado' | 'carga' | 'superficie' | 'superficie_independiente' | 'superficie_no_independiente' | 'energia'
  | 'distancia' | 'potencia' | 'mesas' | 'barra' | 'maquinas_a' | 'maquinas_b'
  // MOT2 (24/12) · Solo los usa la Renta (src/modules/conta/renta/motor/modulos2026.ts): el 131 no carga aún esos epígrafes.
  | 'asalariado_fabricacion' | 'asalariado_resto' | 'superficie_fabricacion' | 'superficie_horno' | 'carga_kg' | 'potencia_fiscal' | 'plazas' | 'asientos' | 'vehiculos'
/** Índices correctores especiales de la instrucción 2.3 a) que puede llevar el epígrafe: a.1 quioscos de prensa, a.2 autotaxis, a.3 viajeros, a.4 mercancías. */
export type FamiliaIndices = 'transporte_mercancias' | 'autotaxis' | 'quioscos_prensa' | 'viajeros' | null

/** `unidad`: como se enseña al teclear, en plural. */
export interface ModuloOrden { clave: ClaveModulo; texto: string; unidad: string; importe: number }
export interface TablaEpigrafe {
  epigrafe: string
  nombre: string
  /** IRPF: rendimiento anual por unidad antes de amortización (Anexo II). */
  modulos: readonly ModuloOrden[]
  /** IRPF: cuantía del índice corrector de exceso (instrucción 2.3 b.3), o null si el epígrafe no lo tiene. */
  exceso: number | null
  indicesEspeciales: FamiliaIndices
  fuente: string
}

const ORDEN_2026 = 'Orden HAC/1425/2025 (BOE-A-2025-25272), Anexo II'
const personal = (asalariado: number, noAsalariado: number): ModuloOrden[] => [
  { clave: 'asalariado', texto: 'Personal asalariado', unidad: 'personas', importe: asalariado },
  { clave: 'no_asalariado', texto: 'Personal no asalariado', unidad: 'personas', importe: noAsalariado },
]
const carga = (importe: number): ModuloOrden => ({ clave: 'carga', texto: 'Carga de vehículos', unidad: 'toneladas', importe })
const superficie = (importe: number): ModuloOrden => ({ clave: 'superficie', texto: 'Superficie del local', unidad: 'm²', importe })

const CARNE_2026: TablaEpigrafe = {
  epigrafe: '642.1, 2, 3 y 4', nombre: 'Comercio al por menor de carne y despojos; de productos y derivados cárnicos elaborados',
  modulos: [
    ...personal(235568, 1099107),
    { clave: 'superficie_independiente', texto: 'Superficie del local independiente', unidad: 'm²', importe: 3590 },
    { clave: 'superficie_no_independiente', texto: 'Superficie del local no independiente', unidad: 'm²', importe: 8188 },
    { clave: 'energia', texto: 'Consumo de energía eléctrica', unidad: 'cientos de kWh', importe: 3905 },
  ],
  exceso: 2163571, indicesEspeciales: null, fuente: `${ORDEN_2026}, epígrafes 642.1, 2, 3 y 4`,
}

/** Por las cifras del epígrafe, sin punto («8495»), como las del I.V.A. */
export const TABLAS_MODULOS: Readonly<Record<number, Readonly<Record<string, TablaEpigrafe>>>> = {
  2026: {
    '722': {
      epigrafe: '722', nombre: 'Transporte de mercancías por carretera',
      modulos: [...personal(272859, 1009099), carga(12621)],
      exceso: 3364086, indicesEspeciales: 'transporte_mercancias', fuente: `${ORDEN_2026}, epígrafe 722`,
    },
    '8495': {
      epigrafe: '849.5', nombre: 'Transporte de mensajería y recadería, con medios de transporte propios',
      modulos: [...personal(272859, 1009099), carga(12621)],
      exceso: 3364086, indicesEspeciales: null, fuente: `${ORDEN_2026}, epígrafe 849.5`,
    },
    '699': {
      epigrafe: '699', nombre: 'Otras reparaciones n.c.o.p.',
      modulos: [...personal(370358, 1523003), superficie(8818)],
      exceso: 2360718, indicesEspeciales: null, fuente: `${ORDEN_2026}, epígrafe 699`,
    },
    '6912': {
      epigrafe: '691.2', nombre: 'Reparación de vehículos automóviles, bicicletas y otros vehículos',
      modulos: [...personal(415708, 1709442), superficie(2708)],
      exceso: 3372904, indicesEspeciales: null, fuente: `${ORDEN_2026}, epígrafe 691.2`,
    },
    '7212': {
      epigrafe: '721.2', nombre: 'Transporte por autotaxis',
      modulos: [...personal(134627, 765689), { clave: 'distancia', texto: 'Distancia recorrida', unidad: 'miles de km', importe: 4508 }],
      exceso: null, indicesEspeciales: 'autotaxis', fuente: `${ORDEN_2026}, epígrafe 721.2`,
    },
    '6732': {
      epigrafe: '673.2', nombre: 'Otros cafés y bares',
      modulos: [
        ...personal(164393, 1141308),
        { clave: 'potencia', texto: 'Potencia eléctrica', unidad: 'kW contratados', importe: 9448 },
        { clave: 'mesas', texto: 'Mesas', unidad: 'de cuatro personas', importe: 11967 },
        { clave: 'barra', texto: 'Longitud de barra', unidad: 'metros', importe: 16376 },
        { clave: 'maquinas_a', texto: 'Máquinas tipo A', unidad: 'máquinas', importe: 80623 },
        { clave: 'maquinas_b', texto: 'Máquinas tipo B', unidad: 'máquinas', importe: 294775 },
      ],
      exceso: 1908478, indicesEspeciales: null, fuente: `${ORDEN_2026}, epígrafe 673.2`,
    },
    '6421': CARNE_2026, '6422': CARNE_2026, '6423': CARNE_2026, '6424': CARNE_2026,
  },
}

/**
 * Los epígrafes que la Orden del año admite en módulos (sin las actividades agrícolas y ganaderas, que no llevan epígrafe): la lista de
 * magnitudes excluyentes de 2026 de la AEAT. Sirve para no decir «falta la tabla» de una actividad que no puede ir en módulos (501.1, 665…).
 */
const EN_LA_ORDEN: Readonly<Record<number, ReadonlySet<string>>> = {
  2026: new Set((
    '4191 4192 4193 4239 641 6421 6422 6423 6424 6425 6426 6431 6432 6441 6442 6443 6446 6471 6472 6473 6511 6512 6513 6514 6515 6516 6522 6523 '
    + '6531 6532 6533 6534 6535 6539 6542 6545 6546 6592 6593 6594 6596 6597 6622 6631 6632 6633 6634 6639 6714 6715 6721 6722 6723 6731 6732 '
    + '675 676 681 682 683 6911 6912 6919 692 699 7211 7212 7213 722 7515 757 8495 9331 9339 9672 9711 9721 9722 9733'
  ).split(' ')),
}

/** Reducción general del rendimiento neto de módulos por la Orden del año (sin el RDL 43/2026). */
export const REDUCCION_GENERAL_ORDEN: Readonly<Record<number, number>> = { 2026: 5 }

/** Coeficientes por tramos del incentivo al empleo (instrucción 2.2 a 2.º): «hasta» en centésimas de persona, coeficiente en centésimas; se aplica tramo a tramo. */
export const TRAMOS_EMPLEO: readonly { hasta: number; coef: number }[] = [
  { hasta: 100, coef: 10 }, { hasta: 300, coef: 15 }, { hasta: 500, coef: 20 }, { hasta: 800, coef: 25 }, { hasta: Infinity, coef: 30 },
]
/** Coeficiente por incremento de personas asalariadas frente al año anterior (instrucción 2.2 a 1.º), en centésimas. */
export const COEF_INCREMENTO_EMPLEO = 40

/** Las cifras del epígrafe: «722A», «722.0» y «849.5» son el 722, el 722 y el 8495 de la Orden, que no distingue la letra de ERP10. */
const cifras = (epigrafe: string) => epigrafe.replace(/[.,]0+(?=\D*$)/, '').replace(/[^0-9]/g, '')

export function tablaDe(ejercicio: number, epigrafe: string): TablaEpigrafe | null {
  return TABLAS_MODULOS[ejercicio]?.[cifras(epigrafe)] ?? null
}

/**
 * ¿Admite la Orden del año ese epígrafe en módulos? null = no se puede decir: no está cargada la lista de ese año, no hay epígrafe, es de la
 * división 0 (ganadería, que la Orden trata aparte) o es un grupo sin subdividir («672») con alguno de sus epígrafes en la lista.
 */
export function epigrafeEnLaOrden(ejercicio: number, epigrafe: string): boolean | null {
  const c = cifras(epigrafe), lista = EN_LA_ORDEN[ejercicio]
  if (!c || !lista || c.startsWith('0')) return null
  return lista.has(c) || ([...lista].some((x) => x.startsWith(c)) ? null : false)
}

/** Por qué no se calcula un epígrafe sin tabla: porque la Orden no lo admite, o porque Sumied no la tiene cargada. */
export function porqueSinTabla(ejercicio: number, epigrafe: string): string {
  return epigrafeEnLaOrden(ejercicio, epigrafe) === false
    ? `El epígrafe ${epigrafe} no está en la Orden de módulos de ${ejercicio}: esa actividad no puede ir en módulos. Mira si sigue de alta o si su epígrafe es otro`
    : `Falta la tabla de módulos del epígrafe ${epigrafe} para ${ejercicio}`
}

/**
 * Tabla de amortización del incentivo a la inversión (Orden HAC/1425/2025, Anexo II, instrucción 2.2 b): coeficiente lineal máximo en % y años máximos.
 * 1 edificios y otras construcciones 5 %/40 · 2 útiles, herramientas, equipos informáticos y programas 40 %/5 · 3 elementos de transporte y resto del
 * inmovilizado material 25 %/8 · 4 inmovilizado intangible 15 %/10. Leída del BOE el 19/12/2026 (extracto en el repositorio de documentos del proyecto).
 */
export const AMORTIZACION_ORDEN: Readonly<Record<1 | 2 | 3 | 4, { coef: number; anos: number }>> = {
  1: { coef: 5, anos: 40 }, 2: { coef: 40, anos: 5 }, 3: { coef: 25, anos: 8 }, 4: { coef: 15, anos: 10 },
}
/** Libertad de amortización de los nuevos: cada bien hasta 601,01 € y entre todos hasta 3.005,06 € al año (céntimos). */
export const LIBRE_AMORTIZACION_BIEN = 60101
export const LIBRE_AMORTIZACION_ANUAL = 300506
