// Lo que cada comunidad cambia en el IRPF de 2025: su escala y, si los tiene, sus mínimos (art. 56.3).
//
// De los manuales prácticos de Renta 2025 de la AEAT («Gravamen autonómico» de cada comunidad y «Cuadro comparativo de los
// importes de los mínimos»), leídos el 24/12/2026. Comprobado con las rentas de 2025 presentadas: la escala da al céntimo la
// (0529) y la (0531) en las 44 de fuera de Madrid (13 de estas 14 comunidades; de Baleares no hay ninguna).
//
// Las deducciones de cada comunidad, salvo las dos de Madrid, entran aún como importe (9564). Ceuta y Melilla llevan la escala del art. 65 de la ley estatal (DA 32.ª).

import type { ParametrosAutonomicos, Tramo } from './parametros2025'

type Minimos = Pick<ParametrosAutonomicos, 'minimoContribuyente' | 'incrementoMayor65' | 'incrementoMayor75' | 'descendientes' | 'ascendientes' | 'discapacidad'>
const minimos = (contribuyente: number, mayor65: number, mayor75: number, importes: [number, number, number, number], menor3: number, desde33: number, desde65: number, ayuda: number): Minimos => ({
  minimoContribuyente: contribuyente, incrementoMayor65: mayor65, incrementoMayor75: mayor75, descendientes: { importes, menor3 }, ascendientes: { importe: mayor65, mayor75 }, discapacidad: { desde33, desde65, ayuda },
})
/** Las que no han regulado los suyos: los de la ley estatal. */
const ESTATALES = minimos(5_550_00, 1_150_00, 1_400_00, [2_400_00, 2_700_00, 4_000_00, 4_500_00], 2_800_00, 3_000_00, 9_000_00, 3_000_00)

/** «[desde, tipo]»: cada tramo acaba donde empieza el siguiente. */
export const escala = (...tramos: [number, number][]): Tramo[] => tramos.map(([, tipo], i) => ({ hasta: tramos[i + 1]?.[0] ?? null, tipo }))

export const autonomicos2025 = (escalaAhorro: Tramo[]): Record<string, ParametrosAutonomicos> => {
  const de = (cita: string, escalaGeneral: Tramo[], suyos: Partial<ParametrosAutonomicos> = {}): ParametrosAutonomicos =>
    ({ ...ESTATALES, escalaGeneral, escalaAhorro, alquiler: null, cuidadoAscendientes: null, viviendaHabitual: 7.5, cita, ...suyos })
  const ART_65 = escala([0, 9.5], [12_450_00, 12], [20_200_00, 15], [35_200_00, 18.5], [60_000_00, 22.5])
  return {
    CEUTA: de('Ley 35/2006, DA 32.ª y art. 65', ART_65),
    MELILLA: de('Ley 35/2006, DA 32.ª y art. 65', ART_65),
    ANDALUCIA: de('Ley 5/2021 de Andalucía, art. 23', escala([0, 9.5], [13_000_00, 12], [21_100_00, 15], [35_200_00, 18.5], [60_000_00, 22.5]), { ...minimos(5_790_00, 1_200_00, 1_460_00, [2_510_00, 2_820_00, 4_170_00, 4_700_00], 2_920_00, 3_130_00, 9_390_00, 3_130_00) }),
    ARAGON: de('DLeg 1/2005 de Aragón, art. 110-1', escala([0, 9.5], [13_072_50, 12], [21_210_00, 15], [36_960_00, 18.5], [52_500_00, 20.5], [60_000_00, 23], [80_000_00, 24], [90_000_00, 25], [130_000_00, 25.5])),
    ASTURIAS: de('DLeg 2/2014 de Asturias, art. 2', escala([0, 9], [12_450_00, 12], [17_707_20, 14], [33_007_20, 19.2], [53_407_20, 21.5], [70_000_00, 22.5], [90_000_00, 25], [175_000_00, 26]), { ...minimos(6_105_00, 1_265_00, 1_540_00, [2_640_00, 2_970_00, 4_400_00, 4_950_00], 3_080_00, 3_300_00, 9_900_00, 3_300_00) }),
    BALEARES: de('DLeg 1/2014 de Illes Balears, art. 1', escala([0, 9], [10_000_00, 11.25], [18_000_00, 14.25], [30_000_00, 17.5], [48_000_00, 19], [70_000_00, 21.75], [90_000_00, 22.75], [120_000_00, 23.75], [175_000_00, 24.75]), { ...minimos(5_550_00, 1_265_00, 1_540_00, [2_400_00, 2_970_00, 4_400_00, 4_950_00], 2_800_00, 3_300_00, 9_900_00, 3_300_00), minimoMayor65: 6_105_00 }),
    CANARIAS: de('DLeg 1/2009 de Canarias, art. 18 bis', escala([0, 9], [13_748_00, 11.5], [19_422_00, 14], [35_924_00, 18.5], [57_566_00, 23.5], [93_268_00, 25], [123_745_00, 26]), { ...minimos(5_606_00, 1_162_00, 1_414_00, [2_424_00, 2_727_00, 4_040_00, 4_545_00], 2_828_00, 3_030_00, 9_090_00, 3_030_00) }),
    CANTABRIA: de('DLeg 62/2008 de Cantabria, art. 1', escala([0, 8.5], [13_000_00, 11], [21_000_00, 14.5], [35_200_00, 18], [60_000_00, 22.5], [90_000_00, 24.5])),
    CASTILLA_LA_MANCHA: de('Ley 8/2013 de Castilla-La Mancha, art. 13 bis', escala([0, 9.5], [12_450_00, 12], [20_200_00, 15], [35_200_00, 18.5], [60_000_00, 22.5])),
    CASTILLA_Y_LEON: de('DLeg 1/2013 de Castilla y León, art. 1', escala([0, 9], [12_450_00, 12], [20_200_00, 14], [35_200_00, 18.5], [53_407_20, 21.5])),
    CATALUNA: de('DLeg 1/2024 de Cataluña, art. 611-1', escala([0, 9.5], [12_500_00, 12.5], [22_000_00, 16], [33_000_00, 19], [53_000_00, 21.5], [90_000_00, 23.5], [120_000_00, 24.5], [175_000_00, 25.5])),
    EXTREMADURA: de('DLeg 1/2018 de Extremadura, art. 1', escala([0, 8], [12_450_00, 10], [20_200_00, 16], [24_200_00, 17.5], [35_200_00, 21], [60_000_00, 23.5], [80_200_00, 24], [99_200_00, 24.5], [120_200_00, 25])),
    GALICIA: de('DLeg 1/2011 de Galicia, art. 4', escala([0, 9], [12_985_35, 11.65], [21_068_60, 14.9], [35_200_00, 18.4], [60_000_00, 22.5]), { ...minimos(5_789_00, 1_199_00, 1_460_00, [2_503_00, 2_816_00, 4_172_00, 4_694_00], 2_920_00, 3_129_00, 9_387_00, 3_129_00) }),
    MURCIA: de('DLeg 1/2010 de Murcia, art. 2', escala([0, 9.5], [12_450_00, 11.2], [20_200_00, 13.3], [34_000_00, 17.9], [60_000_00, 22.5])),
    LA_RIOJA: de('Ley 10/2017 de La Rioja, art. 31', escala([0, 8], [12_450_00, 10.6], [20_200_00, 13.6], [35_200_00, 17.8], [40_000_00, 18.3], [50_000_00, 19], [60_000_00, 24.5], [120_000_00, 27]), { discapacidadDescendientes: { desde33: 3_300_00, desde65: 9_900_00, ayuda: 3_000_00 } }),
    VALENCIANA: de('Ley 13/1997 de la Comunitat Valenciana, art. 2', escala([0, 9], [12_000_00, 12], [22_000_00, 15], [32_000_00, 17.5], [42_000_00, 20], [52_000_00, 22.5], [62_000_00, 25], [72_000_00, 26.5], [100_000_00, 27.5], [150_000_00, 28.5], [200_000_00, 29.5]), { ...minimos(6_105_00, 1_265_00, 1_540_00, [2_640_00, 2_970_00, 4_400_00, 4_950_00], 3_080_00, 3_300_00, 9_900_00, 3_300_00) }),
  }
}
