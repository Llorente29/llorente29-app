// REN12 · Las deducciones de 2026 de las comunidades, menos Madrid, con casos INVENTADOS (T11). Los números salen
// de cada ley (las citas, en motor/deduccionesComunidad.ts), no del motor.
import { describe, it, expect } from 'vitest'
import { calcular, type Datos } from '../../../src/modules/conta/renta/motor/calcular'
import { calcularComunidad, calculaLasDe, mesesDeTresACuatro, parteDelAnioConMenosDeTres, type ContextoComunidad, type DeduccionesComunidad } from '../../../src/modules/conta/renta/motor/deduccionesComunidad'
import { armarConjunta } from '../../../src/modules/conta/renta/motor/tributacion'
import { PARAMETROS_2025 } from '../../../src/modules/conta/renta/motor/parametros2025'
import { PARAMETROS_2026 as P } from '../../../src/modules/conta/renta/motor/parametros2026'
import { CAMPOS_COMUNIDAD } from '../../../src/modules/conta/renta/prerenta/camposComunidad'

const CTX: ContextoComunidad = {
  ejercicio: 2026, conjunta: false, edades: [40], grados: [0], hijos: [], mayores: [], baseImponible: 20_000_00, baseLiquidable: 20_000_00, minimo: 5_550_00, minimoHijos: 0, minimoEstatal: 5_550_00, baseAhorro: 0, estatalCoche: 0,
  cuotaIntegra: 1_500_00, cuotaEstatal: 1_400_00, tipoMedio: 15_00, otrasDeducciones: 0,
}
/** Lo que sale, por el número de su artículo. */
const de = (ccaa: string) => (d: Partial<DeduccionesComunidad> = {}, c: Partial<ContextoComunidad> = {}) =>
  Object.fromEntries(calcularComunidad(ccaa, { propias: {}, ...d }, { ...CTX, ...c }).map((x) => [x.casilla.replace(/^[^,]*, arts?\. (5\.|4\.(?=Uno)|1\.(?=\D)|2\.)?/, ''), x.importe]))
const p = (propias: Record<string, number>) => ({ propias })

describe('Cataluña', () => {
  const cat = de('CATALUNA')
  it('nacimiento: 300 €, a medias 150; viudedad con hijos, 300', () => {
    expect(cat({}, { hijos: [{ edad: 0 }] })).toEqual({ '612-1': 300_00 })
    expect(cat({}, { hijos: [{ edad: 0, parte: 0.5 }, { edad: 3, parte: 0.5 }] })).toEqual({ '612-1': 150_00 })
    expect([cat(p({ viudo: 1 }))['612-2'], cat(p({ viudo: 1 }), { hijos: [{ edad: 9 }] })['612-2']]).toEqual([150_00, 300_00])
  })
  it('alquiler: 10 % hasta 500 € con 35 años; 1.000 € en familia numerosa; el límite mira la base menos el mínimo', () => {
    const a = (d: Partial<DeduccionesComunidad>, c: Partial<ContextoComunidad> = {}) => cat({ alquiler: 12_000_00, ...d }, c)['612-3']
    expect([a({}), a({}, { edades: [35] }), a({ numerosa: 'general' }), a(p({ paro: 1 })), a({}, { grados: [65] })]).toEqual([0, 500_00, 1_000_00, 500_00, 500_00])
    expect([a({}, { edades: [30], baseImponible: 35_550_00 }), a({}, { edades: [30], baseImponible: 35_550_01 })]).toEqual([500_00, 0])
  })
  it('lo demás, con su máximo', () => {
    expect(cat(p({ rehabilitacion: 20_000_00, donativoLengua: 2_000_00, donativoAmbiente: 100_00, empresasNuevas: 10_000_00, empresasUniversidad: 20_000_00, dosPagadores: 1, cooperativas: 5_000_00, bosques: 1_000_00, celiacos: 2 })))
      .toEqual({ '612-4': 135_60, '612-6': 150_00, '612-8': 15_00, '612-9': 12_000_00, '612-10': 100_00, '612-12': 1_000_00, '612-14': 75_00, '612-15': 500_00 })
  })
})

describe('Castilla-La Mancha', () => {
  const clm = de('CASTILLA_LA_MANCHA')
  it('nacimiento, numerosa, discapacidad y mayores, con el límite de 27.000 €', () => {
    expect(clm({ numerosa: 'general' }, { hijos: [{ edad: 0 }, { edad: 0 }, { edad: 8, grado: 65 }] })).toEqual({ '1': 500_00, '2': 300_00, '5': 300_00 })
    expect(clm({}, { edades: [76], mayores: [{ edad: 95 }] })).toEqual({ '6': 300_00 })
    expect(clm({ numerosa: 'general' }, { hijos: [{ edad: 0 }], baseImponible: 27_000_01 })).toEqual({ '1': 0, '2': 0 })
  })
  it('alquiler: 15 % hasta 500 € con menos de 36 años, 20 % hasta 612 € en un municipio pequeño, y la base hasta 12.500 €', () => {
    const c = { edades: [30], baseImponible: 12_500_00 }
    expect([clm({ alquiler: 2_000_00 }, c)['9'], clm({ alquiler: 9_000_00 }, c)['9'], clm({ alquiler: 9_000_00, ...p({ municipioPequeno: 1 }) }, c)['9'], clm({ alquiler: 9_000_00 }, { ...c, baseImponible: 12_500_01 })['9'], clm({ alquiler: 9_000_00 }, { baseImponible: 9_000_00 })['9']])
      .toEqual([300_00, 500_00, 612_00, 0, 0])
  })
  it('el alquiler por numerosa y la propia de numerosa no van juntas: la que más quita', () => {
    const c = { baseImponible: 12_000_00 }
    expect(clm({ numerosa: 'general', alquiler: 9_000_00 }, c)).toEqual({ '9': 500_00 })
    expect(clm({ numerosa: 'general', alquiler: 1_000_00 }, c)).toEqual({ '2': 200_00 })
  })
  it('libros por la renta y los hijos; guardería a 500 € y 250 € el año de los tres', () => {
    expect(clm(p({ libros: 180_00, actividades: 400_00 }), { hijos: [{ edad: 8 }, { edad: 10 }], baseImponible: 9_000_00 })).toEqual({ '3': 150_00 })
    expect(clm(p({ guarderia: 5_000_00 }), { hijos: [{ edad: 2 }, { edad: 3 }] })).toEqual({ '3 bis': 750_00 })
  })
  it('zona despoblada, intereses o vivienda rural (no las dos) y lo nuevo de 2026', () => {
    expect(clm(p({ zonaRural: 20, interesesVariable: 900_00, viviendaRural: 20_000_00, traslado: 1, cuentaVivienda: 9_000_00, perroAsistencia: 200_00 }), { edades: [34] }))
      .toEqual({ '12 ter': 1_800_00, '12 bis': 300_00, '12 quater': 500_00, '12 octies': 750_00, '12 nonies': 60_00 })
    expect(clm(p({ interesesVariable: 900_00 }), { edades: [34] })).toEqual({ '12': 100_00 })
  })
})

describe('Comunitat Valenciana', () => {
  const val = de('VALENCIANA')
  it('nacimiento: 600, 750 y 900 € por orden; los de 2024, 300 €', () => {
    expect(val({}, { hijos: [{ edad: 0 }] })['Uno.a']).toBe(600_00)
    expect(val({}, { hijos: [{ edad: 0, parte: 0.5 }, { edad: 5, parte: 0.5 }] })['Uno.a']).toBe(375_00)
    expect(val({}, { hijos: [{ edad: 2 }] })['Uno.a']).toBe(300_00)
  })
  it('por encima de 27.000 € baja en línea recta, y a 30.000 € no queda nada', () => {
    const n = (baseLiquidable: number) => val({ numerosa: 'general' }, { baseLiquidable })['Uno.d']
    expect([n(27_000_00), n(28_500_00), n(30_000_00)]).toEqual([330_00, 165_00, 0])
    expect(val({ numerosa: 'especial' }, { baseLiquidable: 33_000_00 })['Uno.d']).toBe(330_00)
  })
  it('alquiler: 20 % hasta 800 €; con 35 años, 25 % hasta 950 €; con discapacidad además, 30 % hasta 1.100 €; el máximo, entre los dos', () => {
    const a = (c: Partial<ContextoComunidad> = {}, d: Partial<DeduccionesComunidad> = {}) => val({ alquiler: 9_000_00, ...d }, c)['Uno.n']
    expect([a(), a({ edades: [35] }), a({ edades: [30], grados: [65] }), a({}, { conConyuge: true })]).toEqual([800_00, 950_00, 1_100_00, 400_00])
  })
  it('guardería por los días y conciliación por los meses', () => {
    expect(parteDelAnioConMenosDeTres({ edad: 3, nacimiento: '2023-07-02' }, 2026)).toBeCloseTo(182 / 365, 6)
    expect(parteDelAnioConMenosDeTres({ edad: 0, nacimiento: '2026-01-01' }, 2026)).toBe(1)
    expect([mesesDeTresACuatro({ edad: 3, nacimiento: '2023-07-15' }, 2026), mesesDeTresACuatro({ edad: 4, nacimiento: '2022-03-01' }, 2026), mesesDeTresACuatro({ edad: 5, nacimiento: '2021-04-10' }, 2026), mesesDeTresACuatro({ edad: 8, nacimiento: '2018-04-10' }, 2026)]).toEqual([6, 12, 3, 0])
    expect(val(p({ madreTrabaja: 1, guarderia: 4_000_00 }), { hijos: [{ edad: 4, nacimiento: '2022-03-01' }, { edad: 1, nacimiento: '2025-01-01' }] })).toMatchObject({ 'Uno.e': 297_00, 'Uno.f': 460_00 })
  })
  it('la empleada en casa quita la guardería, la conciliación y los mayores: lo que más quite', () => {
    const c = { hijos: [{ edad: 4, nacimiento: '2022-03-01' }] }
    expect(val(p({ empleadaDeHogar: 3_000_00, madreTrabaja: 1 }), c)).toEqual({ 'Uno.i': 660_00 })
    expect(val(p({ empleadaDeHogar: 600_00, madreTrabaja: 1 }), c)).toEqual({ 'Uno.f': 460_00 })
  })
  it('vivienda, donativos, salud y deporte', () => {
    expect(val(p({ compraJoven: 8_000_00, renovables: 10_000_00, renovablesSegunda: 1_000_00, obras: 5_000_00, obrasAccesibilidad: 1_500_00, donativoAmbiente: 450_00, dentista: 900_00, gafas: 200_00, deporte: 300_00, musica: 400_00, abonoCultural: 200_00 }), { edades: [35] })).toEqual({
      'Uno.k': 400_00, 'Uno.o': 3_720_00, 'Uno.w': 1_550_00, 'Uno.p': 100_00, 'Uno.ac.3': 150_00, 'Uno.ac.5': 60_00, 'Uno.ad': 90_00, 'Uno.ae': 150_00, 'Uno.x': 34_65,
    })
    expect(val(p({ deporte: 200_00 }), { edades: [66] })['Uno.ad']).toBe(100_00)
  })
  it('despoblación: por hijo, solo los que no llevan la de nacimiento. Y dos hijos: 10 % de lo que queda', () => {
    expect(val({ ...p({ despoblacion: 1 }), otrasBases: 0 }, { hijos: [{ edad: 0 }, { edad: 9 }] })).toEqual({ 'Uno.a': 750_00, 'Uno.aa': 462_00, 'Uno.t': 28_80 })
    expect(val({ otrasBases: 10_000_01 }, { hijos: [{ edad: 9 }, { edad: 10 }] })['Uno.t']).toBe(0)
  })
})

describe('Galicia', () => {
  const gal = de('GALICIA')
  it('nacimiento por la base menos el mínimo y el orden, con el municipio pequeño y la discapacidad', () => {
    expect(gal({}, { hijos: [{ edad: 0 }] })).toEqual({ Dos: 360_00 })
    expect(gal({}, { hijos: [{ edad: 0, parte: 0.5 }, { edad: 6, parte: 0.5 }] })).toEqual({ Dos: 600_00, Tres: 125_00 })
    expect(gal(p({ municipioPequeno: 1 }), { hijos: [{ edad: 0, grado: 33 }] }).Dos).toBe(864_00)
    const n = (neta: number, edad: number) => gal({}, { hijos: [{ edad }], baseImponible: neta + CTX.minimo }).Dos
    expect([n(25_000_00, 0), n(25_000_00, 1), n(31_000_01, 0), n(31_000_01, 1)]).toEqual([300_00, 300_00, 300_00, undefined])
  })
  it('familia numerosa y dos hijos: una u otra', () => {
    const tres = [{ edad: 8 }, { edad: 9 }, { edad: 10 }]
    expect([gal({ numerosa: 'general' }, { hijos: tres }).Tres, gal({ numerosa: 'especial' }, { hijos: [...tres, { edad: 12, grado: 65 }] }).Tres, gal({}, { hijos: tres }).Tres]).toEqual([500_00, 1_800_00, undefined])
  })
  it('alquiler hasta los 35 años y 22.000 € de base', () => {
    const a = (c: Partial<ContextoComunidad>) => gal({ alquiler: 6_000_00 }, { edades: [35], ...c }).Siete
    expect([a({}), a({ hijos: [{ edad: 3 }, { edad: 5 }] }), a({ grados: [33] }), a({ edades: [36] }), a({ baseImponible: 22_000_01 })]).toEqual([300_00, 600_00, 600_00, 0, 0])
  })
  it('lo demás; renovables o eficiencia, no las dos; las ayudas, por los tipos medios', () => {
    expect(gal(p({ internet: 500_00, renovables: 3_000_00, eficiencia: 10_000_00, certificadoEnergetico: 200_00, empresasExpansion: 10_000_00, viviendasVacias: 2, arreglarParaAlquilar: 5_000_00, ayudasPublicas: 1_000_00 })))
      .toEqual({ Ocho: 100_00, Once: 375_00, Dieciocho: 1_500_00, Veintidós: 450_00, Veintitrés: 1_000_00, 'Dieciséis, Diecinueve, Veinticuatro y Veintiséis': 150_00 })
    expect(gal(p({ renovables: 3_000_00, eficiencia: 500_00 }))).toEqual({ Trece: 150_00 })
  })
})

describe('Castilla y León', () => {
  const cyl = de('CASTILLA_Y_LEON')
  it('familia numerosa y nacimiento por el orden, el municipio, la discapacidad y los mellizos', () => {
    const n = (cuantos: number, mas = {}) => cyl({ numerosa: 'general' }, { hijos: Array.from({ length: cuantos }, (_, i) => ({ edad: 9 + i, ...mas })) })['3']
    expect([n(3), n(4), n(5), n(7), n(3, { grado: 65 }), n(3, { parte: 0.5 })]).toEqual([600_00, 1_500_00, 2_500_00, 4_500_00, 1_200_00, 300_00])
    expect(cyl({}, { hijos: [{ edad: 0 }, { edad: 5 }] })).toEqual({ 4.1: 1_475_00 })
    expect(cyl(p({ municipioPequeno: 1 }), { hijos: [{ edad: 0, grado: 33 }] })).toEqual({ 4.1: 2_840_00 })
    // 1.010 + 1.475, y la mitad más.
    expect(cyl({}, { hijos: [{ edad: 0 }, { edad: 0 }] })).toEqual({ 4.1: 3_727_50 })
    expect(cyl({}, { hijos: [{ edad: 1, nacimiento: '2025-02-01' }, { edad: 1, nacimiento: '2025-02-01' }] })).toEqual({ 4.4: 901_00 })
  })
  it('alquiler, guardería y límite de 18.900 € sin el mínimo estatal', () => {
    const joven = { edades: [35] }
    expect([cyl({ alquiler: 6_000_00 }, joven), cyl({ alquiler: 6_000_00, ...p({ alquilerRural: 1 }) }, joven), cyl({ alquiler: 6_000_00 }), cyl({ alquiler: 6_000_00 }, { ...joven, baseImponible: 24_450_01 })].map((x) => x['7.4'])).toEqual([459_00, 612_00, 0, 0])
    expect(cyl(p({ guarderia: 900_00, sueldoEmpleada: 5_000_00, empleadaDeHogar: 1_000_00 }), { hijos: [{ edad: 3 }] })).toEqual({ '1': 900_00, '2': 150_00 })
  })
  it('discapacidad, coche con la estatal restada y patrimonio', () => {
    expect([cyl(p({ sinResidencia: 1 }), { grados: [65] })['6'], cyl(p({ sinResidencia: 1 }), { grados: [65], edades: [70] })['6'], cyl(p({ sinResidencia: 1 }), { grados: [33] })['6']]).toEqual([300_00, 656_00, undefined])
    expect(cyl(p({ cocheElectrico: 38_000_00 }), { estatalCoche: 3_000_00, baseImponible: 90_000_00 })).toEqual({ '9.g': 1_000_00 })
    expect(cyl(p({ patrimonio: 5_000_00, donativoInvestigacion: 500_00 }))).toEqual({ '9.f': 75_00, '9.a': 225_00 })
  })
})

describe('Extremadura', () => {
  const ext = de('EXTREMADURA')
  it('nacimiento desde 2026, viudedad y municipio pequeño', () => {
    expect(ext({}, { hijos: [{ edad: 0 }, { edad: 4 }] })).toEqual({ '3 bis': 1_000_00 })
    expect(ext({}, { hijos: [{ edad: 1 }] })).toEqual({})
    expect(ext(p({ viudo: 1, soloSueldo: 1, municipioPequeno: 1 }))).toEqual({ '7': 100_00, '11 ter': 225_00 })
  })
  it('alquiler: 30 % hasta 1.000 €, o 1.500 € en un municipio pequeño; 30.000 € de base, salvo familia numerosa allí', () => {
    const a = (d: Partial<DeduccionesComunidad>, c: Partial<ContextoComunidad> = {}) => ext({ alquiler: 6_000_00, ...d }, { edades: [35], ...c })['9']
    expect([a({}), a(p({ municipioPequeno: 1 })), a({}, { edades: [36] }), a({}, { baseImponible: 30_000_01 }), a({ ...p({ municipioPequeno: 1 }), numerosa: 'general' }, { baseImponible: 40_000_00 })]).toEqual([1_000_00, 1_500_00, 0, 0, 1_500_00])
  })
  it('vivienda rural o la de jóvenes con sus intereses, no las dos; traslado y veterinario', () => {
    expect(ext(p({ viviendaRural: 9_040_00, viviendaProtegida: 5_000_00, interesesHipoteca: 2_000_00 }), { edades: [30] })).toEqual({ '11 bis': 904_00 })
    expect(ext(p({ viviendaRural: 1_000_00, viviendaProtegida: 5_000_00, interesesHipoteca: 2_000_00 }), { edades: [30] })).toEqual({ '8': 300_00, '11 quater': 250_00 })
    expect([ext(p({ traslado: 1 })), ext(p({ traslado: 1 }), { edades: [30] })].map((x) => x['11 sexies'])).toEqual([750_00, 1_125_00])
    expect([ext(p({ veterinario: 900_00 })), ext(p({ veterinario: 900_00, perroAsistencia: 50_00 }))].map((x) => x['11 nonies'])).toEqual([100_00, 200_00])
  })
})

describe('Murcia', () => {
  const mur = de('MURCIA')
  it('nacimiento, infantil, material y mujer que trabaja', () => {
    const c = { hijos: [{ edad: 0 }, { edad: 8 }, { edad: 10 }], mayores: [{ edad: 80 }] }
    expect(mur(p({ guarderia: 4_000_00, materialEscolar: 1, madreTrabaja: 1 }), c)).toEqual({ Tres: 800_00, Ocho: 240_00, Nueve: 300_00, Catorce: 1_450_00 })
    expect(mur(p({ madreTrabaja: 1 }), { ...c, baseImponible: 20_000_01 }).Catorce).toBe(0)
  })
  it('alquiler hasta los 40 años y 300 €', () => {
    expect([mur({ alquiler: 6_000_00 }), mur({ alquiler: 6_000_00 }, { edades: [41] }), mur({ alquiler: 6_000_00 }, { baseAhorro: 1_800_01 }), mur({ alquiler: 6_000_00, conConyuge: true })].map((x) => x.Trece)).toEqual([300_00, 0, 0, 150_00])
  })
  it('placas y coche por tramos de base; las placas, las últimas y hasta donde llega la cuota', () => {
    expect(mur(p({ cocheElectrico: 20_000_00 }), { baseImponible: 36_000_00, cuotaIntegra: 9_000_00 })).toEqual({ Diecinueve: 4_500_00 })
    expect(mur(p({ renovables: 6_000_00, deporte: 1_000_00 }))).toEqual({ 'Veintidós': 150_00, Cinco: 1_350_00 })
    expect(mur(p({ renovables: 6_000_00 }), { baseImponible: 60_000_00 }).Cinco).toBe(0)
    expect(mur(p({ renovables: 6_000_00, renovablesPendiente: 200_00 }), { baseImponible: 60_000_00 }).Cinco).toBe(200_00)
  })
  it('la persona empleada mira las bases de toda la familia', () => {
    const c = { hijos: [{ edad: 4 }] }
    expect([mur(p({ empleadaHijos: 3_000_00 }), c), mur({ ...p({ empleadaHijos: 3_000_00 }), otrasBases: 14_000_00 }, c), mur({ ...p({ empleadaHijos: 3_000_00 }), otrasBases: 14_000_01 }, c)].map((x) => x['Once.1'])).toEqual([0, 400_00, 0])
  })
})

describe('Cantabria', () => {
  const cant = de('CANTABRIA')
  it('nacimiento tres años, familiares y despoblamiento', () => {
    expect(cant({}, { hijos: [{ edad: 2, parte: 0.5 }, { edad: 7, grado: 65, parte: 0.5 }], mayores: [{ edad: 71 }, { edad: 70 }] })).toEqual({ '2': 150_00, '10': 700_00 })
    expect(cant({ alquiler: 6_000_00, ...p({ despoblacion: 1, guarderia: 3_000_00, estudianFuera: 1 }) }, { edades: [39], hijos: [{ edad: 2 }] })).toEqual({ '11.1': 600_00, '11.2': 600_00, '11.4': 200_00, '11.5': 300_00, '10': 1_400_00 })
  })
  it('alquiler por la edad y si pasa del 10 % de la renta', () => {
    expect([cant({ alquiler: 6_000_00 }), cant({ alquiler: 6_000_00 }, { edades: [35] }), cant({ alquiler: 2_000_00 }, { edades: [35] }), cant({ alquiler: 6_000_00 }, { edades: [39], hijos: [{ edad: 9 }, { edad: 8 }] })].map((x) => x['1'])).toEqual([0, 300_00, 0, 300_00])
  })
  it('médicos con su límite, estudios, vivienda y economía social', () => {
    const d = p({ medicos: 9_000_00, libros: 150_00, idiomas: 1_000_00, vivienda: 12_000_00, economiaSocial: 10_000_00, donativoEconomiaSocial: 4_000_00 }), c = { edades: [35], hijos: [{ edad: 9 }] }
    expect(cant(d, c)).toEqual({ '7.1': 500_00, '13': 200_00, '19.1': 1_350_00, '12': 3_000_00 })
    expect(cant(d, { ...c, baseLiquidable: 28_496_00 })).toMatchObject({ '7.1': 0, '19.1': 0 })
  })
})

describe('Andalucía', () => {
  const and = de('ANDALUCIA')
  it('nacimiento o familia numerosa, la que más quita', () => {
    const uno = { hijos: [{ edad: 0 }] }
    expect([and({}, uno), and({ numerosa: 'especial' }, uno), and(p({ despoblacion: 1 }), uno), and({ numerosa: 'especial' }, { ...uno, baseImponible: 25_000_01 })]).toEqual([{ 11: 200_00 }, { 14: 400_00 }, { 11: 400_00 }, { 11: 200_00 }])
    expect(and({}, { hijos: [{ edad: 0, nacimiento: '2026-05-01' }, { edad: 0, nacimiento: '2026-05-01' }] })).toEqual({ 11: 800_00 })
  })
  it('alquiler: 15 % hasta 1.200 €, o 1.500 € con discapacidad; vivienda al 6 %', () => {
    expect([and({ alquiler: 12_000_00 }), and({ alquiler: 12_000_00 }, { edades: [34] }), and({ alquiler: 12_000_00 }, { grados: [33] })].map((x) => x['10'])).toEqual([0, 1_200_00, 1_500_00])
    expect([and(p({ vivienda: 10_000_00 })), and(p({ vivienda: 10_000_00, protegida: 1 }))].map((x) => x['9'])).toEqual([0, 542_40])
  })
  it('lo demás, con su máximo', () => {
    expect(and(p({ monoparental: 1, idiomas: 3_000_00, deporte: 900_00, veterinario: 200_00, celiacos: 1, defensaLaboral: 500_00, empleadaDeHogar: 3_000_00 }), { hijos: [{ edad: 9 }], mayores: [{ edad: 80, grado: 33 }] }))
      .toEqual({ 13: 200_00, 15: 150_00, '18.1': 100_00, 19: 500_00, 21: 200_00, '22 bis': 100_00, '22 ter': 60_00, '22 quater': 100_00 })
  })
})

describe('En la renta', () => {
  const con = (ccaa: string, deduccionesComunidad?: DeduccionesComunidad, datos: Partial<Datos> = {}) => calcular({ '0003': 24_000_00 }, { edad: 30, ccaa, ...(deduccionesComunidad ? { deduccionesComunidad } : {}), ...datos }, P)
  it('suman en la 0564, bajan la cuota y se explican', () => {
    const sin = con('CATALUNA'), r = con('CATALUNA', { propias: { celiacos: 1 }, alquiler: 6_000_00 })
    expect(r.casillas).toMatchObject({ 'Cataluña, art. 612-3': 500_00, 'Cataluña, art. 612-15': 250_00, '0564': 750_00 })
    expect(sin.casillas['0571'] - r.casillas['0571']).toBe(750_00)
    expect(r.traza.find((t) => t.casilla === 'Cataluña, art. 612-3')?.como).toContain('10 %')
  })
  it('solo en su comunidad y desde 2026', () => {
    expect([calculaLasDe('galicia', 2026), calculaLasDe('galicia', 2025), calculaLasDe('aragon', 2026), calculaLasDe(null, 2026)]).toEqual([true, false, false, false])
    expect(() => con('ARAGON', { propias: {} })).toThrow(/ARAGON/)
    expect(() => calcular({ '0003': 24_000_00 }, { edad: 30, ccaa: 'GALICIA', deduccionesComunidad: { propias: {} } }, PARAMETROS_2025)).toThrow(/2025/)
  })
  it('en la conjunta se suman los importes y lo de la familia va una vez', () => {
    const m = (gimnasio: number) => ({ entrada: { '0003': 10_000_00 }, datos: { edad: 40, ccaa: 'VALENCIANA', deduccionesComunidad: { propias: { deporte: gimnasio, materialEscolar: 2 }, numerosa: 'general' as const, conConyuge: true, otrasBases: 9_000_00 } } })
    const r = armarConjunta({ miembros: [m(200_00), m(100_00)], descendientes: [{ edad: 1, de: 'ambos', nacimiento: '2025-02-01' }] }, P)
    expect(r).toMatchObject({ datos: { descendientes: [{ nacimiento: '2025-02-01', parte: 1 }], deduccionesComunidad: { propias: { deporte: 300_00, materialEscolar: 2 }, numerosa: 'general', otrasBases: 0 } } })
    expect('datos' in r && calcular(r.entrada, r.datos, P).casillas).toMatchObject({ 'Comunitat Valenciana, art. 4.Uno.d': 330_00, 'Comunitat Valenciana, art. 4.Uno.v': 220_00, 'Comunitat Valenciana, art. 4.Uno.ad': 90_00 })
  })
  it('lo que se pregunta en pantalla es justo lo que lee el motor', () => {
    for (const comunidad of new Set(CAMPOS_COMUNIDAD.map((c) => c.comunidad))) {
      if (comunidad === 'madrid') continue
      const leidas = new Set<string>()
      for (const valor of [0, 1, 500_00]) for (const edad of [30, 70]) {
        const propias = new Proxy({} as Record<string, number>, { get: (_, k) => { leidas.add(String(k)); return valor } })
        calcularComunidad(comunidad.toUpperCase(), { propias, alquiler: 1_00 }, { ...CTX, edades: [edad], hijos: [{ edad: 0 }, { edad: 4, grado: 65 }] })
      }
      expect([...leidas].sort()).toEqual(CAMPOS_COMUNIDAD.filter((c) => c.comunidad === comunidad).map((c) => c.clave.split('.')[1]).sort())
    }
  })
})
