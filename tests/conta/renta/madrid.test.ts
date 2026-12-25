// Las deducciones de Madrid con casos INVENTADOS (T11). Los números salen de la ley (DLeg 1/2010, arts. 4 a 18), no del motor.
import { describe, it, expect } from 'vitest'
import { calcular, type Casillas, type Datos } from '../../../src/modules/conta/renta/motor/calcular'
import { MATRICULA_2026, type DeduccionesMadrid } from '../../../src/modules/conta/renta/motor/deduccionesMadrid'
import { armarConjunta } from '../../../src/modules/conta/renta/motor/tributacion'
import { PARAMETROS_2025 } from '../../../src/modules/conta/renta/motor/parametros2025'
import { PARAMETROS_2026 as P } from '../../../src/modules/conta/renta/motor/parametros2026'

const sola = { miembros: 1, otrasBases: 0 }
const con = (deduccionesMadrid: DeduccionesMadrid, datos: Partial<Datos> = {}, sueldo = 27_000_00, p = P, mas: Casillas = {}) =>
  calcular({ '0003': sueldo, ...mas }, { edad: 28, ccaa: 'MADRID', deduccionesMadrid, ...datos }, p).casillas

describe('Deducciones de Madrid', () => {
  it('familia: nacimiento, parto múltiple a medias, adopción internacional y acogidos', () => {
    expect(con({ unidad: sola, nacimientos: [{}] })['1039']).toBe(721_70)
    expect(con({ unidad: { miembros: 4, otrasBases: 20_000_00 }, nacimientos: [{ multiple: true, parte: 0.5 }, { multiple: true, parte: 0.5 }] })['1039']).toBe(1_443_40)
    expect(con({ adopcionesInternacionales: [{ conAmbos: true, parte: 0.5 }] })['1040']).toBe(541_28)
    expect(con({ menoresAcogidos: [{ orden: 1 }, { orden: 4 }], mayoresAcogidos: [{}] })).toMatchObject({ '1041': 618_60 + 927_90, '1042': 1_546_50 })
  })
  it('por encima de su límite, cero y se dice', () => {
    // Base 33.000: pasa de 30.930 y de 26.414,22.
    const r = calcular({ '0003': 35_000_00 }, { edad: 28, ccaa: 'MADRID', deduccionesMadrid: { unidad: sola, nacimientos: [{}], mayoresAcogidos: [{}], mudanzaDespoblacion: 1 } }, P)
    expect(r.casillas).toMatchObject({ '1039': 0, '1042': 0, '2026': 0, '0564': 0 })
    expect(r.traza.find((t) => t.casilla === '1039')?.como).toContain('no le corresponde')
    // La unidad: 25.000 + 40.000 pasa de 61.860.
    expect(con({ unidad: { miembros: 3, otrasBases: 40_000_00 }, nacimientos: [{}] })['1039']).toBe(0)
    expect(() => con({ nacimientos: [{}] })).toThrow(/unidad familiar/)
  })
  it('gastos educativos: el máximo por hijo depende de lo que cursa', () => {
    const de = (x: NonNullable<DeduccionesMadrid['estudios']>[number]) => con({ unidad: sola, estudios: [x] })['1044']
    expect([de({ escolaridad: 2_000_00, uniforme: 200_00 }), de({ escolaridad: 9_000_00 }), de({ idiomas: 9_000_00 }), de({ escolaridad: 9_000_00, primerCiclo: true, parte: 0.5 }), de({ escolaridad: 1_000_00, idiomas: 500_00, uniforme: 100_00, primerCiclo: true })]).toEqual([310_00, 927_90, 412_40, 515_50, 150_00])
  })
  it('vivienda, hogar, estudios e inversiones, cada una con su máximo, y todas en la 0564', () => {
    const c = con({ unidad: sola, gastosDeArrendador: 3_000_00, viviendasVacias: [{ parte: 0.5 }], donativos: 5_000_00, mudanzaDespoblacion: 1, viviendaDespoblacion: 120_000_00, viviendaPorNacimiento: 200_000_00,
      empleadaDeHogar: { cuotas: 1_000_00, numerosa: true }, interesesHipotecaJoven: 2_000_00, interesesEstudios: 90_00, matricula: 1_000_00, empresasNuevas: 1_000_00, empresasUniversidadOLaborales: 1_000_00, autoempleo: 1, mercadoAlternativo: 1_000_00 })
    // Donativos: el 10 % de 25.000 € es la base máxima.
    const e = { '1116': 154_65, '2021': 500_00, '1049': 375_00, '2026': 1_000_00, '2027': 1_200_00, '1119': 1_546_50, '1050': 400_00, '1117': 500_00, '1118': 90_00, [MATRICULA_2026]: 400_00, '1046': 900_00, '1047': 1_031_00, '1048': 200_00 }
    expect(c).toMatchObject(e)
    expect(c['0564']).toBe(Object.values(e).reduce((a, x) => a + x, 0))
    expect(con({ matricula: 1_000_00 }, {}, 27_000_00, PARAMETROS_2025)[MATRICULA_2026]).toBeUndefined()
  })
  it('intereses que han subido: 25 % hasta 300 €, y no con la de menores de 30', () => {
    expect([con({ unidad: sola, interesesDeMas: 800_00 })['2020'], con({ unidad: sola, interesesDeMas: 4_000_00 })['2020']]).toEqual([200_00, 300_00])
    expect(() => con({ unidad: sola, interesesDeMas: 1, interesesHipotecaJoven: 1 })).toThrow(/incompatibles/)
  })
  it('numerosa, dos descendientes y extranjero salen de la cuota autonómica', () => {
    const n = con({ unidad: { miembros: 5, otrasBases: 0 }, numerosa: 'general' })
    expect(n['1120']).toBe(Math.round(n['0546'] / 2))
    const hijos = [{ edad: 8 }, { edad: 6 }]
    const dos = con({ dosDescendientes: { otrasBases: 0 }, interesesEstudios: 100_00 }, { descendientes: hijos }, 24_000_00)
    expect(dos['1045']).toBe(Math.round((dos['0546'] - 100_00) / 10))
    expect(con({ dosDescendientes: { otrasBases: 10_000_00 } }, { descendientes: hijos }, 24_000_00)['1045']).toBe(0)
    const x = con({ inversionDesdeExtranjero: 500_000_00, interesesEstudios: 100_00 })
    expect([x['2030'], x['0571']]).toEqual([x['0546'] - 100_00, 0])
  })
  it('la edad quita lo de los jóvenes; el alquiler pide menos de 40, base y pagar más del 20 %', () => {
    const c = con({ unidad: sola, mudanzaDespoblacion: 1, autoempleo: 1, matricula: 1, interesesHipotecaJoven: 1_000_00 }, { edad: 36 })
    expect(c['0564']).toBe(0)
    const alq = (edad: number, pagado: number, sueldo = 25_000_00) => con({}, { edad }, sueldo, P, { '1129': pagado })['1130']
    expect([alq(39, 6_000_00), alq(40, 6_000_00), alq(39, 4_600_00), alq(39, 9_000_00, 30_000_00)]).toEqual([1_237_20, 0, 0, 0])
  })
  it('en la conjunta: los hijos a medias suman uno, y lo de los jóvenes es solo del que lo es', () => {
    const m = (edad: number) => ({ entrada: { '0003': 16_000_00 }, datos: { edad, ccaa: 'MADRID', deduccionesMadrid: { unidad: { miembros: 3, otrasBases: 14_000_00 }, nacimientos: [{ parte: 0.5 }], autoempleo: 1 } } })
    const c = armarConjunta({ miembros: [m(28), m(44)] }, P)
    if (!('datos' in c)) throw new Error('sin conjunta')
    expect(c.datos.deduccionesMadrid?.unidad).toEqual({ miembros: 3, otrasBases: 0 })
    expect(calcular(c.entrada, c.datos, P).casillas).toMatchObject({ '1039': 721_70, '1047': 1_031_00 })
  })
  it('solo para quien vive en Madrid', () => {
    expect(() => con({ interesesEstudios: 1 }, { ccaa: 'ARAGON' })).toThrow(/Madrid/)
  })
})
