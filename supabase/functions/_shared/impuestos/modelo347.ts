// supabase/functions/_shared/impuestos/modelo347.ts
//
// ANU1d · EL FICHERO DEL 347 (declaración anual de operaciones con terceras personas)
// Y SU COMPROBACIÓN. Diseño: Orden EHA/3012/2008, anexo II, con los cambios de la Orden
// HAC/1431/2025 (docs/conta/fuentes/textos/orden-modelo-347.txt, «A. TIPO DE REGISTRO 1» y
// «B. TIPO DE REGISTRO 2: REGISTRO DE DECLARADO»).
//
// Núcleo puro: sin red, sin base, sin Deno ni Node.
//
// A diferencia del 190, del 180 y del 390, el texto de la orden no trae el diseño en una tabla
// que una máquina pueda leer: las posiciones salen de sus apartados (cada campo dice «NNN-MMM»),
// y están UNA vez aquí, en CAMPOS_1 y CAMPOS_2. La prueba
// (tests/conta/impuestos/modelo347.test.ts) las contrasta con las que el texto da explícitas; el resto (no confirmadas por el texto) se dicen en el PR.
//
// Reglas generales de la orden: registros de 500 posiciones; primero el tipo 1 (uno solo) y
// después un tipo 2 por declarado; numéricos a la derecha y a ceros; alfanuméricos a la
// izquierda, a blancos, en mayúsculas y sin acentos (la Ñ y la Ç sí, en ISO-8859-1); NIF a la
// derecha con ceros; importes positivos con signo aparte («N» si es negativo).
//
// Lo que se genera: el registro de declarante y un registro de declarado por tercero y clave
// (A compras, B ventas). NO se generan registros de inmueble: solo los presenta quien alquila
// locales a otros (arrendador), y Sumied solo conoce los locales que la empresa paga.

import { alfanumerico, nif, nifValido, SALTO } from './modelo190.ts'

export { alfanumerico, nif, SALTO }

export const LONGITUD_347 = 500

/** Un campo: de la posición `desde` a `hasta` (la 1.ª es la 1). */
export interface Campo347 { nombre: string; desde: number; hasta: number }

const c = (nombre: string, desde: number, hasta: number): Campo347 => ({ nombre, desde, hasta })

/** Registro tipo 1 (declarante). Lo que no se nombra va a blancos (reservado) hasta la 500. */
export const CAMPOS_1: readonly Campo347[] = [
  c('tipo', 1, 1), c('modelo', 2, 4), c('ejercicio', 5, 8), c('nif', 9, 17), c('nombre', 18, 57),
  c('soporte', 58, 58), c('telefono', 59, 67), c('contacto', 68, 107), c('numero', 108, 120),
  c('complementaria', 121, 121), c('sustitutiva', 122, 122), c('numeroAnterior', 123, 135),
  c('totalPersonas', 136, 144), c('signoImporte', 145, 145), c('importe', 146, 160),
  c('totalInmuebles', 161, 169), c('signoArrendamientos', 170, 170), c('importeArrendamientos', 171, 185),
  c('reservado', 186, 487), c('sello', 488, 500),
]

/** Registro tipo 2, de declarado. */
export const CAMPOS_2: readonly Campo347[] = [
  c('tipo', 1, 1), c('modelo', 2, 4), c('ejercicio', 5, 8), c('nifDeclarante', 9, 17), c('nif', 18, 26),
  c('nifRepresentante', 27, 35), c('nombre', 36, 75), c('hoja', 76, 76), c('provincia', 77, 78), c('pais', 79, 80),
  c('blanco', 81, 81), c('clave', 82, 82), c('signo', 83, 83), c('importe', 84, 98), c('seguro', 99, 99),
  c('arrendamiento', 100, 100), c('metalico', 101, 115), c('signoInmuebles', 116, 116), c('importeInmuebles', 117, 131),
  c('ejercicioMetalico', 132, 135),
  c('signoT1', 136, 136), c('t1', 137, 151), c('signoInmueblesT1', 152, 152), c('inmueblesT1', 153, 167),
  c('signoT2', 168, 168), c('t2', 169, 183), c('signoInmueblesT2', 184, 184), c('inmueblesT2', 185, 199),
  c('signoT3', 200, 200), c('t3', 201, 215), c('signoInmueblesT3', 216, 216), c('inmueblesT3', 217, 231),
  c('signoT4', 232, 232), c('t4', 233, 247), c('signoInmueblesT4', 248, 248), c('inmueblesT4', 249, 263),
  c('paisComunitario', 264, 265), c('nifComunitario', 266, 280), c('criterioCaja', 281, 281), c('inversionSujetoPasivo', 282, 282),
  c('depositoAduanero', 283, 283), c('signoCriterioCaja', 284, 284), c('importeCriterioCaja', 285, 299), c('reservado', 300, 500),
]

export interface Declarado347 {
  nif: string
  nombre: string
  /** Código de provincia, dos cifras (01–52). */
  provincia: string
  clave: 'A' | 'B'
  importe: number
  t1: number; t2: number; t3: number; t4: number
  /** El tercero es el arrendador de un local de negocio de la empresa y todo lo declarado es el alquiler. */
  arrendamiento?: boolean
  /** Lo cobrado en metálico de más de 6.000 € (solo ventas). */
  metalico?: number | null
}

export interface Datos347 {
  ejercicio: number
  nif: string
  /** Persona física: «primer apellido, segundo apellido y nombre», sin coma. */
  nombre: string
  /** 13 cifras que empiezan por 347. */
  numero: string
  contacto: { telefono: string; nombre: string }
  declarados: Declarado347[]
}

export class FicheroNoVale347 extends Error {
  readonly fallos: string[]
  constructor(fallos: string[]) {
    super(fallos.length === 1 ? fallos[0] : `El fichero del 347 no vale: ${fallos.length} cosas no cuadran. ${fallos.slice(0, 3).join(' ')}`)
    this.name = 'FicheroNoVale347'
    this.fallos = fallos
  }
}

/** Euros → céntimos enteros. */
const cent = (euros: number) => Math.round(euros * 100)

/** Un importe: signo («N» o blanco) y 15 cifras sin coma. */
function conSigno(euros: number): { signo: string; cifras: string } {
  const x = cent(euros)
  const cifras = String(Math.abs(x))
  if (cifras.length > 15) throw new FicheroNoVale347([`El importe ${euros} no cabe en 15 posiciones.`])
  return { signo: x < 0 ? 'N' : ' ', cifras: cifras.padStart(15, '0') }
}

class Registro {
  private r = new Array<string>(LONGITUD_347).fill(' ')
  constructor(private readonly campos: readonly Campo347[]) {}
  poner(nombre: string, valor: string) {
    const f = this.campos.find((x) => x.nombre === nombre)
    if (!f) throw new FicheroNoVale347([`El diseño del 347 no tiene el campo «${nombre}».`])
    const lon = f.hasta - f.desde + 1
    if (valor.length !== lon) throw new FicheroNoVale347([`El campo «${nombre}» mide ${valor.length} y tiene que medir ${lon}.`])
    for (let i = 0; i < lon; i++) this.r[f.desde - 1 + i] = valor[i]
  }
  ceros(...nombres: string[]) {
    for (const n of nombres) {
      const f = this.campos.find((x) => x.nombre === n)
      if (!f) throw new FicheroNoVale347([`El diseño del 347 no tiene el campo «${n}».`])
      this.poner(n, '0'.repeat(f.hasta - f.desde + 1))
    }
  }
  texto() { return this.r.join('') }
}

const tel = (v: string) => { const s = v.replace(/\D/g, '').slice(-9); return s.padStart(9, '0') }

/** El registro de declarante. */
function registro1(d: Datos347, n: { personas: number; total: number }): string {
  const r = new Registro(CAMPOS_1)
  r.poner('tipo', '1'); r.poner('modelo', '347'); r.poner('ejercicio', String(d.ejercicio)); r.poner('nif', nif(d.nif))
  r.poner('nombre', alfanumerico(d.nombre, 40)); r.poner('soporte', 'T')
  r.poner('telefono', tel(d.contacto.telefono)); r.poner('contacto', alfanumerico(d.contacto.nombre, 40))
  r.poner('numero', d.numero)
  r.ceros('numeroAnterior', 'totalInmuebles', 'importeArrendamientos')
  r.poner('totalPersonas', String(n.personas).padStart(9, '0'))
  const t = conSigno(n.total)
  r.poner('signoImporte', t.signo); r.poner('importe', t.cifras)
  return r.texto()
}

/** El registro de un declarado. */
function registro2(d: Datos347, p: Declarado347): string {
  const r = new Registro(CAMPOS_2)
  r.poner('tipo', '2'); r.poner('modelo', '347'); r.poner('ejercicio', String(d.ejercicio)); r.poner('nifDeclarante', nif(d.nif))
  r.poner('nif', nif(p.nif)); r.poner('nombre', alfanumerico(p.nombre, 40)); r.poner('hoja', 'D')
  r.poner('provincia', p.provincia); r.poner('clave', p.clave)
  const a = conSigno(p.importe); r.poner('signo', a.signo); r.poner('importe', a.cifras)
  if (p.arrendamiento) r.poner('arrendamiento', 'X')
  const met = p.metalico ?? 0
  r.ceros('metalico', 'importeInmuebles', 'inmueblesT1', 'inmueblesT2', 'inmueblesT3', 'inmueblesT4', 'importeCriterioCaja', 'ejercicioMetalico')
  if (met > 0) { r.poner('metalico', conSigno(met).cifras); r.poner('ejercicioMetalico', String(d.ejercicio)) }
  ;([['T1', p.t1], ['T2', p.t2], ['T3', p.t3], ['T4', p.t4]] as const).forEach(([k, v]) => {
    const x = conSigno(v)
    r.poner(`signo${k}`, x.signo); r.poner(k.toLowerCase(), x.cifras)
  })
  return r.texto()
}

export function validarEntrada347(d: Datos347): string[] {
  const f: string[] = []
  if (!Number.isInteger(d.ejercicio) || d.ejercicio < 2025) f.push(`Este diseño es para el 347 del ejercicio 2025 en adelante, no para ${d.ejercicio}.`)
  if (!nifValido(d.nif)) f.push(`El NIF de la empresa («${d.nif}») no vale.`)
  if (!alfanumerico(d.nombre, 40).trim()) f.push('Falta el nombre de la empresa.')
  if (!/^347\d{10}$/.test(d.numero)) f.push(`El número identificativo («${d.numero}») tiene que ser de 13 cifras y empezar por 347.`)
  d.declarados.forEach((p, i) => {
    const q = `Declarado ${i + 1} (${p.nombre || 'sin nombre'})`
    if (!nifValido(p.nif)) f.push(`${q}: el NIF «${p.nif}» no vale.`)
    if (!alfanumerico(p.nombre, 40).trim()) f.push(`${q}: falta el nombre.`)
    if (!/^(0[1-9]|[1-4]\d|5[0-2])$/.test(p.provincia)) f.push(`${q}: la provincia «${p.provincia}» no es un código del 01 al 52.`)
    if (p.clave !== 'A' && p.clave !== 'B') f.push(`${q}: la clave «${p.clave}» no es la A ni la B.`)
    if (Math.abs(cent(p.t1) + cent(p.t2) + cent(p.t3) + cent(p.t4) - cent(p.importe)) > 0) f.push(`${q}: los trimestres no suman el año.`)
    if (p.metalico && p.clave !== 'B') f.push(`${q}: el metálico es solo de las ventas (clave B).`)
  })
  return f
}

/** El fichero entero. Lanza FicheroNoVale347 si algo no casa; antes de darlo lo relee contra el diseño. */
export function generar347(d: Datos347): string {
  const f = validarEntrada347(d)
  if (f.length) throw new FicheroNoVale347(f)
  const total = d.declarados.reduce((s, p) => s + cent(p.importe), 0) / 100
  const regs = [registro1(d, { personas: d.declarados.length, total }), ...d.declarados.map((p) => registro2(d, p))]
  const fichero = regs.map((x) => x + SALTO).join('')
  const r = comprobar347(fichero, d)
  if (!r.ok) throw new FicheroNoVale347(r.fallos)
  return fichero
}

export interface Comprobacion347 { ok: boolean; fallos: string[]; declarados: number; total: number }

// eslint-disable-next-line no-restricted-syntax
const dos = (n: number) => n.toFixed(2)

const campo = (reg: string, cs: readonly Campo347[], nombre: string) => {
  const f = cs.find((x) => x.nombre === nombre)!
  return reg.slice(f.desde - 1, f.hasta)
}
const importeDe = (signo: string, cifras: string) => (signo === 'N' ? -1 : 1) * Number(cifras) / 100

/** Relee el fichero: estructura, cada campo y las sumas del registro 1 contra los registros 2. */
export function comprobar347(fichero: string, d?: Pick<Datos347, 'ejercicio' | 'nif'>): Comprobacion347 {
  const fallos: string[] = []
  if (/[\t]/.test(fichero)) fallos.push('El fichero no puede llevar tabuladores.')
  const lineas = fichero.split(SALTO)
  if (lineas[lineas.length - 1] !== '') fallos.push('Cada registro termina en su salto de línea (CR LF).')
  lineas.pop()
  if (lineas.some((l) => /[\r\n]/.test(l))) fallos.push('Los registros se separan solo con CR LF.')
  if (lineas.length === 0) return { ok: false, fallos: [...fallos, 'El fichero está vacío.'], declarados: 0, total: 0 }
  lineas.forEach((l, i) => {
    if (l.length !== LONGITUD_347) fallos.push(`El registro ${i + 1} mide ${l.length} y tiene que medir ${LONGITUD_347}.`)
    if (!/^[0-9A-ZÑÇ ]*$/.test(l)) fallos.push(`El registro ${i + 1} lleva caracteres que el diseño no admite (solo mayúsculas sin acento, cifras y blancos).`)
  })
  if (fallos.length) return { ok: false, fallos, declarados: 0, total: 0 }

  const [r1, ...r2] = lineas
  const g1 = (n: string) => campo(r1, CAMPOS_1, n)
  if (g1('tipo') !== '1') fallos.push('El primer registro tiene que ser el de declarante (tipo 1).')
  if (g1('modelo') !== '347') fallos.push('El registro 1 no es del modelo 347.')
  if (!/^\d{4}$/.test(g1('ejercicio'))) fallos.push('El ejercicio del registro 1 no es de cuatro cifras.')
  if (d && g1('ejercicio') !== String(d.ejercicio)) fallos.push(`El fichero es del ejercicio ${g1('ejercicio')} y la declaración del ${d.ejercicio}.`)
  if (d && g1('nif') !== nif(d.nif)) fallos.push('El NIF del declarante no es el de la empresa.')
  if (g1('soporte') !== 'T') fallos.push('El registro 1 tiene que ser de transmisión telemática (T).')
  if (!/^347\d{10}$/.test(g1('numero'))) fallos.push('El número identificativo no son 13 cifras que empiecen por 347.')
  if (!/^\d{9}$/.test(g1('telefono'))) fallos.push('El teléfono del registro 1 no son nueve cifras.')
  if (g1('reservado').trim() !== '' || g1('sello').trim() !== '') fallos.push('Las posiciones reservadas y el sello del registro 1 tienen que ir a blancos.')
  for (const n of ['numeroAnterior', 'totalPersonas', 'importe', 'totalInmuebles', 'importeArrendamientos']) {
    if (!/^\d+$/.test(g1(n))) fallos.push(`El campo «${n}» del registro 1 solo admite cifras.`)
  }

  let total = 0
  const vistos = new Set<string>()
  r2.forEach((reg, i) => {
    const n = i + 2
    const g = (k: string) => campo(reg, CAMPOS_2, k)
    if (g('tipo') !== '2') { fallos.push(`El registro ${n} tiene que ser de tipo 2.`); return }
    if (g('modelo') !== '347') fallos.push(`El registro ${n} no es del modelo 347.`)
    if (g('ejercicio') !== g1('ejercicio')) fallos.push(`El registro ${n} no es del mismo ejercicio que el 1.`)
    if (g('nifDeclarante') !== g1('nif')) fallos.push(`El registro ${n} no lleva el NIF del declarante.`)
    if (!/^[0-9A-Z]{9}$/.test(g('nif'))) fallos.push(`El registro ${n} no lleva un NIF de nueve posiciones.`)
    if (g('hoja') !== 'D') fallos.push(`El registro ${n} tiene que ser de declarado (D).`)
    if (!/^(0[1-9]|[1-4]\d|5[0-2])$/.test(g('provincia'))) fallos.push(`El registro ${n} no lleva una provincia del 01 al 52.`)
    if (g('clave') !== 'A' && g('clave') !== 'B') fallos.push(`El registro ${n} no lleva la clave A ni la B.`)
    if (!['N', ' '].includes(g('signo'))) fallos.push(`El signo del registro ${n} no es «N» ni blanco.`)
    for (const k of ['importe', 'metalico', 'importeInmuebles', 't1', 't2', 't3', 't4', 'importeCriterioCaja', 'ejercicioMetalico']) {
      if (!/^\d+$/.test(g(k))) fallos.push(`El campo «${k}» del registro ${n} solo admite cifras.`)
    }
    for (const k of ['signoT1', 'signoT2', 'signoT3', 'signoT4']) if (!['N', ' '].includes(g(k))) fallos.push(`El campo «${k}» del registro ${n} no es «N» ni blanco.`)
    const anual = importeDe(g('signo'), g('importe'))
    const trims = (['T1', 'T2', 'T3', 'T4'] as const).reduce((s, k) => s + importeDe(g(`signo${k}`), g(k.toLowerCase())), 0)
    if (Math.abs(anual - trims) > 0.004) fallos.push(`El registro ${n}: los trimestres suman ${dos(trims)} y el año dice ${dos(anual)}.`)
    const clave = `${g('clave')}|${g('nif')}|${g('arrendamiento')}`
    if (vistos.has(clave)) fallos.push(`El registro ${n} repite el NIF ${g('nif')} con la misma clave.`)
    vistos.add(clave)
    total += Math.round(anual * 100)
  })
  const personas = Number(g1('totalPersonas'))
  if (personas !== r2.length) fallos.push(`El registro 1 dice ${personas} declarados y el fichero lleva ${r2.length}.`)
  const dicho = importeDe(g1('signoImporte'), g1('importe'))
  if (Math.abs(dicho - total / 100) > 0.004) fallos.push(`El registro 1 suma ${dos(dicho)} y los declarados suman ${dos(total / 100)}.`)
  return { ok: fallos.length === 0, fallos, declarados: r2.length, total: total / 100 }
}
