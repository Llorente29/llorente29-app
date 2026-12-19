// tests/unit/modules/conta/estimacion/modulos131.test.ts
//
// M131a · Rendimiento neto en módulos (Orden HAC/1425/2025, Anexo II) y casillas del modelo 131.
import { describe, expect, it } from 'vitest'
import {
  anioDeInicio, calcular131, coeficienteEmpleo, diasActivos, minoracion131, negativosPendientes131, porcentajePago131,
  reduccionGeneral, rendimientoModulos, tablaDe, type DatosModulos, type Entrada131,
} from '@/modules/conta/estimacion/modulos'

const base: DatosModulos = {
  ejercicio: 2026, epigrafe: '722', unidades: { no_asalariado: 1, carga: 15 }, asalariadosAnterior: null, amortizacion: 0,
  transporte: 'un_vehiculo', pequena: null, temporadaDias: null, inicio: null, gastosExtraordinarios: 0, otrasPercepciones: 0,
}
const ok = (r: ReturnType<typeof rendimientoModulos>) => { if (!r.ok) throw new Error(r.falta); return r }

describe('tablas 2026 (Orden HAC/1425/2025)', () => {
  it('722 con sus tres módulos, exceso y el IVA', () => {
    const t = tablaDe(2026, '722')!
    expect(t.modulos.map((m) => [m.clave, m.importe])).toEqual([['asalariado', 272859], ['no_asalariado', 1009099], ['carga', 12621]])
    expect(t.exceso).toBe(3364086)
    expect(t.iva).toMatchObject({ cuotaMinimaPct: 10, ingresoCuentaPct: 5 })
  })
  it('un epígrafe sin tabla no da cero: falta', () => expect(rendimientoModulos({ ...base, epigrafe: '721.2' }, 1)).toEqual({ ok: false, falta: 'Falta la tabla de módulos del epígrafe 721.2 para 2026' }))
  it('un año sin Orden cargada: falta', () => expect(rendimientoModulos({ ...base, ejercicio: 2027 }, 1).ok).toBe(false))
})

describe('fases del rendimiento neto', () => {
  it('titular sin asalariados, un camión de 15 t de carga: 11.984,14 → ×0,80 → −5 %', () => {
    const r = ok(rendimientoModulos(base, 1, false))
    expect(r.previo).toBe(1198414)
    expect(r.minorado).toBe(1198414)
    expect(r.indices.map((i) => i.indice)).toEqual(['a.4 un único vehículo'])
    expect(r.modulos).toBe(958731)
    expect(r.reduccion).toMatchObject({ pct: 5, importe: 47937 })
    expect(r.neto).toBe(910794)
  })
  it('la amortización minora antes de los índices', () => expect(ok(rendimientoModulos({ ...base, amortizacion: 500000 }, 1, false)).modulos).toBe(Math.round((1198414 - 500000) * 0.8)))
  it('minorado negativo: sin índices ni reducción', () => {
    const r = ok(rendimientoModulos({ ...base, amortizacion: 2000000 }, null, false))
    expect(r.indices).toEqual([])
    expect(r.reduccion.importe).toBe(0)
    expect(r.neto).toBe(1198414 - 2000000)
  })
  it('único tractocamión sin semirremolques: 0,75 y nada más de a.4', () => {
    const r = ok(rendimientoModulos({ ...base, transporte: 'un_tractocamion_sin_semirremolques' }, 1, false))
    expect(r.indices.map((i) => i.factor)).toEqual(['0,75'])
  })
  it('pequeña dimensión nunca en transporte', () => expect(ok(rendimientoModulos({ ...base, transporte: null, pequena: 'mas_de_5000' }, 1, false)).indices).toEqual([]))
  it('exceso: 1,30 sobre lo que pasa de 33.640,86', () => {
    const r = ok(rendimientoModulos({ ...base, transporte: null, unidades: { no_asalariado: 1, carga: 250 } }, 1, false))
    const minorado = 1009099 + 12621 * 250
    expect(r.modulos).toBe(3364086 + Math.round((minorado - 3364086) * 1.3))
  })
  it('inicio: actividad de alta el 8/1/2025 → 2026 es el segundo año (0,90), detrás del de un vehículo', () => {
    const r = ok(rendimientoModulos({ ...base, inicio: { fecha: '2025-01-08', discapacidad: false } }, 1, false))
    expect(r.indices.map((i) => i.factor)).toEqual(['0,80', '0,90'])
    expect(r.modulos).toBe(Math.round(Math.round(1198414 * 0.8) * 0.9))
  })
  it('inicio antes de 2025 no da índice; temporada lo quita', () => {
    expect(anioDeInicio(2026, '2024-12-31')).toBeNull()
    expect(anioDeInicio(2027, '2025-03-01')).toBeNull()
    const r = ok(rendimientoModulos({ ...base, transporte: null, temporadaDias: 90, inicio: { fecha: '2026-02-01', discapacidad: false } }, 1, false))
    expect(r.indices.map((i) => i.indice)).toEqual(['b.2 temporada de 90 días'])
  })
  it('gastos extraordinarios y otras percepciones solo en el anual', () => {
    const d = { ...base, gastosExtraordinarios: 10000, otrasPercepciones: 30000 }
    expect(ok(rendimientoModulos(d, 2, false)).neto).toBe(910794)
    expect(ok(rendimientoModulos(d, null, false)).neto).toBe(910794 - 10000 + 30000)
  })
})

describe('incentivo al empleo (2.2 a)', () => {
  it('por tramos: 2 personas = 1×0,10 + 1×0,15', () => expect(coeficienteEmpleo(2, 2)).toBe(2500))
  it('aumento frente al año anterior al 0,40 y el resto por tramos', () => expect(coeficienteEmpleo(2, 1)).toBe(4000 + 1000))
  it('con decimales no redondea el coeficiente: 1,50 → 0,1750; 1,33 con 1 antes → 0,2320', () => {
    expect(coeficienteEmpleo(1.5, 1.5)).toBe(1750)
    expect(coeficienteEmpleo(1.33, 1)).toBe(2320)
    const r = ok(rendimientoModulos({ ...base, unidades: { asalariado: 1.5, no_asalariado: 1, carga: 15 }, asalariadosAnterior: 1.5 }, 1, false))
    expect(r.empleo.importe).toBe(Math.round(272859 * 0.175))
  })
  it('sin asalariados, cero', () => expect(coeficienteEmpleo(0, 1)).toBe(0))
  it('minora el coeficiente × 2.728,59', () => {
    const r = ok(rendimientoModulos({ ...base, unidades: { asalariado: 1, no_asalariado: 1, carga: 15 }, asalariadosAnterior: 1 }, 1, false))
    expect(r.empleo).toEqual({ coeficiente: 1000, importe: 27286 })
  })
})

describe('reducción general y RDL 43/2026', () => {
  it('apagado: 5 % todo 2026', () => expect(reduccionGeneral(2026, { pago: 4 }, false)?.pct).toBe(5))
  it('convalidado: 10 % en el 4T y en la Renta, 5 % en 1T–3T', () => {
    expect(reduccionGeneral(2026, { pago: 4 }, true)?.pct).toBe(10)
    expect(reduccionGeneral(2026, { pago: null }, true)?.pct).toBe(10)
    expect(reduccionGeneral(2026, { pago: 3 }, true)?.pct).toBe(5)
  })
})

describe('modelo 131', () => {
  const e: Entrada131 = {
    trimestre: 1, actividades: [{ rendimiento: 910794, asalariados: 0, porcentajeElegido: null, dias: null, temporada: null, ingresosTrimestre: 0 }],
    retenciones: 0, rendimientoAnterior: null, negativosPendientes: 0, vivienda: { aplica: false, deducidaEnElAnio: 0 }, complementaria: 0, ceutaMelilla: false,
  }
  it('% según asalariados, y más si se elige', () => {
    expect([porcentajePago131(0), porcentajePago131(1), porcentajePago131(1.01), porcentajePago131(0, 4), porcentajePago131(2, 3)]).toEqual([2, 3, 4, 4, 4])
  })
  it('2 % del rendimiento anual cada trimestre, menos retenciones', () => {
    const c = calcular131({ ...e, retenciones: 5000 })
    expect([c['01'], c['02'], c['07'], c['08'], c['10'], c['15']]).toEqual([910794, 18216, 18216, 5000, 13216, 13216])
  })
  it('[09] minoración por rendimiento anterior ≤ 12.000', () => {
    expect([minoracion131(null), minoracion131(900000), minoracion131(1000000), minoracion131(1100001), minoracion131(1200001)]).toEqual([0, 10000, 7500, 2500, 0])
    expect(calcular131({ ...e, rendimientoAnterior: 850000 })['09']).toBe(10000)
  })
  it('[11] nunca más que la [10]; negativo a deducir', () => {
    expect(calcular131({ ...e, negativosPendientes: 50000 })['11']).toBe(18216)
    const neg = calcular131({ ...e, retenciones: 30000 })
    expect([neg['10'], neg['11'], neg['15']]).toEqual([-11784, 0, -11784])
  })
  it('negativos pendientes de los presentados del año', () => {
    const c = (c13: number, c11 = 0) => ({ ...calcular131(e), '13': c13, '15': c13, '11': c11 })
    expect(negativosPendientes131([{ trimestre: 1, casillas: c(-11784) }, { trimestre: 2, casillas: c(6432, 11784) }], 3)).toBe(0)
    expect(negativosPendientes131([{ trimestre: 1, casillas: c(-11784) }], 2)).toBe(11784)
  })
  it('una complementaria con [15] negativa y [13] positiva no deja negativos', () => {
    expect(negativosPendientes131([{ trimestre: 1, casillas: { ...calcular131(e), '13': 5000, '14': 8000, '15': -3000 } }], 2)).toBe(0)
  })
  it('sin datos-base: 2 % de los ingresos del trimestre en [03]/[04]', () => {
    const c = calcular131({ ...e, actividades: [{ ...e.actividades[0], rendimiento: null, ingresosTrimestre: 1234500 }] })
    expect([c['01'], c['03'], c['04'], c['07']]).toEqual([0, 1234500, 24690, 24690])
  })
  it('inicio a mitad de trimestre: por días', () => {
    const dias = diasActivos(2026, 1, '2026-02-15', null)!
    expect(dias).toEqual({ activos: 45, total: 90 })
    expect(calcular131({ ...e, actividades: [{ ...e.actividades[0], dias }] })['02']).toBe(9108)
    expect(diasActivos(2026, 2, '2026-02-15', null)).toBeNull()
    expect(diasActivos(2026, 1, '2026-05-01', null)).toEqual({ activos: 0, total: 90 })
  })
  it('[12] vivienda: 0,5 % de la [01] con tope anual', () => {
    expect(calcular131({ ...e, vivienda: { aplica: true, deducidaEnElAnio: 0 } })['12']).toBe(4554)
    expect(calcular131({ ...e, vivienda: { aplica: true, deducidaEnElAnio: 64000 } })['12']).toBe(2014)
  })
  it('complementaria: [15] = [13] − [14]', () => expect(calcular131({ ...e, complementaria: 10000 })['15']).toBe(8216))
  it('Ceuta y Melilla: porcentaje × 0,4, en enteros', () => {
    expect(calcular131({ ...e, ceutaMelilla: true })['02']).toBe(Math.round((910794 * 8) / 1000))
    expect(calcular131({ ...e, ceutaMelilla: true, actividades: [{ ...e.actividades[0], asalariados: 1, rendimiento: 125 }] })['02']).toBe(2)
  })
})
