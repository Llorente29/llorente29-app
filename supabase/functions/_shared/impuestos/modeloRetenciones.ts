// supabase/functions/_shared/impuestos/modeloRetenciones.ts
//
// EL FICHERO DEL 111 Y DEL 115 (diseños de registro dr111e16v18.xls y DR115e15v13.xls
// de la AEAT) Y SU COMPROBACIÓN. Vale para subirlo a la web de Hacienda («Importar»)
// y es el mismo que lleva la presentación directa.
//
// Núcleo puro: sin red, sin base, sin Deno ni Node. Ni una posición escrita a mano:
// el fichero se construye recorriendo el diseño (drRetenciones.ts, que sale de los
// Excel oficiales con scripts/conta/impuestos/retenciones.mjs) y se comprueba
// releyéndolo contra el mismo diseño y contra las casillas de la declaración.
//
// Lo que se genera: la cabecera y la página 01, que es la única. Una declaración
// normal: las complementarias ([29] del 111 y [04] del 115) no salen de Sumied.
//
// Importes: 15 enteros y 2 decimales (17 posiciones), sin coma; los perceptores, un
// número entero. Nada puede ser negativo.

import { alfanumerico, type Comprobacion, importe } from './dr390.ts'
import type { CampoDr } from './dr390e26.ts'
import { DR_RETENCIONES } from './drRetenciones.ts'

export type ModeloRetenciones = '111' | '115'

export interface DatosRetenciones {
  modelo: ModeloRetenciones
  ejercicio: number
  /** '1T'…'4T' o '01'…'12'. */
  periodo: string
  nif: string
  /** Razón social, o los apellidos si es persona física. */
  nombre: string
  /** Solo persona física. */
  nombrePila?: string | null
  /** I, a ingresar · U, domiciliado · N, negativa. */
  tipo: 'I' | 'U' | 'N'
  /** Solo domiciliado: ES + 22 cifras. */
  iban?: string | null
  /** Casillas con valor. Las que falten van a cero. */
  casillas: Record<string, number>
  /** Del programa que genera el fichero (Nota 1 de la cabecera). Sin su NIF, esas posiciones van en blanco. */
  programa: { version: string; nifDesarrollo: string }
}

export class FicheroNoValeRetenciones extends Error {
  readonly fallos: string[]
  constructor(fallos: string[]) {
    super(fallos.join(' '))
    this.name = 'FicheroNoValeRetenciones'
    this.fallos = fallos
  }
}

/** Cada renglón del impreso: perceptores, base y retención. */
const RENGLONES: Readonly<Record<ModeloRetenciones, readonly (readonly [string, string, string])[]>> = {
  '111': [['01', '02', '03'], ['04', '05', '06'], ['07', '08', '09'], ['10', '11', '12'], ['13', '14', '15'], ['16', '17', '18'], ['19', '20', '21'], ['22', '23', '24'], ['25', '26', '27']],
  '115': [['01', '02', '03']],
}
/** La suma de retenciones, lo de la declaración anterior (solo complementarias) y el resultado. */
const TOTALES: Readonly<Record<ModeloRetenciones, { suma: string; anterior: string; resultado: string }>> = {
  '111': { suma: '28', anterior: '29', resultado: '30' }, '115': { suma: '03', anterior: '04', resultado: '05' },
}
const LARGO_IMPORTE = 17

const cent = (n: number | undefined) => Math.round((n ?? 0) * 100)
const euros = (c: number) => `${Math.trunc(c / 100)},${String(Math.abs(c % 100)).padStart(2, '0')} €`
const ibanLimpio = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, '').toUpperCase()
const esPersona = (nif: string) => /^[0-9KLMXYZ]/.test(nif)

/** Lo que no cuadra en los datos, antes de escribir nada. */
function validar(d: DatosRetenciones): string[] {
  const f: string[] = [], c = (k: string) => cent(d.casillas[k]), t = TOTALES[d.modelo]
  const nif = alfanumerico(d.nif, LARGO_IMPORTE).trim()
  if (!Number.isInteger(d.ejercicio) || d.ejercicio < 2016 || d.ejercicio > 2100) f.push(`El ejercicio ${d.ejercicio} no es de este diseño.`)
  if (!/^([1-4]T|0[1-9]|1[0-2])$/.test(d.periodo)) f.push(`El periodo «${d.periodo}» no es de un ${d.modelo}.`)
  if (!/^[0-9A-Z]{9}$/.test(nif)) f.push('El NIF de la empresa tiene que tener 9 letras o cifras.')
  if (!alfanumerico(d.nombre, 60).trim()) f.push('Falta el nombre o la razón social de la empresa.')
  if (esPersona(nif) && !alfanumerico(d.nombrePila ?? '', 20).trim()) f.push('Para una persona física hace falta el nombre aparte de los apellidos.')
  const desarrollo = d.programa.nifDesarrollo.trim()
  if (desarrollo && !/^[0-9A-Z]{9}$/.test(alfanumerico(desarrollo, LARGO_IMPORTE).trim())) f.push('El NIF de la empresa que hace el programa no tiene 9 letras o cifras.')

  const campos = new Set(DR_RETENCIONES[d.modelo].pagina.campos.map((x) => x.casilla))
  for (const [k, v] of Object.entries(d.casillas)) {
    if (!campos.has(k)) f.push(`El ${d.modelo} no tiene casilla [${k}].`)
    else if (!Number.isFinite(v)) f.push(`La casilla [${k}] no es un número.`)
    else if (v < 0) f.push(`La casilla [${k}] sale negativa (${euros(cent(v))}) y el ${d.modelo} no lo admite: mira los abonos del periodo.`)
  }
  if (f.length) return f

  for (const [n, base, retenido] of RENGLONES[d.modelo]) {
    if (!Number.isInteger(d.casillas[n] ?? 0)) f.push(`La casilla [${n}] son personas: tiene que ser un número entero.`)
    if ((c(base) > 0 || c(retenido) > 0) && c(n) === 0) f.push(`Falta a cuántas personas se pagó: la casilla [${n}] está a cero y la [${base}] no.`)
    if (c(retenido) > c(base)) f.push(`Lo retenido en la [${retenido}] (${euros(c(retenido))}) pasa de lo pagado en la [${base}] (${euros(c(base))}).`)
  }
  const suma = RENGLONES[d.modelo].reduce((s, [, , r]) => s + c(r), 0)
  if (c(t.suma) !== suma) f.push(`La casilla [${t.suma}] dice ${euros(c(t.suma))} y las retenciones suman ${euros(suma)}.`)
  if (c(t.anterior) !== 0) f.push(`La casilla [${t.anterior}] es de las complementarias, y Sumied no las prepara.`)
  if (c(t.resultado) !== suma - c(t.anterior)) f.push(`La casilla [${t.resultado}] dice ${euros(c(t.resultado))} y tiene que ser ${euros(suma - c(t.anterior))}.`)
  if ((d.tipo === 'N') !== (c(t.resultado) === 0)) f.push(d.tipo === 'N' ? 'Una declaración negativa no puede tener importe a ingresar.' : 'Sin importe a ingresar, la declaración es negativa.')
  if (d.tipo === 'U' && !/^ES\d{22}$/.test(ibanLimpio(d.iban))) f.push('Para domiciliar hace falta la cuenta (IBAN español).')
  return f
}

/** Lo que va en cada campo de la página 01 que no es constante ni casilla. El diseño dice «en blanco» en los demás. */
function rellenar(c: CampoDr, d: DatosRetenciones): string {
  const lon = c.lon as number
  if (c.constante !== null) return c.constante
  if (c.casilla !== null) {
    const v = d.casillas[c.casilla] ?? 0
    return lon === LARGO_IMPORTE ? importe(v, lon, c.tipo === 'N') : String(v).padStart(lon, '0')
  }
  if (/^Tipo de declaración/.test(c.descripcion)) return d.tipo
  if (/Sujeto pasivo\. NIF/.test(c.descripcion)) return alfanumerico(d.nif, lon)
  if (/Apellidos$/.test(c.descripcion)) return alfanumerico(d.nombre, lon)
  if (/Sujeto pasivo\. Nombre$/.test(c.descripcion)) return alfanumerico(d.nombrePila ?? '', lon)
  if (/Ejercicio$/.test(c.descripcion)) return String(d.ejercicio)
  if (/Periodo$/.test(c.descripcion)) return d.periodo
  if (/IBAN$/.test(c.descripcion)) return (d.tipo === 'U' ? ibanLimpio(d.iban) : '').padEnd(lon, ' ')
  return ' '.repeat(lon)
}

/** El fichero entero. Lanza FicheroNoValeRetenciones si algo no cabe o no casa. */
export function generarRetenciones(d: DatosRetenciones): string {
  const fallos = validar(d)
  if (fallos.length) throw new FicheroNoValeRetenciones(fallos)
  const dr = DR_RETENCIONES[d.modelo]
  let p01 = ''
  for (const c of dr.pagina.campos) {
    if (c.pos !== p01.length + 1) throw new FicheroNoValeRetenciones([`El campo ${c.n} empieza en la ${c.pos} y va en la ${p01.length + 1}.`])
    const v = rellenar(c, d)
    if (v.length !== c.lon) throw new FicheroNoValeRetenciones([`El campo ${c.n} mide ${v.length} y tiene que medir ${c.lon}.`])
    p01 += v
  }
  let f = ''
  for (const c of dr.cabecera.campos) {
    if (/^Ejercicio/.test(c.descripcion)) f += d.ejercicio
    else if (/^Período/.test(c.descripcion)) f += d.periodo
    else if (/^Versión del Programa/.test(c.descripcion)) f += alfanumerico(d.programa.version, c.lon as number)
    else if (/^NIF Empresa Desarrollo/.test(c.descripcion)) f += alfanumerico(d.programa.nifDesarrollo, c.lon as number)
    else if (/^Contenido del fichero/.test(c.descripcion)) f += p01
    else if (c.constante !== null) f += c.constante.replace('AAAAPP', `${d.ejercicio}${d.periodo}`)
    else f += ' '.repeat(c.lon as number)
  }
  const r = comprobarRetenciones(f, d)
  if (!r.ok) throw new FicheroNoValeRetenciones(r.fallos)
  return f
}

/** Relee el fichero contra el diseño, y sus casillas contra las de la declaración. */
export function comprobarRetenciones(fichero: string, d: Pick<DatosRetenciones, 'modelo' | 'ejercicio' | 'periodo' | 'casillas'>): Comprobacion {
  const fallos: string[] = [], casillas: Record<string, number> = {}
  const { pagina } = DR_RETENCIONES[d.modelo]
  const abre = `<T${d.modelo}0${d.ejercicio}${d.periodo}0000><AUX>`, cierra = `</T${d.modelo}0${d.ejercicio}${d.periodo}0000>`
  const AUX = 300, CIERRE_AUX = '</AUX>'
  if (/[\r\n\t]/.test(fichero)) fallos.push('El fichero no puede llevar saltos de línea ni tabuladores.')
  const cuerpo = fichero.slice(abre.length + AUX + CIERRE_AUX.length, fichero.length - cierra.length)
  if (!fichero.startsWith(abre) || !fichero.endsWith(cierra) || fichero.slice(abre.length + AUX, abre.length + AUX + CIERRE_AUX.length) !== CIERRE_AUX) {
    return { ok: false, fallos: [...fallos, `La cabecera o el cierre no son los del ${d.modelo} del ${d.periodo}/${d.ejercicio}.`], casillas }
  }
  if (cuerpo.length !== pagina.total) return { ok: false, fallos: [...fallos, `La página 01 mide ${cuerpo.length} y tiene que medir ${pagina.total}.`], casillas }
  for (const c of pagina.campos) {
    const v = cuerpo.slice((c.pos as number) - 1, (c.pos as number) - 1 + (c.lon as number))
    const donde = `Campo ${c.n}${c.casilla ? ` [${c.casilla}]` : ''}`
    if (c.constante !== null && v !== c.constante) fallos.push(`${donde}: tiene «${v}» y tiene que ser «${c.constante}».`)
    else if (c.tipo === 'Num' && !/^\d+$/.test(v)) fallos.push(`${donde}: solo admite cifras («${v}»).`)
    else if (c.tipo === 'N' && !/^N?\d+$/.test(v)) fallos.push(`${donde}: solo admite cifras y una N delante («${v}»).`)
    else if (c.constante === null && (c.tipo === 'An' || c.tipo === 'A') && !/^[0-9A-ZÑ ]*$/.test(v)) fallos.push(`${donde}: solo admite letras, cifras y blancos.`)
    if (c.casilla === null || !/^N?\d+$/.test(v)) continue
    casillas[c.casilla] = (v.startsWith('N') ? -1 : 1) * Number(v.replace('N', '')) / (c.lon === LARGO_IMPORTE ? 100 : 1)
    if (cent(casillas[c.casilla]) !== cent(d.casillas[c.casilla])) fallos.push(`${donde}: en el fichero van ${euros(cent(casillas[c.casilla]))} y en la declaración hay ${euros(cent(d.casillas[c.casilla]))}.`)
  }
  return { ok: fallos.length === 0, fallos, casillas }
}
