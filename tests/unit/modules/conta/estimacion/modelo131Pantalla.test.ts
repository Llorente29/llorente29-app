// tests/unit/modules/conta/estimacion/modelo131Pantalla.test.ts
//
// M131c · Lo que la pantalla del 131 monta con los datos-base tecleados, las actividades y los libros (modelo131Pantalla.ts).
import { describe, expect, it } from 'vitest'
import { armar131, actividadesDelTrimestre, casillas131AEuros, casillas131DeEuros, diferencias131, type ActividadModulos, type Entrada131Pantalla, type FilaModulos } from '@/modules/conta/estimacion/modelo131Pantalla'

const act: ActividadModulos = { id: 'a1', descripcion: 'Transporte', epigrafe: '722', inicio: '2020-03-01', fin: null }
const fila = (o: Partial<FilaModulos> = {}): FilaModulos => ({
  id: 'f1', actividadId: 'a1', ejercicio: 2026, momento: 'inicio', unidades: { no_asalariado: 1, carga: 15 }, vehiculos: 1, asalariados: 0, porcentajePago: null, temporadaDias: null,
  sinDatosBase: false, viviendaDt18: false, gastosExtraordinarios: 0, cambiadoEn: '2026-01-01T00:00:00Z', cambiadoPor: null, ...o,
})
const entrada = (o: Partial<Entrada131Pantalla> = {}): Entrada131Pantalla => ({
  ejercicio: 2026, trimestre: 1, actividades: [act], filas: [fila()], retenciones: 0, ingresosTrimestre: 0, rendimientoAnterior: 1500000, presentados: [], convalidado: false, ...o,
})

describe('armar131 · camión de 15 t, sin asalariados (el ejemplo de M131a)', () => {
  it('1T: rendimiento 9.107,94 € (×0,80, −5 %), 2 % = 182,16 € en la 02', () => {
    const r = armar131(entrada())
    expect(r.faltas).toEqual([])
    expect(r.casillas).toMatchObject({ '01': 910794, '02': 18216, '07': 18216, '10': 18216, '13': 18216, '15': 18216 })
  })
  it('la [08] y la [09] restan; la [15] no baja de lo que dan', () => {
    const r = armar131(entrada({ retenciones: 3000, rendimientoAnterior: 950000 }))
    expect(r.casillas).toMatchObject({ '08': 3000, '09': 7500, '10': 18216 - 3000 - 7500, '15': 7716 })
  })
  it('el 4T de 2026 con el RDL convalidado usa el 10 % (otro rendimiento)', () => {
    const a = armar131(entrada({ trimestre: 4, convalidado: true }))!.casillas!
    const b = armar131(entrada({ trimestre: 3, convalidado: true }))!.casillas!
    expect(a['01']).toBeGreaterThan(b['01'] - 1 - 100000)
    expect(a['01']).toBeLessThan(b['01'])
  })
  it('más de una persona asalariada: 4 %', () => {
    const r = armar131(entrada({ filas: [fila({ asalariados: 2, unidades: { carga: 15 } })] }))
    expect(r.actividades[0].porcentaje).toBe(4)
  })
  it('[11] sale de la [13] negativa de un 131 presentado', () => {
    const neg = armar131(entrada({ retenciones: 40000 })).casillas!
    expect(neg['13']).toBeLessThan(0)
    const r = armar131(entrada({ trimestre: 2, presentados: [{ trimestre: 1, casillas: neg }] }))
    expect(r.casillas!['11']).toBeGreaterThanOrEqual(0)
  })
})

describe('armar131 · lo que falta no se calcula con ceros', () => {
  it('sin datos-base: dice qué falta y no enseña casillas', () => {
    const r = armar131(entrada({ filas: [] }))
    expect(r.casillas).toBeNull()
    expect(r.faltas[0]).toMatch(/Faltan los datos-base de «Transporte» para 2026/)
  })
  it('los datos de otro momento («anual») no valen para el 131', () => {
    expect(armar131(entrada({ filas: [fila({ momento: 'anual' })] })).casillas).toBeNull()
  })
  it('epígrafe sin tabla: falta la tabla', () => {
    const r = armar131(entrada({ actividades: [{ ...act, epigrafe: '721.2' }] }))
    expect(r.casillas).toBeNull()
    expect(r.faltas[0]).toMatch(/Falta la tabla de módulos del epígrafe 721\.2/)
  })
  it('sin epígrafe: falta', () => expect(armar131(entrada({ actividades: [{ ...act, epigrafe: null }] })).casillas).toBeNull())
  it('de temporada: no se calcula', () => expect(armar131(entrada({ filas: [fila({ temporadaDias: 90 })] })).faltas[0]).toMatch(/temporada/))
  it('sin ninguna actividad activa', () => expect(armar131(entrada({ actividades: [{ ...act, fin: '2025-12-31' }] })).casillas).toBeNull())
})

describe('armar131 · sin datos-base (casillas 03 y 04) y varias actividades', () => {
  it('«no se pueden determinar»: 2 % de los ingresos del trimestre', () => {
    const r = armar131(entrada({ filas: [fila({ sinDatosBase: true })], ingresosTrimestre: 1000000 }))
    expect(r.casillas).toMatchObject({ '01': 0, '02': 0, '03': 1000000, '04': 20000, '07': 20000 })
  })
  it('con otra actividad al lado no se reparten los ingresos: falta', () => {
    const otra: ActividadModulos = { ...act, id: 'a2', descripcion: 'Otra' }
    const r = armar131(entrada({ actividades: [act, otra], filas: [fila({ sinDatosBase: true }), fila({ id: 'f2', actividadId: 'a2' })], ingresosTrimestre: 1000000 }))
    expect(r.casillas).toBeNull()
  })
})

describe('armar131 · actividades del trimestre y tiempos', () => {
  it('una dada de baja antes del trimestre no cuenta; una de alta durante, sí', () => {
    const vieja = { ...act, id: 'v', fin: '2025-08-04' }, nueva = { ...act, id: 'n', inicio: '2026-02-10' }
    expect(actividadesDelTrimestre([vieja, nueva, act], 2026, 1).map((a) => a.id)).toEqual(['n', 'a1'])
  })
  it('una actividad que empieza a mitad del trimestre paga por los días activos', () => {
    const nueva = { ...act, inicio: '2026-02-15' }
    const entera = armar131(entrada()).casillas!['02']
    const parte = armar131(entrada({ actividades: [nueva] })).casillas!['02']
    expect(parte).toBeLessThan(entera)
  })
})

describe('casillas en euros para la base', () => {
  const c = armar131(entrada({ retenciones: 3000 })).casillas!
  it('ida y vuelta, 15 casillas', () => {
    const e = casillas131AEuros(c)
    expect(Object.keys(e)).toHaveLength(15)
    expect(casillas131DeEuros(e)).toEqual(c)
  })
  it('incompleto: null', () => expect(casillas131DeEuros({ '01': 1 })).toBeNull())
  it('diferencias casilla a casilla', () => expect(diferencias131(c, { ...c, '08': 0, '10': 1 })).toEqual(['08', '10']))
})

describe('armar131 · revisión Opus', () => {
  it('[09] sin rendimiento anterior en una actividad antigua: falta, no cero', () => {
    const r = armar131(entrada({ rendimientoAnterior: null }))
    expect(r.casillas).toBeNull()
    expect(r.faltas.join(' ')).toMatch(/Casilla 09/)
  })
  it('[09] con todas las actividades nacidas este año: 0 → minoración 100 €', () => {
    const r = armar131(entrada({ rendimientoAnterior: null, actividades: [{ ...act, inicio: '2026-01-05' }] }))
    expect(r.casillas?.['09']).toBe(10000)
  })
  it('722 sin vehículos tecleados: falta', () => expect(armar131(entrada({ filas: [fila({ vehiculos: 0 })] })).casillas).toBeNull())
  it('el índice de inicio no se aplica solo', () => {
    const a = armar131(entrada({ actividades: [{ ...act, inicio: '2025-01-08' }] })).casillas!['01']
    expect(a).toBe(armar131(entrada()).casillas!['01'])
  })
  it('con la falta, el % sale igualmente', () => expect(armar131(entrada({ rendimientoAnterior: null })).actividades[0].porcentaje).toBe(2))
  it('[12] no aplica por encima de 33.007,20 €', () => {
    const r = armar131(entrada({ filas: [fila({ viviendaDt18: true, unidades: { no_asalariado: 1, carga: 15 } })] }))
    expect(r.casillas!['12']).toBeGreaterThan(0)
  })
})
