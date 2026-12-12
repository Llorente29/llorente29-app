// src/modules/conta/analisis/lectura.ts
//
// E6pdf · La lectura del «Informe para el cliente»: lo que un asesor diría de las cifras, en lenguaje llano. Julio
// (08/12): «además de los datos, es un análisis, es orientar al cliente sobre cómo va su empresa»; «un informe para el
// que entiende las cifras pero también para el que no las entiende». Aquí salen, POR REGLAS, a partir de las cifras del
// propio informe:
//   · el diagnóstico de arriba (cómo va la empresa y por qué) y los tres párrafos de «en pocas palabras»;
//   · para cada bloque (resultados, balance, marcas/locales/plataformas), una o dos frases de qué significa;
//   · «Lo bueno» y «Lo que pesa» de la cuenta de resultados;
//   · los indicadores del balance con su punto y «qué significa»;
//   · las recomendaciones (acciones concretas) y el glosario de los términos que aparecen.
// Nada se escribe a mano ni se inventa: cada frase lleva la cifra que la sostiene, y la cifra está en el informe. Los
// umbrales, en umbrales.ts; las referencias, las de la pantalla Análisis. Puro: se prueba sin base
// (tests/unit/modules/conta/e6pdf/lectura.test.ts).

import { lineaBalance, lineaPyg, resultado, type InformeCliente } from '@/modules/conta/lib/informeCliente'
import { cifra, REFERENCIAS_POR_DEFECTO, type Punto } from '@/modules/conta/lib/analisis'
import { puntoRatio, REFERENCIAS_RATIOS, type FilaRatio } from '@/modules/conta/lib/balanceRatios'
import type { InformePlataformas } from '@/modules/conta/lib/informePlataformas'
import { barrasSaldo, diaDeMes, fraseMinimo, loQueViene, prevision, textoSalida, type Tesoreria } from '@/modules/conta/lib/tesoreria'
import { UMBRALES } from './umbrales'

/** Un trozo de frase: en negrita si `b`. */
export interface Trozo { t: string; b?: boolean }
export type Tono = 'bien' | 'vigilar' | 'delicado'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mesLargo = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1]
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const cent = (n: number) => Math.round(n * 100)
/** «22.621 €», «−37.569 €». */
export const euros0 = (n: number) => `${cifra(n, 0)} €`
/** «45 %» (entero, para la prosa). */
const pc = (n: number) => `${cifra(n, 0)} %`
const lista = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)
/** El % que cambia `a` frente a `b` (en valor absoluto: un gasto que pasa de −100 a −150 crece un 50 %). null sin base. */
export const crece = (a: number, b: number): number | null => (cent(b) === 0 ? null : (Math.abs(a) / Math.abs(b) - 1) * 100)
/** «+97 %» / «×3,9» / «−5 %», para dentro de un paréntesis. */
export function cambio(p: number): string {
  if (p >= 100) return `×${cifra(p / 100 + 1, 1)}`
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${pc(Math.abs(p))}`
}
/**
 * Cuánto más (o menos) es `actual` que `antes`, con su enlace, para «… <esto> octubre del año pasado»: «casi el triple
 * que», «más del doble que», «un 45 % más que», «un 5 % menos que», «casi lo mismo que», «75,8 veces lo de».
 */
export function cuantoMas(actual: number, antes: number): string | null {
  if (cent(antes) <= 0 || cent(actual) < 0) return null
  const r = actual / antes
  if (r >= 4.5) return `${cifra(r, 1)} veces lo de`
  if (r >= 1.9) {
    const k = Math.round(r)
    const nombre = k === 2 ? 'el doble' : k === 3 ? 'el triple' : 'el cuádruple'
    return `${r < k - 0.02 ? `casi ${nombre}` : r > k + 0.1 ? `más ${nombre.replace(/^el /, 'del ')}` : nombre} que`
  }
  if (r >= 1.05) return `un ${pc((r - 1) * 100)} más que`
  if (r > 0.95) return 'casi lo mismo que'
  return `un ${pc((1 - r) * 100)} menos que`
}
/** «ha crecido un 45 %», «casi se ha duplicado», «se ha multiplicado por 3,9», «ha bajado un 5 %» (o en plural). */
export function textoCrece(p: number, plural: boolean): string {
  const ha = plural ? 'han' : 'ha', se = plural ? 'se han' : 'se ha'
  if (p >= 90 && p < 110) return `casi ${se} duplicado`
  if (p >= 110) return `${se} multiplicado por ${cifra(p / 100 + 1, 1)}`
  return p >= 0 ? `${ha} crecido un ${pc(p)}` : `${ha} bajado un ${pc(-p)}`
}

// ── Las cifras que la lectura usa, todas del informe ─────────────────────────────────────────────────────────────────

/** Una partida de gasto de la cuenta de resultados, en positivo (lo que cuesta). */
export interface Partida { id: 'compras' | 'personal' | 'plataformas' | 'alquiler' | 'otros'; nombre: string; anio: number; anioAnterior: number; crece: number | null }

export interface Claves {
  mes: string; mesTexto: string; anioTexto: string; anioAntTexto: string; desdeTexto: string
  ingresosMes: number; ingresosMesAa: number; resMes: number
  ingresosAnio: number; ingresosAnioAnt: number; creceIngresos: number | null
  resAnio: number; resAnioAnt: number
  partidas: Partida[]
  /** El balance a fin de mes (y a la misma fecha del año anterior). */
  activo: number; activoCorriente: number; pasivoCorriente: number; pasivoCorrienteAnt: number; deudaLargo: number; deudaLargoAnt: number
  fondosPropios: number; fondosPropiosAnt: number; capital: number; pasivo: number; activoAnt: number; pasivoAnt: number
  caja: number; cajaAnt: number; gastoMedioMes: number
  liquidez: number | null; liquidezAnt: number | null; fondoManiobra: number | null; fondoManiobraAnt: number | null
  diasPago: number | null; diasCobro: number | null
  /** Las marcas y las plataformas del mes (conta_informe_plataformas), si la base las da. */
  ventasMarcas: number | null; costePlataformas: number | null; promociones: number | null; comision: number | null
  /** El mejor mes del año; el primero en positivo desde… */
  mejorDelAnio: boolean; primeroPositivoDesde: string | null
}

export function claves(inf: InformeCliente, plat: InformePlataformas | null): Claves {
  const l1 = lineaPyg(inf, '1')
  const sub = (c: string) => inf.pyg.subgrupos.find((s) => s.codigo === c)
  const lin = (c: string) => lineaPyg(inf, c)
  const pos = (x: { anio: number; anioAnterior: number } | null | undefined) => ({ anio: -(x?.anio ?? 0), anioAnterior: -(x?.anioAnterior ?? 0) })
  const compras = pos(lin('4')); const personal = pos(lin('6')); const otrosExpl = pos(lin('7'))
  const p623 = pos(sub('623')); const p621 = pos(sub('621'))
  const hayPlat = !!plat && plat.plataformas.length > 0
  const partida = (id: Partida['id'], nombre: string, x: { anio: number; anioAnterior: number }): Partida => ({ id, nombre, ...x, crece: crece(x.anio, x.anioAnterior) })
  const partidas = [
    partida('compras', 'la materia prima', compras),
    partida('personal', 'el personal', personal),
    // La 623 entera: las plataformas y, si los hay, otros servicios (el reparto de Catcher, en Foodint).
    ...(sub('623') ? [partida('plataformas', hayPlat ? (plat!.otros623.length ? 'las plataformas y otros servicios' : 'las plataformas') : 'los servicios profesionales', p623)] : []),
    ...(sub('621') ? [partida('alquiler', 'los alquileres', p621)] : []),
    partida('otros', 'otros gastos', { anio: otrosExpl.anio - (sub('623') ? p623.anio : 0) - (sub('621') ? p621.anio : 0), anioAnterior: otrosExpl.anioAnterior - (sub('623') ? p623.anioAnterior : 0) - (sub('621') ? p621.anioAnterior : 0) }),
  ].filter((p) => cent(p.anio) !== 0 || cent(p.anioAnterior) !== 0)

  const bal = (c: string, k: 'actual' | 'anterior' = 'actual') => lineaBalance(inf, c)?.[k] ?? 0
  const r = inf.ratios
  const serieGastos = inf.serie.filter((s) => s.gastos > 0)
  const gastoMedioMes = serieGastos.length ? serieGastos.reduce((a, s) => a + s.gastos, 0) / serieGastos.length : 0

  // El mejor mes del año y «el primero en positivo desde…».
  const i = inf.serie.findIndex((s) => s.mes === inf.mes)
  const delAnio = inf.serie.filter((s) => s.mes >= inf.periodos.anio.desde.slice(0, 7) && s.mes <= inf.mes)
  const resM = resultado(inf, 'mes')
  const mejorDelAnio = delAnio.length > 1 && delAnio.every((s) => s.mes === inf.mes || s.resultado < resM)
  let primeroPositivoDesde: string | null = null
  if (i > 0 && resM > 0 && inf.serie[i - 1].resultado < 0) {
    const j = [...inf.serie.slice(0, i)].reverse().find((s) => s.resultado > 0)
    if (j) primeroPositivoDesde = mesLargo(j.mes)
  }

  const ventasMarcas = plat && plat.marcas.length ? Math.round(plat.marcas.reduce((a, m) => a + m.ventas, 0) * 100) / 100 : null
  const comision = hayPlat ? Math.round(plat!.plataformas.reduce((a, p) => a + p.comision, 0) * 100) / 100 : null
  const promociones = hayPlat ? Math.round(plat!.plataformas.reduce((a, p) => a + p.promociones, 0) * 100) / 100 : null

  return {
    mes: inf.mes, mesTexto: mesLargo(inf.mes), anioTexto: inf.mes.slice(0, 4), anioAntTexto: inf.periodos.anioAnterior.desde.slice(0, 4),
    desdeTexto: mesLargo(inf.periodos.anio.desde.slice(0, 7)),
    ingresosMes: l1?.mes ?? 0, ingresosMesAa: l1?.mesAnioAnterior ?? 0, resMes: resM,
    ingresosAnio: l1?.anio ?? 0, ingresosAnioAnt: l1?.anioAnterior ?? 0, creceIngresos: l1 ? crece(l1.anio, l1.anioAnterior) : null,
    resAnio: resultado(inf, 'anio'), resAnioAnt: resultado(inf, 'anioAnterior'),
    partidas,
    activo: r.actual.activo, activoCorriente: r.actual.activoCorriente, pasivoCorriente: r.actual.pasivoCorriente, pasivoCorrienteAnt: r.anterior.pasivoCorriente,
    deudaLargo: bal('PNP.B'), deudaLargoAnt: bal('PNP.B', 'anterior'),
    fondosPropios: r.actual.fondosPropios, fondosPropiosAnt: r.anterior.fondosPropios, capital: bal('PNP.A.A1.I'),
    pasivo: r.actual.pasivo, activoAnt: r.anterior.activo, pasivoAnt: r.anterior.pasivo,
    caja: bal('ACT.B.VII'), cajaAnt: bal('ACT.B.VII', 'anterior'), gastoMedioMes,
    liquidez: r.actual.liquidez.valor, liquidezAnt: r.anterior.liquidez.valor, fondoManiobra: r.actual.fondoManiobra.valor, fondoManiobraAnt: r.anterior.fondoManiobra.valor,
    diasPago: r.actual.diasPago.valor, diasCobro: r.actual.diasCobro.valor,
    ventasMarcas, costePlataformas: comision === null ? null : Math.round(((comision ?? 0) + (promociones ?? 0)) * 100) / 100, promociones, comision,
    mejorDelAnio, primeroPositivoDesde,
  }
}

/** ¿El nombre de la partida va en plural? («los alquileres se han…»). */
const PLURAL: Record<Partida['id'], boolean> = { compras: false, personal: false, plataformas: true, alquiler: true, otros: true }

/** Las partidas que crecen más que los ingresos (por encima del umbral), de más a menos. */
export function quePesa(k: Claves): Partida[] {
  if (k.creceIngresos === null) return []
  return k.partidas.filter((p) => p.crece !== null && p.crece > k.creceIngresos! + UMBRALES.puntosPorEncimaDeIngresos)
    .sort((a, b) => (b.crece ?? 0) - (a.crece ?? 0))
}
/** Las partidas que bajan frente al año pasado. */
export const queBaja = (k: Claves): Partida[] => k.partidas.filter((p) => p.crece !== null && p.crece < -UMBRALES.bajaMinima)

const fpNegativos = (k: Claves) => cent(k.fondosPropios) < 0
const bajoMitadCapital = (k: Claves) => k.capital > 0 && k.fondosPropios < k.capital * UMBRALES.mitadDelCapital
const cortoNoLlega = (k: Claves) => k.liquidez !== null && k.liquidez < 1

// ── Portada ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** El diagnóstico de arriba: cómo va la empresa, en una o dos frases, y con qué tono. */
export function diagnostico(k: Claves): { tono: Tono; trozos: Trozo[] } {
  const Mes = cap(k.mesTexto)
  const problemas: Trozo[][] = []
  if (k.resAnio < 0) problemas.push([{ t: 'el año va en pérdidas (' }, { t: euros0(k.resAnio), b: true }, { t: ')' }])
  if (fpNegativos(k)) problemas.push([{ t: 'las pérdidas acumuladas ya se han comido lo que pusieron los socios' }])
  else if (bajoMitadCapital(k)) problemas.push([{ t: 'los fondos propios están por debajo de la mitad del capital' }])
  if (cortoNoLlega(k)) problemas.push([{ t: 'lo que vence en el año supera lo que tiene para pagarlo' }])
  const tono: Tono = fpNegativos(k) || bajoMitadCapital(k) || (k.resAnio < 0 && cortoNoLlega(k)) ? 'delicado' : problemas.length || k.resMes < 0 ? 'vigilar' : 'bien'

  const mes: Trozo[] = k.resMes >= 0
    ? [{ t: `${Mes} ha sido un buen mes (` }, { t: `${euros0(k.resMes)} de beneficio`, b: true }, { t: ')' }]
    : [{ t: `${Mes} cierra en pérdidas (` }, { t: euros0(k.resMes), b: true }, { t: ')' }]
  if (!problemas.length) {
    return { tono, trozos: [...mes, { t: ' y el año va bien: ' }, { t: `${euros0(k.resAnio)} de beneficio`, b: true }, { t: ` de ${k.desdeTexto} a ${k.mesTexto}.` }] }
  }
  const unidos: Trozo[] = []
  problemas.forEach((p, i) => { if (i) unidos.push({ t: i === problemas.length - 1 ? ' y ' : ', ' }); unidos.push(...p) })
  const prioridad: string[] = []
  if (fpNegativos(k) || bajoMitadCapital(k)) prioridad.push('reforzar los fondos propios')
  if (cortoNoLlega(k)) prioridad.push('ordenar los pagos de los próximos meses')
  if (!prioridad.length && k.resAnio < 0) prioridad.push('que los próximos meses sigan como este')
  return {
    tono,
    trozos: [...mes, { t: k.resMes >= 0 ? ', pero ' : ' y ' }, ...unidos, { t: '.' },
      ...(prioridad.length ? [{ t: ` Lo prioritario: ${lista(prioridad)}.` }] : [])],
  }
}

/** Los tres párrafos de «en pocas palabras»: el mes, el año y por qué, y lo más delicado (o lo más sólido) del balance. */
export function parrafosPortada(k: Claves, mirar: number): Trozo[][] {
  const Mes = cap(k.mesTexto)
  const aaTexto = `${k.mesTexto} del año pasado`
  const p1: Trozo[] = []
  if (cent(k.ingresosMes) > 0) {
    const cm = cuantoMas(k.ingresosMes, k.ingresosMesAa)
    p1.push({ t: `${Mes} cierra con ` }, { t: euros0(k.ingresosMes), b: true },
      { t: ` de ingresos${cm ? `, ${cm} ${aaTexto} (${euros0(k.ingresosMesAa)})` : ''}` })
  } else p1.push({ t: `${Mes} cierra sin ingresos apuntados` })
  p1.push(...(k.resMes >= 0 ? [{ t: ', y un ' }, { t: `beneficio de ${euros0(k.resMes)}`, b: true }] : [{ t: ', y unas ' }, { t: `pérdidas de ${euros0(-k.resMes)}`, b: true }]))
  const extra = [k.mejorDelAnio && k.resMes > 0 ? 'el mejor mes del año' : null, k.primeroPositivoDesde ? `el primero en positivo desde ${k.primeroPositivoDesde}` : null].filter((x): x is string => !!x)
  p1.push({ t: extra.length ? `: ${lista(extra)}.` : '.' })

  const p2: Trozo[] = []
  if (k.desdeTexto !== k.mesTexto) {
    const pierde = k.resAnio < 0
    p2.push({ t: pierde && k.resMes >= 0 ? 'Aun así, el año va en pérdidas: ' : pierde ? 'El año va en pérdidas: ' : 'El año va en beneficios: ' },
      { t: `de ${k.desdeTexto} a ${k.mesTexto} la empresa ${pierde ? 'pierde' : 'gana'} ` }, { t: euros0(Math.abs(k.resAnio)), b: true },
      { t: cent(k.resAnioAnt) !== 0 ? ` (el año pasado, en las mismas fechas, ${k.resAnioAnt < 0 ? 'perdía' : 'ganaba'} ${euros0(Math.abs(k.resAnioAnt))}).` : '.' })
    const pesa = quePesa(k)
    if (k.creceIngresos !== null) {
      const ing = `Los ingresos ${textoCrece(k.creceIngresos, true)}`
      if (pesa.length) {
        const ps = pesa.slice(0, 3).map((p) => `${p.nombre} ${textoCrece(p.crece ?? 0, PLURAL[p.id])}`)
        p2.push({ t: ` ${ing}, pero ${lista(ps)}.` })
      } else p2.push({ t: ` ${ing}, y ningún gasto crece más que ellos.` })
    }
  }

  const p3: Trozo[] = []
  if (fpNegativos(k)) {
    p3.push({ t: 'Lo más delicado está en el balance: las pérdidas acumuladas dejan los fondos propios (lo que es de los socios) en ' }, { t: euros0(k.fondosPropios), b: true })
    if (cortoNoLlega(k)) p3.push({ t: ' y las deudas a corto (' }, { t: euros0(k.pasivoCorriente), b: true }, { t: ') superan todo lo que tiene a corto plazo (' }, { t: euros0(k.activoCorriente), b: true }, { t: ').' })
    else p3.push({ t: '.' })
  } else if (cortoNoLlega(k)) {
    p3.push({ t: 'Lo que más hay que vigilar es la caja: las deudas a corto (' }, { t: euros0(k.pasivoCorriente), b: true }, { t: ') superan lo que tiene a corto plazo (' }, { t: euros0(k.activoCorriente), b: true }, { t: ').' })
  } else if (k.liquidez !== null) {
    p3.push({ t: 'El balance está sano: los fondos propios son ' }, { t: euros0(k.fondosPropios), b: true }, { t: ' y lo que tiene a corto (' }, { t: euros0(k.activoCorriente), b: true }, { t: ') cubre las deudas a corto (' }, { t: euros0(k.pasivoCorriente), b: true }, { t: ').' })
  }
  if (mirar) p3.push({ t: `${p3.length ? ' ' : ''}Al final del informe están ` }, { t: `${mirar} ${mirar === 1 ? 'recomendación' : 'recomendaciones'}`, b: true }, { t: ' concretas.' })
  return [p1, p2, p3].filter((p) => p.length)
}

// ── Cuenta de resultados ──────────────────────────────────────────────────────────────────────────────────────────────

/** «De cada 100 € que ingresa…»: el reparto de lo ingresado en el año, en euros de cada 100. */
export function pygEnLlano(k: Claves): Trozo[] {
  if (cent(k.ingresosAnio) <= 0) return [{ t: 'En lo que va de año no hay ingresos apuntados: la cuenta de resultados solo tiene gastos.' }]
  const de100 = (n: number) => (n / k.ingresosAnio) * 100
  const comp = k.partidas.find((p) => p.id === 'compras')?.anio ?? 0
  const pers = k.partidas.find((p) => p.id === 'personal')?.anio ?? 0
  const res = de100(k.resAnio)
  const resto = 100 - de100(comp) - de100(pers) - res
  const t: Trozo[] = [{ t: `De cada 100 € que ha ingresado de ${k.desdeTexto} a ${k.mesTexto}, ` }]
  const partes = [comp > 0 ? `${cifra(de100(comp), 0)} € se van en materia prima` : null, pers > 0 ? `${cifra(de100(pers), 0)} € en personal` : null, `${cifra(resto, 0)} € en el resto de gastos`].filter((x): x is string => !!x)
  t.push({ t: `${lista(partes)}; ` }, res >= 0 ? { t: `quedan ${cifra(res, 0)} € de beneficio.`, b: true } : { t: `faltan ${cifra(-res, 0)} € para cubrirlo todo.`, b: true })
  return t
}

export function loBueno(k: Claves): Trozo[] | null {
  const t: string[] = []
  const baja = queBaja(k)
  if (k.creceIngresos !== null && k.creceIngresos > UMBRALES.bajaMinima) {
    let f = `Los ingresos ${textoCrece(k.creceIngresos, true)}`
    const c = baja.find((p) => p.id === 'compras')
    if (c && cent(k.ingresosAnioAnt) > 0 && cent(k.ingresosAnio) > 0) {
      f += ` y la materia prima baja un ${pc(-(c.crece ?? 0))}: pasa del ${pc((c.anioAnterior / k.ingresosAnioAnt) * 100)} al ${pc((c.anio / k.ingresosAnio) * 100)} de lo ingresado`
    } else if (baja.length) f += ` y ${lista(baja.map((p) => `${p.nombre} baja un ${pc(-(p.crece ?? 0))}`))}`
    t.push(`${f}.`)
  } else if (baja.length) t.push(`${cap(lista(baja.map((p) => `${p.nombre} baja un ${pc(-(p.crece ?? 0))}`)))}.`)
  if (k.resMes > 0 && k.resAnio < 0) t.push(`${cap(k.mesTexto)} demuestra que el negocio puede ganar dinero.`)
  if (k.resAnio > 0 && k.resAnio > k.resAnioAnt) t.push(`El resultado del año (${euros0(k.resAnio)}) mejora el del año pasado (${euros0(k.resAnioAnt)}).`)
  return t.length ? [{ t: t.join(' ') }] : null
}

export function loQuePesa(k: Claves): Trozo[] | null {
  const pesa = quePesa(k)
  if (!pesa.length || cent(k.ingresosAnio) <= 0) return null
  const juntos = (pesa.reduce((a, p) => a + p.anio, 0) / k.ingresosAnio) * 100
  const nombres = pesa.map((p) => `${cap(p.nombre.replace(/^(el|la|los|las) /, ''))} (${cambio(p.crece ?? 0)})`)
  const txt = `${lista(nombres.map((n, i) => (i ? n.charAt(0).toLowerCase() + n.slice(1) : n)))} ${pesa.length === 1 ? 'crece' : 'crecen'} más que los ingresos (${cambio(k.creceIngresos ?? 0)}).`
  return [{ t: `${txt} ${pesa.length === 1 ? 'Se lleva' : 'Juntos se llevan'} el ${pc(juntos)} de lo ingresado en el año.` }]
}

// ── Balance y salud financiera ────────────────────────────────────────────────────────────────────────────────────────

export function balanceEnLlano(k: Claves): Trozo[] {
  const t: Trozo[] = [{ t: 'Lo que la empresa tiene (' }, { t: euros0(k.activo), b: true }, { t: ') se paga con deudas (' }, { t: euros0(k.pasivo), b: true },
    { t: ') y con lo que es de los socios, los fondos propios (' }, { t: euros0(k.fondosPropios), b: true }, { t: ').' }]
  if (fpNegativos(k)) t.push({ t: ' Como los fondos propios son negativos, hoy la empresa debe más de lo que tiene.' })
  else if (k.pasivo > k.fondosPropios) t.push({ t: ' Se financia más con deudas que con dinero de los socios.' })
  else t.push({ t: ' Se financia sobre todo con dinero de los socios.' })
  return t
}

export interface Indicador {
  id: 'liquidez' | 'tesoreria' | 'fondoManiobra' | 'fondosPropios' | 'deudaSobreActivo' | 'caja' | 'diasPago'
  texto: string; unidad: 'veces' | 'euros' | 'pct' | 'dias'
  actual: number | null; anterior: number | null; punto: Punto | null; significa: string
}

const PUNTO_RANGO = (v: number, vig: number, cor: number, alReves = false): Punto =>
  alReves ? (v >= cor ? 'corregir' : v >= vig ? 'vigilar' : 'bien') : (v < cor ? 'corregir' : v < vig ? 'vigilar' : 'bien')

/**
 * Los indicadores de la página de balance (los de la maqueta): liquidez, tesorería inmediata, fondo de maniobra y días de
 * pago salen de los ratios de la pestaña «Balance y ratios» (balanceYRatios, lib/balanceRatios.ts: mismo valor, misma
 * referencia y mismo punto que la pantalla); fondos propios, deudas sobre lo que tiene y caja, de las cifras del balance.
 * Aquí solo se añade «qué significa», en llano.
 */
export function indicadores(k: Claves, ratios: readonly FilaRatio[]): Indicador[] {
  const out: Indicador[] = []
  const de = (id: FilaRatio['id']) => ratios.find((r) => r.id === id) ?? null
  const liq = de('liquidez')
  if (liq && liq.actual.valor !== null) {
    const v = liq.actual.valor
    out.push({ id: 'liquidez', texto: 'Liquidez', unidad: 'veces', actual: v, anterior: liq.anterior.valor, punto: puntoRatio(v, liq.referencia),
      significa: `Por cada euro que debe a corto tiene ${v >= 1 ? `${cifra(v, 2)} € ` : `${cifra(v * 100, 0)} céntimos `}para pagarlo (bien: ${liq.referencia?.texto ?? 'desde 1'}).` })
  }
  const tes = de('tesoreria')
  if (tes && tes.actual.valor !== null) {
    const v = tes.actual.valor
    out.push({ id: 'tesoreria', texto: 'Tesorería inmediata', unidad: 'veces', actual: v, anterior: tes.anterior.valor, punto: puntoRatio(v, tes.referencia),
      significa: `Solo con lo que hay en el banco, por cada euro que debe a corto tiene ${v >= 1 ? `${cifra(v, 2)} €` : `${cifra(v * 100, 0)} céntimos`} (bien: ${tes.referencia?.texto ?? 'desde 0,5'}).` })
  }
  const fm = de('fondoManiobra')
  if (fm && fm.actual.valor !== null) {
    const v = fm.actual.valor
    out.push({ id: 'fondoManiobra', texto: 'Fondo de maniobra', unidad: 'euros', actual: v, anterior: fm.anterior.valor, punto: v < 0 ? 'corregir' : 'bien',
      significa: v < 0 ? 'Lo que falta para cubrir todo lo que vence en el año con lo que tiene a corto.' : 'Lo que sobra tras cubrir todo lo que vence en el año: el colchón del día a día.' })
  }
  {
    const v = k.fondosPropios
    out.push({ id: 'fondosPropios', texto: 'Fondos propios', unidad: 'euros', actual: v, anterior: k.fondosPropiosAnt,
      punto: v < 0 || bajoMitadCapital(k) ? 'corregir' : 'bien',
      significa: v < 0 ? 'Negativos: las pérdidas ya superan el capital y las reservas.'
        : bajoMitadCapital(k) ? `Por debajo de la mitad del capital (${euros0(k.capital)}): la ley obliga a corregirlo.` : 'Lo que es de los socios: el capital, las reservas y los resultados.' })
  }
  if (k.activo > 0) {
    const v = (k.pasivo / k.activo) * 100
    const ant = k.activoAnt > 0 ? (k.pasivoAnt / k.activoAnt) * 100 : null
    out.push({ id: 'deudaSobreActivo', texto: 'Deudas sobre lo que tiene', unidad: 'pct', actual: v, anterior: ant,
      punto: PUNTO_RANGO(v, UMBRALES.deudaSobreActivo.vigilar, UMBRALES.deudaSobreActivo.corregir, true),
      significa: v > 100 ? 'Debe más de lo que vale todo lo que tiene.' : `De cada 100 € que tiene, ${cifra(v, 0)} € son deuda.` })
  }
  {
    const meses = k.gastoMedioMes > 0 ? k.caja / k.gastoMedioMes : null
    const semanas = meses === null ? null : Math.round((meses * 52) / 12)
    const vsAnt = cent(k.cajaAnt) !== 0 || cent(k.caja) !== 0 ? (k.caja > k.cajaAnt ? 'Más dinero en el banco que hace un año' : k.caja < k.cajaAnt ? 'Menos dinero en el banco que hace un año' : 'El mismo dinero en el banco que hace un año') : ''
    const deuda = k.deudaLargo > k.deudaLargoAnt && cent(k.deudaLargoAnt) === 0 && cent(k.deudaLargo) > 0 ? `; a la vez, la deuda a largo ha pasado de 0 a ${euros0(k.deudaLargo)}` : ''
    out.push({ id: 'caja', texto: 'Caja', unidad: 'euros', actual: k.caja, anterior: k.cajaAnt,
      punto: meses === null ? null : PUNTO_RANGO(meses, UMBRALES.cajaMeses.vigilar, UMBRALES.cajaMeses.corregir),
      significa: `${vsAnt}${deuda}.${semanas !== null ? ` Da para ${semanas <= 1 ? 'menos de 2 semanas' : `unas ${semanas} semanas`} de gastos de un mes medio (${euros0(k.gastoMedioMes)}).` : ''}`.replace(/^\.\s*/, '') })
  }
  const dp = de('diasPago')
  if (dp && dp.actual.valor !== null) {
    const v = dp.actual.valor
    out.push({ id: 'diasPago', texto: 'Días de pago a proveedores', unidad: 'dias', actual: v, anterior: dp.anterior.valor, punto: puntoRatio(v, dp.referencia),
      significa: `Tarda ${cifra(v, 0)} días de media en pagar a sus proveedores (lo normal: ${dp.referencia?.texto ?? '30 – 60'} días).` })
  }
  return out
}

export function resumenBalance(k: Claves): Trozo[] {
  const t: string[] = []
  if (cent(k.caja) !== 0 || cent(k.cajaAnt) !== 0) {
    const masCaja = k.caja > k.cajaAnt
    const masDeuda = k.pasivo > k.pasivoAnt
    t.push(`la empresa tiene hoy ${masCaja ? 'más' : 'menos'} caja que hace un año${masDeuda === masCaja ? `, pero también ${masDeuda ? 'más' : 'menos'} deuda` : `, y ${masDeuda ? 'más' : 'menos'} deuda`}`)
  }
  if (fpNegativos(k)) t.push('los fondos propios son negativos')
  else if (bajoMitadCapital(k)) t.push('los fondos propios están por debajo de la mitad del capital')
  else if (cortoNoLlega(k)) t.push('lo que tiene a corto no llega para lo que vence en el año')
  const serio = fpNegativos(k) || bajoMitadCapital(k) || cortoNoLlega(k)
  return [{ t: 'En resumen: ', b: true }, { t: `${lista(t)}. ${serio ? 'Es un punto para revisar con la asesoría.' : 'La estructura es sólida.'}` }]
}

// ── Caja: lo que viene (la previsión de la pestaña «Tesorería», desde hoy) ────────────────────────────────────────────

export interface CajaInforme {
  hoy: string
  llano: Trozo[]
  /** Las salidas con fecha más grandes (las de «Lo que viene» de la pestaña). */
  salidas: { fecha: string; concepto: string; importe: number; estimado: boolean }[]
  minimo: { fecha: string; saldo: number }
  /** Las cuatro cifras de arriba de la pestaña y el saldo previsto de cada semana (13 barras). */
  saldoHoy: number; entra: number; sale: number
  barras: { etiqueta: string; saldo: number; minima: boolean }[]
}

/**
 * La previsión de caja de los próximos 90 días, con las funciones de la pestaña «Tesorería» (lib/tesoreria.ts, #1053):
 * lo que hay hoy en los bancos, lo que se prevé que entre y salga y el punto más bajo con su porqué. Es de HOY, no del
 * mes del informe: lo dice.
 */
export function caja(t: Tesoreria): CajaInforme {
  const p = prevision(t)
  const m = fraseMinimo(p)
  const llano: Trozo[] = [{ t: 'Hoy hay ' }, { t: euros0(p.bancos.saldo), b: true }, { t: ' en los bancos. En los próximos 90 días se prevé que entren unos ' },
    { t: euros0(p.entra), b: true }, { t: ' y salgan unos ' }, { t: euros0(-p.sale), b: true }, { t: '. ' }]
  if (p.minimo.saldo < 0) llano.push({ t: `El momento más justo sería el ${m.dia}, con ` }, { t: euros0(p.minimo.saldo), b: true }, { t: m.resto })
  else llano.push({ t: `El momento más justo sería el ${m.dia}, con ` }, { t: euros0(p.minimo.saldo), b: true }, { t: `: la previsión no baja de cero${m.resto === '.' ? '.' : m.resto.replace(/^:/, ', por')}` })
  return {
    hoy: t.hoy, llano,
    salidas: loQueViene(t, 5).map((s) => ({ fecha: s.fecha, concepto: textoSalida(s), importe: s.importe, estimado: s.estimado })),
    minimo: { fecha: p.minimo.fecha, saldo: p.minimo.saldo },
    saldoHoy: p.bancos.saldo, entra: p.entra, sale: p.sale,
    barras: barrasSaldo(p, t.hoy).map((b) => ({ etiqueta: b.etiqueta, saldo: b.saldo, minima: b.minima })),
  }
}

// ── Marcas, locales y plataformas ─────────────────────────────────────────────────────────────────────────────────────

export function marcasEnLlano(k: Claves, locales: { nombre: string; resultado: number; sinPersonal: boolean }[], localTexto: string): Trozo[] {
  const t: Trozo[] = []
  if (k.ventasMarcas !== null && k.costePlataformas !== null && k.ventasMarcas > 0) {
    t.push({ t: `Las marcas venden ` }, { t: euros0(k.ventasMarcas), b: true }, { t: ` en ${k.mesTexto}, y las plataformas se quedan ` }, { t: euros0(k.costePlataformas), b: true },
      { t: ` en comisiones y promociones: el ` }, { t: `${pc((k.costePlataformas / k.ventasMarcas) * 100)} de lo que venden`, b: true }, { t: '.' })
  }
  const asignados = locales.filter((l) => l.nombre)
  if (asignados.length > 1) {
    const mejor = [...asignados].sort((a, b) => b.resultado - a.resultado)[0]
    t.push({ t: `${t.length ? ' ' : ''}Por ${localTexto}, el que más deja es ${mejor.nombre} (` }, { t: euros0(mejor.resultado), b: true },
      { t: mejor.sinPersonal ? '), aunque no tiene personal apuntado y su resultado real es menor.' : ').' })
  }
  return t
}

// ── Recomendaciones ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface Recomendacion { id: string; tono: 'delicado' | 'vigilar'; fuerte: string; resto: Trozo[] }

/** Lo que el asesor recomienda revisar, por reglas: cada una con la cifra que la dispara. De más a menos urgente. */
export function recomendaciones(k: Claves, plat: InformePlataformas | null, cj: CajaInforme | null = null): Recomendacion[] {
  const out: Recomendacion[] = []
  if (cj && cj.minimo.saldo < 0) {
    out.push({ id: 'cajaNegativa', tono: 'delicado', fuerte: `Prever el ${diaDeMes(cj.minimo.fecha)}.`,
      resto: [{ t: 'Con lo que se prevé que entre y salga, el banco bajaría a ' }, { t: euros0(cj.minimo.saldo), b: true },
        { t: ' ese día. Conviene adelantar cobros, mover pagos que se puedan mover o tener preparada una póliza antes de llegar a esa fecha.' }] })
  }
  if (fpNegativos(k) || bajoMitadCapital(k)) {
    out.push({ id: 'fondosPropios', tono: 'delicado', fuerte: 'Reforzar los fondos propios.',
      resto: [{ t: 'Están en ' }, { t: euros0(k.fondosPropios), b: true }, { t: `, por debajo de la mitad del capital (${euros0(k.capital * UMBRALES.mitadDelCapital)}). Si las cuentas del año lo confirman, la ley lo considera causa de disolución: conviene hablar ya con la asesoría de cómo corregirlo (aportación de los socios, préstamo participativo, convertir en capital deudas con socios).` }] })
  }
  if (cortoNoLlega(k)) {
    out.push({ id: 'liquidez', tono: 'delicado', fuerte: 'Planificar la caja de los próximos meses.',
      resto: [{ t: 'Lo que vence en el año (' }, { t: euros0(k.pasivoCorriente), b: true }, { t: ') supera lo que tiene a corto (' }, { t: euros0(k.activoCorriente), b: true },
        { t: '). Ordenar los pagos por fecha, ver qué deudas a corto se pueden pasar a largo y no comprometer pagos nuevos sin mirar la previsión.' }] })
  }
  const pesa = quePesa(k)
  const pers = pesa.find((p) => p.id === 'personal')
  if (pers) {
    out.push({ id: 'personal', tono: 'vigilar', fuerte: 'Ajustar el personal a las ventas.',
      resto: [{ t: 'El personal crece un ' }, { t: pc(pers.crece ?? 0), b: true }, { t: ` en el año y los ingresos un ${pc(k.creceIngresos ?? 0)}. Revisar turnos y horas de cada local frente a lo que vende en cada franja.` }] })
  }
  if (k.ventasMarcas !== null && k.costePlataformas !== null && k.ventasMarcas > 0) {
    const sobre = (k.costePlataformas / k.ventasMarcas) * 100
    if (sobre > UMBRALES.plataformasSobreVentas) {
      const peores = (plat?.plataformas ?? []).filter((p) => p.comision > 0 && (p.promociones / p.comision) * 100 > UMBRALES.promocionesSobreComision).map((p) => p.nombre)
      out.push({ id: 'plataformas', tono: 'vigilar', fuerte: 'Revisar lo que cuestan las plataformas.',
        resto: [{ t: 'Comisiones y promociones se llevan el ' }, { t: `${pc(sobre)} de lo que venden las marcas`, b: true }, { t: ` (${euros0(k.costePlataformas)} en ${k.mesTexto}).` },
          ...(peores.length && k.promociones ? [{ t: ` Las promociones (${euros0(k.promociones)}) pesan más de la mitad de la comisión en ${lista(peores)}: medir si traen pedidos que compensen.` }] : []),
          { t: ' Subir precios en plataforma o empujar la venta directa mejora el margen sin vender más.' }] })
    }
  }
  const alq = pesa.find((p) => p.id === 'alquiler')
  if (alq && cent(k.ingresosAnio) > 0 && (alq.anio / k.ingresosAnio) * 100 > (REFERENCIAS_POR_DEFECTO.alquiler.hasta ?? 100)) {
    out.push({ id: 'alquiler', tono: 'vigilar', fuerte: 'Mirar el peso de los alquileres.', resto: [{ t: 'Se llevan el ' }, { t: pc((alq.anio / k.ingresosAnio) * 100), b: true }, { t: ` de lo ingresado (referencia: hasta ${REFERENCIAS_POR_DEFECTO.alquiler.hasta} %).` }] })
  }
  if (k.diasPago !== null && REFERENCIAS_RATIOS.diasPago?.hasta !== undefined && k.diasPago > REFERENCIAS_RATIOS.diasPago.hasta) {
    out.push({ id: 'diasPago', tono: 'vigilar', fuerte: 'Cuidar a los proveedores.',
      resto: [{ t: 'Les paga a ' }, { t: `${cifra(k.diasPago, 0)} días`, b: true }, { t: ` de media (lo normal: ${REFERENCIAS_RATIOS.diasPago.texto}). Es financiación sin coste, pero si se alarga más pueden cortar el servicio o subir precios: acordar plazos por escrito con los principales.` }] })
  }
  const compras = k.partidas.find((p) => p.id === 'compras')
  if (compras && cent(k.ingresosAnio) > 0) {
    const mp = (compras.anio / k.ingresosAnio) * 100
    const hasta = REFERENCIAS_POR_DEFECTO.materiaPrima.hasta
    if (mp > hasta + 2) out.push({ id: 'materiaPrima', tono: 'vigilar', fuerte: 'Revisar escandallos y precios.', resto: [{ t: 'La materia prima se lleva el ' }, { t: pc(mp), b: true }, { t: ` de lo ingresado (referencia: hasta ${hasta} %).` }] })
  }
  return out.sort((a, b) => (a.tono === b.tono ? 0 : a.tono === 'delicado' ? -1 : 1))
}

// ── Glosario ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Los términos que el informe puede usar, con su explicación llana. Sale solo lo que aparece. */
export const GLOSARIO: readonly { termino: string; buscar: RegExp; definicion: string }[] = [
  { termino: 'Fondos propios', buscar: /fondos propios/i, definicion: 'Lo que es de los socios: el capital que pusieron, las reservas y los beneficios o pérdidas acumulados.' },
  { termino: 'Liquidez', buscar: /\bliquidez\b/i, definicion: 'Lo que tiene a corto (banco, lo que le deben, existencias) dividido entre lo que debe pagar en el año. Por debajo de 1 no llega.' },
  { termino: 'Fondo de maniobra', buscar: /fondo de maniobra/i, definicion: 'Lo que tiene a corto menos lo que debe a corto. Negativo: falta dinero para cubrir lo que vence en el año.' },
  { termino: 'A corto / a largo', buscar: /a corto|a largo/i, definicion: 'A corto: lo que se cobra o se paga en menos de un año. A largo: lo que va más allá.' },
  { termino: 'Activo / pasivo', buscar: /\bactivo\b|\bpasivo\b/i, definicion: 'Activo: todo lo que la empresa tiene. Pasivo: todo lo que debe.' },
  { termino: 'Amortización', buscar: /amortizaci/i, definicion: 'El gasto que reparte en varios años lo que costó una máquina, una obra o una aplicación.' },
  { termino: 'Promociones', buscar: /promociones/i, definicion: 'Los descuentos que la empresa paga en las plataformas (2x1, envío gratis…): se restan de lo vendido.' },
  { termino: 'Causa de disolución', buscar: /causa de disolución/i, definicion: 'Si las pérdidas dejan los fondos propios por debajo de la mitad del capital, la ley (art. 363 de la Ley de Sociedades de Capital) obliga a los administradores a corregirlo o a proponer la disolución.' },
  { termino: 'Común (sin repartir)', buscar: /común \(sin repartir/i, definicion: 'Ingresos y gastos que no se han asignado a ningún local: hasta que se repartan, los resultados por local no son completos.' },
]

export function glosario(textos: readonly string[]): { termino: string; definicion: string }[] {
  const todo = textos.join(' \n ')
  return GLOSARIO.filter((g) => g.buscar.test(todo)).map(({ termino, definicion }) => ({ termino, definicion }))
}
