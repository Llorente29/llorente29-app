// src/modules/conta/renta/pantalla/camino.ts
//
// Renta · R4 · De las casillas del motor a los tres pasos de «Cómo se llega a este resultado» (diseno_premium.md §4, §5.2 y
// §9.3, con el mapeo definitivo escrito en §5.2 bis). Solo lee casillas que ya calculó el motor: ninguna cuenta fiscal
// nueva, solo sumas y restas de casillas para agruparlas. La regla que lo sostiene, probada en
// tests/unit/modules/conta/renta/camino.test.ts: los tres pasos cuadran AL CÉNTIMO con el resultado (0670).
//
//   Paso 1 · ingresos íntegros (+ rentas imputadas) − gastos y reducciones = bases liquidables (0505 + 0510)
//   Paso 2 · cuota íntegra (0545 + 0546) − deducciones = cuota resultante (0595)
//   Paso 3 · lo que le toca pagar (0595 + 0612 + 0624 + 0637 + 0661) frente a lo que ya tiene a su favor (0609 + 0611 + 0613 + 0623 + 0636 + 0660);
//            la diferencia es (0670)
//
// La hipótesis de §9.3 («cuota = 0587») no cuadra cuando hay deducción del SMI (0414) o de (0588)–(0591), que el motor
// resta DESPUÉS de (0587), ni con maternidad y guardería (0611, 0613), que se restan después de la cuota diferencial
// (0610). Por eso la cuota de la balanza es (0595) y la maternidad va al lado de lo pagado.

import type { Casillas, Datos, Resultado } from '../motor/calcular'
import { PARAMETROS_2025 } from '../motor/parametros2025'
import { armarConjunta } from '../motor/tributacion'
import type { CalculoEjemplo, Ejemplo } from './ejemplos'
import { euros } from './formato'

/** Un cálculo del motor y lo que la traza no trae en casillas: los ingresos de cada inmueble alquilado. */
export interface CalculoCamino {
  resultado: Resultado
  inmueblesAlquilados?: Datos['inmueblesAlquilados']
}

/** Una parte de un paso, con las casillas de las que sale (céntimos). */
export interface Parte { etiqueta: string; casillas: string[]; importe: number }

export interface Camino {
  /** Paso 1: ingresos íntegros por fuente. */
  ingresos: Parte[]
  totalIngresos: number
  /** Imputación de rentas inmobiliarias (0155): entra en la base sin ser un cobro. */
  imputadas: number
  /** Gastos, reducciones, mínimos de base y compensaciones: lo que va de los ingresos a las bases. */
  gastos: number
  /** De qué fuente sale cada parte de los gastos (suman `gastos`). */
  gastosPartes: Parte[]
  baseGeneral: number
  baseAhorro: number
  bases: number
  /** Paso 2. */
  /** Mínimo personal y familiar estatal (0519): no es un gasto, se descuenta dentro de la cuota. */
  minimo: number
  cuotaIntegra: number
  deducciones: Parte[]
  totalDeducciones: number
  cuota: number
  /** Paso 3: la balanza. */
  aPagar: Parte[]
  totalAPagar: number
  aFavor: Parte[]
  totalAFavor: number
  /** totalAPagar − totalAFavor: positivo a ingresar, negativo a devolver. Es la suma de (0670). */
  resultado: number
}

const v = (c: Casillas, k: string) => c[k] ?? 0
const suma = (c: Casillas, ks: readonly string[]) => ks.reduce((a, k) => a + v(c, k), 0)

const TRABAJO = ['0003', '0007', '0008', '0024', '0009', '0010'] as const

const total = (l: Parte[]) => l.reduce((a, p) => a + p.importe, 0)

function partes(lista: Parte[]): Parte[] {
  return lista.filter((p) => p.importe !== 0)
}

/** Junta las partes con la misma etiqueta (una conjunta o dos individuales suman cada fuente). */
function juntar(listas: Parte[][]): Parte[] {
  const m = new Map<string, Parte>()
  for (const p of listas.flat()) {
    const ya = m.get(p.etiqueta)
    if (ya) m.set(p.etiqueta, { ...ya, importe: ya.importe + p.importe, casillas: [...new Set([...ya.casillas, ...p.casillas])] })
    else m.set(p.etiqueta, { ...p })
  }
  return [...m.values()]
}

function uno({ resultado: r, inmueblesAlquilados }: CalculoCamino) {
  const c = r.casillas
  const actividades = v(c, '0180') + (r.actividades ?? []).reduce((a, x) => a + v(x, '0180'), 0)
  const ingresos = partes([
    { etiqueta: 'Trabajo', casillas: [...TRABAJO], importe: suma(c, TRABAJO) },
    { etiqueta: 'Actividades', casillas: ['0180'], importe: actividades },
    { etiqueta: 'Alquileres', casillas: ['0156'], importe: (inmueblesAlquilados ?? []).reduce((a, i) => a + i.ingresos, 0) },
    { etiqueta: 'Capital mobiliario', casillas: ['0036'], importe: Math.max(0, v(c, '0036')) },
    { etiqueta: 'Ganancias patrimoniales', casillas: ['0422', '0420'], importe: v(c, '0422') + Math.max(0, v(c, '0420')) },
    { etiqueta: 'Rentas atribuidas', casillas: ['1605'], importe: Math.max(0, v(c, '1605')) },
  ])
  const baseGeneral = Math.max(0, v(c, '0505'))
  const baseAhorro = v(c, '0510')
  const cuotaIntegra = v(c, '0545') + v(c, '0546')
  const deducciones = partes([
    { etiqueta: 'Vivienda habitual', casillas: ['0547', '0548'], importe: suma(c, ['0547', '0548']) },
    { etiqueta: 'Donativos', casillas: ['0552', '0553'], importe: suma(c, ['0552', '0553']) },
    { etiqueta: 'Autonómicas', casillas: ['0564'], importe: v(c, '0564') },
    { etiqueta: 'Perceptores del SMI', casillas: ['0414'], importe: v(c, '0414') },
    { etiqueta: 'Otras', casillas: ['0588', '0589', '0590', '0591'], importe: suma(c, ['0588', '0589', '0590', '0591']) },
  ])
  const aPagar = partes([
    { etiqueta: 'Cuota resultante', casillas: ['0595'], importe: v(c, '0595') },
    { etiqueta: 'Abonos anticipados cobrados', casillas: ['0612'], importe: v(c, '0612') },
    { etiqueta: 'Discapacidad a cargo, ya cobrado', casillas: ['0624', '0637'], importe: suma(c, ['0624', '0637']) },
    { etiqueta: 'Familia numerosa, ya cobrado', casillas: ['0661'], importe: v(c, '0661') },
  ])
  const aFavor = partes([
    { etiqueta: 'Retenciones y pagos a cuenta', casillas: ['0609'], importe: v(c, '0609') },
    { etiqueta: 'Maternidad', casillas: ['0611'], importe: v(c, '0611') },
    { etiqueta: 'Guardería', casillas: ['0613'], importe: v(c, '0613') },
    { etiqueta: 'Discapacidad a cargo', casillas: ['0623', '0636'], importe: suma(c, ['0623', '0636']) },
    { etiqueta: 'Familia numerosa', casillas: ['0660'], importe: v(c, '0660') },
  ])
  // De dónde salen los gastos: lo íntegro de cada fuente menos su neto; lo que queda, reducciones y compensaciones de la base.
  const bruto = (e: string) => ingresos.find((x) => x.etiqueta === e)?.importe ?? 0
  const porFuente = partes([
    { etiqueta: 'Trabajo', casillas: [...TRABAJO, '0025'], importe: bruto('Trabajo') ? bruto('Trabajo') - v(c, '0025') : 0 },
    { etiqueta: 'Actividades', casillas: ['0180', '0235'], importe: bruto('Actividades') ? bruto('Actividades') - v(c, '0235') : 0 },
    { etiqueta: 'Alquileres', casillas: ['0156'], importe: bruto('Alquileres') ? bruto('Alquileres') - v(c, '0156') : 0 },
    { etiqueta: 'Capital mobiliario', casillas: ['0036', '0041'], importe: bruto('Capital mobiliario') ? bruto('Capital mobiliario') - v(c, '0041') : 0 },
    { etiqueta: 'Pérdidas patrimoniales', casillas: ['0422', '0424'], importe: v(c, '0422') - v(c, '0424') },
  ])
  const imputadas = v(c, '0155')
  const gastos = total(ingresos) + imputadas - baseGeneral - baseAhorro
  const gastosPartes = partes([...porFuente, { etiqueta: 'Reducciones y compensaciones de la base', casillas: ['0461', '0492', '0501'], importe: gastos - total(porFuente) }])
  return { ingresos, imputadas, gastosPartes, baseGeneral, baseAhorro, minimo: v(c, '0519'), cuotaIntegra, deducciones, cuota: v(c, '0595'), aPagar, aFavor }
}

/**
 * Los tres pasos de uno o varios cálculos (dos individuales se suman: es lo que sale «por separado»). Las diferencias
 * que no tienen casilla propia (gastos, deducciones) salen por resta, para que cada paso cuadre con el siguiente.
 */
export function caminoDe(calculos: readonly CalculoCamino[]): Camino {
  const xs = calculos.map(uno)
  const sum = (f: (x: ReturnType<typeof uno>) => number) => xs.reduce((a, x) => a + f(x), 0)
  const ingresos = juntar(xs.map((x) => x.ingresos))
  const totalIngresos = total(ingresos)
  const imputadas = sum((x) => x.imputadas)
  const baseGeneral = sum((x) => x.baseGeneral)
  const baseAhorro = sum((x) => x.baseAhorro)
  const bases = baseGeneral + baseAhorro
  const cuotaIntegra = sum((x) => x.cuotaIntegra)
  const cuota = sum((x) => x.cuota)
  const aPagar = juntar(xs.map((x) => x.aPagar))
  const aFavor = juntar(xs.map((x) => x.aFavor))
  const totalAPagar = total(aPagar)
  const totalAFavor = total(aFavor)
  return {
    ingresos, totalIngresos, imputadas, gastos: totalIngresos + imputadas - bases, gastosPartes: juntar(xs.map((x) => x.gastosPartes)), minimo: sum((x) => x.minimo), baseGeneral, baseAhorro, bases,
    cuotaIntegra, deducciones: juntar(xs.map((x) => x.deducciones)), totalDeducciones: cuotaIntegra - cuota, cuota,
    aPagar, totalAPagar, aFavor, totalAFavor, resultado: totalAPagar - totalAFavor,
  }
}

/** Tipo efectivo en centésimas de punto (1655 = 16,55 %): cuota resultante ÷ ingresos íntegros; null sin ingresos. */
export function tipoEfectivo(c: Camino): number | null {
  return c.totalIngresos > 0 ? Math.round((c.cuota * 10000) / c.totalIngresos) : null
}

/** «Escala: de 0 a 32.713 €»: el tope de la escala, en euros enteros redondeados hacia arriba. */
export function eurosEnteros(cents: number): string {
  return `${Math.ceil(Math.max(0, cents) / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`
}

/** Los cálculos que dan el resultado de un ejemplo: el suyo, la conjunta, o las dos individuales si salen mejor. */
export function calculosDeEjemplo(e: Ejemplo, c: CalculoEjemplo): CalculoCamino[] {
  if (e.tipo === 'individual' && c.tipo === 'individual') return [{ resultado: c.resultado, inmueblesAlquilados: e.datos.inmueblesAlquilados }]
  if (e.tipo !== 'unidad' || c.tipo !== 'unidad') return []
  const u = e.unidad
  if (c.comparacion.mejor === 'conjunta' && c.comparacion.conjunta) {
    const armada = armarConjunta(u, PARAMETROS_2025)
    return [{ resultado: c.comparacion.conjunta, inmueblesAlquilados: 'datos' in armada ? armada.datos.inmueblesAlquilados : undefined }]
  }
  return c.comparacion.individuales.map((resultado, i) => ({ resultado, inmueblesAlquilados: u.miembros[i]?.datos.inmueblesAlquilados }))
}

/** Lo que el gestor debe mirar y que el motor puede decir HOY (§5.2). El cambio frente al cálculo anterior no: no hay cálculos guardados (§5.1). */
export interface Revisar { clave: 'sin-texto' | 'a-mano' | 'avisos'; texto: string; n: number }
export function paraRevisar(calculos: readonly CalculoCamino[], tieneTexto: (casilla: string) => boolean): Revisar[] {
  const casillas = new Set<string>()
  const calculadas = new Set<string>()
  let avisos = 0
  for (const { resultado: r } of calculos) {
    Object.keys(r.casillas).forEach((k) => casillas.add(k))
    for (const t of r.traza) {
      if (t.casilla) calculadas.add(t.casilla)
      else avisos++
    }
  }
  const sinTexto = [...casillas].filter((k) => calculadas.has(k) && !tieneTexto(k)).length
  const aMano = [...casillas].filter((k) => !calculadas.has(k)).length
  const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios)
  const r: Revisar[] = []
  if (sinTexto) r.push({ clave: 'sin-texto', n: sinTexto, texto: `${sinTexto} ${plural(sinTexto, 'casilla calculada sin texto que citar', 'casillas calculadas sin texto que citar')}` })
  if (aMano) r.push({ clave: 'a-mano', n: aMano, texto: `${aMano} ${plural(aMano, 'dato de entrada puesto a mano', 'datos de entrada puestos a mano')}, sin documento` })
  if (avisos) r.push({ clave: 'avisos', n: avisos, texto: `${avisos} ${plural(avisos, 'aviso', 'avisos')} del motor en la traza` })
  return r
}

/**
 * Cuando el motor propone las individuales, la cifra héroe es la SUMA de dos declaraciones que se presentan por
 * separado: la tarjeta dice qué sale en cada una («Por separado: Carla devuelve 182,95 €; Dani, sin cuota»).
 */
export function frasePorSeparado(quienes: readonly string[], resultados: readonly number[]): string {
  const una = (q: string, r: number) => (r < 0 ? `${q} devuelve ${euros(-r)}` : r > 0 ? `${q} ingresa ${euros(r)}` : `${q}, sin cuota`)
  return `Por separado: ${resultados.map((r, i) => una(quienes[i] ?? `Declarante ${i + 1}`, r)).join('; ')}`
}
