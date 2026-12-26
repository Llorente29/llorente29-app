// src/modules/conta/gestoria/r22/lineas.ts
//
// R22c · El nombre de cada línea de la factura de QBO y el agrupado de la gestión laboral (Julio, 28/11). Puro: no lee
// nada.
//
//   · Un concepto de la tabla aprobada (CONCEPTOS_APROBADOS de _shared/cegidMandar.ts: el único sitio de los nombres)
//     → su nombre + « · » + el mes: «Gestoría mensual · octubre 2026». QBO cobra a MES VENCIDO: el mes es el de antes
//     del de la factura (mesDelServicio), salvo que el texto de GoCardless diga otro («· Cuota agosto 2026» →
//     agosto 2026; «… OCTUBRE» → octubre).
//   · La gestión laboral: una fila de grupo «Gestión laboral · mes» sin importes y, debajo, un trabajador por línea (su
//     nombre, del texto de GoCardless sin «GESTION LABORAL», en formato normal). Un cobro suelto de laboral va en el
//     grupo de su mes. Sin nombre de trabajador: a «Para mirar».
//   · R22d · Una línea que nombra a varios trabajadores (« Y », «,», « E » o «/») se parte en uno por trabajador si el
//     importe se reparte en partes iguales al céntimo y cada nombre parece el de una persona (nombre y apellido, solo
//     letras, ni una empresa ni el cliente): cantidad 1 y precio = importe / N. La base y el total no cambian. Si no se
//     reparte justo o el troceo es dudoso (un «-», un apellido con «Y», una sola palabra, una empresa): no se parte y va
//     a «Para mirar» («Dos trabajadores en una línea»), como antes. A10 · «(2) NOMBRE UNO - NOMBRE DOS»: el número dice
//     cuántos son y « - » también los separa (si son tantos como dice y se reparte justo; si no, como antes).
//   · A10 · Un cobro de antes (su cargo, de un mes anterior al de la factura): el mes, el de antes del de su cargo. Sin ser
//     QBO, el nombre de la línea es el de su concepto (nombresPropios.ts); el mes y el agrupado, los mismos.
//   · Un concepto fuera de la tabla (un trámite, un recargo, un alta de autónomo…): SIN mes, con el título del
//     concepto en Cegid en formato normal. Si Cegid no le da título: su texto de GoCardless sin el nombre del cliente,
//     con mayúscula inicial, y a «Para mirar» («texto sin servicio conocido»).
//   · Debajo del nombre, la explicación del servicio solo si «Tarifa y paquetes» la tiene (conta_servicio.incluye).
//   · R22f · «GESTION LABORAL (2)» (sin nombres): 2 × «Trabajador sin nombre» a importe / 2 si cuadra al céntimo, y a
//     «Para mirar». Una línea corregida («El servicio o el mes», correcciones.ts) sale con el servicio, el mes y los
//     trabajadores corregidos, y no va a «Para mirar» por lo que ya se ha corregido.
// Lo prueba tests/unit/modules/conta/r22/lineas.test.ts.

import { CONCEPTOS_APROBADOS, CONCEPTOS_CEGID } from '../../cegidMandar.ts'
import { mesDeLinea, type FilaQbo } from '../../facturaQboPdf.ts'
import type { CorreccionServicio } from './correcciones.ts'

/** R22f · Cómo sale un trabajador de «GESTION LABORAL (N)», mientras no se corrija con su nombre. */
export const TRABAJADOR_SIN_NOMBRE = 'Trabajador sin nombre'

/**
 * A11 (Julio, 02/12) · El recargo por cobro devuelto, en una factura con los nombres de sus conceptos (la autónoma): con este
 * nombre (no el de Cegid, «Recargo Aplicado por Cobro Devuelto») y, como las demás líneas, con su mes al final. En QBO, como
 * estaba (un concepto fuera de la tabla, sin mes).
 */
export const RECARGO_COBRO_DEVUELTO = 'Recargo por cobro devuelto'

/** El concepto de Cegid de la gestión laboral: el que se agrupa por trabajadores. */
export const CONCEPTO_LABORAL = '0008'

/**
 * Los servicios con nombre propio, por su concepto de Cegid, con el nombre de la tabla aprobada (un solo sitio: si se
 * cambia allí, cambia en todas las facturas) y la clave de su servicio en «Tarifa y paquetes» (conta_servicio.clave),
 * de donde sale su explicación.
 */
export const SERVICIOS_QBO: Readonly<Record<string, { nombre: string; claves: readonly string[] }>> = (() => {
  const claves: Record<string, string[]> = {
    '00001': ['gestoria_mensual'],
    '0008': ['gestion_laboral'],
    '0016': ['contasimple software', 'contasimple'],
    '0021': ['vigilancia de notificaciones'],
    '0034': ['oficina virtual mensual', 'oficina virtual'],
  }
  const r: Record<string, { nombre: string; claves: readonly string[] }> = {}
  for (const c of Object.values(CONCEPTOS_APROBADOS)) if (claves[c.codigo]) r[c.codigo] = { nombre: c.nombre, claves: claves[c.codigo] }
  return r
})()

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '')

/** El mes del servicio que cobra una factura del mes `mes` (AAAA-MM): el anterior (QBO cobra a mes vencido). */
export function mesDelServicio(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  const t = a * 12 + (m - 1) - 1
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}

const M = `(${MESES.join('|')})`
/**
 * Dónde dice un texto su mes: «Cuota agosto 2026», «mes de octubre», o el mes al final o entre paréntesis
 * («… CEDIEL OCTUBRE», «(OCTUBRE EN NOVIEMBRE)»). Un mes en medio del texto no cuenta: puede ser un apellido (Abril).
 */
const MES_CUOTA = new RegExp(`\\b(?:cuota|mes)(?:\\s+de)?\\s+${M}\\b(?:\\s+(?:de\\s+)?(\\d{4}))?`)
const MES_FINAL = new RegExp(`\\(?\\b${M}\\b(?:\\s+en\\s+${M})?(?:\\s+(?:de\\s+)?(\\d{4}))?\\)?\\s*$`)

/**
 * El mes que dice el texto de GoCardless (AAAA-MM), o null. Con año («Cuota agosto 2026»), ése; sin año, el último
 * mes con ese nombre que no pasa del mes de la factura.
 */
export function mesDelTexto(texto: string, mes: string): string | null {
  const t = sinTildes(texto).toLowerCase().replace(/\s+/g, ' ').trim()
  const c = MES_CUOTA.exec(t)
  const f = c ? null : MES_FINAL.exec(t)
  const nombre = c ? c[1] : f?.[1]
  if (!nombre) return null
  const anioTxt = c ? c[2] : f?.[3]
  const n = MESES.indexOf(nombre) + 1
  const [a, mm] = mes.split('-').map(Number)
  const anio = anioTxt ? Number(anioTxt) : n <= mm ? a : a - 1
  return `${anio}-${String(n).padStart(2, '0')}`
}

const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e'])
/** Un nombre de persona en formato normal: «ANA PRUEBA DEL EJEMPLO» → «Ana Prueba del Ejemplo». Si ya mezcla mayúsculas y minúsculas, tal cual. */
export function nombreNormal(t: string): string {
  const s = t.replace(/\s+/g, ' ').trim()
  const letras = s.replace(/[^\p{L}]/gu, '')
  if (letras && letras !== letras.toUpperCase() && letras !== letras.toLowerCase()) return s
  return s.toLowerCase().split(' ').map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.replace(/^(\(?)(\p{L})/u, (_, a: string, b: string) => a + b.toUpperCase()))).join(' ')
}

/** Las palabras que Cegid escribe sin tilde y una factura lleva con ella. */
const TILDES: Record<string, string> = {
  tramite: 'trámite', tramites: 'trámites', gestion: 'gestión', gestoria: 'gestoría', autonomo: 'autónomo', autonomos: 'autónomos',
  declaracion: 'declaración', constitucion: 'constitución', elaboracion: 'elaboración', legalizacion: 'legalización', reconstruccion: 'reconstrucción',
  fiscalizacion: 'fiscalización', colaboracion: 'colaboración', notaria: 'notaría', electronico: 'electrónico', certificacion: 'certificación',
  regularizacion: 'regularización', liquidacion: 'liquidación', informacion: 'información', modificacion: 'modificación', tramitacion: 'tramitación',
}
/** Un texto en formato normal: mayúscula inicial y lo demás en minúscula, con las tildes que Cegid se come. */
export function fraseNormal(t: string): string {
  const s = t.replace(/\s+/g, ' ').trim().toLowerCase().split(' ').map((p) => TILDES[p] ?? p).join(' ')
  return s.replace(/^(\p{L})/u, (x) => x.toUpperCase())
}

const LABORAL = /^\(?\s*GEST[A-ZÁÉÍÓÚ]*\s+LABORAL\s*\)?/i
/** El mes al final del nombre o entre paréntesis (no en medio: puede ser un apellido). */
const MES_EN_NOMBRE = new RegExp(`\\s*\\(?\\b${M}\\b(?:\\s+en\\s+${M})?(?:\\s+(?:de\\s+)?\\d{4})?\\)?\\s*$`, 'i')
/** El trabajador de una línea de laboral: el texto de GoCardless sin «GESTION LABORAL» (y sin el mes que lleve). */
export function trabajadorDe(texto: string): string {
  const nfc = texto.normalize('NFC')
  // Se mira sin tildes y se corta el texto con tildes en el mismo sitio (quitar una tilde no cambia el largo en NFC).
  const s = sinTildes(nfc).replace(LABORAL, '')
  const resto = nfc.slice(nfc.length - s.length)
  const sinMes = sinTildes(resto).replace(MES_EN_NOMBRE, '')
  return nombreNormal(resto.slice(0, sinMes.length).replace(/^[\s\-–·:,]+|[\s\-–·:,]+$/g, '').replace(/^\((.*)\)$/, '$1'))
}

/** Por qué una línea de laboral necesita que la mire una persona, o null. */
export function avisoDeTrabajador(nombre: string, cliente: string | null): 'sin_trabajador' | 'dos_trabajadores' | null {
  const n = sinTildes(nombre).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
  const c = sinTildes(cliente ?? '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!n || /^\d+$/.test(n) || /\b(EMPLEADOS?|TRABAJADORES|HASTA)\b/.test(n) || (c && (n === c || c.startsWith(n) || n.startsWith(c)))) return 'sin_trabajador'
  if (/\s-\s?|\s?-\s|\w-\w|\sY\s|\sE\s|\/|,/.test(` ${sinTildes(nombre).toUpperCase()} `)) return 'dos_trabajadores'
  return null
}

/** Lo que separa a dos trabajadores en una línea de laboral: « Y », « E », «,» o «/». */
const ENTRE_TRABAJADORES = /\s+[YyEe]\s+|\s*,\s*|\s*\/\s*/
/** Las palabras de una empresa, que no son el nombre de una persona. */
const DE_EMPRESA = /\b(S\s?L|S\s?A|S\s?L\s?U|S\s?C|C\s?B|S\s?C\s?P|SOCIEDAD|LIMITADA|ANONIMA|COOPERATIVA|ASOCIACION|FUNDACION|COMUNIDAD|LOGISTICS|SERVICIOS|GRUPO|EMPRESA|AUTONOMO|COLABORADOR)\b/
const PALABRAS_DE_UNION = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS'])

/**
 * R22d · Los trabajadores de una línea de laboral que nombra a varios (el nombre, como lo da trabajadorDe), si se puede
 * partir: dos o más nombres separados por « Y », « E », «,» o «/», cada uno con nombre y apellido (dos palabras o más,
 * solo letras), ninguno una empresa ni el cliente, sin «-» (no se sabe dónde corta) y el importe en partes iguales al
 * céntimo. Si no, null: no se parte.
 */
export function trabajadoresDe(nombre: string, baseCent: number, cliente: string | null): string[] | null {
  const s = nombre.replace(/\s+/g, ' ').trim()
  // A10 · «(2) NOMBRE UNO - NOMBRE DOS»: el número dice cuántos son, y entonces « - » (con espacios) también los separa.
  const cuantos = /^\((\d{1,2})\)\s*(.+)$/.exec(s)
  if (!s || (!cuantos && /-|–/.test(s))) return null
  const partes = (cuantos ? cuantos[2].split(new RegExp(`\\s+[-–]\\s+|${ENTRE_TRABAJADORES.source}`)) : s.split(ENTRE_TRABAJADORES)).map((p) => p.trim())
  if (cuantos && (partes.length !== Number(cuantos[1]) || partes.some((p) => /-|–/.test(p)))) return null
  if (partes.length < 2 || !Number.isInteger(baseCent) || baseCent <= 0 || baseCent % partes.length !== 0) return null
  for (const p of partes) {
    const m = sinTildes(p).toUpperCase()
    if (!/^[\p{L}' .]+$/u.test(p)) return null
    const palabras = m.split(' ').filter((x) => x && !PALABRAS_DE_UNION.has(x))
    if (palabras.length < 2 || palabras.some((x) => x.replace(/\./g, '').length < 2)) return null
    if (DE_EMPRESA.test(m.replace(/\./g, ''))) return null
    if (avisoDeTrabajador(p, cliente) !== null) return null
  }
  return partes.map(nombreNormal)
}

/** El texto de GoCardless sin el nombre del cliente, con mayúscula inicial (para lo que no tiene servicio conocido). */
export function textoSinCliente(texto: string, cliente: string | null): string {
  let t = texto.replace(/\s+/g, ' ').trim()
  const c = (cliente ?? '').replace(/\s+/g, ' ').trim()
  if (c) {
    const sin = (x: string) => sinTildes(x).toUpperCase()
    const i = sin(t).indexOf(sin(c))
    if (i >= 0) t = t.slice(0, i) + t.slice(i + c.length)
  }
  t = t.replace(/^[\s\-–·:,]+|[\s\-–·:,]+$/g, '').replace(/\s+(de|del|para|a)$/i, '').trim()
  return fraseNormal(t || texto)
}

/** R22g · Las formas de sociedad, al final del nombre: «SOCIEDAD LIMITADA», «SL», «S.L.»… → «, S.L.». */
const FORMAS: [RegExp, string][] = [
  [/[\s,]*\b(SOCIEDAD\s+LIMITADA\s+UNIPERSONAL|S\.?\s?L\.?\s?U\.?)$/i, 'S.L.U.'],
  [/[\s,]*\b(SOCIEDAD\s+LIMITADA\s+LABORAL|S\.?\s?L\.?\s?L\.?)$/i, 'S.L.L.'],
  [/[\s,]*\b(SOCIEDAD\s+LIMITADA|S\.?\s?L\.?)$/i, 'S.L.'],
  [/[\s,]*\b(SOCIEDAD\s+AN[OÓ]NIMA|S\.?\s?A\.?)$/i, 'S.A.'],
  [/[\s,]*\b(COMUNIDAD\s+DE\s+BIENES|C\.?\s?B\.?)$/i, 'C.B.'],
]
/** Las palabras de un nombre de empresa que se escriben con tilde. */
const TILDES_NOMBRE: Record<string, string> = { clinica: 'clínica', gestion: 'gestión', asesoria: 'asesoría', consultoria: 'consultoría', ingenieria: 'ingeniería',
  peluqueria: 'peluquería', panaderia: 'panadería', cafeteria: 'cafetería', farmacia: 'farmacia', optica: 'óptica', tecnologia: 'tecnología', energia: 'energía', medico: 'médico', dental: 'dental' }
/** Una palabra de un nombre en mayúsculas: las siglas (sin vocales, o la primera de 2–3 letras) se quedan como están. */
function palabraDeNombre(p: string, i: number): string {
  const sin = sinTildes(p).toLowerCase()
  if (/^[A-ZÑ]{2,3}$/.test(p) && (i === 0 || !/[AEIOU]/.test(p))) return p
  if (i > 0 && MINUSCULAS.has(sin)) return sin
  const t = TILDES_NOMBRE[sin] ?? p.toLowerCase()
  return t.replace(/^(\p{L})/u, (x) => x.toUpperCase())
}

/**
 * R22g · El texto que se propone en «Añadir un texto»: lo que el texto de GoCardless añade al nombre del servicio,
 * limpio. Sin «Gestión» delante, sin el nombre del servicio, en letra normal y con la forma de la sociedad al final:
 * «Vigilancia de Notificaciones EMPRESA DE EJEMPLO SOCIEDAD LIMITADA» → «Empresa de Ejemplo, S.L.». Si no añade
 * nada, vacío. Como mucho MAX_TEXTO (80) letras.
 */
export function textoPropuesto(textoGc: string, servicio: string): string {
  let t = textoGc.normalize('NFC').replace(/\s+/g, ' ').trim()
  const quitarDelante = (x: string) => {
    const q = sinTildes(x).toUpperCase().replace(/\s+/g, ' ').trim()
    if (q && sinTildes(t).toUpperCase().startsWith(q)) { t = t.slice(q.length).replace(/^[\s\-–·:,.]+/, ''); return true }
    return false
  }
  for (let i = 0; i < 3; i++) if (!(quitarDelante('Gestion ') || quitarDelante(servicio))) break
  t = t.replace(/^[\s\-–·:,.]+|[\s\-–·:,]+$/g, '')
  if (!t) return ''
  let forma = ''
  for (const [re, f] of FORMAS) if (re.test(t)) { t = t.replace(re, '').trim(); forma = f; break }
  const letras = t.replace(/[^\p{L}]/gu, '')
  const enMayusculas = !!letras && letras === letras.toUpperCase()
  if (enMayusculas) t = t.split(' ').map(palabraDeNombre).join(' ')
  const r = t ? (forma ? `${t}, ${forma}` : t) : ''
  return r.slice(0, 80).trim()
}

export interface LineaParaNombrar {
  /** El concepto de Cegid de la línea. */
  concepto: string
  /** El texto de GoCardless (o del banco). */
  texto: string
  baseCent: number
}
export interface NombreDeLinea {
  /** «Gestoría mensual», «Gestión laboral», «Alta de autónomo»… */
  nombre: string
  /** AAAA-MM del servicio, o null (un trámite suelto no lleva mes). */
  mes: string | null
  /** Un servicio de la tabla aprobada. */
  conocido: boolean
  /** Lo que se pone en «Para mirar», si algo. */
  aviso: 'sin_servicio' | null
}

/**
 * El nombre de una línea. `titulos` son los títulos de los conceptos en Cegid (por código); `cliente`, el nombre del
 * cliente (para quitarlo del texto).
 */
export function nombreDeLinea(l: LineaParaNombrar, mes: string, titulos: ReadonlyMap<string, string | null>, cliente: string | null): NombreDeLinea {
  const codigo = l.concepto.trim()
  const s = SERVICIOS_QBO[codigo]
  if (s) return { nombre: s.nombre, mes: mesDelTexto(l.texto, mes) ?? mesDelServicio(mes), conocido: true, aviso: null }
  const titulo = titulos.get(codigo)?.trim()
  if (titulo) return { nombre: fraseNormal(titulo), mes: null, conocido: false, aviso: null }
  return { nombre: textoSinCliente(l.texto, cliente), mes: null, conocido: false, aviso: 'sin_servicio' }
}

/** La explicación de un servicio, de «Tarifa y paquetes» (conta_servicio.incluye por su clave); si no la tiene, null. */
export function explicacionDe(concepto: string, incluye: ReadonlyMap<string, string>): string | null {
  for (const k of SERVICIOS_QBO[concepto.trim()]?.claves ?? []) { const t = incluye.get(k)?.trim(); if (t) return t }
  return null
}

export interface LineaFactura extends LineaParaNombrar {
  clave: string
  /** R22f · «El servicio o el mes» corregido de esta línea, si lo tiene. */
  correccion?: CorreccionServicio
  /** A09 · Partida como Cegid: su cantidad y su precio (hasta 4 decimales); la fila los pinta (2 × 1,6529 €). */
  cantidad?: number
  precio?: number
  /** SBE1 · Un cobro de GoCardless sin base exacta: en la laboral, su último trabajador lleva los decimales del precio. */
  sinBaseExacta?: boolean
  /** A10 · El nombre con el concepto de la empresa (nombresPropios.ts), si no es QBO; sin él, el de QBO. */
  nombrePropio?: string | null
  /** A10 · El mes (AAAA-MM) del cargo de un cobro de antes (anterior al de la factura): su servicio, el mes de antes de ése. */
  mesCargo?: string | null
  /**
   * R21t · El «Texto en la factura» elegido con el concepto en «Facturar el mes»: la línea dice ese texto en lugar del nombre
   * del concepto (como «en lugar del nombre» de A05), con el mes detrás si su concepto lo lleva. Una corrección de la revisión
   * («El servicio o el mes») manda sobre él. En la gestión laboral no cambia nada (va por trabajadores).
   */
  textoFactura?: string | null
}

/**
 * A09 · El importe sin redondear de una fila (cantidad × precio, en diezmillonésimas de euro) si no es el de siempre (cantidad 1
 * y precio en céntimos exactos); si no, null. Con él, el IVA de su tipo es el de Cegid (iva.ts, cuotasDeLineas).
 */
export function exactaDeFila(f: FilaQbo): { exacta: bigint } | null {
  return f.tipo === 'linea' ? exactaDe(f) : null
}
/** SBE1 · Lo mismo, de un trabajador de la gestión laboral (o de una línea). */
export function exactaDe(f: { cantidad: number; precioCent: number }): { exacta: bigint } | null {
  if (f.cantidad === 1 && Number.isInteger(f.precioCent)) return null
  return { exacta: BigInt(Math.round(f.cantidad * 1000)) * BigInt(Math.round(f.precioCent * 100)) }
}

/** R22f · El concepto con el que se nombra una línea: el corregido, si lo tiene. */
export const conceptoDe = (l: { concepto: string; correccion?: CorreccionServicio }) => (l.correccion?.concepto ?? l.concepto).trim()

/** R22f · El nombre de una línea corregida: el servicio corregido (o el de antes) y el mes corregido (o el de antes). */
function nombreCorregido(l: LineaFactura, mes: string, titulos: ReadonlyMap<string, string | null>, cliente: string | null,
  nombres: Readonly<Record<string, { nombre: string }>> = CONCEPTOS_CEGID): NombreDeLinea {
  const c = l.correccion!
  const codigo = conceptoDe(l)
  const n = c.concepto && !SERVICIOS_QBO[codigo] && nombres[codigo]
    ? { nombre: nombres[codigo].nombre, mes: null, conocido: false, aviso: null }
    : nombreDeLinea({ ...l, concepto: codigo }, mes, titulos, cliente)
  return { ...n, mes: c.mes ?? n.mes, aviso: null }
}
export type AvisoDeLinea = 'sin_servicio' | 'sin_trabajador' | 'dos_trabajadores' | 'iguales'
export interface FilaArmada {
  fila: FilaQbo
  /**
   * Las líneas mandadas que forman la fila (un grupo, una por trabajador), en su orden. R22d · Una línea partida en N
   * trabajadores sale N veces, una por cada uno (claves[i] es la línea de trabajadores[i]).
   */
  claves: string[]
  /** R22d · Las líneas partidas en varios trabajadores: clave → N. */
  partidas?: Record<string, number>
  avisos: { clave: string; tipo: AvisoDeLinea; texto: string }[]
}

/**
 * Las filas de una factura: cada línea con su nombre y, la gestión laboral, en un grupo por mes con un trabajador por
 * línea (en el sitio de la primera). Dos líneas con el mismo nombre y mes se quedan las dos, y a «Para mirar».
 */
export function filasDeFactura(ls: readonly LineaFactura[], mes: string, titulos: ReadonlyMap<string, string | null>, cliente: string | null,
  incluye: ReadonlyMap<string, string> = new Map(),
  /** A02 · Los nombres de los conceptos de la empresa, si tiene los suyos (la autónoma); sin decir, los de QBO. */
  nombres?: Readonly<Record<string, { nombre: string }>>): FilaArmada[] {
  const filas: FilaArmada[] = []
  const grupos = new Map<string, FilaArmada>()
  // SBE1 · Los decimales del precio de un cobro sin base exacta (y el céntimo de su base, si se ajustó), al último trabajador de su línea.
  const conDecimales = (g: FilaArmada, l: LineaFactura): void => {
    if (!l.sinBaseExacta || l.precio == null || g.fila.tipo !== 'grupo') return
    const ts = g.fila.trabajadores, suyos = ts.filter((_, i) => g.claves[i] === l.clave), t = suyos.at(-1)!
    t.precioCent = Math.round(l.precio * 10_000 - suyos.slice(0, -1).reduce((s, x) => s + x.importeCent, 0) * 100) / 100
    t.importeCent = Math.round(t.precioCent)
  }
  for (const l of ls) {
    // A10 · Un cobro de antes: su mes, el de antes de su cargo (no el de antes de la factura). Con su concepto, su nombre.
    const mesL = l.mesCargo ?? mes
    const n0 = l.correccion ? nombreCorregido(l, mesL, titulos, cliente, nombres) : nombreDeLinea(l, mesL, titulos, cliente)
    // A11 · El recargo por cobro devuelto con nombre propio lleva su mes, con el criterio de las demás líneas.
    const n = l.nombrePropio ? { ...n0, nombre: l.nombrePropio, aviso: null,
      mes: n0.mes ?? (l.nombrePropio === RECARGO_COBRO_DEVUELTO ? mesDelTexto(l.texto, mesL) ?? mesDelServicio(mesL) : null) } : n0
    const mesTxt = n.mes ? mesDeLinea(n.mes) : null
    const explicacion = explicacionDe(conceptoDe(l), incluye)
    if (conceptoDe(l) === CONCEPTO_LABORAL) {
      const k = n.mes ?? ''
      let g = grupos.get(k)
      if (!g) {
        g = { fila: { tipo: 'grupo', nombre: n.nombre, mes: mesTxt, explicacion, trabajadores: [] }, claves: [], avisos: [] }
        grupos.set(k, g); filas.push(g)
      }
      // R22f · Los trabajadores corregidos: tal cual, cada uno con su importe.
      const corregidos = l.correccion?.trabajadores
      if (corregidos?.length) {
        for (const t of corregidos) {
          ;(g.fila as Extract<FilaQbo, { tipo: 'grupo' }>).trabajadores.push({ nombre: t.nombre, cantidad: 1, precioCent: t.cent, importeCent: t.cent })
          g.claves.push(l.clave)
        }
        if (corregidos.length > 1) g.partidas = { ...g.partidas, [l.clave]: corregidos.length }
        conDecimales(g, l)
        continue
      }
      const nombre = trabajadorDe(l.texto)
      const partes = trabajadoresDe(nombre, l.baseCent, cliente)
      if (partes) {
        const precio = l.baseCent / partes.length
        for (const p of partes) {
          ;(g.fila as Extract<FilaQbo, { tipo: 'grupo' }>).trabajadores.push({ nombre: p, cantidad: 1, precioCent: precio, importeCent: precio })
          g.claves.push(l.clave)
        }
        g.partidas = { ...g.partidas, [l.clave]: partes.length }
        conDecimales(g, l)
        continue
      }
      // R22f · «GESTION LABORAL (2)»: «(N)» son N trabajadores sin nombre, a importe / N si cuadra al céntimo (y sigue en
      // «Para mirar» hasta que se corrija con sus nombres). Nunca un trabajador «2».
      const sinNombre = /^\d{1,2}$/.test(nombre) ? Number(nombre) : null
      if (sinNombre && sinNombre > 0 && l.baseCent % sinNombre === 0) {
        const precio = l.baseCent / sinNombre
        for (let k = 0; k < sinNombre; k++) {
          ;(g.fila as Extract<FilaQbo, { tipo: 'grupo' }>).trabajadores.push({ nombre: TRABAJADOR_SIN_NOMBRE, cantidad: 1, precioCent: precio, importeCent: precio })
          g.claves.push(l.clave)
        }
        if (sinNombre > 1) g.partidas = { ...g.partidas, [l.clave]: sinNombre }
      } else {
        const visto = sinNombre ? `${sinNombre} trabajadores sin nombre` : nombre || 'Sin nombre de trabajador'
        ;(g.fila as Extract<FilaQbo, { tipo: 'grupo' }>).trabajadores.push({ nombre: visto, cantidad: 1, precioCent: l.baseCent, importeCent: l.baseCent })
        g.claves.push(l.clave)
      }
      conDecimales(g, l)
      const a = l.correccion ? null : avisoDeTrabajador(nombre, cliente)
      if (a === 'sin_trabajador') g.avisos.push({ clave: l.clave, tipo: a, texto: `Laboral sin nombre de trabajador: «${l.texto}».` })
      if (a === 'dos_trabajadores') g.avisos.push({ clave: l.clave, tipo: a, texto: `Dos trabajadores en una línea (${(l.baseCent / 100).toLocaleString('es-ES', { minimumFractionDigits: 2 })} €): «${l.texto}».` })
      continue
    }
    // R22g · El texto añadido sale detrás del mes, con su mismo estilo («… · octubre 2026 · <texto>»).
    // A05 · Con «en lugar del nombre», la línea dice el texto («Renta anual 2025») y no el nombre del servicio.
    // R21t · Sin corrección, el «Texto en la factura» elegido con el concepto va en lugar del nombre.
    const elegido = !l.correccion && l.textoFactura?.trim() ? l.textoFactura.trim() : null
    const texto = l.correccion?.texto?.trim() || elegido
    const enLugar = !!(texto && (l.correccion?.enLugarDelNombre || elegido))
    const mesYTexto = (enLugar ? mesTxt : [mesTxt, texto].filter(Boolean).join(' · ')) || null
    filas.push({
      // A09 · Partida como Cegid: su cantidad y su precio de 4 decimales (precioCent con 2 decimales: 1,6529 € = 165,29).
      fila: { tipo: 'linea', nombre: enLugar ? texto! : n.nombre, mes: mesYTexto, explicacion, cantidad: l.cantidad ?? 1,
        precioCent: l.precio != null ? Math.round(l.precio * 10_000) / 100 : l.baseCent, importeCent: l.baseCent },
      claves: [l.clave],
      avisos: n.aviso && !enLugar ? [{ clave: l.clave, tipo: 'sin_servicio', texto: `Texto sin servicio conocido: el concepto ${l.concepto.trim()} no tiene título en Cegid. Sale «${n.nombre}».` }] : [],
    })
  }
  // El orden de la maqueta: los servicios de la tabla en su orden (gestoría, laboral, Contasimple, vigilancia, oficina
  // virtual) y después lo demás, cada uno en el orden en que vino.
  const orden = Object.keys(SERVICIOS_QBO)
  const peso = (f: FilaArmada) => { const x = ls.find((l) => l.clave === f.claves[0]); const c = x ? conceptoDe(x) : ''; const i = orden.indexOf(c); return i < 0 ? orden.length : i }
  filas.sort((x, y) => peso(x) - peso(y))
  // Dos líneas iguales (mismo nombre, mes y texto añadido, que va con el mes): las dos se quedan; la diferencia está en
  // el panel del revisor. R22g · Con textos distintos, ya no son iguales.
  const vistas = new Map<string, FilaArmada>()
  for (const f of filas) {
    if (f.fila.tipo !== 'linea') continue
    const k = `${f.fila.nombre}|${f.fila.mes ?? ''}`
    const ya = vistas.get(k)
    if (ya) f.avisos.push({ clave: f.claves[0], tipo: 'iguales', texto: `Dos líneas iguales: «${f.fila.nombre}${f.fila.mes ? ` · ${f.fila.mes}` : ''}». Mira su texto de GoCardless al lado.` })
    else vistas.set(k, f)
  }
  return filas
}
