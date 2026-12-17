// tests/unit/modules/conta/renta/camino.test.ts — Renta · R4 · El mapeo casilla → paso de «Cómo se llega» (camino.ts),
// contra el motor: los tres pasos cuadran AL CÉNTIMO con el resultado (0670) en los seis ejemplos inventados, en las tres
// cuentas de la conjunta E3 (dos individuales y la conjunta) y en una batería de casos inventados que pasan por cada
// camino del motor que toca la cuota (deducciones, SMI, maternidad, imputaciones, ahorro, compensaciones, abonos).
// Si RENTA_MUESTRA apunta a la muestra de rentas reales (fuera del repositorio, T11), también contra ella.
// Regla 31: la misma vara antes y después. Antes = la hipótesis de §9.3 (0587 − 0609); después = el mapeo (camino.ts).
import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { calcular, type Casillas, type Datos } from '@/modules/conta/renta/motor/calcular'
import { PARAMETROS_2025 } from '@/modules/conta/renta/motor/parametros2025'
import { armarConjunta, compararTributacion } from '@/modules/conta/renta/motor/tributacion'
import { leerMuestra, prepararCaso } from '@/modules/conta/renta/motor/muestra'
import { EJEMPLOS, calcularEjemplo } from '@/modules/conta/renta/pantalla/ejemplos'
import { caminoDe, calculosDeEjemplo, eurosEnteros, paraRevisar, tipoEfectivo, type CalculoCamino, type Camino } from '@/modules/conta/renta/pantalla/camino'

const P = PARAMETROS_2025
const v = (c: Casillas, k: string) => c[k] ?? 0
const sumar = (xs: readonly CalculoCamino[], f: (c: Casillas) => number) => xs.reduce((a, x) => a + f(x.resultado.casillas), 0)
const de = (entrada: Casillas, datos: Datos): CalculoCamino => ({ resultado: calcular(entrada, datos, P), inmueblesAlquilados: datos.inmueblesAlquilados })

/** Lo que tiene que cumplir el camino de cualquier cálculo. */
function cuadra(xs: readonly CalculoCamino[], k: Camino) {
  const r0670 = sumar(xs, (c) => v(c, '0670'))
  // Paso 3: la balanza da el resultado.
  expect(k.totalAPagar - k.totalAFavor).toBe(r0670)
  expect(k.resultado).toBe(r0670)
  // Paso 2: la cuota resultante es (0595); las deducciones no son negativas y, si caben enteras, son la suma de sus partes.
  expect(k.cuota).toBe(sumar(xs, (c) => v(c, '0595')))
  expect(k.cuotaIntegra - k.totalDeducciones).toBe(k.cuota)
  expect(k.totalDeducciones).toBeGreaterThanOrEqual(0)
  const partesDed = k.deducciones.reduce((a, p) => a + p.importe, 0)
  // Si no cuadran, es porque una deducción no cabe: la cuota de un tramo (0570, 0571 o 0595) se queda en cero.
  if (partesDed !== k.totalDeducciones) {
    expect(partesDed).toBeGreaterThan(k.totalDeducciones)
    expect(xs.some((x) => ['0570', '0571', '0595'].some((t) => x.resultado.casillas[t] === 0))).toBe(true)
  }
  // Paso 1: bases = general (0505, sin negativos) + ahorro (0510); gastos no negativos y repartidos sin resto.
  expect(k.bases).toBe(sumar(xs, (c) => Math.max(0, v(c, '0505')) + v(c, '0510')))
  expect(k.totalIngresos + k.imputadas - k.gastos).toBe(k.bases)
  expect(k.gastos).toBeGreaterThanOrEqual(0)
  expect(k.gastosPartes.reduce((a, p) => a + p.importe, 0)).toBe(k.gastos)
  // Ninguna parte negativa en lo que se apila en la balanza.
  for (const p of [...k.aPagar, ...k.aFavor, ...k.ingresos]) expect(p.importe).toBeGreaterThan(0)
}

const MADRID = 'MADRID'
const SUELDO = { '0003': 30_000_00, '0013': 1_900_00, '0596': 4_000_00 }

/** Casos inventados que pasan por cada camino del motor que toca la cuota o la base. */
const BATERIA: [string, CalculoCamino[]][] = [
  ['capital mobiliario al ahorro', [de({ ...SUELDO, '0027': 1_200_00, '0037': 0 }, { edad: 40, ccaa: MADRID })]],
  ['vivienda habitual (DT 18.ª)', [de({ '0003': 40_000_00, '0596': 7_000_00 }, { edad: 50, ccaa: MADRID, viviendaHabitual: [{ pagado: 12_000_00 }] })]],
  ['donativos', [de({ ...SUELDO, '0723': 300_00 }, { edad: 40, ccaa: MADRID })]],
  ['previsión social', [de(SUELDO, { edad: 45, ccaa: MADRID, previsionSocial: { propias: 3_000_00 } })]],
  ['maternidad mayor que la cuota', [de({ '0003': 12_000_00, '0013': 760_00, '0596': 200_00 }, { edad: 30, ccaa: MADRID, descendientes: [{ edad: 0 }], maternidad: [{ meses: 12, alta: true, guarderia: { gastos: 2_000_00, meses: 12 } }] })]],
  ['abono anticipado de maternidad (0612)', [de({ ...SUELDO, '0612': 600_00 }, { edad: 33, ccaa: MADRID, descendientes: [{ edad: 1 }], maternidad: [{ meses: 12 }] })]],
  ['casillas 0660 y 0661 de entrada', [de({ ...SUELDO, '0660': 150_00, '0661': 40_00 }, { edad: 40, ccaa: MADRID })]],
  ['actividad con pérdidas: base general negativa', [de({ '0171': 10_000_00, '0186': 3_000_00, '0199': 12_000_00 }, { edad: 35, ccaa: MADRID, modalidad: 'simplificada' })]],
  ['dos actividades', [de({ '0171': 20_000_00, '0186': 3_000_00, '0604': 1_000_00 }, { edad: 35, ccaa: MADRID, modalidad: 'simplificada', actividades: [{ casillas: { '0171': 8_000_00, '0199': 500_00 } }] })]],
  ['SMI: deducción por rendimientos bajos', [de({ '0003': 16_576_00, '0013': 1_050_00, '0596': 400_00 }, { edad: 25, ccaa: MADRID })]],
  ['pérdida que compensa ganancia', [de(SUELDO, { edad: 40, ccaa: MADRID, transmisiones: [{ tipo: 'fondo', transmision: 5_000_00, adquisicion: 9_000_00 }, { tipo: 'accion', transmision: 6_000_00, adquisicion: 2_000_00 }] })]],
  ['alquiler con pérdidas e imputación', [de(SUELDO, { edad: 60, ccaa: MADRID, inmueblesAlquilados: [{ ingresos: 2_000_00, gastos: 3_500_00, baseAmortizacion: 50_000_00, reduccion: 60 }], inmueblesImputados: [{ valorCatastral: 80_000_00, porcentaje: 2, dias: 200 }] })]],
  ['mayor de 75 con ascendiente', [de({ '0003': 18_000_00, '0596': 900_00 }, { edad: 76, ccaa: MADRID, ascendientes: [{ edad: 90 }] })]],
  ['sin rentas', [de({}, { edad: 44, ccaa: MADRID })]],
  ['comunidad sin parámetros autonómicos', [de(SUELDO, { edad: 40, ccaa: 'OTRA' })]],
]

describe('camino · los seis ejemplos inventados', () => {
  it.each(EJEMPLOS.map((e) => [e.id, e] as const))('%s cuadra al céntimo con su resultado', (_id, e) => {
    const c = calcularEjemplo(e)
    const xs = calculosDeEjemplo(e, c)
    const k = caminoDe(xs)
    cuadra(xs, k)
    expect(k.resultado).toBe(c.resultadoFinal)
  })

  it('E3: cada individual, las dos sumadas y la conjunta cuadran', () => {
    const e = EJEMPLOS.find((x) => x.id === 'E3')!
    if (e.tipo !== 'unidad') throw new Error('E3 es un matrimonio')
    const comp = compararTributacion(e.unidad, P)
    const ind = comp.individuales.map((resultado, i) => ({ resultado, inmueblesAlquilados: e.unidad.miembros[i]?.datos.inmueblesAlquilados }))
    for (const x of ind) cuadra([x], caminoDe([x]))
    cuadra(ind, caminoDe(ind))
    expect(caminoDe(ind).resultado).toBe(comp.totalIndividual)
    const armada = armarConjunta(e.unidad, P)
    if ('sinConjunta' in armada) throw new Error(armada.sinConjunta)
    const conj = [{ resultado: comp.conjunta!, inmueblesAlquilados: armada.datos.inmueblesAlquilados }]
    cuadra(conj, caminoDe(conj))
    expect(caminoDe(conj).resultado).toBe(comp.totalConjunta)
  })

  it('las cifras de cada paso (las que se pegan en el PR y en §5.2 bis)', () => {
    const filas = EJEMPLOS.map((e) => {
      const c = calcularEjemplo(e)
      const k = caminoDe(calculosDeEjemplo(e, c))
      const r = c.tipo === 'individual' ? [c.resultado] : c.elegida
      const hip = r.reduce((a, x) => a + v(x.casillas, '0587') - v(x.casillas, '0609'), 0)
      return { id: e.id, ingresos: k.totalIngresos, imputadas: k.imputadas, gastos: k.gastos, bases: k.bases, cuotaIntegra: k.cuotaIntegra, deducciones: k.totalDeducciones,
        cuota: k.cuota, aPagar: k.totalAPagar, aFavor: k.totalAFavor, camino: k.resultado, r0670: c.resultadoFinal, hipotesis: hip }
    })
    for (const f of filas) console.log(Object.entries(f).map(([a, b]) => `${a}=${b}`).join(' '))
    // La hipótesis de §9.3 (cuota = 0587, pagado = 0609) falla donde hay SMI (E5) o maternidad (E6); el mapeo, en ninguno.
    expect(filas.filter((f) => f.hipotesis !== f.r0670).map((f) => f.id)).toEqual(['E5', 'E6'])
    expect(filas.filter((f) => f.camino !== f.r0670)).toEqual([])
    expect(filas.find((f) => f.id === 'E1')).toMatchObject({ ingresos: 28_000_00, gastos: 3_800_00, bases: 24_200_00, cuota: 4_083_72, aFavor: 4_500_00, camino: -416_28 })
  })
})

describe('camino · batería de casos inventados por cada camino del motor', () => {
  it.each(BATERIA)('%s', (_n, xs) => cuadra(xs, caminoDe(xs)))

  it('la maternidad va al lado de lo pagado y la cuota se queda en (0595)', () => {
    const [, xs] = BATERIA.find(([n]) => n.startsWith('maternidad'))!
    const k = caminoDe(xs)
    expect(k.aFavor.map((p) => p.etiqueta)).toEqual(['Retenciones y pagos a cuenta', 'Maternidad', 'Guardería'])
    expect(k.resultado).toBeLessThan(0)
  })

  it('caso raro: la deducción autonómica no cabe en su tramo y solo cuenta lo que cabe', () => {
    const [, xs] = BATERIA.find(([n]) => n.startsWith('mayor de 75'))!
    const k = caminoDe(xs)
    expect(xs[0].resultado.casillas['0571']).toBe(0)
    expect(k.deducciones.reduce((a, p) => a + p.importe, 0)).toBeGreaterThan(k.totalDeducciones)
  })

  it('el SMI es una deducción del paso 2', () => {
    const [, xs] = BATERIA.find(([n]) => n.startsWith('SMI'))!
    expect(caminoDe(xs).deducciones.map((p) => p.etiqueta)).toContain('Perceptores del SMI')
  })
})

describe('camino · ayudas de la pantalla', () => {
  it('tipo efectivo en centésimas sobre ingresos íntegros; sin ingresos, nada', () => {
    const e1 = caminoDe(calculosDeEjemplo(EJEMPLOS[0], calcularEjemplo(EJEMPLOS[0])))
    expect(tipoEfectivo(e1)).toBe(Math.round((4_083_72 * 10000) / 28_000_00))
    expect(tipoEfectivo(caminoDe(BATERIA.find(([n]) => n === 'sin rentas')![1]))).toBeNull()
  })
  it('la escala, en euros enteros hacia arriba y con miles', () => {
    expect(eurosEnteros(32_712_40)).toBe('32.713 €')
    expect(eurosEnteros(5_830_00)).toBe('5.830 €')
  })
  it('«Para revisar» solo dice lo que el motor sabe: casillas sin texto, datos de entrada y avisos', () => {
    const xs = calculosDeEjemplo(EJEMPLOS[0], calcularEjemplo(EJEMPLOS[0]))
    const r = paraRevisar(xs, () => true)
    expect(r.map((x) => x.clave)).toEqual(['a-mano'])
    expect(r[0].n).toBe(3) // 0003, 0013 y 0596 de E1
    expect(paraRevisar(xs, () => false)[0].clave).toBe('sin-texto')
  })
})

const dir = process.env.RENTA_MUESTRA ?? ''
describe.skipIf(!dir || !existsSync(dir))('camino · rentas reales de 2025 (fuera del repositorio)', () => {
  it('cada renta de la muestra cuadra', () => {
    const casos = readdirSync(dir).filter((f) => f.endsWith('.txt')).flatMap((f) => leerMuestra(readFileSync(join(dir, f), 'utf8')))
    let mal = 0
    for (const caso of casos) {
      const { entrada, datos } = prepararCaso(caso, P)
      const xs = [de(entrada, datos)]
      const k = caminoDe(xs)
      if (k.resultado !== sumar(xs, (c) => v(c, '0670')) || k.gastos < 0) mal++
    }
    console.log(`Rentas reales: ${casos.length} · el camino no cuadra en ${mal}`)
    expect(mal).toBe(0)
  })
})
