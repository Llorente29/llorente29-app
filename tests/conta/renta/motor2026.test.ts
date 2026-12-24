// Lo que el motor hace desde el 24/12/2026, con casos INVENTADOS (T11): cifras de 2026, pérdidas de la base general, Ceuta y Melilla,
// deducciones estatales y cónyuge con discapacidad. Los números salen de la ley y, el de Ceuta, del ejemplo del manual de la AEAT.
import { describe, it, expect } from 'vitest'
import { calcular, ALQUILER_2026, AUTOCONSUMO_2026, type Casillas, type Datos } from '../../../src/modules/conta/renta/motor/calcular'
import { armarConjunta } from '../../../src/modules/conta/renta/motor/tributacion'
import { PARAMETROS_2025 } from '../../../src/modules/conta/renta/motor/parametros2025'
import { PARAMETROS_2026 as P, parametrosDe } from '../../../src/modules/conta/renta/motor/parametros2026'

const con = (entrada: Casillas, datos: Partial<Datos> = {}, p = P) => calcular(entrada, { edad: 45, ccaa: 'MADRID', ...datos }, p)

describe('Cifras de 2026', () => {
  it('cada ejercicio con las suyas; el que falta, con las últimas', () => {
    expect([2025, 2026, 2027].map((x) => parametrosDe(x).ejercicio)).toEqual([2025, 2026, 2026])
  })
  it('difícil justificación: 10 % hasta 3.000 €, y 15 % en Ceuta', () => {
    const de = (d: Partial<Datos> = {}) => con({ '0171': 25_000_00, '0186': 5_000_00 }, { modalidad: 'simplificada', ...d }).casillas['0222']
    expect([de(), de({ actividadEnCeuta: true })]).toEqual([2_000_00, 3_000_00])
  })
  it('Extremadura y la Comunitat Valenciana estrenan escala', () => {
    // 12.450 × 7,75 % + 7.550 × 9,75 % = 964,88 + 736,13; 12.000 × 8,8 % + 8.000 × 11,7 % = 1.056 + 936
    const de = (ccaa: string) => con({ '0003': 22_000_00 }, { ccaa }).casillas['0529']
    expect(de('EXTREMADURA')).toBe(1_701_01)
    expect(de('VALENCIANA')).toBe(1_992_00)
  })
})

describe('Pérdidas de la base general (art. 48)', () => {
  it('las del año: contra las ganancias, luego hasta el 25 % de los rendimientos, y el resto a los cuatro años siguientes', () => {
    const r = con({ '0003': 32_000_00 }, { otrasGanancias: { demas: 1_000_00, perdidas: 10_000_00 } })
    expect(r.casillas).toMatchObject({ '0421': 9_000_00, '0432': 30_000_00, '0433': 7_500_00, '0435': 22_500_00 })
    expect(r.arrastres?.pendientes).toEqual([expect.objectContaining({ tipo: 'perdida_general', ejercicioOrigen: 2026, importe: 1_500_00 })])
  })
  it('las de otros años: contra las ganancias y luego dentro del mismo 25 %', () => {
    const arrastres = [{ tipo: 'perdida_general' as const, ejercicioOrigen: 2024, importe: 15_000_00 }]
    const r = con({ '0003': 32_000_00 }, { otrasGanancias: { demas: 3_000_00 }, arrastres })
    expect(r.casillas).toMatchObject({ '0431': 3_000_00, '0434': 7_500_00, '0435': 22_500_00 })
    expect(r.arrastres?.pendientes.map((x) => x.importe)).toEqual([4_500_00])
  })
})

describe('Ceuta, Melilla y La Palma (art. 68.4)', () => {
  // Manual de Renta 2025, capítulo 16: 31.000 € de trabajo y 500 € de intereses de Ceuta, 3.200 € de un alquiler y 20.000 € de una venta de fuera.
  const entrada = { '0003': 33_000_00, '0156': 3_200_00, '0027': 500_00, '0424': 20_000_00 }
  it('el ejemplo del manual, al céntimo', () => {
    const c = con(entrada, { ccaa: 'CEUTA', ceutaMelilla: { zona: 'ceuta_melilla', general: 31_000_00, ahorro: 500_00 } }, PARAMETROS_2025).casillas
    expect(c).toMatchObject({ '0435': 34_200_00, '0460': 20_500_00, '0560': 2_035_01, '0561': 2_035_01, '0570': 3_742_99 })
  })
  it('lo de fuera solo cuenta hasta lo obtenido dentro; La Palma va en sus casillas', () => {
    const de = (x: Datos['ceutaMelilla']) => con(entrada, { ceutaMelilla: x }, PARAMETROS_2025).casillas
    const tope = de({ zona: 'la_palma', general: 2_000_00, fueraGeneral: 30_000_00 })
    expect(tope['0544']).toBe(de({ zona: 'la_palma', general: 4_000_00 })['0544'])
    expect([tope['0560'], tope['0544'] > 0, tope['0584'] > 0]).toEqual([undefined, true, true])
  })
})

describe('Deducciones estatales de la cuota', () => {
  it('alquiler de la vivienda habitual de 2026: la base máxima baja con la renta', () => {
    const de = (sueldo: number, pagado = 12_000_00) => con({ '0003': sueldo }, { deduccionesEstatales: { alquilerVivienda: pagado } }).casillas[ALQUILER_2026]
    // Base 25.007,20: 11.630 − 1,163 × 2.000 = 9.304. Desde 33.007,20 no hay.
    expect([de(25_007_20), de(27_007_20), de(27_007_20, 6_000_00), de(35_007_20)]).toEqual([1_163_00, 930_40, 600_00, 0])
    expect(() => con({ '0003': 25_000_00 }, { deduccionesEstatales: { alquilerVivienda: 1 } }, PARAMETROS_2025)).toThrow(/2026/)
  })
  it('obras, coche, recarga, empresas nuevas y autoconsumo, cada una con su límite y restando de la estatal', () => {
    const d = { eficienciaDemanda: 6_000_00, eficienciaConsumo: 5_000_00, eficienciaEdificio: 7_000_00, vehiculoElectrico: 30_000_00, puntoRecarga: 1_000_00, nuevasEmpresas: 1_000_00, autoconsumoPropio: 4_000_00, autoconsumoEdificio: 2_000_00 }
    const sin = con({ '0003': 90_000_00 }).casillas, r = con({ '0003': 90_000_00 }, { deduccionesEstatales: d }), c = r.casillas
    expect(c).toMatchObject({ '1662': 1_000_00, '1670': 2_000_00, '1679': 3_000_00, '0567': 6_000_00, '0607': 3_000_00, '0608': 150_00, '0549': 500_00, [AUTOCONSUMO_2026]: 700_00 })
    expect(r.traza).toContainEqual(expect.objectContaining({ casilla: '1680', importe: 2_000_00 }))
    expect(sin['0570'] - c['0570']).toBe(6_000_00 + 3_000_00 + 150_00 + 500_00 + 700_00)
    expect(c['0571']).toBe(sin['0571'])
  })
  it('en la conjunta se suma lo pagado por los dos, con un solo límite', () => {
    const m = (puntoRecarga: number) => ({ entrada: { '0003': 30_000_00 }, datos: { edad: 45, ccaa: 'MADRID', deduccionesEstatales: { puntoRecarga } } })
    const c = armarConjunta({ miembros: [m(3_000_00), m(2_000_00)] }, P)
    expect('datos' in c && calcular(c.entrada, c.datos, P).casillas['0608']).toBe(600_00)
  })
})

describe('A cargo (art. 81 bis)', () => {
  it('el cónyuge con discapacidad y el monoparental van en sus casillas y restan', () => {
    const sin = con({ '0003': 30_000_00 }).casillas['0670']
    const c = con({ '0003': 30_000_00 }, { aCargo: [{ tipo: 'conyuge', meses: 12 }, { tipo: 'monoparental', meses: 6 }] }).casillas
    expect([c['0248'], c['0662'], c['0660'], sin - c['0670']]).toEqual([1_200_00, 600_00, undefined, 1_800_00])
  })
})
