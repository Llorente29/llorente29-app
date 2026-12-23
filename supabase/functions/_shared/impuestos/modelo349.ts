// supabase/functions/_shared/impuestos/modelo349.ts
//
// 349a2 · EL FICHERO DEL 349 (declaración recapitulativa de operaciones intracomunitarias) Y SU COMPROBACIÓN.
// Diseño: Orden EHA/769/2010, con los cambios de la HFP/1111/2020 (versión vigente desde 2020-12-31, BOE-A-2020-17269;
// docs/conta/fuentes/textos/orden-modelo-349.txt, «Registro de tipo 1», «Registro de tipo 2: operador» y
// «Registro de tipo 2: rectificación»). Especificación: /mnt/project-files/autonomos/349/349a_especificacion.md §5.
//
// Núcleo puro: sin red, sin base, sin Deno ni Node. Como el del 347: registros de 500 posiciones, CR LF, ISO-8859-1,
// mayúsculas sin acentos, numéricos a la derecha y a ceros, alfanuméricos a la izquierda y a blancos.
//
// Lo que se genera (349a): el registro de declarante, un registro de operador por NIF-IVA y clave (A compras de bienes,
// I servicios que te prestan; desde UEV2 también E bienes que vendes y S servicios que prestas) y un registro de rectificación por operador, clave y periodo corregido. Importes siempre
// positivos (el 349 no tiene signo). Sin complementaria ni sustitutiva, sin cambio de periodicidad (campo 186 en blanco).

import { alfanumerico, nif, nifValido, SALTO } from './modelo190.ts'

export { alfanumerico, nif, SALTO }

export const LONGITUD_349 = 500

/** Un campo: de la posición `desde` a `hasta` (la 1.ª es la 1). */
export interface Campo349 { nombre: string; desde: number; hasta: number }
const c = (nombre: string, desde: number, hasta: number): Campo349 => ({ nombre, desde, hasta })

/** Registro tipo 1 (declarante). Lo que no se nombra va a blancos hasta la 500. */
export const CAMPOS_1: readonly Campo349[] = [
  c('tipo', 1, 1), c('modelo', 2, 4), c('ejercicio', 5, 8), c('nif', 9, 17), c('nombre', 18, 57), c('blanco58', 58, 58),
  c('telefono', 59, 67), c('contacto', 68, 107), c('numero', 108, 120), c('complementaria', 121, 121), c('sustitutiva', 122, 122),
  c('numeroAnterior', 123, 135), c('periodo', 136, 137), c('totalOperadores', 138, 146), c('importe', 147, 161),
  c('totalRectificaciones', 162, 170), c('importeRectificado', 171, 185), c('cambioPeriodicidad', 186, 186),
  c('reservado', 187, 390), c('nifRepresentante', 391, 399), c('reservadoFinal', 400, 500),
]

/** Registro tipo 2: operador y rectificación comparten 1–133. */
export const CAMPOS_2: readonly Campo349[] = [
  c('tipo', 1, 1), c('modelo', 2, 4), c('ejercicio', 5, 8), c('nifDeclarante', 9, 17), c('blancos18', 18, 75),
  c('pais', 76, 77), c('numeroOperador', 78, 92), c('nombre', 93, 132), c('clave', 133, 133),
  // operador
  c('base', 134, 146), c('blancos147', 147, 500),
]
/** Lo que cambia en la rectificación (134–178). */
export const CAMPOS_RECT: readonly Campo349[] = [
  c('blancos134', 134, 146), c('ejercicioCorregido', 147, 150), c('periodoCorregido', 151, 152),
  c('baseRectificada', 153, 165), c('baseAnterior', 166, 178), c('blancos179', 179, 500),
]

/** A compras de bienes, I servicios que te prestan, E entregas de bienes, S servicios que prestas. */
export const CLAVES_349 = ['A', 'I', 'E', 'S'] as const
export type Clave349 = typeof CLAVES_349[number]

export interface Operador349 {
  /** Código de país de la UE (GR → EL), dos letras. */
  pais: string
  /** El número de IVA sin el prefijo del país (hasta 15 posiciones). */
  numero: string
  nombre: string
  clave: Clave349
  base: number
}
export interface Rectificacion349 {
  pais: string; numero: string; nombre: string; clave: Clave349
  ejercicio: number
  periodo: string
  /** La base que debía haberse declarado (la de antes más el abono). */
  baseRectificada: number
  /** La base que se declaró entonces. */
  baseAnterior: number
}
export interface Datos349 {
  ejercicio: number
  /** '1T'…'4T' o '01'…'12'. */
  periodo: string
  nif: string
  /** Persona física: «primer apellido, segundo apellido y nombre», sin coma. */
  nombre: string
  /** 13 cifras que empiezan por 349. */
  numero: string
  contacto: { telefono: string; nombre: string }
  operadores: Operador349[]
  rectificaciones: Rectificacion349[]
}

export class FicheroNoVale349 extends Error {
  readonly fallos: string[]
  constructor(fallos: string[]) {
    super(fallos.length === 1 ? fallos[0] : `El fichero del 349 no vale: ${fallos.length} cosas no cuadran. ${fallos.slice(0, 3).join(' ')}`)
    this.name = 'FicheroNoVale349'
    this.fallos = fallos
  }
}

const cent = (euros: number) => Math.round(euros * 100)
/** Un importe de `lon` cifras con los dos últimos como decimales, sin coma ni signo. */
function importe(euros: number, lon: number, que: string): string {
  const x = cent(euros)
  if (x < 0) throw new FicheroNoVale349([`${que}: el 349 no admite importes negativos (${euros}).`])
  const s = String(x)
  if (s.length > lon) throw new FicheroNoVale349([`${que}: el importe ${euros} no cabe en ${lon} posiciones.`])
  return s.padStart(lon, '0')
}
const PERIODO = /^([1-4]T|0[1-9]|1[0-2])$/
const PAISES_UE = ['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'EL', 'ES', 'FI', 'FR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'XI']

class Registro {
  private r = new Array<string>(LONGITUD_349).fill(' ')
  constructor(private readonly campos: readonly Campo349[]) {}
  poner(nombre: string, valor: string) {
    const f = this.campos.find((x) => x.nombre === nombre)
    if (!f) throw new FicheroNoVale349([`El diseño del 349 no tiene el campo «${nombre}».`])
    const lon = f.hasta - f.desde + 1
    if (valor.length !== lon) throw new FicheroNoVale349([`El campo «${nombre}» mide ${valor.length} y tiene que medir ${lon}.`])
    for (let i = 0; i < lon; i++) this.r[f.desde - 1 + i] = valor[i]
  }
  ceros(...nombres: string[]) {
    for (const n of nombres) {
      const f = this.campos.find((x) => x.nombre === n)
      if (!f) throw new FicheroNoVale349([`El diseño del 349 no tiene el campo «${n}».`])
      this.poner(n, '0'.repeat(f.hasta - f.desde + 1))
    }
  }
  texto() { return this.r.join('') }
}

const tel = (v: string) => v.replace(/\D/g, '').slice(-9).padStart(9, '0')
const aNumero15 = (v: string) => v.toUpperCase().replace(/[^0-9A-Z]/g, '').padEnd(15, ' ')

function registro1(d: Datos349, n: { ops: number; total: number; rects: number; totalRect: number }): string {
  const r = new Registro(CAMPOS_1)
  r.poner('tipo', '1'); r.poner('modelo', '349'); r.poner('ejercicio', String(d.ejercicio)); r.poner('nif', nif(d.nif))
  r.poner('nombre', alfanumerico(d.nombre, 40))
  r.poner('telefono', tel(d.contacto.telefono)); r.poner('contacto', alfanumerico(d.contacto.nombre, 40))
  r.poner('numero', d.numero)
  r.ceros('numeroAnterior')
  r.poner('periodo', d.periodo)
  r.poner('totalOperadores', String(n.ops).padStart(9, '0')); r.poner('importe', importe(n.total, 15, 'Importe de las operaciones'))
  r.poner('totalRectificaciones', String(n.rects).padStart(9, '0')); r.poner('importeRectificado', importe(n.totalRect, 15, 'Importe de las rectificaciones'))
  return r.texto()
}

function comunes(r: Registro, d: Datos349, o: { pais: string; numero: string; nombre: string; clave: string }) {
  r.poner('tipo', '2'); r.poner('modelo', '349'); r.poner('ejercicio', String(d.ejercicio)); r.poner('nifDeclarante', nif(d.nif))
  r.poner('pais', o.pais); r.poner('numeroOperador', aNumero15(o.numero)); r.poner('nombre', alfanumerico(o.nombre, 40)); r.poner('clave', o.clave)
}

function registroOperador(d: Datos349, o: Operador349): string {
  const r = new Registro(CAMPOS_2)
  comunes(r, d, o)
  r.poner('base', importe(o.base, 13, `Operador ${o.nombre}`))
  return r.texto()
}

function registroRectificacion(d: Datos349, o: Rectificacion349): string {
  // 1–133 como el operador; 134–500 con el diseño de la rectificación.
  const base = new Registro(CAMPOS_2)
  comunes(base, d, o)
  const cab = base.texto().slice(0, 133)
  const r = new Registro([...CAMPOS_RECT.map((x) => x)])
  r.poner('ejercicioCorregido', String(o.ejercicio)); r.poner('periodoCorregido', o.periodo)
  r.poner('baseRectificada', importe(o.baseRectificada, 13, `Rectificación de ${o.nombre}`))
  r.poner('baseAnterior', importe(o.baseAnterior, 13, `Rectificación de ${o.nombre}`))
  return cab + r.texto().slice(133)
}

export function validarEntrada349(d: Datos349): string[] {
  const f: string[] = []
  if (!Number.isInteger(d.ejercicio) || d.ejercicio < 2021) f.push(`Este diseño es para el 349 del ejercicio 2021 en adelante, no para ${d.ejercicio}.`)
  if (!PERIODO.test(d.periodo)) f.push(`El periodo «${d.periodo}» no es un trimestre (1T–4T) ni un mes (01–12).`)
  if (!nifValido(d.nif)) f.push(`El NIF de la empresa («${d.nif}») no vale.`)
  if (!alfanumerico(d.nombre, 40).trim()) f.push('Falta el nombre de la empresa.')
  if (!/^349\d{10}$/.test(d.numero)) f.push(`El número identificativo («${d.numero}») tiene que ser de 13 cifras y empezar por 349.`)
  if (d.operadores.length === 0 && d.rectificaciones.length === 0) f.push('El 349 no tiene operadores ni rectificaciones: no hay nada que presentar.')
  const quien = (o: { nombre: string; pais: string }, k: string) => `${k} (${o.nombre || 'sin nombre'}, ${o.pais})`
  const comunes = (o: Operador349 | Rectificacion349, q: string) => {
    if (!PAISES_UE.includes(o.pais) || o.pais === 'ES') f.push(`${q}: el país «${o.pais}» no es un Estado miembro de la UE (Grecia es EL).`)
    if (!/^[0-9A-Z]{1,15}$/.test(o.numero.toUpperCase().replace(/[^0-9A-Z]/g, ''))) f.push(`${q}: el NIF-IVA «${o.numero}» no cabe en 15 letras o cifras.`)
    if (!alfanumerico(o.nombre, 40).trim()) f.push(`${q}: falta el nombre.`)
    if (!CLAVES_349.includes(o.clave)) f.push(`${q}: la clave «${o.clave}» no es la A, la I, la E ni la S.`)
  }
  d.operadores.forEach((o, i) => {
    const q = quien(o, `Operador ${i + 1}`)
    comunes(o, q)
    if (!(o.base > 0)) f.push(`${q}: la base tiene que ser mayor que cero.`)
  })
  d.rectificaciones.forEach((o, i) => {
    const q = quien(o, `Rectificación ${i + 1}`)
    comunes(o, q)
    if (!Number.isInteger(o.ejercicio) || o.ejercicio < 2000 || o.ejercicio > d.ejercicio) f.push(`${q}: el ejercicio corregido «${o.ejercicio}» no vale.`)
    if (!PERIODO.test(o.periodo)) f.push(`${q}: el periodo corregido «${o.periodo}» no vale.`)
    if (o.baseRectificada < 0) f.push(`${q}: la base rectificada sale negativa; no se declara.`)
  })
  return f
}

/** El fichero entero. Lanza FicheroNoVale349 si algo no casa; antes de darlo lo relee contra el diseño. */
export function generar349(d: Datos349): string {
  const f = validarEntrada349(d)
  if (f.length) throw new FicheroNoVale349(f)
  const total = d.operadores.reduce((s, o) => s + cent(o.base), 0) / 100
  const totalRect = d.rectificaciones.reduce((s, o) => s + cent(o.baseRectificada), 0) / 100
  const regs = [
    registro1(d, { ops: d.operadores.length, total, rects: d.rectificaciones.length, totalRect }),
    ...d.operadores.map((o) => registroOperador(d, o)),
    ...d.rectificaciones.map((o) => registroRectificacion(d, o)),
  ]
  const fichero = regs.map((x) => x + SALTO).join('')
  const r = comprobar349(fichero, d)
  if (!r.ok) throw new FicheroNoVale349(r.fallos)
  return fichero
}

export interface Comprobacion349 { ok: boolean; fallos: string[]; operadores: number; rectificaciones: number; total: number; totalRectificado: number }

// eslint-disable-next-line no-restricted-syntax
const dos = (n: number) => n.toFixed(2)
const trozo = (reg: string, cs: readonly Campo349[], nombre: string) => {
  const f = cs.find((x) => x.nombre === nombre)!
  return reg.slice(f.desde - 1, f.hasta)
}
const euros = (cifras: string) => Number(cifras) / 100

/** Relee el fichero: estructura, cada campo y las sumas del registro 1 contra los registros 2. */
export function comprobar349(fichero: string, d?: Pick<Datos349, 'ejercicio' | 'nif' | 'periodo'>): Comprobacion349 {
  const fallos: string[] = []
  const vacio = { operadores: 0, rectificaciones: 0, total: 0, totalRectificado: 0 }
  if (/[\t]/.test(fichero)) fallos.push('El fichero no puede llevar tabuladores.')
  const lineas = fichero.split(SALTO)
  if (lineas[lineas.length - 1] !== '') fallos.push('Cada registro termina en su salto de línea (CR LF).')
  lineas.pop()
  if (lineas.some((l) => /[\r\n]/.test(l))) fallos.push('Los registros se separan solo con CR LF.')
  if (lineas.length === 0) return { ok: false, fallos: [...fallos, 'El fichero está vacío.'], ...vacio }
  lineas.forEach((l, i) => {
    if (l.length !== LONGITUD_349) fallos.push(`El registro ${i + 1} mide ${l.length} y tiene que medir ${LONGITUD_349}.`)
    if (!/^[0-9A-ZÑÇ ]*$/.test(l)) fallos.push(`El registro ${i + 1} lleva caracteres que el diseño no admite (solo mayúsculas sin acento, cifras y blancos).`)
  })
  if (fallos.length) return { ok: false, fallos, ...vacio }

  const [r1, ...r2] = lineas
  const g1 = (n: string) => trozo(r1, CAMPOS_1, n)
  if (g1('tipo') !== '1') fallos.push('El primer registro tiene que ser el de declarante (tipo 1).')
  if (g1('modelo') !== '349') fallos.push('El registro 1 no es del modelo 349.')
  if (!/^\d{4}$/.test(g1('ejercicio'))) fallos.push('El ejercicio del registro 1 no es de cuatro cifras.')
  if (d && g1('ejercicio') !== String(d.ejercicio)) fallos.push(`El fichero es del ejercicio ${g1('ejercicio')} y la declaración del ${d.ejercicio}.`)
  if (d && g1('nif') !== nif(d.nif)) fallos.push('El NIF del declarante no es el de la empresa.')
  if (!PERIODO.test(g1('periodo'))) fallos.push(`El periodo del registro 1 («${g1('periodo')}») no vale.`)
  if (d && g1('periodo') !== d.periodo) fallos.push(`El fichero es del periodo ${g1('periodo')} y la declaración del ${d.periodo}.`)
  if (!/^349\d{10}$/.test(g1('numero'))) fallos.push('El número identificativo no son 13 cifras que empiecen por 349.')
  if (!/^\d{9}$/.test(g1('telefono'))) fallos.push('El teléfono del registro 1 no son nueve cifras.')
  if (g1('blanco58').trim() !== '' || g1('complementaria').trim() !== '' || g1('sustitutiva').trim() !== '' || g1('cambioPeriodicidad').trim() !== '') {
    fallos.push('Este fichero no es complementario, sustitutivo ni de cambio de periodicidad: esas posiciones del registro 1 van a blancos.')
  }
  if (g1('reservado').trim() !== '' || g1('nifRepresentante').trim() !== '' || g1('reservadoFinal').trim() !== '') fallos.push('Las posiciones reservadas del registro 1 tienen que ir a blancos.')
  for (const n of ['numeroAnterior', 'totalOperadores', 'importe', 'totalRectificaciones', 'importeRectificado']) {
    if (!/^\d+$/.test(g1(n))) fallos.push(`El campo «${n}» del registro 1 solo admite cifras.`)
  }

  let ops = 0; let rects = 0; let total = 0; let totalRect = 0
  const vistos = new Set<string>()
  r2.forEach((reg, i) => {
    const n = i + 2
    const g = (k: string) => trozo(reg, CAMPOS_2, k)
    if (g('tipo') !== '2') { fallos.push(`El registro ${n} tiene que ser de tipo 2.`); return }
    if (g('modelo') !== '349') fallos.push(`El registro ${n} no es del modelo 349.`)
    if (g('ejercicio') !== g1('ejercicio')) fallos.push(`El registro ${n} no es del mismo ejercicio que el 1.`)
    if (g('nifDeclarante') !== g1('nif')) fallos.push(`El registro ${n} no lleva el NIF del declarante.`)
    if (g('blancos18').trim() !== '') fallos.push(`El registro ${n} lleva algo en las posiciones 18–75, que van a blancos.`)
    if (!PAISES_UE.includes(g('pais')) || g('pais') === 'ES') fallos.push(`El registro ${n} no lleva el código de un país de la UE.`)
    if (g('numeroOperador').trim() === '') fallos.push(`El registro ${n} no lleva NIF-IVA del operador.`)
    if (g('nombre').trim() === '') fallos.push(`El registro ${n} no lleva el nombre del operador.`)
    if (!(CLAVES_349 as readonly string[]).includes(g('clave'))) fallos.push(`El registro ${n} no lleva la clave A, I, E ni S.`)
    const esRect = reg.slice(146, 150).trim() !== ''   // 147–150: ejercicio corregido; en el operador, blancos
    if (!esRect) {
      if (!/^\d{13}$/.test(g('base'))) fallos.push(`La base del registro ${n} solo admite 13 cifras.`)
      if (reg.slice(146).trim() !== '') fallos.push(`El registro ${n} (operador) lleva algo después de la posición 146.`)
      ops += 1; total += Math.round(euros(g('base')) * 100)
      const k = `O|${g('pais')}|${g('numeroOperador')}|${g('clave')}`
      if (vistos.has(k)) fallos.push(`El registro ${n} repite el operador ${g('pais')}${g('numeroOperador').trim()} con la misma clave.`)
      vistos.add(k)
    } else {
      const gr = (k: string) => trozo(reg, CAMPOS_RECT, k)
      if (gr('blancos134').trim() !== '') fallos.push(`La rectificación del registro ${n} lleva algo en 134–146, que van a blancos.`)
      if (!/^\d{4}$/.test(gr('ejercicioCorregido'))) fallos.push(`El ejercicio corregido del registro ${n} no son cuatro cifras.`)
      else if (Number(gr('ejercicioCorregido')) > Number(g1('ejercicio'))) fallos.push(`El registro ${n} corrige un ejercicio posterior al del fichero.`)
      if (!PERIODO.test(gr('periodoCorregido'))) fallos.push(`El periodo corregido del registro ${n} no vale.`)
      if (!/^\d{13}$/.test(gr('baseRectificada')) || !/^\d{13}$/.test(gr('baseAnterior'))) fallos.push(`Las bases del registro ${n} solo admiten 13 cifras.`)
      if (reg.slice(178).trim() !== '') fallos.push(`El registro ${n} (rectificación) lleva algo después de la posición 178.`)
      rects += 1; totalRect += Math.round(euros(gr('baseRectificada')) * 100)
      const k = `R|${g('pais')}|${g('numeroOperador')}|${g('clave')}|${gr('ejercicioCorregido')}|${gr('periodoCorregido')}`
      if (vistos.has(k)) fallos.push(`El registro ${n} repite la rectificación del mismo operador, clave y periodo.`)
      vistos.add(k)
    }
  })
  // Orden: operadores y después rectificaciones.
  let vistaRect = false
  r2.forEach((reg, i) => {
    const rect = reg.slice(146, 150).trim() !== ''
    if (rect) vistaRect = true
    else if (vistaRect) fallos.push(`El registro ${i + 2} es un operador después de una rectificación: primero van los operadores.`)
  })
  if (Number(g1('totalOperadores')) !== ops) fallos.push(`El registro 1 dice ${Number(g1('totalOperadores'))} operadores y el fichero lleva ${ops}.`)
  if (Number(g1('totalRectificaciones')) !== rects) fallos.push(`El registro 1 dice ${Number(g1('totalRectificaciones'))} rectificaciones y el fichero lleva ${rects}.`)
  if (Math.abs(euros(g1('importe')) - total / 100) > 0.004) fallos.push(`El registro 1 suma ${dos(euros(g1('importe')))} y los operadores suman ${dos(total / 100)}.`)
  if (Math.abs(euros(g1('importeRectificado')) - totalRect / 100) > 0.004) fallos.push(`El registro 1 suma ${dos(euros(g1('importeRectificado')))} rectificados y las rectificaciones suman ${dos(totalRect / 100)}.`)
  return { ok: fallos.length === 0, fallos, operadores: ops, rectificaciones: rects, total: total / 100, totalRectificado: totalRect / 100 }
}
