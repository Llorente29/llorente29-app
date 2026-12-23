// supabase/functions/_shared/impuestos/dr303.ts
//
// I01a · 5 · EL FICHERO DEL 303 (diseño de registro DR303e26v101 de la AEAT,
// para presentaciones desde el ejercicio 2026) Y SU COMPROBACIÓN.
//
// Núcleo puro: sin red, sin base, sin Deno ni Node. Ni una posición escrita a
// mano: el fichero se construye recorriendo el diseño (dr303e26v101.ts, que
// sale del Excel oficial con scripts/conta/i01/dr303.mjs), y se comprueba
// releyéndolo contra el mismo diseño.
//
// Lo que se genera: la cabecera, la página 01 (identificación y régimen
// general), la 03 (información adicional y resultado) y la DID (cuenta). En el
// régimen simplificado (M303S), además, la 02 (sus módulos) y, en el 4T, la 04
// (exonerados del 390). No se genera la 05 (prorrata): quien la necesite no
// presenta desde Sumied todavía, y lo dice la comprobación del 303 antes de
// llegar aquí.
//
// Los importes van en euros con dos decimales: 15 enteros y 2 decimales, sin
// coma, ceros a la izquierda; los campos «N» con una N delante si son
// negativos. Lo alfanumérico, en mayúsculas, solo letras, números y blancos.

import { DR303E26V101, type CampoDr } from './dr303e26v101.ts'

export type TipoDeclaracion = 'C' | 'D' | 'G' | 'I' | 'N' | 'V' | 'U' | 'X'

/** M303S · Una actividad del régimen simplificado, con las letras del modelo (las da _conta_303_simplificado). */
export interface Actividad303 {
  /** En cifras: '722', '8495'. */
  epigrafe: string
  /** Solo 722: '1', transporte de mercancías que no son residuos. */
  indicador?: string | null
  modulos: { nombre: string; unidades: number; importe: number }[]
  C: number; D: number
  /** 1T a 3T: índice de temporada (0 sin temporada), % a cuenta e ingreso a cuenta. */
  Z?: number; E?: number; F?: number; dias_temporada?: number; dias?: number
  /** 4T: soportadas (con el 1 %), índice, resultado, % de la mínima, otros países, mínima y cuota. */
  G?: number; H?: number; I?: number; J?: number; K?: number; L?: number; M?: number; dias_4t?: number; soportadas?: number
}

export interface Datos303 {
  ejercicio: number
  /** '1T'…'4T' o '01'…'12'. */
  periodo: string
  nif: string
  nombre: string
  tipo: TipoDeclaracion
  /** Inscrita en el registro de devolución mensual (REDEME). */
  redeme: boolean
  sii: boolean
  /** Casillas con valor ('01', '27', '110'…). Las que falten van a cero. */
  casillas: Record<string, number>
  /** Para domiciliar (U) o para la devolución (D). ES + 22 cifras. */
  iban?: string | null
  sinActividad?: boolean
  /** M303S · Solo en el régimen simplificado: sus actividades y si presenta el 347 (página 04, 4T). */
  simplificado?: { actividades: Actividad303[]; presenta_347: boolean } | null
  /** Del programa que genera el fichero (Nota 1 de la cabecera). */
  programa: { version: string; nifDesarrollo: string }
}

export class FicheroNoVale extends Error {
  readonly fallos: string[]
  constructor(fallos: string[]) {
    super(fallos.length === 1 ? fallos[0] : `El fichero del 303 no vale: ${fallos.length} cosas no cuadran. ${fallos.slice(0, 3).join(' ')}`)
    this.name = 'FicheroNoVale'
    this.fallos = fallos
  }
}

const H = DR303E26V101.hojas
const ULTIMO = new Set(['4T', '12'])
const MENSUAL_1 = '01'

// ── Formato de cada campo ───────────────────────────────────────────────────
export function alfanumerico(v: string, lon: number): string {
  const limpio = v.normalize('NFD').replace(/Ñ/g, 'Ñ').replace(/ñ/g, 'ñ').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9Ñ ]/g, ' ').replace(/\s+/g, ' ').trim()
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

const esImporte = (c: CampoDr) => c.lon === 17 && (c.tipo === 'Num' || c.tipo === 'N')
const conSigno = (c: CampoDr) => c.tipo === 'N'

/** El valor de un campo que no es una casilla ni una constante: lo que dice la página de cada uno. */
type Relleno = (c: CampoDr) => string | undefined

function pagina(hoja: keyof typeof H, d: Datos303, relleno: Relleno): string {
  const campos = H[hoja].campos as readonly CampoDr[]
  let out = ''
  for (const c of campos) {
    if (c.pos === null || c.lon === null) throw new FicheroNoVale([`El diseño de ${hoja} tiene un campo sin posición (${c.n}).`])
    if (out.length + 1 !== c.pos) throw new FicheroNoVale([`${hoja}: el campo ${c.n} empieza en ${c.pos} y va en ${out.length + 1}.`])
    let v = relleno(c)
    if (v === undefined && c.constante !== null) v = c.constante
    if (v === undefined && c.casilla !== null) {
      if (esImporte(c)) v = importe(d.casillas[c.casilla] ?? 0, c.lon, conSigno(c))
    }
    if (v === undefined && /^Reservado/i.test(c.descripcion)) v = ' '.repeat(c.lon)
    if (v === undefined) throw new FicheroNoVale([`${hoja}: no se sabe qué poner en el campo ${c.n} («${c.descripcion.slice(0, 60)}»).`])
    if (v.length !== c.lon) throw new FicheroNoVale([`${hoja}: el campo ${c.n} mide ${v.length} y tiene que medir ${c.lon}.`])
    out += v
  }
  return out
}

/** Los indicadores de la página 01 (notas 3 a 9 del diseño), para el régimen general o el simplificado, sin prorrata ni foral. */
function indicadores01(d: Datos303): Record<number, string> {
  const ultimo = ULTIMO.has(d.periodo)
  return {
    11: '2', // no tributa exclusivamente a una Administración foral
    12: d.redeme ? '1' : '2',
    13: d.simplificado ? '1' : '3', // solo régimen simplificado, o solo general
    14: '2', // no es autoliquidación conjunta
    15: '2', // sin criterio de caja (lo comprueba el 303 antes)
    16: d.casillas['74'] || d.casillas['75'] ? '1' : '2', // CAJ1 · destinataria de operaciones con criterio de caja, si las informa
    17: ultimo ? '2' : ' ', // prorrata especial: blanco salvo en el último periodo (Nota 6)
    18: ultimo ? '2' : ' ',
    19: '2', // sin concurso de acreedores
    20: ' '.repeat(8),
    21: ' ',
    22: d.sii ? '1' : '2',
    23: ultimo ? (d.simplificado ? '1' : '2') : '0', // Nota 4: el simplificado no presenta el 390 y lleva la 04
    24: ultimo && d.simplificado ? (d.casillas['88'] ? '1' : '2') : '0', // Nota 3: si tuvo operaciones en el año; «0» para los no exonerados
    25: ['1T', '2T', '3T', '4T', MENSUAL_1].includes(d.periodo) ? '0' : '2', // Notas 8 y 9
  }
}

// ── M303S · Las páginas del régimen simplificado ───────────────────────────
/** Los campos de la página 02 de cada una de las dos actividades: el primero de su liquidación y el primero de su información. */
const EN_LA_02 = [{ liquida: 22, informa: 90 }, { liquida: 50, informa: 117 }]
const MODULOS_02 = 7
const POR_CIEN = 100

/** Un número sin signo con sus decimales, a la medida del campo. */
function numero(v: number, lon: number, decimales: number): string {
  const n = Math.round(v * 10 ** decimales)
  const t = String(n)
  if (n < 0 || t.length > lon) throw new FicheroNoVale([`El número ${v} no cabe en ${lon} posiciones.`])
  return t.padStart(lon, '0')
}

function pagina02(d: Datos303, actividades: Actividad303[]): string {
  const ultimo = ULTIMO.has(d.periodo)
  const valores = new Map<number, (c: CampoDr) => string>()
  const euros = (n: number, v: number | undefined) => valores.set(n, (c) => importe(v ?? 0, c.lon as number, conSigno(c)))
  const cifras = (n: number, v: number | undefined, decimales = 0) => valores.set(n, (c) => numero(v ?? 0, c.lon as number, decimales))
  actividades.forEach((a, i) => {
    const { liquida: l, informa: o } = EN_LA_02[i]
    valores.set(l, (c) => alfanumerico(a.epigrafe, c.lon as number))
    valores.set(l + 1, (c) => alfanumerico(a.indicador ?? '', c.lon as number))
    a.modulos.forEach((m, j) => { cifras(l + 2 + j * 2, m.unidades, 2); euros(l + 3 + j * 2, m.importe) })
    euros(l + 16, a.C); euros(l + 17, a.D)
    if (!ultimo) {
      cifras(l + 18, a.Z, 2); cifras(l + 19, a.E, 2); euros(l + 20, a.F)
      cifras(o, a.dias_temporada); cifras(o + 1, a.dias)
    } else {
      euros(l + 21, a.G); cifras(l + 22, a.H, 2); euros(l + 23, a.I); cifras(l + 24, a.J, 2); euros(l + 25, a.K); euros(l + 26, a.L); euros(l + 27, a.M)
      cifras(o + 3, a.dias_4t); euros(o + 5, a.soportadas)
    }
  })
  return pagina('DP30302', d, (c) => {
    const f = valores.get(c.n)
    if (f) return f(c)
    if (c.constante !== null || c.casilla !== null) return undefined
    // Lo que no lleva dato: las agrícolas, la segunda actividad si no hay, y el detalle de las horas, las mesas y los hornos (Sumied
    // guarda las unidades ya calculadas, no sus horas). Los números, a cero; las letras, en blanco.
    return (c.tipo === 'Num' || c.tipo === 'N' ? '0' : ' ').repeat(c.lon as number)
  })
}

/** Página 04 · Lo que diría el 390 de quien no lo presenta: actividades, territorio (todo común) y operaciones del año. */
function pagina04(d: Datos303, actividades: Actividad303[], presenta347: boolean): string {
  return pagina('DP30304', d, (c) => {
    if (c.n === 5) return ' '
    if (c.n >= 6 && c.n <= 17) {
      const a = actividades[Math.floor((c.n - 6) / 2)]
      if (!a) return ' '.repeat(c.lon as number)
      return c.n % 2 === 0 ? 'A03' : alfanumerico(a.epigrafe, 4) // A03: actividad empresarial que no es arrendar ni ganadería
    }
    if (c.n === 18) return presenta347 ? 'X' : ' '
    if (c.casilla !== null && c.lon === 5) return numero(c.casilla === '107' ? POR_CIEN : 0, 5, 2)
    return undefined
  })
}

/** El fichero entero, listo para F01 de PresBasicaDos. Lanza FicheroNoVale si algo no cabe o no casa. */
export function generar303(d: Datos303): string {
  const fallosEntrada = validarEntrada(d)
  if (fallosEntrada.length) throw new FicheroNoVale(fallosEntrada)
  const eeee = String(d.ejercicio)
  const ind = indicadores01(d)

  const p01 = pagina('DP30301', d, (c) => {
    switch (c.n) {
      case 5: return ' '
      case 6: return d.tipo
      case 7: return alfanumerico(d.nif, 9)
      case 8: return alfanumerico(d.nombre, 80)
      case 9: return eeee
      case 10: return d.periodo
      default: return ind[c.n]
    }
  })
  const p03 = pagina('DP30303', d, (c) => {
    if (c.casilla === '65') return importe(d.casillas['65'] ?? 100, c.lon as number, false)
    switch (c.n) {
      case 30: return d.sinActividad ? 'X' : ' '
      case 31: return ' '
      case 32: return ' '.repeat(13)
      case 33: return ' '
      case 35: return ' '
      case 36: return ' '
      default: return undefined
    }
  })
  const iban = (d.iban ?? '').replace(/\s+/g, '').toUpperCase()
  const devolucion = d.tipo === 'D' || d.tipo === 'X'
  const did = pagina('DP303DID', d, (c) => {
    switch (c.n) {
      case 5: return ' '.repeat(11)
      case 6: return (d.tipo === 'U' || devolucion ? iban : '').padEnd(34, ' ')
      case 7: return ' '.repeat(70)
      case 8: return ' '.repeat(35)
      case 9: return ' '.repeat(30)
      case 10: return ' '.repeat(2)
      case 11: return devolucion ? '1' : '0'
      default: return undefined
    }
  })

  const p02 = d.simplificado ? pagina02(d, d.simplificado.actividades) : ''
  const p04 = d.simplificado && ULTIMO.has(d.periodo) ? pagina04(d, d.simplificado.actividades, d.simplificado.presenta_347) : ''
  const contenido = p01 + p02 + p03 + p04 + did
  let cab = ''
  for (const c of H.DP30300.campos as readonly CampoDr[]) {
    switch (c.n) {
      case 4: cab += eeee; break
      case 5: cab += d.periodo; break
      case 9: cab += alfanumerico(d.programa.version, 4); break
      case 11: cab += alfanumerico(d.programa.nifDesarrollo, 9); break
      case 14: cab += contenido; break
      case 15: cab += `</T3030${eeee}${d.periodo}0000>`; break
      default:
        if (c.constante !== null) cab += c.constante
        else if (/Reservado/i.test(c.descripcion) && c.lon) cab += ' '.repeat(c.lon)
        else throw new FicheroNoVale([`Cabecera: no se sabe qué poner en el campo ${c.n}.`])
    }
  }
  const r = comprobar303(cab, d)
  if (!r.ok) throw new FicheroNoVale(r.fallos)
  return cab
}

function validarEntrada(d: Datos303): string[] {
  const f: string[] = []
  if (!Number.isInteger(d.ejercicio) || d.ejercicio < 2026) f.push(`Este diseño de registro es para el ejercicio 2026 en adelante, no para ${d.ejercicio}.`)
  if (!/^([1-4]T|0[1-9]|1[0-2])$/.test(d.periodo)) f.push(`El periodo «${d.periodo}» no es de un 303.`)
  if (!/^[0-9A-Z]{9}$/.test(alfanumerico(d.nif, 9).trim())) f.push('El NIF de la empresa tiene que tener 9 letras o cifras.')
  if (!alfanumerico(d.nombre, 80).trim()) f.push('Falta la razón social.')
  if (!/^[0-9A-Z]{9}$/.test(alfanumerico(d.programa.nifDesarrollo, 9).trim())) f.push('Falta el NIF de la empresa que hace el programa (Nota 1 de la cabecera).')
  if (d.simplificado) {
    const acts = d.simplificado.actividades
    if (!acts.length) f.push('Falta el detalle de los módulos: con la [47] o la [48] escritas a mano, este 303 se presenta en la web de Hacienda.')
    if (acts.length > EN_LA_02.length) f.push(`Tiene ${acts.length} actividades en el régimen simplificado y Sumied hace el fichero de dos: preséntalo en la web de Hacienda.`)
    if (acts.some((a) => !/^\d{3,4}$/.test(a.epigrafe))) f.push('Falta el epígrafe del I.A.E. de una actividad.')
    if (acts.some((a) => (a.G ?? 0) < 0 || (a.soportadas ?? 0) < 0)) f.push('El I.V.A. de tus compras del año sale negativo (más abonos que compras) y el modelo no lo admite: mira esos abonos o preséntalo en la web de Hacienda.')
    if (acts.some((a) => a.modulos.length > MODULOS_02)) f.push('Una actividad tiene más de siete módulos.')
  }
  const iban = (d.iban ?? '').replace(/\s+/g, '').toUpperCase()
  if ((d.tipo === 'U' || d.tipo === 'D') && !/^ES\d{22}$/.test(iban)) f.push(d.tipo === 'U' ? 'Para domiciliar hace falta la cuenta (IBAN español).' : 'Para la devolución hace falta la cuenta (IBAN español).')
  return f
}

// ── La comprobación: releer el fichero contra el diseño ────────────────────
export interface Comprobacion { ok: boolean; fallos: string[]; casillas: Record<string, number> }

function leerPagina(hoja: keyof typeof H, texto: string, fallos: string[], casillas: Record<string, number>) {
  const total = H[hoja].total as number
  if (texto.length !== total) { fallos.push(`${hoja}: mide ${texto.length} y tiene que medir ${total}.`); return }
  for (const c of H[hoja].campos as readonly CampoDr[]) {
    const v = texto.slice((c.pos as number) - 1, (c.pos as number) - 1 + (c.lon as number))
    const donde = `${hoja} campo ${c.n}${c.casilla ? ` [${c.casilla}]` : ''}`
    if (c.constante !== null && v !== c.constante) fallos.push(`${donde}: tiene «${v}» y tiene que ser «${c.constante}».`)
    else if (c.tipo === 'Num' && !/^[0-9]+$/.test(v) && !(v.trim() === '' && c.casilla === null)) fallos.push(`${donde}: solo admite cifras («${v}»).`)
    else if (c.tipo === 'N' && !/^N?[0-9]+$/.test(v)) fallos.push(`${donde}: solo admite cifras y una N delante («${v}»).`)
    else if ((c.tipo === 'An' || c.tipo === 'A') && !/^[0-9A-ZÑ <>/]*$/.test(v)) fallos.push(`${donde}: solo admite letras, cifras y blancos.`)
    if (c.casilla !== null && esImporte(c) && /^N?[0-9]+$/.test(v)) {
      casillas[c.casilla] = (v.startsWith('N') ? -1 : 1) * Number(v.replace('N', '')) / 100
    }
    if (c.casilla === '65' && /^[0-9]+$/.test(v)) casillas['65'] = Number(v) / 100
  }
}

// Para los mensajes: un cálculo local que siempre es un número (la casilla leída o 0).
// eslint-disable-next-line no-restricted-syntax
const dos = (n: number) => n.toFixed(2)

const suma = (c: Record<string, number>, k: string[]) => Math.round(k.reduce((s, x) => s + (c[x] ?? 0), 0) * 100) / 100

const POS_REGIMEN = (H.DP30301.campos as readonly CampoDr[]).find((c) => c.n === 13)?.pos ?? 0
/** El importe de un campo de la 02 que no es una casilla (las letras de cada actividad). */
function campoImporte(p02: string, n: number): number {
  const c = (H.DP30302.campos as readonly CampoDr[]).find((x) => x.n === n)
  if (!c?.pos || !c.lon) return 0
  const v = p02.slice(c.pos - 1, c.pos - 1 + c.lon)
  return (v.startsWith('N') ? -1 : 1) * Number(v.replace('N', '')) / 100
}

/** Relee el fichero: estructura, cada campo contra el diseño y las sumas de la AEAT. */
export function comprobar303(fichero: string, d?: Pick<Datos303, 'ejercicio' | 'periodo' | 'tipo'>): Comprobacion {
  const fallos: string[] = []
  const casillas: Record<string, number> = {}
  if (/[\r\n\t]/.test(fichero)) fallos.push('El fichero no puede llevar saltos de línea ni tabuladores (PresBasicaDos, F01).')
  const m = fichero.match(/^<T3030(\d{4})([0-9T]{2})0000><AUX>([\s\S]{300})<\/AUX>([\s\S]*)<\/T3030\1(?:\2)0000>$/)
  if (!m) return { ok: false, fallos: [...fallos, 'La cabecera o el cierre del fichero no son los del diseño (<T3030EEEEPP0000> … </T3030EEEEPP0000>).'], casillas }
  if (d && (m[1] !== String(d.ejercicio) || m[2] !== d.periodo)) fallos.push(`El fichero es del ${m[2]}/${m[1]} y la declaración del ${d.periodo}/${d.ejercicio}.`)
  const cuerpo = m[4]
  const p01 = cuerpo.match(/<T30301000>[\s\S]*?<\/T30301000>/)?.[0]
  const p02 = cuerpo.match(/<T30302000>[\s\S]*?<\/T30302000>/)?.[0]
  const p04 = cuerpo.match(/<T30304000>[\s\S]*?<\/T30304000>/)?.[0]
  const p03 = cuerpo.match(/<T30303000>[\s\S]*?<\/T30303000>/)?.[0]
  const did = cuerpo.match(/<T303DID00>[\s\S]*?<\/T303DID00>/)?.[0]
  if (!p01) fallos.push('Falta la página 01.')
  else leerPagina('DP30301', p01, fallos, casillas)
  // El régimen lo dice la página 01 (campo 13): «1», solo simplificado: lleva la 02 y, en el último periodo, la 04.
  const simplificado = p01?.slice(POS_REGIMEN - 1, POS_REGIMEN) === '1'
  if (simplificado !== !!p02) fallos.push(p02 ? 'Sobra la página 02: no está en el régimen simplificado.' : 'Falta la página 02 (régimen simplificado).')
  if ((simplificado && ULTIMO.has(m[2])) !== !!p04) fallos.push(p04 ? 'Sobra la página 04.' : 'Falta la página 04 (exonerados del 390).')
  if (p02) leerPagina('DP30302', p02, fallos, casillas)
  if (p04) leerPagina('DP30304', p04, fallos, casillas)
  if (!p03) fallos.push('Falta la página 03.')
  else leerPagina('DP30303', p03, fallos, casillas)
  if (!did) fallos.push('Falta la página DID.')
  else leerPagina('DP303DID', did, fallos, casillas)
  if ((p01 ?? '') + (p02 ?? '') + (p03 ?? '') + (p04 ?? '') + (did ?? '') !== cuerpo) fallos.push(`El fichero lleva algo más que las páginas 01, ${p02 ? '02, ' : ''}03${p04 ? ', 04' : ''} y DID, o en otro orden.`)

  if (p01 && p03) {
    const c = casillas
    const debe = (casilla: string, valor: number, como: string) => {
      if (Math.abs((c[casilla] ?? 0) - valor) > 0.004) fallos.push(`La casilla [${casilla}] dice ${dos(c[casilla] ?? 0)} y ${como} da ${dos(valor)}.`)
    }
    debe('27', suma(c, ['152', '167', '03', '155', '06', '09', '11', '13', '15', '158', '170', '18', '21', '24', '26']), 'la suma del IVA devengado')
    debe('45', suma(c, ['29', '31', '33', '35', '37', '39', '41', '42', '43', '44']), 'la suma del IVA deducible')
    debe('46', suma(c, ['27']) - suma(c, ['45']), '[27] − [45]')
    if (p02) {
      const ultimo = ULTIMO.has(m[2])
      const deLas = (campo: number) => Math.round(EN_LA_02.reduce((t, x) => t + campoImporte(p02, x.liquida + campo), 0) * 100) / 100
      debe('47', deLas(20), 'la suma de los ingresos a cuenta de las actividades')
      debe('48', deLas(27), 'la suma de las cuotas de las actividades')
      debe('50', suma(c, ['48']) - suma(c, ['49']), '[48] − [49]')
      debe('54', suma(c, [ultimo ? '50' : '47', '51', '52', '53']), `[${ultimo ? '50' : '47'}] + [51] + [52] + [53]`)
      debe('57', suma(c, ['55', '56']), '[55] + [56]')
      debe('58', suma(c, ['54']) - suma(c, ['57']), '[54] − [57]')
    }
    if (p04) debe('88', suma(c, ['80', '81', '93', '94', '83', '84', '125', '126', '127', '128', '86', '95', '96', '97', '98']) - suma(c, ['79', '99']), 'la suma de las operaciones del año')
    debe('64', suma(c, ['46', '58', '76']), '[46] + [58] + [76]')
    debe('66', Math.round((c['64'] ?? 0) * (c['65'] ?? 0)) / 100, '[64] × [65] %')
    debe('87', suma(c, ['110']) - suma(c, ['78']), '[110] − [78]')
    debe('69', suma(c, ['66', '77', '68', '108']) - suma(c, ['78']), '[66] + [77] − [78] + [68] + [108]')
    debe('71', suma(c, ['69', '109']) - suma(c, ['70', '112']), '[69] − [70] + [109] − [112]')
    const tipo = d?.tipo ?? p01.slice(12, 13)
    const r = c['71'] ?? 0
    if (r > 0 && !['I', 'U', 'G'].includes(tipo)) fallos.push(`Sale a ingresar (${dos(r)}) y el tipo de declaración es «${tipo}».`)
    if (r < 0 && !['C', 'D', 'V', 'X'].includes(tipo)) fallos.push(`Sale a compensar o devolver (${dos(r)}) y el tipo de declaración es «${tipo}».`)
    if (r === 0 && tipo !== 'N') fallos.push(`Sale cero y el tipo de declaración es «${tipo}», no «N».`)
    if (tipo === 'D' && !ULTIMO.has(m[2]) && p01.slice(109, 110) !== '1') fallos.push('Solo se pide la devolución en el último periodo, salvo en el registro de devolución mensual.')
  }
  return { ok: fallos.length === 0, fallos, casillas }
}
