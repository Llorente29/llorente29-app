// Parámetros del IRPF del ejercicio 2026. Solo lo que cambia frente a 2025, con su cita; lo demás se ha comprobado que sigue igual
// comparando en boe.es, el 24/12/2026, el texto consolidado de la Ley 35/2006 y el de la ley de cada comunidad a 31/12/2025 y a 31/12/2026.
//
// OJO: una ley de medidas publicada en los últimos días de diciembre puede cambiar aún algo de 2026. Repetir la comparación en enero.

import { PARAMETROS_2025, type Parametros, type Tramo } from './parametros2025'
import { escala } from './autonomicas2025'
import { dificilJustificacionDe } from '../../estimacion/dificilJustificacion'

const de2025 = PARAMETROS_2025.autonomicos
const con = (clave: string, escalaGeneral: Tramo[], cita: string) => ({ [clave]: { ...de2025[clave], escalaGeneral, cita } })

export const PARAMETROS_2026: Parametros = {
  ...PARAMETROS_2025,
  ejercicio: 2026,
  // RDL 43/2026, DA 67.ª: 10 % hasta 3.000 €; las actividades de Ceuta, 15 % (DA 64.ª, 10 %, más los 5 puntos de la DA 67.ª).
  dificilJustificacion: { porcentaje: dificilJustificacionDe(2026).porcentaje, tope: dificilJustificacionDe(2026).tope, porcentajeCeuta: 15 },
  // DA 61.ª en la redacción del RDL 5/2026 (BOE-A-2026-3810). La del RDL 38/2026 (1.033,58 €) es para 2027.
  smi: { importe: 590_89, desde: 17_094_00, hasta: 20_048_45, pendiente: 0.2, otrasRentasMax: 6_500_00 },
  // Art. 68.6, nuevo del RDL 29/2026 (BOE-A-2026-20823), convalidado el 12/11/2026: solo en la cuota estatal (art. 67.1.a).
  alquilerVivienda: { porcentaje: 10, baseMaxima: 11_630_00, desde: 23_007_20, hasta: 33_007_20, pendiente: 1.163 },
  // DA 62.ª (BOE-A-2026-6544 y RDL 29/2026): placas solares y otro autoconsumo, solo lo pagado en 2026.
  autoconsumo: { propio: 10, edificio: 20, baseMaxima: 5_000_00 },
  autonomicos: {
    ...de2025,
    ...con('EXTREMADURA', escala([0, 7.75], [12_450_00, 9.75], [20_200_00, 16], [24_200_00, 17.5], [35_200_00, 21], [60_000_00, 23.5], [80_200_00, 24], [99_200_00, 24.5], [120_200_00, 25]),
      'DLeg 1/2018 de Extremadura, art. 1 (Ley 2/2026)'),
    ...con('VALENCIANA', escala([0, 8.8], [12_000_00, 11.7], [22_000_00, 14.6], [32_000_00, 17], [42_000_00, 19.4], [52_000_00, 21.9], [62_000_00, 24.4], [72_000_00, 26.1], [100_000_00, 27.35], [150_000_00, 28.35], [200_000_00, 29.35]),
      'Ley 13/1997 de la Comunitat Valenciana, art. 2 (Ley 5/2026)'),
  },
}

const CARGADOS: Readonly<Record<number, Parametros>> = { 2025: PARAMETROS_2025, 2026: PARAMETROS_2026 }
export const ULTIMO_EJERCICIO = 2026
/** Las cifras de un ejercicio; si aún no están, las últimas cargadas (quien las usa lo dice comparando `ejercicio`). */
export const parametrosDe = (ejercicio: number): Parametros => CARGADOS[ejercicio] ?? CARGADOS[ULTIMO_EJERCICIO]
