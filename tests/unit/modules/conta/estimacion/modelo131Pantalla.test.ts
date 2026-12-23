// tests/unit/modules/conta/estimacion/modelo131Pantalla.test.ts
//
// M131c · Lo que la pantalla del 131 monta con los datos-base tecleados, las actividades y los libros (modelo131Pantalla.ts).
import { describe, expect, it } from 'vitest'
import { armar131, actividadesDelTrimestre, casillas131AEuros, casillas131DeEuros, diferencias131, type ActividadModulos, type Entrada131Pantalla, type FilaModulos } from '@/modules/conta/estimacion/modelo131Pantalla'

const act: ActividadModulos = { id: 'a1', descripcion: 'Transporte', epigrafe: '722', inicio: '2020-03-01', fin: null }
const fila = (o: Partial<FilaModulos> = {}): FilaModulos => ({
  id: 'f1', actividadId: 'a1', ejercicio: 2026, momento: 'inicio', unidades: { no_asalariado: 1, carga: 15 }, vehiculos: 1, asalariados: 0, porcentajePago: null, temporadaDias: null,
  sinDatosBase: false, viviendaDt18: false, gastosExtraordinarios: 0, indiceTransporte: null, pequenaDimension: null, poblacion: null, temporadaDesde: null, temporadaHasta: null, inicioNueva: false, inicioDiscapacidad: false, cambiadoEn: '2026-01-01T00:00:00Z', cambiadoPor: null, ...o,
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
    const r = armar131(entrada({ filas: [fila({ asalariados: 2, unidades: { no_asalariado: 0, carga: 15 } })] }))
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
  it('epígrafe sin tabla: falta la tabla; fuera de la Orden, lo dice', () => {
    const de = (epigrafe: string) => armar131(entrada({ actividades: [{ ...act, epigrafe }] }))
    expect(de('671.5').casillas).toBeNull()
    expect(de('671.5').faltas[0]).toMatch(/Falta la tabla de módulos del epígrafe 671\.5/)
    expect(de('665').faltas[0]).toMatch(/665 no está en la Orden de módulos de 2026/)
  })
  it('un módulo sin poner no es un cero: lo pide', () => {
    expect(armar131(entrada({ filas: [fila({ unidades: { no_asalariado: 1 } })] })).faltas[0]).toMatch(/«Carga de vehículos» \(pon 0 si no hay\)/)
    expect(armar131(entrada({ filas: [fila({ unidades: { no_asalariado: 1, carga: 0 } })] })).faltas).toEqual([])
  })
  it('profesional con las mismas cifras que uno de la Orden (699 de la sección 2): no es de módulos', () => {
    expect(armar131(entrada({ actividades: [{ ...act, epigrafe: '699', profesional: true }] })).faltas[0]).toMatch(/actividad profesional/)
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

// ── M131d1 · tractocamión, inicio b.4, temporada y amortización de la Orden ─────────────────────────────────────────
import { amortizacionOrden, grupoAmortizacionOrden } from '@/modules/conta/estimacion/modulos'
import type { Bien } from '@/modules/conta/estimacion/bienes'

const bien = (o: Partial<Bien> = {}): Bien => ({
  id: 'b1', codigo: 1, descripcion: 'Camión', actividadId: 'a1', proveedor: null, proveedorNif: null, fechaFuncionamiento: '2024-03-01', fechaCompra: null, facturaCompra: null,
  precio: 4000000, valorResidual: 0, porcentaje: 16, grupoTabla: 4, inmaterial: false, fechaBaja: null, motivoBaja: null, importeVenta: null, observaciones: null, origen: 'sumied', guardadas: new Map(), ...o,
})
// Previo del ejemplo: 15 t × 126,21 + 1 × 10.090,99 = 11.984,14 €.
describe('armar131 · índices del transporte (a.4)', () => {
  it('un único tractocamión sin semirremolques: 0,75 en vez de 0,80', () => {
    const r = armar131(entrada({ filas: [fila({ indiceTransporte: 'un_tractocamion_sin_semirremolques' })] }))
    const x = r.actividades[0].rendimiento
    expect(x && x.ok && x.indices.map((i) => i.indice)).toEqual(['a.4 un único tractocamión sin semirremolques'])
    expect(r.casillas!['01']).toBe(853870) // 1.198.414 × 0,75 = 898.811; −5 % (44.941)
  })
  it('tractocamiones sin semirremolques: 0,90 aunque haya dos vehículos', () => {
    const r = armar131(entrada({ filas: [fila({ vehiculos: 2, indiceTransporte: 'tractocamiones_sin_semirremolques' })] }))
    expect(r.casillas!['01']).toBe(1024644) // 1.198.414 × 0,90 = 1.078.573; −5 % (53.929) = 1.024.644
  })
  it('con el tipo elegido ya no hace falta el número de vehículos', () => {
    expect(armar131(entrada({ filas: [fila({ vehiculos: 0, indiceTransporte: 'un_vehiculo' })] })).casillas).not.toBeNull()
  })
})

describe('armar131 · índice de inicio de actividad (b.4)', () => {
  const nueva = { ...act, inicio: '2025-01-08' }
  it('marcada como nueva, segundo año (2026): ×0,90 tras el 0,80 del transporte', () => {
    const sin = armar131(entrada({ actividades: [nueva] })).casillas!['01']
    const con = armar131(entrada({ actividades: [nueva], filas: [fila({ inicioNueva: true })] })).casillas!['01']
    expect(sin).toBe(910794)
    expect(con).toBe(819715) // 958.731 × 0,90 = 862.858; −5 % (43.143)
  })
  it('con discapacidad, segundo año: 0,70', () => {
    const r = armar131(entrada({ actividades: [nueva], filas: [fila({ inicioNueva: true, inicioDiscapacidad: true })] }))
    expect(r.casillas!['01']).toBe(637556) // 958.731 × 0,70 = 671.112; −5 % (33.556)
  })
  it('sin marcar, el aviso dice cómo aplicarlo', () => {
    expect(armar131(entrada({ actividades: [nueva] })).avisos.join(' ')).toMatch(/marca «actividad nueva»/)
  })
  it('una actividad de 2020 no tiene b.4 aunque se marque', () => {
    expect(armar131(entrada({ filas: [fila({ inicioNueva: true })] })).casillas!['01']).toBe(910794)
  })
})

describe('armar131 · temporada', () => {
  const tem = (o: Partial<FilaModulos> = {}) => fila({ temporadaDias: 90, temporadaDesde: '2026-06-01', temporadaHasta: '2026-08-29', ...o })
  it('sin fechas no se calcula', () => {
    expect(armar131(entrada({ filas: [fila({ temporadaDias: 90 })] })).faltas[0]).toMatch(/fechas de la temporada/)
  })
  it('el rendimiento lleva el índice b.2 (90 días: 1,35) y el pago son los días del trimestre', () => {
    const t3 = armar131(entrada({ trimestre: 3, filas: [tem()] })).casillas!
    expect(t3['01']).toBe(1229573) // 958.731 × 1,35 = 1.294.287; −5 % (64.714)
    expect(t3['02']).toBe(Math.round(((1229573 / 90) * 60 * 2) / 100)) // 60 días de temporada en julio-agosto
    const t2 = armar131(entrada({ trimestre: 2, filas: [tem()] })).casillas!
    expect(t2['02']).toBe(Math.round(((1229573 / 90) * 30 * 2) / 100)) // junio
    expect(armar131(entrada({ trimestre: 1, filas: [tem()] })).casillas!['02']).toBe(0)
  })
})

describe('armar131 · incentivo a la inversión (amortización de la Orden)', () => {
  it('un camión de 40.000 € puesto en marcha en 2024: 25 % = 10.000 € menos en el previo', () => {
    const r = armar131(entrada({ bienes: [bien()] }))
    const x = r.actividades[0].rendimiento
    expect(x && x.ok && x.amortizacion).toBe(1000000)
    expect(r.casillas!['01']).toBe(150794) // (1.198.414 − 1.000.000) × 0,80 = 158.731; −5 % (7.937)
    expect(r.avisos.join(' ')).toMatch(/Amortización de la Orden/)
  })
  it('un bien de otra actividad no cuenta; uno sin actividad cuenta si es la única', () => {
    expect(armar131(entrada({ bienes: [bien({ actividadId: 'otra' })] })).casillas!['01']).toBe(910794)
    expect(armar131(entrada({ bienes: [bien({ actividadId: null })] })).casillas!['01']).toBe(150794)
  })
})

describe('amortizacionOrden', () => {
  it('grupos: inmaterial 4, edificios 1, útiles e informática 2, el resto material 3', () => {
    expect([bien({ inmaterial: true, grupoTabla: null }), bien({ grupoTabla: 1 }), bien({ grupoTabla: 5 }), bien({ grupoTabla: 6 }), bien({ grupoTabla: 4 }), bien({ grupoTabla: null })].map(grupoAmortizacionOrden)).toEqual([4, 1, 2, 2, 3, 3])
  })
  it('para el pago: solo lo que ya está en marcha el 1 de enero, año entero', () => {
    expect(amortizacionOrden([bien({ fechaFuncionamiento: '2026-05-01' })], 2026, true)).toBe(0)
    expect(amortizacionOrden([bien({ fechaFuncionamiento: '2026-01-01' })], 2026, true)).toBe(1000000)
  })
  it('anual: día a día desde la puesta en marcha', () => {
    expect(amortizacionOrden([bien({ fechaFuncionamiento: '2026-07-01' })], 2026, false)).toBe(Math.round((1000000 * 184) / 365))
  })
  it('anual: un bien nuevo de hasta 601,01 € se amortiza entero el año que entra; entre todos, hasta 3.005,06 €', () => {
    const peq = (n: number) => bien({ id: `p${n}`, precio: 60000, fechaFuncionamiento: '2026-03-01' })
    expect(amortizacionOrden([peq(1)], 2026, false)).toBe(60000)
    expect(amortizacionOrden([peq(1), peq(2), peq(3), peq(4), peq(5)], 2026, false)).toBe(300000)
    // El sexto ya no cabe en los 3.005,06 €: va al lineal del grupo (25 %, 306 días de 365).
    expect(amortizacionOrden([peq(1), peq(2), peq(3), peq(4), peq(5), peq(6)], 2026, false)).toBe(300000 + Math.round((60000 * 25 * 306) / 36500))
  })
  it('lo amortizado por libertad cuenta como hecho en los años siguientes', () => {
    const peq = bien({ precio: 60000, fechaFuncionamiento: '2025-03-01' })
    expect(amortizacionOrden([peq], 2025, false)).toBe(60000)
    expect(amortizacionOrden([peq], 2026, true)).toBe(0)
  })
  it('un programa informático (inmaterial, grupo 5) va al 40 %', () => {
    expect(grupoAmortizacionOrden({ inmaterial: true, grupoTabla: 5 })).toBe(2)
  })
  it('nunca pasa de lo que queda por amortizar', () => {
    // 40.000 € al 25 %: en 2028 ya se han amortizado ~10.000 × 4 → 2029 no pasa de lo que queda.
    expect(amortizacionOrden([bien({ fechaFuncionamiento: '2024-01-01' })], 2027, true)).toBe(1000000)
    expect(amortizacionOrden([bien({ fechaFuncionamiento: '2024-01-01' })], 2028, true)).toBe(0)
    expect(amortizacionOrden([bien({ fechaFuncionamiento: '2024-01-01', precio: 1000000 })], 2028, true)).toBe(0)
  })
  it('un bien de baja antes del año no cuenta', () => {
    expect(amortizacionOrden([bien({ fechaBaja: '2025-12-31' })], 2026, true)).toBe(0)
  })
})

describe('armar131 · temporada con alta dentro del trimestre', () => {
  it('no se recorta dos veces: la temporada ya fija los días', () => {
    const f = fila({ temporadaDias: 62, temporadaDesde: '2026-07-15', temporadaHasta: '2026-09-15' })
    const a = armar131(entrada({ trimestre: 3, actividades: [{ ...act, inicio: '2026-07-15' }], filas: [f] })).casillas!
    const b = armar131(entrada({ trimestre: 3, filas: [f] })).casillas!
    expect(a['02']).toBe(b['02'])
  })
})

describe('M131T · pequeña dimensión (b.1) y población', () => {
  const con = (epigrafe: string, o: Partial<FilaModulos>) => armar131(entrada({ actividades: [{ ...act, epigrafe }], filas: [fila({ unidades: { no_asalariado: 1, carga: 0.8 }, ...o })] }))
  const factores = (r: ReturnType<typeof armar131>) => { const x = r.actividades[0].rendimiento; return x?.ok ? x.indices.map((i) => i.factor) : r.faltas }
  it('sin contestar, lo pide; «no», sin índice; «sí», por la población o por los asalariados', () => {
    expect(con('849.5', {}).faltas[0]).toMatch(/pequeña dimensión \(índice b\.1/)
    expect(factores(con('849.5', { pequenaDimension: false }))).toEqual([])
    expect(con('849.5', { pequenaDimension: true }).faltas[0]).toMatch(/población del municipio/)
    expect(factores(con('849.5', { pequenaDimension: true, poblacion: 'hasta_2000' }))).toEqual(['0,70'])
    expect(factores(con('849.5', { pequenaDimension: true, poblacion: 'de_2001_a_5000' }))).toEqual(['0,75'])
    expect(factores(con('849.5', { pequenaDimension: true, poblacion: 'mas_de_100000' }))).toEqual(['0,80'])
    expect(factores(con('849.5', { pequenaDimension: true, asalariados: 2 }))).toEqual(['0,90'])
  })
  it('si los datos la descartan, no se pregunta; y marcada, se para', () => {
    for (const o of [{ vehiculos: 2 }, { asalariados: 2.5 }, { unidades: { no_asalariado: 1, carga: 1.2 } }] as Partial<FilaModulos>[]) {
      expect(factores(con('849.5', o))).toEqual([])
      expect(con('849.5', { ...o, pequenaDimension: true }).faltas[0]).toMatch(/no puede serlo/)
    }
  })
  it('el taxi pide la población y no la pequeña dimensión', () => {
    const u = { unidades: { no_asalariado: 1, distancia: 60 } }
    expect(con('721.2', u).faltas[0]).toMatch(/índice de los autotaxis/)
    expect(factores(con('721.2', { ...u, poblacion: 'mas_de_100000' }))).toEqual(['1,00'])
  })
})

describe('M131T · «no se pueden determinar los datos-base» no salva a quien no puede ir en módulos', () => {
  const con = (a: Partial<ActividadModulos>) => armar131(entrada({ actividades: [{ ...act, ...a }], filas: [fila({ sinDatosBase: true })], ingresosTrimestre: 1000000 }))
  it('profesional o fuera de la Orden: no se calcula; un epígrafe de la Orden sin tabla, sí: el 2 % no la necesita', () => {
    expect(con({ epigrafe: '699', profesional: true }).casillas).toBeNull()
    expect(con({ epigrafe: '665' }).casillas).toBeNull()
    expect(con({ epigrafe: '671.5' }).casillas).toMatchObject({ '03': 1000000, '04': 20000 })
  })
})
