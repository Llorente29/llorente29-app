// Motor de Renta con casos INVENTADOS (T11): los reales viven fuera del repo
// (muestraReal.test.ts). Los números esperados salen de la ley, no del motor.
import { describe, it, expect } from 'vitest'
import { calcular, aplicarEscala, type ACargo, type Casillas, type Datos } from '../../../src/modules/conta/renta/motor/calcular'
import { armarConjunta, datosIndividual, type Miembro } from '../../../src/modules/conta/renta/motor/tributacion'
import { PARAMETROS_2025 as P } from '../../../src/modules/conta/renta/motor/parametros2025'

const madrid = P.autonomicos.MADRID

describe('Escalas de 2025', () => {
  it('estatal general por tramos', () => {
    // 12.450 × 9,5 % + 7.750 × 12 % + 15.000 × 15 % + 7.975,60 × 18,5 %
    expect(aplicarEscala(43_175_60, P.escalaGeneralEstatal)).toBe(5_838_24)
  })
  it('Madrid general por tramos', () => {
    expect(aplicarEscala(43_175_60, madrid.escalaGeneral)).toBe(5_189_91)
  })
  it('ahorro: 6.000 al 9,5 % y el resto al 10,5 %', () => {
    expect(aplicarEscala(15_000_00, P.escalaAhorroEstatal)).toBe(570_00 + 945_00)
  })
})

describe('Una renta inventada de nóminas en Madrid', () => {
  // 16.000 € brutos, 1.000 de Seguridad Social, 2.000 retenidos, 40 años.
  const r = calcular({ '0003': 16_000_00, '0013': 1_000_00, '0596': 2_000_00 }, { edad: 40, ccaa: 'MADRID' }, P).casillas
  it('rendimiento del trabajo y su reducción (art. 20)', () => {
    expect(r['0018']).toBe(15_000_00)
    expect(r['0019']).toBe(2_000_00)
    // 7.302 − 1,75 × (15.000 − 14.852) = 7.043
    expect(r['0023']).toBe(7_043_00)
    expect(r['0025']).toBe(13_000_00 - 7_043_00)
  })
  it('mínimos y cuotas', () => {
    expect(r['0511']).toBe(5_550_00)
    expect(r['0512']).toBe(5_956_65)
    expect(r['0532']).toBe(aplicarEscala(5_957_00, P.escalaGeneralEstatal) - aplicarEscala(5_550_00, P.escalaGeneralEstatal))
  })
  it('deducción del SMI: 340 € con 16.000 € de ingresos, sin pasar de la cuota', () => {
    expect(r['0414']).toBe(Math.min(340_00, r['0587']))
    expect(r['0610']).toBe(r['0595'] - 2_000_00)
  })
})

describe('Un autónomo inventado en estimación directa simplificada', () => {
  const r = calcular({ '0171': 30_000_00, '0186': 3_000_00, '0199': 1_000_00, '0604': 2_000_00 }, { edad: 35, ccaa: 'MADRID' }, P).casillas
  it('5 % de difícil justificación', () => {
    expect(r['0221']).toBe(26_000_00)
    expect(r['0222']).toBe(1_300_00)
    expect(r['0224']).toBe(24_700_00)
  })
  it('sin reducción por rentas bajas con más de 12.000 €', () => {
    expect(r['0233']).toBe(0)
    expect(r['0435']).toBe(24_700_00)
  })
  it('con inicio de actividad, el 20 %', () => {
    const i = calcular({ '0171': 30_000_00, '0186': 3_000_00 }, { edad: 35, ccaa: 'MADRID', inicioActividad: true }, P).casillas
    expect(i['0234']).toBe(redondo(0.2 * i['0231']))
  })
})

describe('Conjunta', () => {
  it('3.400 € de reducción, sin pasar de la base general', () => {
    const r = calcular({ '0003': 2_000_00 }, { edad: 40, ccaa: 'MADRID', conjunta: 'matrimonio', edadConyuge: 66 }, P).casillas
    expect(r['0491']).toBe(r['0435'])
    expect(r['0511']).toBe(5_550_00 + 1_150_00)
  })
})

function redondo(x: number) {
  return Math.round(x)
}

describe('Mínimo por descendientes y ascendientes (arts. 58 y 59; Madrid)', () => {
  const base = { '0003': 20_000_00 }
  it('tres hijos, el pequeño menor de 3, sin repartir', () => {
    const r = calcular(base, { edad: 40, ccaa: 'MADRID', descendientes: [{ edad: 1 }, { edad: 10 }, { edad: 7 }] }, P).casillas
    // 2.400 + 2.700 + 4.000 + 2.800 por el menor de 3
    expect(r['0513']).toBe(11_900_00)
    expect(r['0514']).toBe(2_575_85 + 2_897_83 + 4_400_00 + 3_005_16)
  })
  it('a medias con el otro progenitor: cada importe se redondea por separado', () => {
    const r = calcular(base, { edad: 40, ccaa: 'MADRID', descendientes: [{ edad: 10, parte: 0.5 }, { edad: 12, parte: 0.5 }] }, P).casillas
    expect(r['0513']).toBe(2_550_00)
    // 1.287,925 → 1.287,93 y 1.448,915 → 1.448,92
    expect(r['0514']).toBe(2_736_85)
  })
  it('de 25 en adelante no cuenta si no se dice; ascendiente de 80', () => {
    const r = calcular(base, { edad: 50, ccaa: 'MADRID', ascendientes: [{ edad: 80 }] }, P).casillas
    expect(r['0513']).toBeUndefined()
    expect(r['0515']).toBe(1_150_00 + 1_400_00)
    expect(r['0516']).toBe(1_234_26 + 1_502_58)
  })
})

describe('Imputación de rentas inmobiliarias (art. 85)', () => {
  it('2 % por días de un inmueble y 1,1 % del año entero de otro', () => {
    const r = calcular({}, { edad: 40, ccaa: 'MADRID', inmueblesImputados: [
      { valorCatastral: 10_000_00, porcentaje: 2, dias: 73 },
      { valorCatastral: 20_000_00, porcentaje: 1.1, dias: 365 },
    ] }, P).casillas
    // 10.000 × 2 % × 73 / 365 = 40; 20.000 × 1,1 % = 220
    expect(r['0155']).toBe(260_00)
    expect(r['0432']).toBe(260_00)
  })
})

describe('Capital inmobiliario (arts. 22–23)', () => {
  it('amortización del 3 %, reducción del 50 % redondeada hacia arriba y otro inmueble al 60 %', () => {
    const r = calcular({}, { edad: 40, ccaa: 'MADRID', inmueblesAlquilados: [
      // 8.000 − 1.000 − 3 % de 50.000 (1.500) = 5.500,01 → reducción 2.750,01 (2.750,005)
      { ingresos: 8_000_01, gastos: 1_000_00, baseAmortizacion: 50_000_00, reduccion: 50 },
      // 1.000 − 200 = 800 → 60 % = 480
      { ingresos: 1_000_00, gastos: 200_00, reduccion: 60 },
      // pérdidas: sin reducción
      { ingresos: 100_00, gastos: 300_00, reduccion: 50 },
    ] }, P).casillas
    expect(r['0156']).toBe(2_750_00 + 320_00 - 200_00)
  })
})

describe('Ganancias y pérdidas por transmisiones (arts. 33–35 y 49)', () => {
  it('suma por grupos, compensa y deja fuera la pérdida no computable', () => {
    const r = calcular({}, { edad: 40, ccaa: 'MADRID', transmisiones: [
      { tipo: 'fondo', transmision: 2_000_00, adquisicion: 1_500_00 },
      { tipo: 'accion', transmision: 800_00, adquisicion: 1_000_00 },
      { tipo: 'accion', transmision: 100_00, adquisicion: 400_00, noComputable: true },
      { tipo: 'otro', transmision: 350_00, adquisicion: 300_00 },
      { tipo: 'inmueble', transmision: 100_000_00, adquisicion: 110_000_00 },
    ] }, P).casillas
    expect(r['0324']).toBe(500_00)
    expect(r['0340']).toBe(200_00)
    expect(r['1814']).toBe(50_00)
    expect(r['1844']).toBe(10_000_00)
    expect(r['0422']).toBe(550_00)
    expect(r['0423']).toBe(10_200_00)
    expect(r['0424']).toBe(0)
    expect(r['0425']).toBe(9_650_00)
  })
})

describe('Deducciones familiares: maternidad (art. 81) y cuidado de ascendientes de Madrid', () => {
  it('maternidad por meses con tope anual, alta y guardería prorrateada', () => {
    const r = calcular({}, { edad: 35, ccaa: 'MADRID', maternidad: [
      { meses: 5, alta: true, guarderia: { gastos: 2_000_00, meses: 7 } },
      { meses: 12, guarderia: { gastos: 300_00, meses: 12 } },
    ] }, P).casillas
    // 500 + 150 + 1.200; guardería: 1.000 × 7/12 = 583,33 y 300 (lo pagado)
    expect(r['0611']).toBe(1_850_00)
    expect(r['0613']).toBe(583_33 + 300_00)
  })
  it('515,50 € por ascendiente en Madrid, a medias si se reparte', () => {
    const r = calcular({ '0003': 20_000_00 }, { edad: 50, ccaa: 'MADRID', ascendientes: [{ edad: 70 }, { edad: 80, parte: 0.5 }] }, P).casillas
    expect(r['1115']).toBe(515_50 + 257_75)
    expect(r['0564']).toBe(773_25)
  })
})

describe('Planes de pensiones (arts. 51–52)', () => {
  const sueldo = { '0003': 30_000_00 }
  it('1.500 € de límite general aunque aporte más', () => {
    const r = calcular(sueldo, { edad: 45, ccaa: 'MADRID', previsionSocial: { propias: 3_000_00 } }, P).casillas
    expect(r['0468']).toBe(1_500_00)
    expect(r['0492']).toBe(1_500_00)
  })
  it('la empresa y el trabajador suben el límite (coeficiente 2,5 con contribución ≤ 500 €)', () => {
    const r = calcular(sueldo, { edad: 45, ccaa: 'MADRID', previsionSocial: { propias: 1_500_00, empresa: 400_00, trabajadorEmpleo: 2_000_00, sueldoBruto: 30_000_00 } }, P).casillas
    // trabajador: máx. 400 × 2,5 = 1.000; total 1.500 + 400 + 1.000
    expect(r['0467']).toBe(2_900_00)
    expect(r['0468']).toBe(2_900_00)
  })
  it('nunca más del 30 % de los rendimientos del trabajo y actividades', () => {
    const r = calcular({ '0003': 4_000_00 }, { edad: 45, ccaa: 'MADRID', previsionSocial: { propias: 1_500_00 } }, P).casillas
    // rendimiento neto del trabajo 4.000 − 2.000 de otros gastos = 2.000 → 30 % = 600
    expect(r['0468']).toBe(600_00)
  })
})

describe('Vivienda habitual, régimen transitorio (DT 18.ª)', () => {
  it('7,5 % + 7,5 % de lo pagado, con 9.040 € de base máxima por titular', () => {
    const r = calcular({ '0003': 40_000_00 }, { edad: 50, ccaa: 'MADRID', viviendaHabitual: [{ pagado: 12_000_00 }, { pagado: 4_000_00 }] }, P).casillas
    // 9.040 × 7,5 % = 678 y 4.000 × 7,5 % = 300
    expect(r['0698']).toBe(978_00)
    expect(r['0699']).toBe(978_00)
    expect(r['0547']).toBe(978_00)
    expect(r['0548']).toBe(978_00)
  })
})

describe('Varias actividades (arts. 28–32)', () => {
  const a1 = { '0171': 30_000_00, '0186': 5_000_00 }
  const a2 = { '0171': 20_000_00, '0186': 2_000_00 }
  it('el tope de 2.000 € de difícil justificación es del contribuyente y se reparte', () => {
    const r = calcular(a1, { edad: 40, ccaa: 'MADRID', actividades: [{ casillas: a2 }] }, P)
    // 5 %: 1.250 + 900 = 2.150 > 2.000 → 2.000 × 1.250 / 2.150 = 1.162,79 y el resto 837,21
    expect(r.casillas['0222']).toBe(1_162_79)
    expect(r.actividades?.[0]['0222']).toBe(837_21)
    expect(r.casillas['0231']).toBe(41_000_00)
    // lo mismo que una sola actividad con los mismos totales
    const una = calcular({ '0171': 50_000_00, '0186': 7_000_00 }, { edad: 40, ccaa: 'MADRID' }, P).casillas
    expect(una['0231']).toBe(41_000_00)
    expect(r.casillas['0670']).toBe(una['0670'])
  })
  it('el inicio de actividad (20 %) solo en la actividad nueva', () => {
    const r = calcular(a1, { edad: 40, ccaa: 'MADRID', actividades: [{ casillas: a2, inicio: true }] }, P)
    // 20 % de 17.162,79 = 3.432,56
    expect(r.actividades?.[0]['0234']).toBe(3_432_56)
    expect(r.casillas['0234']).toBe(3_432_56)
    expect(r.casillas['0235']).toBe(41_000_00 - 3_432_56)
  })
})

describe('Rendimientos del trabajo irregulares (art. 18.2)', () => {
  it('30 % del irregular', () => {
    const r = calcular({ '0003': 50_000_00 }, { edad: 40, ccaa: 'MADRID', irregulares: [{ importe: 20_000_00 }] }, P).casillas
    expect(r['0011']).toBe(6_000_00)
    expect(r['0012']).toBe(44_000_00)
  })
  it('por despido de más de 700.000 € el tope baja euro a euro', () => {
    const r = calcular({ '0003': 900_000_00 }, { edad: 55, ccaa: 'MADRID', irregulares: [{ importe: 800_000_00, extincion: true }] }, P).casillas
    // tope 300.000 − 100.000 = 200.000 → 60.000
    expect(r['0011']).toBe(60_000_00)
  })
})

describe('Discapacidad (art. 60) y personas a cargo (art. 81 bis)', () => {
  const con = (datos: Partial<Datos>, entrada: Casillas = { '0003': 30_000_00 }) => calcular(entrada, { edad: 45, ccaa: 'MADRID', ...datos }, P).casillas
  // Los pares estatal/Madrid son los que dio Renta WEB en rentas de 2025.
  it('el mínimo: 33 %, tres a la vez, la mitad de un 65 % y un 65 % entero', () => {
    const par = (d: Partial<Datos>) => { const c = con(d); return [c['0517'], c['0518']] }
    expect(par({ discapacidad: { grado: 33 } })).toEqual([3_000_00, 3_219_81])
    expect(par({ discapacidad: { grado: 40 }, descendientes: [{ edad: 10, grado: 33 }, { edad: 30, grado: 50 }] })).toEqual([9_000_00, 9_659_43])
    expect(par({ descendientes: [{ edad: 10, parte: 0.5, grado: 65 }] })).toEqual([6_000_00, 6_439_63])
    expect(par({ discapacidad: { grado: 70 } })).toEqual([12_000_00, 12_879_25])
    expect(par({ discapacidad: { grado: 33, ayuda: true } })).toEqual([6_000_00, 6_439_62])
  })
  it('entra en el mínimo total, y por debajo del 33 % no hay nada', () => {
    expect(con({ discapacidad: { grado: 33 } })['0519']).toBe(8_550_00)
    expect(con({ discapacidad: { grado: 20 } })['0517']).toBeUndefined()
    expect(con({ discapacidadConyuge: { grado: 65 } })['0517']).toBeUndefined()
    expect(con({ conjunta: 'matrimonio', edadConyuge: 44, discapacidadConyuge: { grado: 65 } })['0517']).toBe(12_000_00)
  })
  it('familia numerosa: general, especial, hijos de más, meses y a medias', () => {
    const f = (x: Partial<ACargo>) => con({ aCargo: [{ tipo: 'numerosa', meses: 12, ...x }] })['0660']
    expect([f({}), f({ especial: true }), f({ hijosDeMas: 1 }), f({ meses: 9, parte: 0.5 })]).toEqual([1_200_00, 2_400_00, 1_800_00, 450_00])
  })
  it('lo cotizado limita la deducción, pero no sus incrementos', () => {
    expect(con({ aCargo: [{ tipo: 'numerosa', meses: 12, especial: true, cotizado: 400_00 }] })['0660']).toBe(1_600_00)
    expect(con({ aCargo: [{ tipo: 'descendiente', meses: 12, cotizado: 400_00 }] })['0623']).toBe(400_00)
  })
  it('bajan el resultado, y lo ya cobrado por adelantado lo sube', () => {
    const sin = con({})['0670']
    expect(con({ aCargo: [{ tipo: 'descendiente', meses: 12 }, { tipo: 'ascendiente', meses: 12 }] })['0670']).toBe(sin - 2_400_00)
    expect(con({ aCargo: [{ tipo: 'descendiente', meses: 12 }] }, { '0003': 30_000_00, '0624': 1_200_00 })['0670']).toBe(sin)
  })
  it('en la unidad, el hijo va a medias en las individuales y entero en la conjunta', () => {
    const m = { entrada: { '0003': 25_000_00 }, datos: { edad: 40, ccaa: 'MADRID' } }
    const u = { miembros: [m, { ...m, datos: { ...m.datos, discapacidad: { grado: 33 } } }] as [Miembro, Miembro], descendientes: [{ edad: 8, de: 'ambos' as const, grado: 65 }] }
    expect([0, 1].map((i) => calcular(m.entrada, datosIndividual(u, i), P).casillas['0517'])).toEqual([6_000_00, 9_000_00])
    const c = armarConjunta(u, P)
    expect('datos' in c && calcular(c.entrada, c.datos, P).casillas['0517']).toBe(15_000_00)
  })
})

describe('Las demás comunidades de régimen común (2025)', () => {
  // La cuota al final de cada tramo, tal como la publica la AEAT en su manual.
  const CUOTAS: Record<string, [number, number]> = {
    ANDALUCIA: [60_000_00, 8_910_00], ARAGON: [130_000_00, 25_993_29], ASTURIAS: [175_000_00, 37_127_62], BALEARES: [175_000_00, 35_077_50], CANARIAS: [123_745_00, 24_213_10],
    CANTABRIA: [90_000_00, 15_258_00], CASTILLA_LA_MANCHA: [60_000_00, 8_950_75], CASTILLA_Y_LEON: [53_407_20, 7_518_83], CATALUNA: [175_000_00, 36_415_00], EXTREMADURA: [120_200_00, 23_996_00],
    GALICIA: [60_000_00, 8_779_16], MURCIA: [60_000_00, 8_540_15], LA_RIOJA: [120_000_00, 23_141_90], VALENCIANA: [200_000_00, 47_700_00],
  }
  it.each(Object.entries(CUOTAS))('%s: la escala da la cuota del manual', (clave, [base, cuota]) => {
    expect(Math.abs(aplicarEscala(base, P.autonomicos[clave].escalaGeneral) - cuota)).toBeLessThanOrEqual(1)
  })
  it('están todas, y solo con lo suyo', () => {
    expect(Object.keys(P.autonomicos).sort()).toEqual([...Object.keys(CUOTAS), 'MADRID', 'CEUTA', 'MELILLA'].sort())
    const min = (ccaa: string, d: Partial<Datos> = {}) => { const c = calcular({ '0003': 30_000_00 }, { edad: 45, ccaa, ...d }, P).casillas; return [c['0512'], c['0514'], c['0518']] }
    expect(min('CATALUNA')[0]).toBe(5_550_00)
    expect(min('VALENCIANA', { descendientes: [{ edad: 8 }] })).toEqual([6_105_00, 2_640_00, undefined])
    expect(min('BALEARES', { edad: 70 })[0]).toBe(7_370_00)
    // La Rioja solo cambia la discapacidad de los hijos.
    expect(min('LA_RIOJA', { discapacidad: { grado: 33 }, descendientes: [{ edad: 8, grado: 33 }] })[2]).toBe(6_300_00)
  })
})

describe('Ganancias que no vienen de una venta (arts. 33 y 45)', () => {
  const con = (otrasGanancias: Datos['otrasGanancias']) => calcular({ '0003': 30_000_00 }, { edad: 45, ccaa: 'MADRID', otrasGanancias }, P).casillas
  it('van a la base general; en el juego no se puede perder más de lo ganado', () => {
    const sin = con(undefined)
    const c = con({ juego: { ganado: 500_00, perdido: 200_00 }, demas: 960_00 })
    expect([c['0290'], c['0306'], c['0420']]).toEqual([300_00, 960_00, 1_260_00])
    expect(c['0435'] - sin['0435']).toBe(1_260_00)
    expect(con({ juego: { ganado: 100_00, perdido: 900_00 } })['0435']).toBe(sin['0435'])
  })
  it('en la conjunta se suma lo de los dos', () => {
    const m = (otrasGanancias: Datos['otrasGanancias']): Miembro => ({ entrada: { '0003': 25_000_00 }, datos: { edad: 40, ccaa: 'MADRID', otrasGanancias } })
    const c = armarConjunta({ miembros: [m({ juego: { ganado: 300_00, perdido: 0 } }), m({ juego: { ganado: 0, perdido: 100_00 }, demas: 50_00 })] }, P)
    expect('datos' in c && c.datos.otrasGanancias).toEqual({ juego: { ganado: 300_00, perdido: 100_00 }, demas: 50_00, perdidas: 0 })
  })
})
