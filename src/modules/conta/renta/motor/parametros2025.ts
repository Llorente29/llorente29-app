// Parámetros del IRPF del ejercicio 2025 (modelo 100), con su cita.
//
// Es DATO, no lógica: el motor los recibe como argumento. Lo que cambia en
// 2026 está en parametros2026.ts. Todos los importes en céntimos.

import { autonomicos2025 } from './autonomicas2025'
import type { PlazosArrastre } from './arrastres'
import { dificilJustificacionDe } from '../../estimacion/dificilJustificacion'

export interface Tramo {
  /** Hasta este importe de base (céntimos). null = sin límite. */
  hasta: number | null
  /** Tipo del tramo, en tanto por cien (9.5 = 9,5 %). */
  tipo: number
}

export interface ParametrosAutonomicos {
  /** Escala autonómica de la base liquidable general. */
  escalaGeneral: Tramo[]
  /** Escala autonómica del ahorro (la complementaria del art. 66, igual en todas). */
  escalaAhorro: Tramo[]
  minimoContribuyente: number
  /** Si es otro para quien tiene más de 65 años (Illes Balears). */
  minimoMayor65?: number
  incrementoMayor65: number
  incrementoMayor75: number
  /** Mínimo por descendientes (art. 58): 1.º, 2.º, 3.º y 4.º y siguientes, y el aumento por menor de 3 años. */
  descendientes: { importes: [number, number, number, number]; menor3: number }
  /** Mínimo por ascendientes (art. 59): mayor de 65 y el aumento por mayor de 75. */
  ascendientes: { importe: number; mayor75: number }
  /** Mínimo por discapacidad (art. 60): del 33 al 64 %, del 65 % en adelante, y el aumento por ayuda de terceros o movilidad reducida. */
  discapacidad: { desde33: number; desde65: number; ayuda: number }
  /** Si por los descendientes es otro (La Rioja). */
  discapacidadDescendientes?: { desde33: number; desde65: number; ayuda: number }
  /** Deducción por arrendamiento de vivienda habitual: porcentaje y tope. */
  alquiler: { porcentaje: number; tope: number } | null
  /** Tramo autonómico de la deducción por vivienda habitual del régimen transitorio, en %. */
  viviendaHabitual: number
  /** Deducción por cada ascendiente que da derecho al mínimo (Madrid: art. 7 bis), a partes iguales si son varios. */
  cuidadoAscendientes: number | null
  cita: string
}

export interface Parametros {
  ejercicio: number
  escalaGeneralEstatal: Tramo[]
  escalaAhorroEstatal: Tramo[]
  minimoContribuyente: number
  incrementoMayor65: number
  incrementoMayor75: number
  /** Mínimo por descendientes (art. 58): 1.º, 2.º, 3.º y 4.º y siguientes, y el aumento por menor de 3 años. */
  descendientes: { importes: [number, number, number, number]; menor3: number }
  /** Mínimo por ascendientes (art. 59): mayor de 65 y el aumento por mayor de 75. */
  ascendientes: { importe: number; mayor75: number }
  /** Mínimo por discapacidad (art. 60): del 33 al 64 %, del 65 % en adelante, y el aumento por ayuda de terceros o movilidad reducida. */
  discapacidad: { desde33: number; desde65: number; ayuda: number }
  /** Art. 81 bis: lo de cada mes, y lo de cada hijo por encima de los que pide la categoría. */
  aCargo: { mes: number; mesHijoDeMas: number }
  /** Arts. 51–52: reducción por aportaciones a sistemas de previsión social. */
  previsionSocial: {
    porcentajeRendimientos: number
    general: number
    incremento: number
    autonomos: number
    /** Lo que puede aportar el trabajador al plan de empleo según la contribución de la empresa (CE) y su sueldo bruto. */
    coeficientes: { rntUmbral: number; tramos: { hastaCe: number | null; base: number; desdeCe: number; factor: number; maximo: number }[]; altos: { factor: number; maximo: number } }
  }
  /** Art. 18.2: reducción por rendimientos del trabajo irregulares. */
  irregulares: { porcentaje: number; baseMaxima: number; extincionDesde: number }
  /** DT 18.ª: vivienda habitual adquirida antes de 2013, base máxima y tramo estatal en %. */
  viviendaHabitual: { baseMaxima: number; estatal: number }
  /** Art. 81: deducción por maternidad, al mes y por hijo, tope anual, aumento por alta y guardería. */
  maternidad: { mes: number; anual: number; alta: number; guarderia: number }
  /** Art. 19.2.f: otros gastos deducibles del trabajo. */
  otrosGastosTrabajo: number
  /** Art. 20: reducción por obtención de rendimientos del trabajo. */
  reduccionTrabajo: {
    maxima: number
    umbral1: number
    pendiente1: number
    umbral2: number
    base2: number
    pendiente2: number
    umbral3: number
    /** Sin reducción si las rentas distintas del trabajo pasan de esto. */
    otrasRentasMax: number
  }
  /** Art. 32.2.3.º: reducción por actividad con rentas bajas. */
  reduccionActividad: { maxima: number; umbral: number; pendiente: number; tope: number; /** Lo más que suman esta y la del trabajo (art. 20). */ conLaDelTrabajo: number }
  /** Art. 32.3: reducción por inicio de actividad. */
  inicioActividad: number
  /** Art. 30.2.4.ª: gastos de difícil justificación en simplificada. */
  dificilJustificacion: { porcentaje: number; tope: number; /** El de las actividades de Ceuta, si es otro (2026). */ porcentajeCeuta?: number }
  /** Art. 68.6: alquiler de la vivienda habitual (desde 2026). La base máxima baja por encima de `desde` y se acaba en `hasta`. */
  alquilerVivienda?: { porcentaje: number; baseMaxima: number; desde: number; hasta: number; pendiente: number }
  /** DA 62.ª: instalación de autoconsumo en un inmueble propio o en el edificio (solo 2026), en %. */
  autoconsumo?: { propio: number; edificio: number; baseMaxima: number }
  /** Art. 68.1: acciones de empresas de nueva o reciente creación. */
  nuevasEmpresas: { porcentaje: number; baseMaxima: number }
  /** DA 50.ª: obras de eficiencia energética. DA 58.ª: coche eléctrico y punto de recarga. */
  eficiencia: Record<'demanda' | 'consumo' | 'edificio', { porcentaje: number; baseMaxima: number }>
  electrico: Record<'vehiculo' | 'recarga', { porcentaje: number; baseMaxima: number }>
  /** Art. 68.4: rentas de Ceuta, Melilla y La Palma, en %. */
  ceutaMelilla: number
  /** Art. 48: lo negativo de las ganancias de la base general contra los rendimientos, en %. */
  compensacionGeneral: number
  /** Art. 84.2: reducción por tributación conjunta. */
  conjunta: { matrimonio: number; monoparental: number }
  /** Art. 49: compensación cruzada en la base del ahorro. */
  compensacionAhorro: number
  /**
   * Arrastres entre años (paso 7): años siguientes en que se puede aplicar lo
   * pendiente de cada tipo, con la cita. Las deducciones no caducan en el
   * motor: pasan intactas.
   */
  arrastres: { plazoAnios: PlazosArrastre; cita: Record<keyof PlazosArrastre, string> }
  /** DA 61.ª (Ley 5/2025): deducción para perceptores del SMI. */
  smi: { importe: number; desde: number; hasta: number; pendiente: number; otrasRentasMax: number }
  autonomicos: Record<string, ParametrosAutonomicos>
}

const ESCALA_AHORRO: Tramo[] = [
  { hasta: 6_000_00, tipo: 9.5 },
  { hasta: 50_000_00, tipo: 10.5 },
  { hasta: 200_000_00, tipo: 11.5 },
  { hasta: 300_000_00, tipo: 13.5 },
  { hasta: null, tipo: 15 },
]

export const PARAMETROS_2025: Parametros = {
  ejercicio: 2025,
  // Art. 63.1 Ley 35/2006.
  escalaGeneralEstatal: [
    { hasta: 12_450_00, tipo: 9.5 },
    { hasta: 20_200_00, tipo: 12 },
    { hasta: 35_200_00, tipo: 15 },
    { hasta: 60_000_00, tipo: 18.5 },
    { hasta: 300_000_00, tipo: 22.5 },
    { hasta: null, tipo: 24.5 },
  ],
  // Art. 66.1 Ley 35/2006 (el último tramo, 15 %, desde 2025 por la Ley 7/2024).
  escalaAhorroEstatal: ESCALA_AHORRO,
  // Arts. 57 y 58.
  minimoContribuyente: 5_550_00,
  incrementoMayor65: 1_150_00,
  incrementoMayor75: 1_400_00,
  // Arts. 51 y 52; manual práctico de Renta 2025 (cuadro resumen de reducciones).
  previsionSocial: {
    porcentajeRendimientos: 30,
    general: 1_500_00,
    incremento: 8_500_00,
    autonomos: 4_250_00,
    coeficientes: {
      rntUmbral: 60_000_00,
      tramos: [
        { hastaCe: 500_00, base: 0, desdeCe: 0, factor: 2.5, maximo: 1_250_00 },
        { hastaCe: 1_500_00, base: 1_250_00, desdeCe: 500_00, factor: 0.25, maximo: 1_500_00 },
        { hastaCe: null, base: 0, desdeCe: 0, factor: 1, maximo: 4_250_00 },
      ],
      altos: { factor: 1, maximo: 4_250_00 },
    },
  },
  // Art. 18.2 LIRPF.
  irregulares: { porcentaje: 30, baseMaxima: 300_000_00, extincionDesde: 700_000_00 },
  // DT 18.ª y art. 68.1 en su redacción a 31/12/2012.
  viviendaHabitual: { baseMaxima: 9_040_00, estatal: 7.5 },
  // Art. 81 (redacción de la Ley 7/2024 desde 2023).
  maternidad: { mes: 100_00, anual: 1_200_00, alta: 150_00, guarderia: 1_000_00 },
  // Arts. 58 y 59.
  descendientes: { importes: [2_400_00, 2_700_00, 4_000_00, 4_500_00], menor3: 2_800_00 },
  ascendientes: { importe: 1_150_00, mayor75: 1_400_00 },
  discapacidad: { desde33: 3_000_00, desde65: 9_000_00, ayuda: 3_000_00 },
  aCargo: { mes: 100_00, mesHijoDeMas: 50_00 },
  otrosGastosTrabajo: 2_000_00,
  // Art. 20, redacción del RDL 4/2024.
  reduccionTrabajo: {
    maxima: 7_302_00,
    umbral1: 14_852_00,
    pendiente1: 1.75,
    umbral2: 17_673_52,
    base2: 2_364_34,
    pendiente2: 1.14,
    umbral3: 19_747_50,
    otrasRentasMax: 6_500_00,
  },
  reduccionActividad: { maxima: 1_620_00, umbral: 8_000_00, pendiente: 0.405, tope: 12_000_00, conLaDelTrabajo: 3_700_00 },
  inicioActividad: 20,
  // DJ1 · De la tabla por ejercicio (estimacion/dificilJustificacion.ts), la misma que lee el 130.
  dificilJustificacion: { porcentaje: dificilJustificacionDe(2025).porcentaje, tope: dificilJustificacionDe(2025).tope },
  nuevasEmpresas: { porcentaje: 50, baseMaxima: 100_000_00 },
  eficiencia: { demanda: { porcentaje: 20, baseMaxima: 5_000_00 }, consumo: { porcentaje: 40, baseMaxima: 7_500_00 }, edificio: { porcentaje: 60, baseMaxima: 5_000_00 } },
  electrico: { vehiculo: { porcentaje: 15, baseMaxima: 20_000_00 }, recarga: { porcentaje: 15, baseMaxima: 4_000_00 } },
  ceutaMelilla: 60,
  compensacionGeneral: 25,
  conjunta: { matrimonio: 3_400_00, monoparental: 2_150_00 },
  compensacionAhorro: 25,
  arrastres: {
    plazoAnios: { perdida_general: 4, perdida_ahorro: 4, rcm_negativo: 4, base_general_negativa: 4, gasto_inmueble: 4, exceso_prevision: 5 },
    cita: {
      perdida_general: 'LIRPF art. 48.b): 4 años siguientes',
      perdida_ahorro: 'LIRPF art. 49.1.b): 4 años siguientes',
      rcm_negativo: 'LIRPF art. 49.1.a): 4 años siguientes',
      base_general_negativa: 'LIRPF art. 50.3: 4 años siguientes',
      gasto_inmueble: 'LIRPF art. 23.1.a).1.º: 4 años siguientes, por inmueble',
      exceso_prevision: 'LIRPF art. 51: 5 ejercicios siguientes, solo si se pidió en la declaración de origen',
    },
  },
  smi: { importe: 340_00, desde: 16_576_00, hasta: 18_276_00, pendiente: 0.2, otrasRentasMax: 6_500_00 },
  autonomicos: {
    ...autonomicos2025(ESCALA_AHORRO),
    // Texto Refundido de Madrid (DLeg 1/2010), arts. 1, 2 y 8, en su
    // redacción para 2025 (mínimos un 7,33 % por encima de los estatales).
    MADRID: {
      escalaGeneral: [
        { hasta: 13_362_22, tipo: 8.5 },
        { hasta: 19_004_63, tipo: 10.7 },
        { hasta: 35_425_68, tipo: 12.8 },
        { hasta: 57_320_40, tipo: 17.4 },
        { hasta: null, tipo: 20.5 },
      ],
      escalaAhorro: ESCALA_AHORRO,
      minimoContribuyente: 5_956_65,
      incrementoMayor65: 1_234_26,
      // Importes de 2025 según el manual práctico de la AEAT («Comunidad de Madrid:
      // importes del mínimo personal y familiar»), comprobados el 10/12/2026.
      incrementoMayor75: 1_502_58,
      descendientes: { importes: [2_575_85, 2_897_83, 4_400_00, 4_950_00], menor3: 3_005_16 },
      ascendientes: { importe: 1_234_26, mayor75: 1_502_58 },
      discapacidad: { desde33: 3_219_81, desde65: 9_659_44, ayuda: 3_219_81 },
      alquiler: { porcentaje: 30, tope: 1_237_20 },
      // Art. 7 bis del DLeg 1/2010 (manual de deducciones autonómicas 2025 de la AEAT).
      cuidadoAscendientes: 515_50,
      // Madrid no tiene tramo propio: el 7,5 % general (art. 78 Ley 35/2006 en su redacción a 31/12/2012).
      viviendaHabitual: 7.5,
      cita: 'DLeg 1/2010 de la Comunidad de Madrid, arts. 1, 2 y 8',
    },
  },
}
