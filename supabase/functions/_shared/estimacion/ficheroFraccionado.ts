// supabase/functions/_shared/estimacion/ficheroFraccionado.ts
//
// EL FICHERO DEL 130 Y DEL 131, COMPROBADO. Lo usan los dos caminos: el que se baja en la pantalla y se sube a mano en la web de
// Hacienda, y el que manda Sumied (_shared/hacienda/acciones.ts). Sale el mismo fichero, y solo sale si vale: lo que Hacienda rechazaría
// (sin NIF, sin los apellidos aparte del nombre, domiciliado sin cuenta, el tipo que no casa con el resultado, una suma que no da o un
// negativo donde el diseño no lo admite) se dice antes, con sus palabras.
//
// Los diseños son los oficiales (DR130e15v12.xls y DR131_2026.xlsx), guardados en docs/conta/fuentes; la prueba
// (tests/unit/modules/conta/estimacion/disenoFraccionado.test.ts) lee de ellos cada posición y la compara con lo que sale.

import { alfanumerico, CASILLAS_130, casillasDeEuros, fichero130, type Casilla, type DatosFichero } from './modelo130.ts'
import type { Trimestre } from './libro.ts'
import { fichero131, type DatosFichero131 } from './modelo131Fichero.ts'
import { CASILLAS_131, type Casilla131 } from './modulos.ts'

export class FicheroNoValeFraccionado extends Error {
  fallos: string[]
  constructor(fallos: string[]) { super(fallos.join(' ')); this.name = 'FicheroNoValeFraccionado'; this.fallos = fallos }
}

// eslint-disable-next-line no-restricted-syntax -- cálculo local en céntimos, nunca null
const euros = (cent: number) => `${(cent / 100).toFixed(2).replace('.', ',')} €`

/** El NIF como va en el fichero: sin puntos, guiones ni espacios. */
const nifLimpio = (v: string) => v.replace(/[\s.-]/g, '').toUpperCase()

/** NIF o NIE de una persona, con su letra. */
export function nifDePersona(v: string): boolean {
  const n = nifLimpio(v)
  if (/^[KLM]\d{7}[A-Z]$/.test(n)) return true
  const m = n.match(/^([XYZ]?)(\d{7,8})([A-Z])$/)
  if (!m || (m[1] ? m[2].length !== 7 : m[2].length !== 8)) return false
  return 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(`${m[1] ? 'XYZ'.indexOf(m[1]) : ''}${m[2]}`) % 23] === m[3]
}

/** Lo común a los dos: quién declara, qué tipo y dónde se domicilia. `resultado`: la última casilla, en céntimos. */
function fallosDeQuien(d: { nif: string; nombre: string; tipo: string; iban?: string | null; trimestre: number }, resultado: number): string[] {
  const f: string[] = []
  if (!nifDePersona(d.nif)) f.push(d.nif.trim() ? 'El NIF de la empresa no es el de una persona (ocho cifras y su letra).' : 'Falta el NIF de la empresa.')
  const coma = d.nombre.indexOf(',')
  if (coma < 0 || !alfanumerico(d.nombre.slice(0, coma)) || !alfanumerico(d.nombre.slice(coma + 1))) {
    f.push(`El nombre tiene que estar escrito «APELLIDOS, NOMBRE»: ahora es «${d.nombre}». Corrígelo en la ficha de la empresa.`)
  }
  const vale = resultado > 0 ? ['I', 'U', 'G'] : resultado < 0 && d.trimestre < 4 ? ['B', 'N'] : ['N']
  if (!vale.includes(d.tipo)) f.push(`El tipo de declaración «${d.tipo}» no casa con el resultado, ${euros(resultado)}.`)
  if (d.tipo === 'U' && !/^ES\d{22}$/.test((d.iban ?? '').replace(/\s/g, '').toUpperCase())) f.push('Para domiciliar hace falta la cuenta (IBAN español).')
  return f
}

/** Las casillas que el diseño del 130 da como numéricas sin signo. */
const SIN_SIGNO_130: readonly Casilla[] = ['01', '02', '04', '05', '06', '08', '09', '10', '12', '13', '15', '16', '18']

export function fallos130(d: DatosFichero): string[] {
  const c = d.casillas
  const f = fallosDeQuien(d, c['19'])
  for (const k of CASILLAS_130) if (!Number.isInteger(c[k])) f.push(`La casilla ${k} no es un importe.`)
  for (const k of SIN_SIGNO_130) if (c[k] < 0) f.push(`La casilla ${k} sale negativa (${euros(c[k])}) y Hacienda no la admite así.`)
  const suma = (k: Casilla, debe: number, como: string) => { if (c[k] !== debe) f.push(`La casilla ${k} (${euros(c[k])}) no es ${como} (${euros(debe)}).`) }
  suma('03', c['01'] - c['02'], '01 − 02')
  suma('07', c['04'] - c['05'] - c['06'], '04 − 05 − 06')
  suma('11', c['09'] - c['10'], '09 − 10')
  suma('12', Math.max(0, c['07'] + c['11']), '07 + 11')
  suma('14', c['12'] - c['13'], '12 − 13')
  suma('17', c['14'] - c['15'] - c['16'], '14 − 15 − 16')
  suma('19', c['17'] - c['18'], '17 − 18')
  return f
}

/** El fichero oficial del 130, o lanza con todo lo que no vale. */
export function generar130(d: DatosFichero): string {
  const f = fallos130(d)
  if (f.length) throw new FicheroNoValeFraccionado(f)
  return fichero130({ ...d, nif: nifLimpio(d.nif), iban: (d.iban ?? '').replace(/\s/g, '').toUpperCase() || null })
}

export function fallos131(d: DatosFichero131): string[] {
  const c = d.casillas
  const f = fallosDeQuien(d, c['15'])
  for (const k of CASILLAS_131) if (!Number.isInteger(c[k])) f.push(`La casilla ${k} no es un importe.`)
  const suma = (k: Casilla131, debe: number, como: string) => { if (c[k] !== debe) f.push(`La casilla ${k} (${euros(c[k])}) no es ${como} (${euros(debe)}).`) }
  suma('01', d.actividades.reduce((s, a) => s + a.rendimiento, 0), 'la suma de los rendimientos de sus actividades')
  suma('02', d.actividades.reduce((s, a) => s + a.resultado, 0), 'la suma de los resultados de sus actividades')
  suma('07', c['02'] + c['04'] + c['06'], '02 + 04 + 06')
  suma('10', c['07'] - c['08'] - c['09'], '07 − 08 − 09')
  suma('13', c['10'] - c['11'] - c['12'], '10 − 11 − 12')
  suma('15', c['13'] - c['14'], '13 − 14')
  // Cada actividad con rendimiento lleva su página (DPA00): sin ella, Hacienda no puede rehacer la cuenta.
  if (d.actividades.length !== (d.detalle ?? []).length) f.push('Falta el detalle de alguna actividad (sus módulos).')
  return f
}

/** El fichero oficial del 131, o lanza con todo lo que no vale. */
export function generar131(d: DatosFichero131): string {
  const f = fallos131(d)
  if (f.length) throw new FicheroNoValeFraccionado(f)
  try { return fichero131({ ...d, nif: nifLimpio(d.nif) }) } catch (e) { throw new FicheroNoValeFraccionado([e instanceof Error ? e.message : 'No se ha podido generar el fichero.']) }
}

// ── Lo que da la base para mandarlo ─────────────────────────────────────────────────────────────────────────────────────

/** El 130 o el 131 revisado, como lo da conta_impuesto_envio_preparar: las casillas en euros y los apellidos aparte del nombre. */
export interface EnvioFraccionado {
  ejercicio: number; periodo: string; nif: string; nombre: string; nombre_pila?: string | null; tipo: string; iban: string | null
  casillas: Record<string, number>
  /** Solo el 131: lo que lleva el fichero además de las casillas (detalle131). */
  detalle?: unknown
}

const comun = (x: EnvioFraccionado, programa: { version: string; nifDesarrollo: string }) => ({
  ejercicio: x.ejercicio, trimestre: Number(x.periodo[0]) as Trimestre, nif: x.nif, nombre: `${x.nombre}, ${x.nombre_pila ?? ''}`,
  tipo: x.tipo as DatosFichero['tipo'], iban: x.iban, version: programa.version, nifDesarrollo: programa.nifDesarrollo,
})

export function envio130(x: EnvioFraccionado, programa: { version: string; nifDesarrollo: string }): string {
  const casillas = casillasDeEuros(x.casillas)
  if (!casillas) throw new FicheroNoValeFraccionado(['Faltan casillas del 130.'])
  return generar130({ ...comun(x, programa), casillas })
}

/** Lo que el fichero del 131 lleva además de quién, cómo y las casillas: lo guarda la pantalla al ir a presentarlo. */
export type Detalle131 = Pick<DatosFichero131, 'actividades' | 'detalle' | 'ingresosSinDatosBase' | 'tramoDeduccion'>
export const detalle131 = (d: DatosFichero131): Detalle131 => ({ actividades: d.actividades, detalle: d.detalle, ingresosSinDatosBase: d.ingresosSinDatosBase, tramoDeduccion: d.tramoDeduccion })

export function envio131(x: EnvioFraccionado, programa: { version: string; nifDesarrollo: string }): string {
  const detalle = x.detalle as Detalle131 | null | undefined
  if (!detalle || !Array.isArray(detalle.actividades)) throw new FicheroNoValeFraccionado(['Falta el detalle de las actividades del 131.'])
  const casillas = Object.fromEntries(CASILLAS_131.map((k) => [k, Math.round(Number(x.casillas[k]) * 100)])) as DatosFichero131['casillas']
  // Del detalle, solo sus cuatro datos y por delante: quién, cuánto y con qué cuenta se paga lo dice la base, no la pantalla.
  return generar131({ ...detalle131(detalle as DatosFichero131), ...comun(x, programa), casillas })
}
