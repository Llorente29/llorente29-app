// Arrastres entre años (paso 7, PR B) con casos INVENTADOS (T11), importes redondos.
// Los números salen de la ley (arts. 23, 48–52), no del motor.
import { describe, it, expect } from 'vitest'
import { calcular } from '../../../src/modules/conta/renta/motor/calcular'
import { Libro, arrastresSiguientes, type Pendiente } from '../../../src/modules/conta/renta/motor/arrastres'
import { compararTributacion, type Unidad } from '../../../src/modules/conta/renta/motor/tributacion'
import { PARAMETROS_2025 as P } from '../../../src/modules/conta/renta/motor/parametros2025'

const base = { edad: 40, ccaa: 'MADRID' }
const eur = (x: number) => x * 100
const pend = (tipo: Pendiente['tipo'], ejercicioOrigen: number, importe: number, extra: Partial<Pendiente> = {}): Pendiente => ({ tipo, ejercicioOrigen, importe: eur(importe), ...extra })

describe('Libro: antigüedad, plazos y límites', () => {
  it('aplica la más vieja primero y deja lo que queda con su año de origen', () => {
    const l = new Libro([pend('perdida_ahorro', 2023, 500), pend('perdida_ahorro', 2022, 3_000)], 2025, P)
    expect(l.aplicar('perdida_ahorro', eur(1_000))).toBe(eur(1_000))
    const r = l.cerrar()
    expect(r.pendientes.map((x) => [x.ejercicioOrigen, x.importe])).toEqual([[2023, eur(500)], [2022, eur(2_000)]])
    expect(r.aplicados).toEqual([{ ...pend('perdida_ahorro', 2022, 3_000), aplicado: eur(1_000) }])
  })
  it('caducidad: 2020 ya no cuenta en 2025; 2021 + 4 = 2025 es su último año y lo que sobra caduca', () => {
    const l = new Libro([pend('perdida_ahorro', 2020, 700), pend('perdida_ahorro', 2021, 1_000), pend('perdida_ahorro', 2022, 1_000)], 2025, P)
    expect(l.aplicar('perdida_ahorro', eur(400))).toBe(eur(400))
    const r = l.cerrar()
    expect(r.caducados.map((x) => [x.ejercicioOrigen, x.importe])).toEqual([[2020, eur(700)], [2021, eur(600)]])
    expect(r.pendientes.map((x) => [x.ejercicioOrigen, x.importe])).toEqual([[2022, eur(1_000)]])
  })
  it('límites: tope 0, tope negativo e importes 0 o negativos no aplican nada', () => {
    const l = new Libro([pend('rcm_negativo', 2024, 100), pend('rcm_negativo', 2023, 0), { tipo: 'rcm_negativo', ejercicioOrigen: 2022, importe: -500 }], 2025, P)
    expect(l.aplicar('rcm_negativo', 0)).toBe(0)
    expect(l.aplicar('rcm_negativo', -300)).toBe(0)
    expect(l.cerrar().pendientes).toEqual([pend('rcm_negativo', 2024, 100)])
  })
  it('exceso de previsión: 5 años, y solo si se pidió', () => {
    const l = new Libro([pend('exceso_prevision', 2020, 100, { solicitado: true }), pend('exceso_prevision', 2019, 100, { solicitado: true }), pend('exceso_prevision', 2024, 100)], 2025, P)
    expect(l.disponible('exceso_prevision')).toBe(eur(100))
    const r = l.cerrar()
    expect(r.caducados.map((x) => x.ejercicioOrigen).sort()).toEqual([2019, 2020, 2024])
  })
  it('mismo año de origen de los dos cónyuges: a prorrata y el último se lleva el redondeo', () => {
    const l = new Libro([pend('base_general_negativa', 2023, 3_000, { titular: 0 }), pend('base_general_negativa', 2023, 1_000, { titular: 1 })], 2025, P)
    expect(l.aplicar('base_general_negativa', eur(2_000))).toBe(eur(2_000))
    const r = l.cerrar()
    expect(r.aplicados.map((x) => [x.titular, x.aplicado])).toEqual([[0, eur(1_500)], [1, eur(500)]])
    expect(r.pendientes.map((x) => [x.titular, x.importe])).toEqual([[0, eur(1_500)], [1, eur(500)]])
  })
  it('una deducción con clave desconocida pasa intacta y avisa', () => {
    const d = pend('deduccion', 2019, 250, { clave: 'autonomica:MADRID:x' })
    const c = calcular({ '0003': eur(16_000) }, { ...base, arrastres: [d] }, P)
    expect(c.arrastres?.pendientes).toEqual([d])
    expect(c.traza.some((t) => /no la conoce/.test(t.como))).toBe(true)
  })
  it('arrastresSiguientes es lo que queda y no incluye lo caducado', () => {
    const c = calcular({ '0003': eur(16_000) }, { ...base, arrastres: [pend('perdida_ahorro', 2020, 10), pend('perdida_ahorro', 2022, 20)] }, P)
    expect(arrastresSiguientes(c)).toEqual([pend('perdida_ahorro', 2022, 20)])
  })
})

describe('Base del ahorro (art. 49)', () => {
  it('pérdida de 2022 (3.000) contra una ganancia de 1.000: aplica 1.000 y quedan 2.000 de 2022', () => {
    const c = calcular({ '9422': eur(1_000) }, { ...base, arrastres: [pend('perdida_ahorro', 2022, 3_000)] }, P)
    expect(c.casillas['0460']).toBe(0)
    expect(c.arrastres?.aplicados[0].aplicado).toBe(eur(1_000))
    expect(c.arrastres?.pendientes).toEqual([pend('perdida_ahorro', 2022, 2_000)])
  })
  it('ganancia mayor que la pérdida: se gasta entera y queda la diferencia en la base', () => {
    const c = calcular({ '9422': eur(5_000) }, { ...base, arrastres: [pend('perdida_ahorro', 2022, 3_000)] }, P)
    expect(c.casillas['0460']).toBe(eur(2_000))
    expect(c.arrastres?.pendientes).toEqual([])
  })
  it('capital mobiliario negativo de años anteriores contra el positivo del año, sin límite', () => {
    const c = calcular({ '0027': eur(1_000) }, { ...base, arrastres: [pend('rcm_negativo', 2024, 400)] }, P)
    expect(c.casillas['0460']).toBe(eur(600))
  })
  it('capital mobiliario negativo del año (−800) con ganancias de 2.000: compensa 500 (25 %) y quedan 300 nuevos', () => {
    const c = calcular({ '0027': -eur(800), '9422': eur(2_000) }, base, P)
    expect(c.casillas['0460']).toBe(eur(1_500))
    expect(c.arrastres?.pendientes).toEqual([pend('rcm_negativo', 2025, 300)])
  })
  it('pérdida del año contra capital mobiliario: lo que pasa del 25 % se arrastra', () => {
    const c = calcular({ '0027': eur(1_000), '9423': eur(600) }, base, P)
    expect(c.casillas['0446']).toBe(eur(250))
    expect(c.casillas['0460']).toBe(eur(750))
    expect(c.arrastres?.pendientes).toEqual([pend('perdida_ahorro', 2025, 350)])
  })
  it('sin nada que compensar el resultado es el de siempre y no aparece `arrastres`', () => {
    expect(calcular({ '0027': eur(1_000) }, base, P).arrastres).toBeUndefined()
  })
})

describe('Base liquidable general negativa (art. 50.3)', () => {
  it('se gasta primero 2021; lo que no cabe de 2021 caduca (es su último año) y 2023 queda entera', () => {
    const c = calcular({ '0420': eur(3_000) }, { ...base, arrastres: [pend('base_general_negativa', 2023, 3_000), pend('base_general_negativa', 2021, 4_000)] }, P)
    expect(c.casillas['0500']).toBe(eur(3_000))
    expect(c.casillas['0501']).toBe(eur(3_000))
    expect(c.arrastres?.caducados).toEqual([pend('base_general_negativa', 2021, 1_000)])
    expect(c.arrastres?.pendientes).toEqual([pend('base_general_negativa', 2023, 3_000)])
  })
  it('una de 2023 (5.000) contra una base de 3.000: (0501) = 3.000 y quedan 2.000', () => {
    const c = calcular({ '0420': eur(3_000) }, { ...base, arrastres: [pend('base_general_negativa', 2023, 5_000)] }, P)
    expect(c.casillas['0501']).toBe(eur(3_000))
    expect(c.casillas['0505']).toBe(0)
    expect(c.arrastres?.pendientes).toEqual([pend('base_general_negativa', 2023, 2_000)])
  })
  it('base negativa del año: (1391) y nueva de 2025', () => {
    const c = calcular({ '0420': -eur(2_000) }, base, P)
    expect(c.casillas['1391']).toBe(eur(2_000))
    expect(c.casillas['0501']).toBe(0)
    expect(c.arrastres?.pendientes).toEqual([pend('base_general_negativa', 2025, 2_000)])
  })
  it('base cero: no aplica nada y no gasta lo pendiente', () => {
    const c = calcular({}, { ...base, arrastres: [pend('base_general_negativa', 2024, 100)] }, P)
    expect(c.casillas['0501']).toBe(0)
    expect(c.arrastres?.pendientes).toEqual([pend('base_general_negativa', 2024, 100)])
  })
  it('las casillas 1380–1388 de la muestra siguen valiendo cuando no hay lista', () => {
    const c = calcular({ '0420': eur(3_000), '1380': eur(1_000) }, base, P)
    expect(c.casillas['0501']).toBe(eur(1_000))
  })
})

describe('Gastos de inmuebles alquilados (art. 23.1.a).1.º)', () => {
  const alquiler = (ingresos: number, fr: number) => ({ ingresos: eur(ingresos), gastos: 0, financiacionReparacion: eur(fr), reduccion: 0 as const, referencia: 'A' })
  it('intereses 6.000 con ingresos 4.000: deduce 4.000 y 2.000 pasan a ese inmueble; al año siguiente se aplican', () => {
    const y1 = calcular({}, { ...base, inmueblesAlquilados: [alquiler(4_000, 6_000)] }, P)
    expect(y1.casillas['0156']).toBe(0)
    expect(y1.arrastres?.pendientes).toEqual([pend('gasto_inmueble', 2025, 2_000, { clave: 'A' })])
    // Siguiente ejercicio: los parámetros de 2026 aún no existen; se simula con el ejercicio cambiado.
    const P26 = { ...P, ejercicio: 2026 }
    const y2 = calcular({}, { ...base, inmueblesAlquilados: [alquiler(9_000, 3_000)], arrastres: arrastresSiguientes(y1) }, P26)
    expect(y2.casillas['0156']).toBe(eur(4_000))
    expect(y2.arrastres?.aplicados[0].aplicado).toBe(eur(2_000))
    expect(y2.arrastres?.pendientes).toEqual([])
  })
  it('lo pendiente es de su inmueble: otro inmueble no lo usa', () => {
    const c = calcular({}, { ...base, inmueblesAlquilados: [{ ...alquiler(9_000, 0), referencia: 'B' }], arrastres: [pend('gasto_inmueble', 2024, 500, { clave: 'A' })] }, P)
    expect(c.casillas['0156']).toBe(eur(9_000))
    expect(c.arrastres?.pendientes).toEqual([pend('gasto_inmueble', 2024, 500, { clave: 'A' })])
  })
  it('límites: ingresos 0 con intereses; intereses justo igual a los ingresos no arrastra', () => {
    expect(calcular({}, { ...base, inmueblesAlquilados: [alquiler(0, 300)] }, P).arrastres?.pendientes).toEqual([pend('gasto_inmueble', 2025, 300, { clave: 'A' })])
    expect(calcular({}, { ...base, inmueblesAlquilados: [alquiler(1_000, 1_000)] }, P).arrastres).toBeUndefined()
  })
  it('sin referencia ni financiación, igual que antes', () => {
    const c = calcular({}, { ...base, inmueblesAlquilados: [{ ingresos: eur(5_000), gastos: eur(1_000), reduccion: 50 }] }, P)
    expect(c.casillas['0156']).toBe(eur(2_000))
  })
})

describe('Excesos de previsión social (arts. 51–52)', () => {
  const ps = (propias: number, rendimientos: number, extra = {}) => ({ propias: eur(propias), rendimientos: eur(rendimientos), ...extra })
  it('un exceso de 2023 pedido se aplica antes que lo de 2025, dentro del límite (1.500 €)', () => {
    const c = calcular({ '0420': eur(20_000) }, { ...base, previsionSocial: ps(1_000, 10_000), arrastres: [pend('exceso_prevision', 2023, 800, { solicitado: true })] }, P)
    expect(c.arrastres?.aplicados[0].aplicado).toBe(eur(800))
    // 800 de 2023 + 700 de lo del año = 1.500; los 300 que sobran no caben
    expect(c.casillas['0468']).toBe(eur(1_500))
    expect(c.arrastres?.pendientes).toEqual([])
  })
  it('el mismo exceso sin la marca «solicitado» no se aplica', () => {
    const c = calcular({ '0420': eur(20_000) }, { ...base, previsionSocial: ps(1_000, 10_000), arrastres: [pend('exceso_prevision', 2023, 800)] }, P)
    expect(c.casillas['0468']).toBe(eur(1_000))
    expect(c.arrastres?.caducados).toEqual([pend('exceso_prevision', 2023, 800)])
  })
  it('lo que no cabe en el año NO se anota como nuevo (pendiente de confirmar, §3.5) y lo dice la traza', () => {
    const c = calcular({ '0420': eur(20_000) }, { ...base, previsionSocial: ps(1_000, 2_000) }, P)
    expect(c.casillas['0468']).toBe(eur(600))
    expect(c.arrastres).toBeUndefined()
    expect(c.traza.some((t) => /pendiente de confirmar/.test(t.como))).toBe(true)
  })
  it('la base no admite un exceso ya aplicado: vuelve a pendientes, no se pierde', () => {
    // base 500; exceso de 2023 de 800 pedido; aportación del año 0 → 0492 = 500 y los 300 siguen pendientes de 2023
    const c = calcular({ '0420': eur(500) }, { ...base, previsionSocial: ps(0, 10_000), arrastres: [pend('exceso_prevision', 2023, 800, { solicitado: true })] }, P)
    expect(c.casillas['0492']).toBe(eur(500))
    expect(c.arrastres?.aplicados[0].aplicado).toBe(eur(500))
    expect(c.arrastres?.pendientes).toEqual([pend('exceso_prevision', 2023, 300, { solicitado: true })])
  })
  it('lo aplicado del año se queda sin reducir antes que lo de años anteriores', () => {
    // base 500; exceso 2023 de 400 + aportación del año 400 (límite 1.500): caben 500 → se devuelven 300 del año, el exceso entero queda aplicado
    const c = calcular({ '0420': eur(500) }, { ...base, previsionSocial: ps(400, 10_000), arrastres: [pend('exceso_prevision', 2023, 400, { solicitado: true })] }, P)
    expect(c.casillas['0492']).toBe(eur(500))
    expect(c.arrastres?.pendientes).toEqual([])
  })
  it('aportación cero: no aplica ni arrastra nada', () => {
    expect(calcular({ '0420': eur(5_000) }, { ...base, previsionSocial: ps(0, 10_000) }, P).arrastres).toBeUndefined()
  })
})

describe('Revisión del PR: casos límite', () => {
  it('límite del 25 % sobre el saldo BRUTO y conjunto con lo del año: caso oficial del Manual práctico Renta 2025 (cap. 12, Caso práctico)', () => {
    // https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/irpf-2025/c12-integracion-compensacion-rentas/caso-practico.html
    // Ganancias 5.600 − pérdidas 1.600 = 4.000; capital mobiliario del año −800; pendientes: pérdidas 2021 (700) y 2022 (2.100), capital mobiliario 2021 (500).
    const c = calcular({ '0027': -eur(800), '9422': eur(5_600), '9423': eur(1_600) }, { ...base, arrastres: [pend('perdida_ahorro', 2022, 2_100), pend('perdida_ahorro', 2021, 700), pend('rcm_negativo', 2021, 500)] }, P)
    const ap = Object.fromEntries((c.arrastres?.aplicados ?? []).map((x) => [`${x.tipo}${x.ejercicioOrigen}`, x.aplicado]))
    expect(ap).toEqual({ perdida_ahorro2021: eur(700), perdida_ahorro2022: eur(2_100), rcm_negativo2021: eur(200) })
    // 800 del año + 3.000 de pendientes = 3.800; base del ahorro 4.000 − 3.800 = 200.
    // Los 300 de capital mobiliario de 2021 que no caben: 2021 + 4 = 2025 es su último año, así que caducan (el manual solo da las compensaciones).
    expect(c.casillas['0460']).toBe(eur(200))
    expect(c.arrastres?.pendientes).toEqual([])
    expect(c.arrastres?.caducados).toEqual([pend('rcm_negativo', 2021, 300)])
  })
  it('lado contrario: la pérdida del año y la pendiente comparten el 25 % del capital mobiliario bruto', () => {
    // capital 1.000 (límite 250): pérdida del año 600 → 250; ya no cabe nada más de pendientes de ganancias
    const c = calcular({ '0027': eur(1_000), '9423': eur(600) }, { ...base, arrastres: [pend('perdida_ahorro', 2024, 300)] }, P)
    expect(c.casillas['0446']).toBe(eur(250))
    expect(c.casillas['0460']).toBe(eur(750))
    expect(c.arrastres?.pendientes).toEqual([pend('perdida_ahorro', 2024, 300), pend('perdida_ahorro', 2025, 350)])
  })
  it('capital mobiliario pendiente que gasta el positivo del año: lo del año sigue contando sobre el bruto', () => {
    // capital 1.000 con pendiente 400: pérdida del año 600 → 25 % de 1.000 = 250; el pendiente se gasta sin límite sobre lo que reste
    const c = calcular({ '0027': eur(1_000), '9423': eur(600) }, { ...base, arrastres: [pend('rcm_negativo', 2024, 400)] }, P)
    expect(c.casillas['0446']).toBe(eur(250))
    expect(c.casillas['0460']).toBe(eur(350))
    expect(c.arrastres?.pendientes).toEqual([pend('perdida_ahorro', 2025, 350)])
  })
  it('capital mobiliario negativo del año con pérdidas pendientes de las ganancias: primero lo del año (25 % del bruto), luego las pendientes', () => {
    // ganancias 2.000 (límite 500): −800 → 500; pendiente 1.600 con lo que reste (1.500) → 1.500; no queda base
    const c = calcular({ '0027': -eur(800), '9422': eur(2_000) }, { ...base, arrastres: [pend('perdida_ahorro', 2024, 1_600)] }, P)
    expect(c.casillas['0460']).toBe(0)
    expect(c.arrastres?.pendientes).toEqual([pend('perdida_ahorro', 2024, 100), pend('rcm_negativo', 2025, 300)])
  })
  it('la misma partida como casilla y en la lista: error, no se cuenta dos veces', () => {
    expect(() => calcular({ '9422': eur(1_000), '0439': eur(100) }, { ...base, arrastres: [pend('perdida_ahorro', 2024, 100)] }, P)).toThrow(/0439/)
    expect(() => calcular({ '0420': eur(1_000), '1380': eur(100) }, { ...base, arrastres: [pend('base_general_negativa', 2024, 100)] }, P)).toThrow(/1380/)
  })
  it('gastos de inmuebles pendientes sin `referencia`: error', () => {
    const sinRef = { ingresos: eur(5_000), gastos: 0, reduccion: 0 as const }
    expect(() => calcular({}, { ...base, inmueblesAlquilados: [sinRef], arrastres: [pend('gasto_inmueble', 2024, 100, { clave: 'A' })] }, P)).toThrow(/referencia/)
    expect(() => calcular({}, { ...base, inmueblesAlquilados: [{ ...sinRef, financiacionReparacion: eur(6_000) }] }, P)).toThrow(/referencia/)
  })
  it('pérdida general (§3.1 sin construir): no se aplica y el aviso no dice que caduca', () => {
    const c = calcular({ '0420': eur(3_000) }, { ...base, arrastres: [pend('perdida_general', 2024, 500)] }, P)
    expect(c.casillas['0500']).toBe(eur(3_000))
    expect(c.arrastres?.pendientes).toEqual([pend('perdida_general', 2024, 500)])
    expect(c.traza.some((t) => /no se aplica/.test(t.como) && !/caducan/.test(t.como))).toBe(true)
  })
})

describe('Conjunta', () => {
  const unidad = (a: Pendiente[], b: Pendiente[]) => ({
    miembros: [
      { entrada: { '0420': eur(5_000) }, datos: { ...base, arrastres: a } },
      { entrada: { '0420': eur(5_000) }, datos: { ...base, edad: 38, arrastres: b } },
    ] as Unidad['miembros'],
  })
  it('pendientes de los dos del mismo año: se juntan, cada partida conserva su titular', () => {
    const c = compararTributacion(unidad([pend('base_general_negativa', 2023, 3_000)], [pend('base_general_negativa', 2023, 1_000)]), P)
    // base 10.000 − 3.400 de la conjunta = 6.600: caben los 4.000
    expect(c.conjunta?.casillas['0501']).toBe(eur(4_000))
    expect(c.conjunta?.arrastres?.aplicados.map((x) => [x.titular, x.aplicado])).toEqual([[0, eur(3_000)], [1, eur(1_000)]])
    // cada individual gasta solo lo suyo
    expect(c.individuales[0].casillas['0501']).toBe(eur(3_000))
    expect(c.individuales[1].casillas['0501']).toBe(eur(1_000))
  })
  it('conjunta con menos base que pendiente: reparte a prorrata', () => {
    const u = unidad([pend('base_general_negativa', 2023, 6_000)], [pend('base_general_negativa', 2023, 2_000)])
    u.miembros[0].entrada['0420'] = eur(2_000)
    u.miembros[1].entrada['0420'] = eur(3_400)
    // base 5.400 − 3.400 = 2.000 a repartir entre 6.000 y 2.000: 1.500 y 500
    const c = compararTributacion(u, P)
    expect(c.conjunta?.arrastres?.aplicados.map((x) => [x.titular, x.aplicado])).toEqual([[0, eur(1_500)], [1, eur(500)]])
  })
})
