// tests/unit/modules/conta/estimacion/modelo130.test.ts
//
// M130 · El cálculo del 130 contra las cifras de la maqueta aprobada (las 01 = 29.223,12, 02 = 7.303,37 y 07 = 102,89 del
// 3T, que cuadran por construcción con el 2T y el 4T) y contra las reglas de las instrucciones de la AEAT del modelo 130
// (casillas 04, 05, 12, 13, 15, 17 y 19) y su diseño de registro DR130e15v12. La página de instrucciones de la AEAT no
// trae ejemplos con números: las pruebas de la AEAT son sus reglas, cada una con un caso que la haría fallar.
import { describe, expect, it } from 'vitest'
import {
  amortizacionAcumulada, calcular130, CASILLAS_130, diferencias, fechaGasto130, fechaRecibida130, fichero130, minoracion13, numeroAeat, registro130, tipoDeclaracion,
  type Casillas, type Entrada130, type Presentado,
} from '@/modules/conta/estimacion/modelo130'

const cero = (): Casillas => Object.fromEntries(CASILLAS_130.map((k) => [k, 0])) as Casillas
const pres = (trimestre: 1 | 2 | 3, c: Partial<Casillas>): Presentado => ({ trimestre, casillas: { ...cero(), ...c }, origen: 'sumied', presentadoEl: '2026-04-15', presentadoEn: '2026-04-15T10:00:00Z' })
const base = (x: Partial<Entrada130>): Entrada130 => ({ regimen: 'directa_simplificada', ejercicio: 2025, trimestre: 1, ingresosComputables: 0, retenciones: 0, gastosComputables: 0, amortizacionAnual: 0, anteriores: [], rendimientoAnterior: null, ...x })

// La maqueta: el portátil amortiza 337,74 € en 2026 (NOTAS.md, libro de bienes de inversión), 253,31 acumulado al 3T.
const AMORT = 33774
const T1 = pres(1, { '07': 22678, '19': 22678 })
const T2 = pres(2, { '07': 33428, '19': 33428 })
const T3 = pres(3, { '07': 10289, '19': 10289 })

describe('modelo 130 · las cifras de la maqueta aprobada', () => {
  it('3T: 01 = 29.223,12, 02 = 7.303,37 (gastos 5.896,39 + amortización 253,31 + 5 % 1.153,67) y 07 = 102,89', () => {
    const r = calcular130(base({ trimestre: 3, ingresosComputables: 2922312, gastosComputables: 589639, amortizacionAnual: AMORT, retenciones: 372000, anteriores: [T1, T2] }))
    expect(r.desglose.amortizacion).toBe(25331)
    expect(r.desglose.diferencia).toBe(2307342)
    expect(r.desglose.dificil).toBe(115367)
    expect(r.casillas['01']).toBe(2922312)
    expect(r.casillas['02']).toBe(730337)
    expect(r.casillas['03']).toBe(2191975)
    expect(r.casillas['04']).toBe(438395)
    expect(r.casillas['05']).toBe(56106)
    expect(r.casillas['07']).toBe(10289)
    expect(r.casillas['19']).toBe(10289)
  })
  it('2T: 02 = 4.916,57 y 07 = 334,28 (05 = 226,78 del 1T)', () => {
    const r = calcular130(base({ trimestre: 2, ingresosComputables: 2055812, gastosComputables: 392446, amortizacionAnual: AMORT, retenciones: 256725, anteriores: [T1] }))
    expect(r.casillas['02']).toBe(491657)
    expect(r.casillas['03']).toBe(1564155)
    expect(r.casillas['04']).toBe(312831)
    expect(r.casillas['07']).toBe(33428)
  })
  it('4T: 05 = 663,95 (561,06 + 102,89), 02 = 9.138,61 y 07 = 89,20', () => {
    const r = calcular130(base({ trimestre: 4, ingresosComputables: 3462812, gastosComputables: 745932, amortizacionAnual: AMORT, retenciones: 434475, anteriores: [T1, T2, T3] }))
    expect(r.casillas['05']).toBe(66395)
    expect(r.casillas['02']).toBe(913861)
    expect(r.casillas['03']).toBe(2548951)
    expect(r.casillas['04']).toBe(509790)
    expect(r.casillas['07']).toBe(8920)
  })
})

describe('modelo 130 · DJ1, la difícil justificación por ejercicio', () => {
  // Rendimiento previo 40.000 €: 5 % = 2.000 (justo el tope general), 10 % = 4.000 → 3.000 de tope en 2026.
  const e = { ingresosComputables: 6000000, gastosComputables: 2000000 }
  it('2026, 4T con el RDL convalidado: 10 % con tope de 3.000 €', () => {
    const r = calcular130(base({ ...e, ejercicio: 2026, trimestre: 4, convalidado: true }))
    expect(r.desglose.dificil).toBe(300000)
    expect(r.desglose.dificilTopado).toBe(true)
    expect(r.desglose.dificilRegla.porcentaje).toBe(10)
    expect(r.casillas['02']).toBe(2300000)
  })
  it('2026, 4T por debajo del tope: el 10 % entero', () => {
    const r = calcular130(base({ ingresosComputables: 4000000, gastosComputables: 2000000, ejercicio: 2026, trimestre: 4, convalidado: true }))
    expect(r.desglose.dificil).toBe(200000)
    expect(r.desglose.dificilTopado).toBe(false)
  })
  it('2026, 1T a 3T: siguen con el 5 % y 2.000 € (la norma solo vale desde el pago del 4T)', () => {
    for (const trimestre of [1, 2, 3] as const) {
      const r = calcular130(base({ ...e, ejercicio: 2026, trimestre, convalidado: true }))
      expect(r.desglose.dificilRegla.porcentaje).toBe(5)
      expect(r.desglose.dificil).toBe(200000)
    }
  })
  it('2026, 4T sin el RDL convalidado: 5 % y 2.000 €, como ERP10 hoy', () => {
    const r = calcular130(base({ ...e, ejercicio: 2026, trimestre: 4, convalidado: false }))
    expect(r.desglose.dificil).toBe(200000)
    expect(r.casillas['02']).toBe(2200000)
  })
  it('2025 y 2027: regla general, 5 % y 2.000 €', () => {
    for (const ejercicio of [2025, 2027]) {
      const r = calcular130(base({ ingresosComputables: 3000000, gastosComputables: 1000000, ejercicio, trimestre: 4 }))
      expect(r.desglose.dificil).toBe(100000)
    }
  })
  it('2023: 7 % (Ley de Presupuestos de 2023) en todos los trimestres', () => {
    const r = calcular130(base({ ingresosComputables: 3000000, gastosComputables: 1000000, ejercicio: 2023, trimestre: 1 }))
    expect(r.desglose.dificil).toBe(140000)
  })
})

describe('modelo 130 · las reglas de las instrucciones de la AEAT', () => {
  it('04: el 20 % solo de una 03 positiva; con 03 negativa, cero, y 07 negativa', () => {
    const r = calcular130(base({ ingresosComputables: 100000, gastosComputables: 150000, retenciones: 5000 }))
    expect(r.casillas['03']).toBe(-50000)
    expect(r.casillas['04']).toBe(0)
    expect(r.casillas['07']).toBe(-5000)
    expect(r.casillas['12']).toBe(0)
    expect(r.casillas['19']).toBe(0)
  })
  it('05: suma solo las 07 positivas de los trimestres anteriores, menos sus 16; dice cuáles faltan', () => {
    const r = calcular130(base({ trimestre: 4, ingresosComputables: 1000000, anteriores: [pres(1, { '07': 30000, '16': 1000 }), pres(3, { '07': -12000 })] }))
    expect(r.casillas['05']).toBe(29000)
    expect(r.desglose.de05.map((x) => x.cuenta)).toEqual([true, false])
    expect(r.desglose.faltanAnteriores).toEqual([2])
  })
  it('el 5 % de difícil justificación: solo en directa simplificada, sobre lo positivo y con el tope de 2.000 € al año', () => {
    const normal = calcular130(base({ regimen: 'directa_normal', ingresosComputables: 2000000, gastosComputables: 500000 }))
    expect(normal.desglose.dificil).toBe(0)
    expect(normal.casillas['02']).toBe(500000)
    const tope = calcular130(base({ trimestre: 4, ingresosComputables: 10000000, gastosComputables: 1000000 }))
    expect(tope.desglose.dificil).toBe(200000)
    expect(tope.desglose.dificilTopado).toBe(true)
    const perdidas = calcular130(base({ ingresosComputables: 100000, gastosComputables: 300000 }))
    expect(perdidas.desglose.dificil).toBe(0)
  })
  it('13: la minoración por el rendimiento del año anterior, por tramos', () => {
    expect(minoracion13(null)).toBeNull()
    expect(minoracion13(0)?.importe).toBe(10000)
    expect(minoracion13(900000)?.importe).toBe(10000)
    expect(minoracion13(900001)?.importe).toBe(7500)
    expect(minoracion13(1000001)?.importe).toBe(5000)
    expect(minoracion13(1200000)?.importe).toBe(2500)
    expect(minoracion13(1200001)?.importe).toBe(0)
    const r = calcular130(base({ ingresosComputables: 300000, rendimientoAnterior: 800000 }))
    expect(r.casillas['12']).toBe(57000)
    expect(r.casillas['13']).toBe(10000)
    expect(r.casillas['14']).toBe(47000)
  })
  it('15: los negativos de las 19 anteriores aún sin deducir, solo si 14 es positiva y como mucho 14', () => {
    const anteriores = [pres(1, { '07': -8000, '19': -8000 }), pres(2, { '07': -2000, '19': -2000 })]
    const r = calcular130(base({ trimestre: 3, ingresosComputables: 2000000, anteriores, regimen: 'directa_normal' }))
    // 04 = 4.000 €, 05 = 0 (07 negativas), 14 = 4.000: deduce los 100 € negativos.
    expect(r.casillas['15']).toBe(10000)
    expect(r.casillas['19']).toBe(400000 - 10000)
    const poco = calcular130(base({ trimestre: 3, ingresosComputables: 20000, anteriores, regimen: 'directa_normal' }))
    expect(poco.casillas['14']).toBe(4000)
    expect(poco.casillas['15']).toBe(4000)
    expect(poco.casillas['19']).toBe(0)
    const yaDeducido = calcular130(base({ trimestre: 4, ingresosComputables: 2000000, regimen: 'directa_normal',
      anteriores: [...anteriores, pres(3, { '07': 400000, '15': 10000, '19': 390000 })] }))
    expect(yaDeducido.desglose.negativosPendientes).toBe(0)
  })
  it('las casillas cuadran: 07 = 04 − 05 − 06, 17 = 14 − 15 − 16, 19 = 17 − 18', () => {
    const r = calcular130(base({ trimestre: 2, ingresosComputables: 1234567, gastosComputables: 234567, retenciones: 12345, amortizacionAnual: 9999, anteriores: [pres(1, { '07': 5000 })], rendimientoAnterior: 950000 }))
    const c = r.casillas
    expect(c['07']).toBe(c['04'] - c['05'] - c['06'])
    expect(c['17']).toBe(c['14'] - c['15'] - c['16'])
    expect(c['19']).toBe(c['17'] - c['18'])
  })
  it('la amortización: una cuarta parte por trimestre, acumulada; el 4T, el año entero', () => {
    expect([1, 2, 3, 4].map((t) => amortizacionAcumulada(33774, t as 1 | 2 | 3 | 4))).toEqual([8444, 16887, 25331, 33774])
  })
  it('lo presentado contra lo de hoy: qué casillas han cambiado', () => {
    const a = calcular130(base({ trimestre: 2, ingresosComputables: 2055812, gastosComputables: 392446, amortizacionAnual: AMORT, retenciones: 256725, anteriores: [T1] })).casillas
    const b = calcular130(base({ trimestre: 2, ingresosComputables: 2055812, gastosComputables: 392446 + 6650, amortizacionAnual: AMORT, retenciones: 256725, anteriores: [T1] })).casillas
    expect(diferencias(a, b)).toEqual(['02', '03', '04', '07', '12', '14', '17', '19'])
  })
})

describe('la fecha de un gasto para el 130 (Julio, 14/12)', () => {
  const presentados = new Map([['2026-2', '2026-07-14T09:00:00Z'], ['2026-3', '2026-10-16T09:00:00Z']])
  it('la del día que llegó, si su trimestre no estaba presentado cuando entró', () => {
    expect(fechaGasto130('2026-11-20', '2026-11-20T10:00:00Z', presentados)).toEqual({ fecha: '2026-11-20', movido: false })
    expect(fechaGasto130('2026-05-12', '2026-06-01T10:00:00Z', presentados)).toEqual({ fecha: '2026-05-12', movido: false })
  })
  it('con el 130 de su trimestre ya presentado, el primer día del siguiente (y del siguiente, si también lo está)', () => {
    expect(fechaGasto130('2026-05-12', '2026-08-03T10:00:00Z', presentados)).toEqual({ fecha: '2026-07-01', movido: true })
    expect(fechaGasto130('2026-05-12', '2026-10-20T10:00:00Z', presentados)).toEqual({ fecha: '2026-10-01', movido: true })
    expect(fechaGasto130('2026-12-02', '2027-01-25T10:00:00Z', new Map([['2026-4', '2027-01-20T10:00:00Z']]))).toEqual({ fecha: '2027-01-01', movido: true })
  })
})

describe('M130b · la fecha de una recibida para el 130 (Julio, 14/12 12:56)', () => {
  // El 3T de 2026 presentado el 16/10.
  const presentados = new Map([['2026-3', '2026-10-16T09:00:00Z']])
  it('guardada en el 3T, presentado el 3T y vuelta a guardar en el 4T: sigue en el 3T (cuenta el primer guardado)', () => {
    // Llegó el 15/09 y se guardó ese día; el 20/10 se vuelve a guardar (el último guardado ya es posterior al presentado).
    const r = fechaRecibida130({ fecha: '2026-09-10', llegada: '2026-09-15', erp10: false, guardadaPrimeroEn: '2026-09-15T08:00:00Z' }, presentados)
    expect(r).toEqual({ fecha: '2026-09-15', llegada: '2026-09-15', movido: false })
    // Lo que pasaba con el último guardado (lo de antes del M130b): se habría ido al 4T.
    expect(fechaGasto130('2026-09-15', '2026-10-20T08:00:00Z', presentados)).toEqual({ fecha: '2026-10-01', movido: true })
  })
  it('una que llega con el 3T presentado: cuenta en el 4T', () => {
    // Factura de septiembre que llegó a Sumied el 28/09 pero se guardó por primera vez el 20/10, con el 3T ya presentado.
    expect(fechaRecibida130({ fecha: '2026-09-25', llegada: '2026-09-28', erp10: false, guardadaPrimeroEn: '2026-10-20T08:00:00Z' }, presentados))
      .toEqual({ fecha: '2026-10-01', llegada: '2026-09-28', movido: true })
    // Y la que llega a Sumied ya en octubre, con su factura de septiembre: 4T por su día de llegada.
    expect(fechaRecibida130({ fecha: '2026-09-25', llegada: '2026-10-21', erp10: false, guardadaPrimeroEn: '2026-10-21T08:00:00Z' }, presentados))
      .toEqual({ fecha: '2026-10-21', llegada: '2026-10-21', movido: false })
  })
  it('una traída de ERP10: la fecha de su factura, aunque se guardara con el trimestre presentado', () => {
    expect(fechaRecibida130({ fecha: '2026-08-03', llegada: '2026-12-14', erp10: true, guardadaPrimeroEn: '2026-12-14T08:00:00Z' }, presentados))
      .toEqual({ fecha: '2026-08-03', llegada: '2026-08-03', movido: false })
  })
  it('una sin guardar (propuesta): cuenta su día de llegada, como antes', () => {
    expect(fechaRecibida130({ fecha: '2026-09-10', llegada: '2026-09-15', erp10: false, guardadaPrimeroEn: null }, presentados)).toEqual({ fecha: '2026-09-15', llegada: '2026-09-15', movido: false })
  })
})

describe('el fichero del 130 (diseño de registro DR130e15v12 de la AEAT)', () => {
  const casillas = calcular130(base({ trimestre: 3, ingresosComputables: 2922312, gastosComputables: 589639, amortizacionAnual: AMORT, retenciones: 372000, anteriores: [T1, T2] })).casillas
  const d = { ejercicio: 2026, trimestre: 3 as const, nif: '12345678Z', nombre: 'TITULAR DE EJEMPLO, MARTA', casillas, tipo: 'U' as const, iban: 'ES9199990000000000000000' }
  it('la página 01: 600 posiciones, cada casilla en la suya', () => {
    const r = registro130(d)
    expect(r.length).toBe(600)
    expect(r.slice(0, 11)).toBe('<T13001000>')
    expect(r.slice(11, 13)).toBe(' U')
    expect(r.slice(13, 22)).toBe('12345678Z')
    expect(r.slice(22, 82).trimEnd()).toBe('TITULAR DE EJEMPLO')
    expect(r.slice(82, 102).trimEnd()).toBe('MARTA')
    expect(r.slice(102, 108)).toBe('20263T')
    expect(r.slice(108, 125)).toBe('00000000002922312') // [01], posición 109
    expect(r.slice(210, 227)).toBe('00000000000010289') // [07], posición 211
    expect(r.slice(414, 431)).toBe('00000000000010289') // [19], posición 415
    expect(r.slice(445, 479).trimEnd()).toBe('ES9199990000000000000000') // IBAN, posición 446
    expect(r.slice(588)).toBe('</T13001000>')
  })
  it('los negativos llevan «N» en la primera posición', () => {
    expect(numeroAeat(-5000)).toBe('N0000000000005000')
    expect(numeroAeat(0)).toBe('00000000000000000')
  })
  it('el sobre <T1300…>, con su <AUX> de 311 posiciones (de la 18 a la 328)', () => {
    const f = fichero130(d)
    expect(f.startsWith('<T130020263T0000><AUX>')).toBe(true)
    expect(f.indexOf('</AUX>')).toBe(17 + 5 + 70 + 4 + 4 + 9 + 213)
    expect(f.endsWith('</T130020263T0000>')).toBe(true)
    expect(f.indexOf('<T13001000>')).toBe(328)
    expect(f.length).toBe(17 + 311 + 600 + 18)
  })
  it('el tipo de declaración: U, I o G si sale a ingresar; B a deducir antes del 4T; N negativa', () => {
    expect(tipoDeclaracion(8920, 4, 'domiciliacion')).toBe('U')
    expect(tipoDeclaracion(8920, 4, 'ingreso')).toBe('I')
    expect(tipoDeclaracion(-100, 2, 'domiciliacion')).toBe('B')
    expect(tipoDeclaracion(-100, 4, 'domiciliacion')).toBe('N')
    expect(tipoDeclaracion(0, 1, 'domiciliacion')).toBe('N')
  })
})

describe('los nombres en el fichero', () => {
  it('mayúsculas sin acentos; la Ñ se queda y ocupa una posición en ISO-8859-1', async () => {
    const { alfanumerico, bytesLatin1 } = await import('@/modules/conta/estimacion/modelo130')
    expect(alfanumerico('Muñoz Pérez, José-María')).toBe('MUÑOZ PEREZ JOSE MARIA')
    expect(bytesLatin1('Ñ').length).toBe(1)
    expect(bytesLatin1('Ñ')[0]).toBe(0xd1)
  })
})
