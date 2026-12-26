// Conjunta o individual (arts. 82–84): calcula cada declaración individual
// de la unidad familiar y la conjunta, y propone la que sale mejor.
//
// La fuente es lo de cada miembro por separado (sus casillas y sus datos) y
// la familia de la unidad una sola vez. La conjunta se arma sumando las
// rentas de los miembros (art. 84.1: los importes y límites de la ley se
// aplican una vez, sin multiplicar por miembros: 2.000 € de otros gastos y
// la reducción del art. 20 sobre la suma de los rendimientos del trabajo),
// con los límites de previsión social de cada partícipe (art. 84.2.2.º) y el
// mínimo por edad de cada cónyuge (art. 84.2.3.º).

import { soloPorEdad } from './deduccionesMadrid'
import { calcular, type Casillas, type ConDiscapacidad, type Datos, type Prevision, type Resultado } from './calcular'
import type { Parametros } from './parametros2025'

/** Lo propio de cada miembro: sus casillas y sus datos, sin la familia ni la modalidad. */
export interface Miembro {
  entrada: Casillas
  datos: Omit<Datos, 'conjunta' | 'edadConyuge' | 'discapacidadConyuge' | 'descendientes' | 'ascendientes'>
}

/**
 * Un descendiente o ascendiente de la unidad: de quién es (de los dos, o de
 * uno: 0 = primer miembro, 1 = segundo) y la parte que le toca a la unidad
 * (0,5 si se reparte con alguien de fuera, como el otro progenitor).
 */
export interface Familiar extends ConDiscapacidad {
  edad: number
  de: 'ambos' | 0 | 1
  parte?: number
  /** AAAA-MM-DD. */
  nacimiento?: string
}

export interface Unidad {
  /** Uno (monoparental) o dos (matrimonio). */
  miembros: [Miembro] | [Miembro, Miembro]
  descendientes?: Familiar[]
  ascendientes?: Familiar[]
}

export interface Comparacion {
  individuales: Resultado[]
  conjunta?: Resultado
  /** Por qué no hay conjunta, si no la hay. */
  sinConjunta?: string
  /** Suma de los resultados (0670) de las individuales: positivo a pagar, negativo a devolver. */
  totalIndividual: number
  totalConjunta?: number
  mejor: 'individual' | 'conjunta'
  /** Lo que se ahorra con la mejor frente a la otra, en céntimos. */
  ahorro: number
}

const ACTIVIDAD = (k: string) => {
  const n = Number(k)
  return n >= 165 && n <= 236
}
const hayActividad = (c: Casillas) => Object.entries(c).some(([k, x]) => ACTIVIDAD(k) && x !== 0)

type DelMinimo = NonNullable<Datos['descendientes']>[number]
const suGrado = (f: Familiar): ConDiscapacidad => (f.grado ? { grado: f.grado, ...(f.ayuda ? { ayuda: true } : {}) } : {})

const suFecha = (f: Familiar) => (f.nacimiento ? { nacimiento: f.nacimiento } : {})

/** La familia que le toca a un miembro en su individual. */
function familiaDe(lista: Familiar[] | undefined, i: number): DelMinimo[] | undefined {
  const r = (lista ?? [])
    .filter((f) => f.de === 'ambos' || f.de === i)
    .map((f) => ({ edad: f.edad, parte: (f.parte ?? 1) * (f.de === 'ambos' ? 0.5 : 1), ...suFecha(f), ...suGrado(f) }))
  return r.length ? r : undefined
}

/** La familia entera, para la conjunta. */
function familiaUnidad(lista: Familiar[] | undefined): DelMinimo[] | undefined {
  const r = (lista ?? []).map((f) => ({ edad: f.edad, parte: f.parte ?? 1, ...suFecha(f), ...suGrado(f) }))
  return r.length ? r : undefined
}

/** Las ganancias que no vienen de una venta, sumadas: el juego de los dos se junta antes de restar lo perdido (art. 84). */
function juntaGanancias(ms: readonly Miembro[]): Datos['otrasGanancias'] {
  const l = ms.flatMap((m) => m.datos.otrasGanancias ?? [])
  if (!l.length) return undefined
  const j = l.flatMap((x) => x.juego ?? []), de = (k: 'ganado' | 'perdido') => j.reduce((a, x) => a + x[k], 0)
  return { ...(j.length ? { juego: { ganado: de('ganado'), perdido: de('perdido') } } : {}), demas: l.reduce((a, x) => a + (x.demas ?? 0), 0), perdidas: l.reduce((a, x) => a + (x.perdidas ?? 0), 0) }
}

/** Objetos de importes (deducciones estatales, rentas de Ceuta…), sumados clave a clave: los límites son los mismos que en la individual (art. 84.1). */
function sumaObjetos<T extends object>(xs: (T | undefined)[]): T | undefined {
  const l = xs.filter((x): x is T => !!x)
  if (!l.length) return undefined
  const r: Record<string, unknown> = {}
  for (const x of l) for (const [k, y] of Object.entries(x)) r[k] = typeof y === 'number' ? ((r[k] as number | undefined) ?? 0) + y : y
  return r as T
}

/** Las de Madrid en la conjunta: cada uno las suyas según su edad, listas seguidas e importes sumados, y nadie más en la unidad con bases aparte. */
function madridDe(ms: readonly Miembro[]): Datos['deduccionesMadrid'] {
  const l = ms.flatMap((m) => (m.datos.deduccionesMadrid ? [soloPorEdad(m.datos.deduccionesMadrid, m.datos.edad)] : []))
  if (!l.length) return undefined
  const empleada = l.flatMap((x) => x.empleadaDeHogar ?? []), unidad = l.find((x) => x.unidad)?.unidad
  const r: Record<string, unknown> = { ...sumaObjetos(l) }
  for (const x of l) for (const [k, y] of Object.entries(x)) if (Array.isArray(y)) r[k] = l.flatMap((z) => (z as Record<string, unknown[] | undefined>)[k] ?? [])
  if (empleada.length) r.empleadaDeHogar = { cuotas: empleada.reduce((a, x) => a + x.cuotas, 0), numerosa: empleada.some((x) => x.numerosa) }
  if (unidad) r.unidad = { miembros: unidad.miembros, otrasBases: 0 }
  // En la suya cada uno puso las bases del otro y de los hijos; en la conjunta van todas en la base de los dos.
  if (r.dosDescendientes) r.dosDescendientes = { otrasBases: 0 }
  return r as Datos['deduccionesMadrid']
}

/**
 * Las de su comunidad en la conjunta: los importes se suman; lo que es de la familia (cuántos acogidos, un sí o un porcentaje, siempre por debajo
 * de 1 €) es lo mismo en las dos y va una vez. Las bases del otro ya están en la suya.
 */
function comunidadDe(ms: readonly Miembro[]): Datos['deduccionesComunidad'] {
  const l = ms.flatMap((m) => m.datos.deduccionesComunidad ?? [])
  if (!l.length) return undefined
  const propias: Record<string, number> = {}
  for (const x of l) for (const [k, y] of Object.entries(x.propias)) propias[k] = y <= 100 ? Math.max(propias[k] ?? 0, y) : (propias[k] ?? 0) + y
  const alquiler = l.reduce((a, x) => a + (x.alquiler ?? 0), 0), numerosa = l.find((x) => x.numerosa)?.numerosa, soloConDosHijos = l.some((x) => x.soloConDosHijos)
  return { propias, ...(alquiler ? { alquiler } : {}), ...(numerosa ? { numerosa } : {}), ...(soloConDosHijos ? { soloConDosHijos } : {}), otrasBases: 0 }
}

/** Datos de la individual de un miembro. */
export function datosIndividual(u: Unidad, i: number): Datos {
  return {
    ...u.miembros[i].datos,
    descendientes: familiaDe(u.descendientes, i),
    ascendientes: familiaDe(u.ascendientes, i),
  }
}

/**
 * La conjunta de la unidad, o el motivo por el que no se puede hacer. Las
 * casillas de los miembros se suman; las listas (inmuebles, transmisiones,
 * viviendas, hijos para la maternidad) se juntan.
 */
export function armarConjunta(u: Unidad, p: Parametros): { entrada: Casillas; datos: Datos } | { sinConjunta: string } {
  const ms = u.miembros
  if (ms.length === 1) {
    // Monoparental (art. 82.1.2.ª): con hijos menores que conviven.
    if (!(u.descendientes ?? []).some((d) => d.edad < 18)) return { sinConjunta: 'Sin hijos menores no hay unidad familiar monoparental' }
  }
  const conActividad = ms.filter((m) => hayActividad(m.entrada) || m.datos.actividades?.length)
  const zonas = new Set(ms.flatMap((m) => m.datos.ceutaMelilla?.zona ?? []))
  if (zonas.size > 1) return { sinConjunta: 'Uno tiene rentas de Ceuta o Melilla y el otro de La Palma: esa conjunta se hace a mano' }
  const enCeuta = conActividad.filter((m) => m.datos.actividadEnCeuta).length
  if (enCeuta && enCeuta < conActividad.length) return { sinConjunta: 'Solo uno tiene la actividad en Ceuta, y los gastos de difícil justificación son distintos: esa conjunta se hace a mano' }

  // Las rentas se suman, salvo las actividades: la primera que haya va en las
  // casillas de la conjunta y las demás como actividades aparte, cada una con
  // su titular (la difícil justificación tiene tope por contribuyente).
  const principal = ms.findIndex((m) => hayActividad(m.entrada))
  const entrada: Casillas = {}
  const actividades: NonNullable<Datos['actividades']> = []
  ms.forEach((m, i) => {
    const suyas: Casillas = {}
    for (const [k, x] of Object.entries(m.entrada)) {
      if (ACTIVIDAD(k) && i !== principal) suyas[k] = x
      else entrada[k] = (entrada[k] ?? 0) + x
    }
    if (i !== principal && hayActividad(suyas)) actividades.push({ casillas: suyas, inicio: m.datos.inicioActividad, titular: i, modalidad: m.datos.modalidad ?? 'simplificada' })
    for (const a of m.datos.actividades ?? []) actividades.push({ ...a, titular: i, modalidad: a.modalidad ?? m.datos.modalidad ?? 'simplificada' })
  })

  const junta = <T>(f: (d: Miembro['datos']) => T[] | undefined): T[] | undefined => {
    const r = ms.flatMap((m) => f(m.datos) ?? [])
    return r.length ? r : undefined
  }
  // Previsión social: cada partícipe con sus límites y sus propios rendimientos.
  const prevision: Prevision[] = []
  ms.forEach((m, i) => {
    const ps = m.datos.previsionSocial
    if (!ps) return
    const r = calcular(m.entrada, datosIndividual(u, i), p)
    const rendimientos = Math.max(0, r.casillas['0022'] ?? 0) + Math.max(0, r.rendimientoActividades ?? 0)
    for (const a of Array.isArray(ps) ? ps : [ps]) prevision.push({ ...a, rendimientos: a.rendimientos ?? rendimientos, titular: i })
  })
  const arrastresConjunta = ms.flatMap((m, i) => (m.datos.arrastres ?? []).map((x) => ({ ...x, titular: i })))
  const act = ms[principal]?.datos ?? conActividad[0]?.datos ?? ms[0].datos
  const datos: Datos = {
    edad: ms[0].datos.edad,
    edadConyuge: ms[1]?.datos.edad,
    discapacidad: ms[0].datos.discapacidad,
    discapacidadConyuge: ms[1]?.datos.discapacidad,
    ccaa: ms[0].datos.ccaa,
    conjunta: ms.length === 2 ? 'matrimonio' : 'monoparental',
    inicioActividad: principal >= 0 ? act.inicioActividad : undefined,
    modalidad: act.modalidad,
    actividades: actividades.length ? actividades : undefined,
    titularActividad: principal >= 0 ? principal : undefined,
    descendientes: familiaUnidad(u.descendientes),
    ascendientes: familiaUnidad(u.ascendientes),
    modulos: ms.flatMap((m, i) => (m.datos.modulos ?? []).map((a) => ({ ...a, titular: i }))),
    agrarias: ms.flatMap((m, i) => (m.datos.agrarias ?? []).map((a) => ({ ...a, titular: i }))),
    // Con un sueldo de cualquiera de los dos, la conjunta mira la deducción de los sueldos bajos.
    sinSueldo: ms.some((m) => m.datos.sinSueldo) && !ms.some((m) => !m.datos.sinSueldo && ((m.entrada['0003'] ?? 0) || (m.entrada['0004'] ?? 0))) || undefined,
    actividadEnCeuta: enCeuta > 0 || undefined,
    deduccionesMadrid: madridDe(ms),
    deduccionesComunidad: comunidadDe(ms),
    deduccionesEstatales: sumaObjetos(ms.map((m) => m.datos.deduccionesEstatales)),
    ceutaMelilla: sumaObjetos(ms.map((m) => m.datos.ceutaMelilla)),
    maternidad: junta((d) => d.maternidad),
    aCargo: junta((d) => d.aCargo),
    otrasGanancias: juntaGanancias(ms),
    inmueblesImputados: junta((d) => d.inmueblesImputados),
    inmueblesAlquilados: junta((d) => d.inmueblesAlquilados),
    transmisiones: junta((d) => d.transmisiones),
    viviendaHabitual: junta((d) => d.viviendaHabitual),
    previsionSocial: prevision.length ? prevision : undefined,
    // Los pendientes de los dos, cada uno con su titular (art. 84): se aplican juntos por antigüedad.
    arrastres: arrastresConjunta.length ? arrastresConjunta : undefined,
  }
  return { entrada, datos }
}

/** Calcula las individuales y la conjunta, y dice cuál sale mejor. */
export function compararTributacion(u: Unidad, p: Parametros): Comparacion {
  const individuales = u.miembros.map((m, i) => calcular(m.entrada, datosIndividual(u, i), p))
  const totalIndividual = individuales.reduce((a, r) => a + (r.casillas['0670'] ?? 0), 0)
  const armada = armarConjunta(u, p)
  if ('sinConjunta' in armada) {
    return { individuales, sinConjunta: armada.sinConjunta, totalIndividual, mejor: 'individual', ahorro: 0 }
  }
  const conjunta = calcular(armada.entrada, armada.datos, p)
  const totalConjunta = conjunta.casillas['0670'] ?? 0
  // A igualdad, individual: no ata a la responsabilidad solidaria de la conjunta.
  const mejor = totalConjunta < totalIndividual ? 'conjunta' : 'individual'
  return { individuales, conjunta, totalIndividual, totalConjunta, mejor, ahorro: Math.abs(totalIndividual - totalConjunta) }
}
