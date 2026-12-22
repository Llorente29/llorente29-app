// supabase/functions/_shared/impuestos/dr390.ts
//
// ANU1b · EL FICHERO DEL 390 (diseño de registro dr390e2026.xlsx de la AEAT, vers. 1.00)
// Y SU COMPROBACIÓN.
//
// Núcleo puro: sin red, sin base, sin Deno ni Node. Ni una posición escrita a
// mano: el fichero se construye recorriendo el diseño (dr390e26.ts, que sale
// del Excel con scripts/conta/impuestos/dr390.mjs) y se comprueba releyéndolo
// contra el mismo diseño.
//
// Lo que se genera: la cabecera y las nueve páginas (01, 02, 02B, 03, 04, 05,
// 06, 07 y 08), siempre todas y en ese orden, como las saca el programa de la
// AEAT. Cada casilla del diseño lleva el valor que Sumied calculó (conta_impuesto_390_casillas);
// las que Sumied no calcula van a cero («Nota 2: estas casillas deben estar rellenas a 0»)
// y los textos a blancos. Lo que Sumied no sabe declarar (régimen simplificado,
// deducciones diferenciadas, régimen del grupo) lo para el cálculo antes de llegar aquí.
//
// Importes: 15 enteros y 2 decimales (17 posiciones), sin coma, ceros a la izquierda;
// los campos «N» con una N delante si son negativos; los «Num», nunca negativos.

import { DR390E26 } from './dr390e26.ts'
import type { CampoDr } from './dr390e26.ts'

export interface Actividad390 {
  descripcion: string
  /** Código de actividad (3 posiciones, de la CNAE). */
  codigo: string
  /** Epígrafe del I.A.E. (4 posiciones). */
  epigrafe: string
}

export interface Datos390 {
  ejercicio: number
  nif: string
  /** Razón social, o los apellidos si es persona física. */
  nombre: string
  /** Solo persona física. */
  nombrePila?: string | null
  redeme: boolean
  criterioCaja: boolean
  concurso: boolean
  /** La principal y hasta cinco más; sobran las demás. */
  actividades: Actividad390[]
  /** «D · Declaración anual de operaciones con terceras personas» (347). */
  presenta347: boolean
  /** PRO1 · El apartado 12, «Prorratas»: la actividad principal (conta_prorrata_de); sin prorrata, nada. */
  prorrata?: { tipo: 'G' | 'E'; definitiva: number; operaciones: number; conDerecho: number; cnae: string } | null
  /** Casillas con valor ('01', '86', '639'…). Las que falten van a cero. */
  casillas: Record<string, number>
  /** Del programa que genera el fichero (Nota 1 de la cabecera). */
  programa: { version: string; nifDesarrollo: string }
}

export class FicheroNoVale extends Error {
  readonly fallos: string[]
  constructor(fallos: string[]) {
    super(fallos.length === 1 ? fallos[0] : `El fichero del 390 no vale: ${fallos.length} cosas no cuadran. ${fallos.slice(0, 3).join(' ')}`)
    this.name = 'FicheroNoVale'
    this.fallos = fallos
  }
}

const H = DR390E26.hojas
/** Las páginas, en el orden del fichero. */
export const PAGINAS = ['DP39001', 'DP39002', 'DP3900B', 'DP39003', 'DP39004', 'DP39005', 'DP39006', 'DP39007', 'DP39008'] as const
type Pagina = (typeof PAGINAS)[number]
const ETIQUETA: Record<Pagina, string> = { DP39001: '01000', DP39002: '02000', DP3900B: '02B00', DP39003: '03000', DP39004: '04000', DP39005: '05000', DP39006: '06000', DP39007: '07000', DP39008: '08000' }
const abre = (p: Pagina) => `<T390${ETIQUETA[p]}>`
const cierra = (p: Pagina) => `</T390${ETIQUETA[p]}>`

// ── Formato de cada campo ───────────────────────────────────────────────────
export function alfanumerico(v: string, lon: number): string {
  // La Ñ se guarda aparte (como un carácter privado): al descomponer el texto perdería su tilde.
  const limpio = v.replace(/ñ/g, 'Ñ').replace(/Ñ/g, '\uE000').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/\uE000/g, 'Ñ').replace(/[^A-Z0-9Ñ ]/g, ' ').replace(/\s+/g, ' ').trim()
  return limpio.slice(0, lon).padEnd(lon, ' ')
}

/** Un importe en céntimos, como pide el campo: Num sin signo, N con N delante si es negativo. */
export function importe(euros: number, lon: number, conSigno: boolean): string {
  const cent = Math.round(euros * 100)
  if (cent < 0 && !conSigno) throw new FicheroNoVale([`Un importe sin signo no puede ser negativo (${euros}).`])
  const cifras = String(Math.abs(cent))
  if (cent < 0) {
    if (cifras.length > lon - 1) throw new FicheroNoVale([`El importe ${euros} no cabe en ${lon} posiciones.`])
    return 'N' + cifras.padStart(lon - 1, '0')
  }
  if (cifras.length > lon) throw new FicheroNoVale([`El importe ${euros} no cabe en ${lon} posiciones.`])
  return cifras.padStart(lon, '0')
}

const esReservado = (c: CampoDr) => /^\s*Reservado|^\s*RESERVADO|Identificador cliente EEDD/i.test(c.descripcion)
const sinSigno = (c: CampoDr) => c.tipo === 'Num'

/**
 * Las casillas que el fichero repite y que Sumied no calcula, deducidas de las que sí:
 * la tributación «por razón de territorio» (apartado 8) cuando todo es territorio común.
 */
export function casillasDerivadas(c: Record<string, number>): Record<string, number> {
  const g = (k: string) => c[k] ?? 0
  return {
    ...c,
    '87': 100,                     // territorio común, 100,00 %
    '92': g('84') + g('658'),      // resultado atribuible a territorio común
    '93': g('85'),                 // compensación de ejercicios anteriores atribuible
    '94': g('86'),                 // resultado de la liquidación anual atribuible
  }
}

/** Lo que va a un campo de una página: undefined si no se sabe. */
type Relleno = (c: CampoDr) => string | undefined

function pagina(hoja: Pagina, d: Datos390, relleno: Relleno, casillas: Record<string, number>): string {
  const campos = H[hoja].campos as readonly CampoDr[]
  let out = ''
  for (const c of campos) {
    if (c.pos === null || c.lon === null) throw new FicheroNoVale([`El diseño de ${hoja} tiene un campo sin posición (${c.n}).`])
    if (out.length + 1 !== c.pos) throw new FicheroNoVale([`${hoja}: el campo ${c.n} empieza en ${c.pos} y va en ${out.length + 1}.`])
    let v = relleno(c)
    if (v === undefined && c.constante !== null) v = c.constante
    if (v === undefined && c.casilla !== null && c.lon === 17 && (c.tipo === 'N' || c.tipo === 'Num')) v = importe(casillas[c.casilla] ?? 0, c.lon, !sinSigno(c))
    if (v === undefined && c.casilla !== null && hoja === 'DP39006' && c.lon === 5 && c.tipo === 'Num') {
      // [87]–[91]: porcentajes de cada administración, 2 decimales.
      v = String(Math.round((casillas[c.casilla] ?? 0) * 100)).padStart(c.lon, '0')
    }
    if (v === undefined && esReservado(c)) v = ' '.repeat(c.lon)
    // Lo que Sumied no declara: números a cero, textos a blancos.
    if (v === undefined && (c.tipo === 'Num' || c.tipo === 'N')) v = '0'.repeat(c.lon)
    if (v === undefined && (c.tipo === 'An' || c.tipo === 'A')) v = ' '.repeat(c.lon)
    if (v === undefined) throw new FicheroNoVale([`${hoja}: no se sabe qué poner en el campo ${c.n} («${c.descripcion.slice(0, 60)}»).`])
    if (v.length !== c.lon) throw new FicheroNoVale([`${hoja}: el campo ${c.n} mide ${v.length} y tiene que medir ${c.lon}.`])
    out += v
  }
  return out
}

const SI_NO = (b: boolean) => (b ? '1' : '2')
const CERO_UNO = (b: boolean) => (b ? '1' : '0')

/** La página 01: identificación, devengo, datos estadísticos. Los números son los del diseño; la prueba los ata a su descripción. */
function rellenoP01(d: Datos390): Relleno {
  const a = d.actividades.slice(0, 6)
  const act = (i: number, que: 'descripcion' | 'codigo' | 'epigrafe', lon: number) => alfanumerico(a[i]?.[que] ?? '', lon)
  return (c) => {
    switch (c.n) {
      case 5: case 6: return ' '.repeat(c.lon as number)
      case 7: return alfanumerico(d.nif, 9)
      case 8: return alfanumerico(d.nombre, 60)
      case 9: return alfanumerico(d.nombrePila ?? '', 20)
      case 10: return String(d.ejercicio)
      case 12: return CERO_UNO(d.redeme)
      case 13: return '0'            // sin régimen especial del grupo de entidades
      case 14: return ' '.repeat(7)
      case 15: case 16: return '0'    // ni dominante ni dependiente
      case 17: return '0'
      case 18: return ' '.repeat(9)
      case 19: return SI_NO(d.concurso)
      case 20: return SI_NO(d.criterioCaja)
      case 21: return SI_NO(!!(d.casillas['656'] || d.casillas['657']))   // CAJ1 · destinatario del criterio de caja, si tiene facturas de uno
      case 22: return '2'            // sin pago a cuenta de gasolinas, gasóleos y biocarburantes
      case 23: case 24: return '0'    // ni sustitutiva ni por rectificación de cuotas
      case 25: return ' '.repeat(13)
      case 44: return CERO_UNO(d.presenta347)
      default:
        // Actividades: A (descripción, 40), B (código, 3), C (epígrafe I.A.E., 4), seis veces: 26–43.
        if (c.n >= 26 && c.n <= 43) {
          const i = Math.floor((c.n - 26) / 3)
          return [act(i, 'descripcion', 40), act(i, 'codigo', 3), act(i, 'epigrafe', 4)][(c.n - 26) % 3]
        }
        return undefined
    }
  }
}

/**
 * PRO1 · El apartado 12, «Prorratas»: [114] a [118] salen cinco veces (una por actividad), así que van por su descripción. Sumied lleva una
 * prorrata por empresa: la primera línea, con la actividad principal. [115] operaciones, [116] con derecho, [117] G o E, [118] el % definitivo.
 */
function rellenoProrrata(d: Datos390): Relleno {
  const p = d.prorrata
  if (!p) return () => undefined
  const a = d.actividades[0]
  return (c) => {
    const lon = c.lon as number
    switch (c.descripcion.match(/^12\. Prorratas - 1 - (.+)$/)?.[1]) {
      case 'Actividad desarrollada': return alfanumerico(a?.descripcion ?? '', lon)
      case 'Código CNAE [114]': return alfanumerico(p.cnae, lon)
      case 'Importe de operaciones [115]': return importe(p.operaciones, lon, false)
      case 'Importe de operaciones con derecho a deducción [116]': return importe(p.conDerecho, lon, false)
      case 'Tipo de prorrata [117]': return p.tipo
      case '% de prorrata [118]': return String(Math.round(p.definitiva * 100)).padStart(lon, '0')
      default: return undefined
    }
  }
}

/** El fichero entero, listo para presentar. Lanza FicheroNoVale si algo no cabe o no casa. */
export function generar390(d: Datos390): string {
  const fallosEntrada = validarEntrada(d)
  if (fallosEntrada.length) throw new FicheroNoVale(fallosEntrada)
  const eeee = String(d.ejercicio)
  const casillas = casillasDerivadas(d.casillas)
  const resto = rellenoProrrata(d)

  let cuerpo = ''
  for (const p of PAGINAS) cuerpo += pagina(p, d, p === 'DP39001' ? rellenoP01(d) : resto, casillas)

  let cab = ''
  for (const c of H.DP39000.campos as readonly CampoDr[]) {
    switch (c.n) {
      case 4: cab += eeee; break
      case 9: cab += alfanumerico(d.programa.version, 4); break
      case 11: cab += alfanumerico(d.programa.nifDesarrollo, 9); break
      case 14: cab += cuerpo; break
      case 15: cab += `</T3900${eeee}0A0000>`; break
      default:
        if (c.constante !== null) cab += c.constante
        else if (/Reservado/i.test(c.descripcion) && c.lon) cab += ' '.repeat(c.lon)
        else throw new FicheroNoVale([`Cabecera: no se sabe qué poner en el campo ${c.n}.`])
    }
  }
  const r = comprobar390(cab, d)
  if (!r.ok) throw new FicheroNoVale(r.fallos)
  return cab
}

function validarEntrada(d: Datos390): string[] {
  const f: string[] = []
  if (!Number.isInteger(d.ejercicio) || d.ejercicio < 2025) f.push(`Este diseño de registro es para el ejercicio 2025 en adelante, no para ${d.ejercicio}.`)
  if (!/^[0-9A-Z]{9}$/.test(alfanumerico(d.nif, 9).trim())) f.push('El NIF de la empresa tiene que tener 9 letras o cifras.')
  if (!alfanumerico(d.nombre, 60).trim()) f.push('Falta la razón social o los apellidos.')
  if (/^[0-9KLMXYZ]/.test(alfanumerico(d.nif, 9)) && !alfanumerico(d.nombrePila ?? '', 20).trim()) f.push('Para una persona física hace falta el nombre aparte de los apellidos.')
  if (!/^[0-9A-Z]{9}$/.test(alfanumerico(d.programa.nifDesarrollo, 9).trim())) f.push('Falta el NIF de la empresa que hace el programa (Nota 1 de la cabecera).')
  const delDiseno = new Set(PAGINAS.flatMap((p) => (H[p].campos as readonly CampoDr[]).map((c) => c.casilla).filter((x): x is string => x !== null)))
  const sinSitio = Object.keys(d.casillas).filter((k) => !delDiseno.has(k))
  if (sinSitio.length) f.push(`Las casillas [${sinSitio.join('], [')}] no están en el diseño del 390.`)
  return f
}

// ── La comprobación: releer el fichero contra el diseño ────────────────────
export interface Comprobacion { ok: boolean; fallos: string[]; casillas: Record<string, number> }

function leerPagina(hoja: Pagina, texto: string, fallos: string[], casillas: Record<string, number>) {
  const total = H[hoja].total as number
  if (texto.length !== total) { fallos.push(`${hoja}: mide ${texto.length} y tiene que medir ${total}.`); return }
  for (const c of H[hoja].campos as readonly CampoDr[]) {
    const v = texto.slice((c.pos as number) - 1, (c.pos as number) - 1 + (c.lon as number))
    const donde = `${hoja} campo ${c.n}${c.casilla ? ` [${c.casilla}]` : ''}`
    // Una constante manda sobre el tipo (la página «02B00» viene como «Num» en el Excel de la AEAT).
    if (c.constante !== null) { if (v !== c.constante) fallos.push(`${donde}: tiene «${v}» y tiene que ser «${c.constante}».`) }
    else if (c.tipo === 'Num' && !/^[0-9]+$/.test(v) && !(v.trim() === '' && c.casilla === null)) fallos.push(`${donde}: solo admite cifras («${v}»).`)
    else if (c.tipo === 'N' && !/^N?[0-9]+$/.test(v)) fallos.push(`${donde}: solo admite cifras y una N delante («${v}»).`)
    else if ((c.tipo === 'An' || c.tipo === 'A') && !/^[0-9A-ZÑ <>/]*$/.test(v)) fallos.push(`${donde}: solo admite letras, cifras y blancos.`)
    if (c.casilla !== null && (c.lon === 17 || (hoja === 'DP39006' && c.lon === 5 && c.tipo === 'Num')) && /^N?[0-9]+$/.test(v) && !(c.casilla in casillas)) {
      casillas[c.casilla] = (v.startsWith('N') ? -1 : 1) * Number(v.replace('N', '')) / 100
    }
  }
}

// eslint-disable-next-line no-restricted-syntax
const dos = (n: number) => n.toFixed(2)
const suma = (c: Record<string, number>, k: readonly string[]) => Math.round(k.reduce((s, x) => s + (c[x] ?? 0), 0) * 100) / 100

/** Relee el fichero: estructura, cada campo contra el diseño y las sumas de la AEAT que Sumied rellena. */
export function comprobar390(fichero: string, d?: Pick<Datos390, 'ejercicio'>): Comprobacion {
  const fallos: string[] = []
  const casillas: Record<string, number> = {}
  if (/[\r\n\t]/.test(fichero)) fallos.push('El fichero no puede llevar saltos de línea ni tabuladores.')
  const m = fichero.match(/^<T3900(\d{4})0A0000><AUX>([\s\S]{300})<\/AUX>([\s\S]*)<\/T3900\1(?:0A)0000>$/)
  if (!m) return { ok: false, fallos: [...fallos, 'La cabecera o el cierre del fichero no son los del diseño (<T3900EEEE0A0000> … </T3900EEEE0A0000>).'], casillas }
  if (d && m[1] !== String(d.ejercicio)) fallos.push(`El fichero es del ejercicio ${m[1]} y la declaración del ${d.ejercicio}.`)
  let resto = m[3]
  for (const p of PAGINAS) {
    const total = H[p].total as number
    const texto = resto.slice(0, total)
    if (!texto.startsWith(abre(p)) || !texto.endsWith(cierra(p))) { fallos.push(`Falta la página ${ETIQUETA[p].slice(0, 2)} (o no está en su sitio).`); break }
    leerPagina(p, texto, fallos, casillas)
    resto = resto.slice(total)
  }
  if (resto.length) fallos.push('El fichero lleva algo más que las páginas del diseño.')

  if (!fallos.length) {
    const c = casillas
    const debe = (casilla: string, valor: number, como: string) => {
      if (Math.abs((c[casilla] ?? 0) - valor) > 0.004) fallos.push(`La casilla [${casilla}] dice ${dos(c[casilla] ?? 0)} y ${como} da ${dos(valor)}.`)
    }
    debe('65', suma(c, ['47']) - suma(c, ['64']), '[47] − [64]')
    debe('87', 100, 'el territorio común (todo es territorio común)')
  }
  return { ok: fallos.length === 0, fallos, casillas }
}
