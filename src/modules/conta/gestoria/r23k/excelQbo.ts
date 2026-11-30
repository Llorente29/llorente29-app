// src/modules/conta/gestoria/r23k/excelQbo.ts
//
// R23k · «Cargar las respuestas de QBO (Excel)»: lo que dice el Excel que devolvió QBO, fila a fila, en datos de la
// ficha (nombre fiscal, NIF, calle, código postal, ciudad, provincia, correo, teléfono, código de Cegid). El Excel se lee
// en el navegador y no se guarda: de él solo salen los datos que se van a escribir. Lo que no se entiende NO se guarda:
// sale en «No entendido» para que una persona lo escriba a mano. Sin red ni React: se prueba con un Excel inventado.
//
// Las tres hojas (cabecera en la fila con «Código» en la columna A):
//   «1 Quién es el cliente»: A código, C qué hay que confirmar, G respuesta de QBO.
//   «2 Dirección a confirmar»: A código, C dirección (ERP10), D población, E código postal propuesto,
//      F municipio (provincia), H respuesta de QBO.
//   «3 No urgente»: A código, C qué falta (Correo o Teléfono), D lo que hay en ERP10, E respuesta de QBO.

import type * as XLSXTipos from 'xlsx'
import type { Campo, Cliente, DatosClientes } from '../r23h/modelo'

export type Hoja = 'quien' | 'direccion' | 'noUrgente'
export const NOMBRE_HOJA: Record<Hoja, string> = { quien: '1 · Quién es el cliente', direccion: '2 · Dirección', noUrgente: '3 · No urgente' }

/** Una fila del Excel, con las columnas que hacen falta (el texto de cada celda, sin espacios a los lados). */
export interface FilaExcel {
  hoja: Hoja
  /** El número de fila en el Excel (como lo ve la persona). */
  fila: number
  codigo: string
  cliente: string
  /** Hoja 1: qué hay que confirmar. Hoja 3: qué falta. */
  que: string
  /** Hoja 2: dirección de ERP10. Hoja 3: lo que hay en ERP10. */
  erp10: string
  /** Hoja 2: el código postal propuesto. */
  cpPropuesto: string
  /** Hoja 2: «Municipio (Provincia)» del callejero. */
  municipio: string
  respuesta: string
}

/** El código postal → sus municipios (INE) y el prefijo → la provincia. Catálogos públicos de la base. */
export interface Catalogo {
  municipios: Record<string, { municipio: string; municipioDireccion: string; tramos: number }[]>
  provincias: Record<string, string>
}

export interface DatoNuevo { campo: Campo; valor: string }
export interface Cambio {
  partyId: string
  cliente: string
  codigo: string
  campo: Campo
  antes: string | null
  nuevo: string
  /** La ficha ya lo dice: se guarda para que quede confirmado por QBO. */
  igual: boolean
  hoja: Hoja
  fila: number
}
export interface NoEntendido { hoja: Hoja; fila: number; codigo: string; cliente: string; respuesta: string; porque: string; partyId: string | null }
export interface SinRespuesta { hoja: Hoja; fila: number; codigo: string; cliente: string; que: string }
export interface Lectura {
  cambios: Cambio[]
  noEntendidos: NoEntendido[]
  sinRespuesta: SinRespuesta[]
  /** Datos que QBO ya había confirmado con el mismo valor: no se vuelven a guardar. */
  yaEstaban: number
  /** Filas con algo que guardar (entendidas). */
  filasEntendidas: number
  /** Las fichas distintas que cambian. */
  fichas: number
}

// ---------------------------------------------------------------------------------------------------------------------
// Leer el libro

const HOJAS: { hoja: Hoja; empieza: string; columnas: Record<string, number> }[] = [
  { hoja: 'quien', empieza: '1', columnas: { codigo: 0, cliente: 1, que: 2, respuesta: 6 } },
  { hoja: 'direccion', empieza: '2', columnas: { codigo: 0, cliente: 1, erp10: 2, cpPropuesto: 4, municipio: 5, respuesta: 7 } },
  { hoja: 'noUrgente', empieza: '3', columnas: { codigo: 0, cliente: 1, que: 2, erp10: 3, respuesta: 4 } },
]

const celda = (v: unknown): string => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  return String(v).replace(/\s+/g, ' ').trim()
}

/** Las filas de las tres hojas. Si falta una hoja o su cabecera, un error en palabras. */
export function filasDelLibro(XLSX: typeof XLSXTipos, libro: XLSXTipos.WorkBook): FilaExcel[] {
  const filas: FilaExcel[] = []
  for (const h of HOJAS) {
    const nombre = libro.SheetNames.find((n) => n.trim().startsWith(h.empieza + ' ') || n.trim().startsWith(h.empieza + '·') || n.trim().startsWith(h.empieza + ' ·'))
    if (!nombre) throw new Error(`Este Excel no es el de las respuestas de QBO: no tiene la hoja «${NOMBRE_HOJA[h.hoja]}».`)
    const matriz = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[nombre], { header: 1, defval: null, blankrows: true })
    const cab = matriz.findIndex((f) => Array.isArray(f) && celda(f[0]).toLowerCase() === 'código')
    if (cab < 0) throw new Error(`Este Excel no es el de las respuestas de QBO: la hoja «${nombre}» no tiene la fila de «Código».`)
    for (let i = cab + 1; i < matriz.length; i++) {
      const f = matriz[i] ?? []
      const v = (k: string) => (h.columnas[k] === undefined ? '' : celda(f[h.columnas[k]]))
      if (!v('codigo') && !v('respuesta')) continue
      filas.push({ hoja: h.hoja, fila: i + 1, codigo: v('codigo'), cliente: v('cliente'), que: v('que'), erp10: v('erp10'), cpPropuesto: v('cpPropuesto'), municipio: v('municipio'), respuesta: v('respuesta') })
    }
  }
  return filas
}

// ---------------------------------------------------------------------------------------------------------------------
// Piezas

export const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()
const ARTICULOS = /^(L'|LA |LAS |EL |ELS |LOS |LES |A |O |OS |AS |ES |SA |SES )|(, ?|\s*\()(L'|LA|LAS|EL|ELS|LOS|LES|A|O|OS|AS|ES|SA|SES)\)?$/g
const sinArticulo = (s: string) => sinTildes(s).replace(ARTICULOS, '').trim()

/** El código postal de una celda: cinco cifras, o cuatro con el cero que Excel se come («8010» → «08010»). */
export function codigoPostal(v: string): string | null {
  const t = v.replace(/\s/g, '')
  return /^\d{5}$/.test(t) ? t : /^\d{4}$/.test(t) ? '0' + t : null
}

const LETRAS_DNI = 'TRWAGMYFPDXBNJZSQVHLCKE'
/** El NIF en mayúsculas y sin separadores, si tiene forma de NIF (y, si es DNI o NIE, su letra cuadra). */
export function nifValido(v: string): string | null {
  const t = v.toUpperCase().replace(/[\s.-]/g, '')
  const dni = /^(\d{8})([A-Z])$/.exec(t)
  if (dni) return LETRAS_DNI[Number(dni[1]) % 23] === dni[2] ? t : null
  const nie = /^([XYZ])(\d{7})([A-Z])$/.exec(t)
  if (nie) return LETRAS_DNI[Number('XYZ'.indexOf(nie[1]) + nie[2]) % 23] === nie[3] ? t : null
  return /^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(t) ? t : null
}
const esCif = (nif: string) => /^[ABCDEFGHJNPQRSUVW]/.test(nif)

/** «Madrid (Madrid)» → municipio «Madrid». */
const municipioDe = (f: string) => (/^(.*?)\s*\([^()]*\)\s*$/.exec(f)?.[1] ?? f).trim()

/** La ciudad de un código postal (como la escribe el INE en las direcciones). Con texto, el municipio del CP que es ese texto. */
export function ciudadDelCp(cp: string, texto: string | null, cat: Catalogo): { ciudad: string } | { porque: string } {
  const lista = [...(cat.municipios[cp] ?? [])].sort((a, b) => b.tramos - a.tramos)
  if (!lista.length) return { porque: `El INE no tiene el código postal ${cp} en su callejero.` }
  if (texto && texto.trim()) {
    const buscado = sinArticulo(texto)
    const m = lista.find((x) => [x.municipio, x.municipioDireccion, ...x.municipio.split('/'), ...x.municipioDireccion.split('/')].some((n) => sinArticulo(n) === buscado))
    return m ? { ciudad: m.municipioDireccion } : { porque: `Según el INE, el ${cp} es de ${lista.map((x) => x.municipioDireccion).join(', ')}, no de «${texto.trim()}».` }
  }
  if (lista.length === 1) return { ciudad: lista[0].municipioDireccion }
  return { porque: `El ${cp} es de varios municipios (${lista.map((x) => x.municipioDireccion).join(', ')}): hay que escribir cuál.` }
}

/**
 * La calle sola: sin el trozo final cortado (ERP10 guarda la dirección en 40 letras: «…, Mad», «…, Madrid,», «…, Carab»,
 * la misma regla que la 0701), sin el código postal metido dentro y sin la ciudad, la provincia o «España» al final.
 */
export function limpiarCalle(dir: string, cp: string | null, ciudad: string | null, provincia: string | null): string {
  let c = dir.replace(/\s+/g, ' ').trim()
  if (c.length >= 39 && /\d/.test(c) && /,\s*[\p{L} .]*,?\s*$/u.test(c)) c = c.replace(/,\s*[\p{L} .]*,?\s*$/u, '').replace(/^[\s,.;-]+|[\s,;-]+$/g, '')
  if (cp) c = c.replace(new RegExp(`[\\s,;-]*\\b${cp}\\b[\\s,;-]*`, 'g'), ', ')
  c = c.replace(/\s+,/g, ',').replace(/,\s*,/g, ',').replace(/[\s,;-]+$/g, '').trim()
  const finales = ['ESPANA', 'SPAIN', ...[ciudad, provincia].filter((x): x is string => !!x).map(sinTildes)]
  for (let seguir = true; seguir;) {
    seguir = false
    const m = /,\s*([^,]+)$/.exec(c)
    if (m && finales.includes(sinTildes(m[1]))) { c = c.slice(0, m.index).replace(/[\s,;-]+$/g, '').trim(); seguir = true }
  }
  return c.replace(/\s+,/g, ',').trim()
}

type Interpretado = { datos: DatoNuevo[] } | { porque: string } | 'sin respuesta'

const CORRECTO = /^(es\s+)?(correct[oa]|ok|vale|bien|est[aá] bien|s[ií])\b[\s.,!]*/i
const QUITAR = /^quitar(lo)?\s+del\s+nombre[\s.!]*$/i

function direccion(f: FilaExcel, cat: Catalogo): Interpretado {
  const r = f.respuesta.trim()
  const cpPropuesto = codigoPostal(f.cpPropuesto)
  const munPropuesto = f.municipio ? municipioDe(f.municipio) : null
  let calle = f.erp10
  let cp: string | null
  let ciudadTexto: string | null
  let cpEscrito: string | null
  if (!r) { cp = cpPropuesto; ciudadTexto = munPropuesto }
  else if ((cpEscrito = codigoPostal(r))) { cp = cpEscrito; ciudadTexto = !cpPropuesto || cpPropuesto === cpEscrito ? munPropuesto : null }
  else if (CORRECTO.test(r)) {
    const resto = r.replace(CORRECTO, '').trim()
    if (resto && !QUITAR.test(resto)) return { porque: `Dice «correcto» y algo más («${resto}») que Sumied no sabe aplicar solo.` }
    cp = cpPropuesto; ciudadTexto = munPropuesto
  } else if (QUITAR.test(r)) { cp = cpPropuesto; ciudadTexto = munPropuesto }
  else {
    const entera = /^(.*?\d.*?)[\s,;-]+(\d{5})[\s,]+([\p{L}][\p{L} .'-]*)$/u.exec(r)
    const mun = /^(?:(?:es|en|est[aá] en)\s+)?([\p{L}][\p{L} .'()-]*)$/iu.exec(r)
    if (entera) { calle = entera[1]; cp = entera[2]; ciudadTexto = entera[3] }
    else if (mun) {
      if (!cpPropuesto) return { porque: 'Dice el municipio, pero la fila no tiene un código postal propuesto.' }
      cp = cpPropuesto; ciudadTexto = mun[1]
    } else return { porque: 'Sumied no entiende la respuesta.' }
  }
  if (!cp) return { porque: f.cpPropuesto ? `El código postal propuesto («${f.cpPropuesto}») no es uno solo: hay que escribir cuál.` : 'No hay código postal: hay que escribirlo.' }
  if (!calle.trim()) return { porque: 'No hay dirección en ERP10 ni en la respuesta: hay que escribirla entera.' }
  const provincia = cat.provincias[cp.slice(0, 2)]
  if (!provincia) return { porque: `El código postal ${cp} no es de ninguna provincia española.` }
  const c = ciudadDelCp(cp, ciudadTexto, cat)
  if ('porque' in c) return { porque: c.porque }
  const limpia = limpiarCalle(calle, cp, c.ciudad, provincia)
  if (!limpia || !/\p{L}/u.test(limpia)) return { porque: 'No queda una calle que valga.' }
  return { datos: [{ campo: 'calle', valor: limpia }, { campo: 'cp', valor: cp }, { campo: 'ciudad', valor: c.ciudad }, { campo: 'provincia', valor: provincia }] }
}

function quien(f: FilaExcel): Interpretado {
  const r = f.respuesta.replace(/\s+/g, ' ').trim()
  const que = sinTildes(f.que)
  if (!r) return 'sin respuesta'
  if (que.startsWith('NOMBRE FISCAL')) {
    if (!/\p{L}/u.test(r) || nifValido(r)) return { porque: 'La respuesta no parece un nombre fiscal.' }
    return { datos: [{ campo: 'nombre', valor: r }] }
  }
  if (que.startsWith('NIF')) {
    const nif = nifValido(r)
    return nif ? { datos: [{ campo: 'nif', valor: nif }] } : { porque: `«${r}» no es un NIF que valga (revisa la letra).` }
  }
  if (que.startsWith('A QUIEN SE FACTURA')) {
    const partes = r.split(/\s*[·|]\s*|\s+-\s+/).map((x) => x.trim()).filter(Boolean)
    const nifs = partes.map(nifValido).filter((x): x is string => !!x)
    const nombre = partes.filter((x) => !nifValido(x)).join(' ').trim()
    if (nifs.length > 1) return { porque: 'La respuesta tiene más de un NIF.' }
    if (!nifs.length && partes.some((x) => /\d{6,}/.test(x))) return { porque: 'El NIF de la respuesta no vale (revisa la letra).' }
    const datos: DatoNuevo[] = []
    if (nombre && /\p{L}/u.test(nombre)) datos.push({ campo: 'nombre', valor: nombre })
    if (nifs[0]) { datos.push({ campo: 'nif', valor: nifs[0] }); if (esCif(nifs[0])) datos.push({ campo: 'tipo', valor: 'company' }) }
    return datos.length ? { datos } : { porque: 'Sumied no entiende la respuesta.' }
  }
  if (que.startsWith('CODIGO DE CEGID')) {
    const n = r.replace(/\s/g, '')
    if (/^\d+$/.test(n) && Number(n) === Number(f.codigo)) return { datos: [{ campo: 'codigo_cegid', valor: String(Number(n)) }] }
    return { porque: 'La respuesta no es el mismo código de la fila.' }
  }
  return { porque: 'Sumied no sabe qué dato es este.' }
}

function noUrgente(f: FilaExcel): Interpretado {
  const que = sinTildes(f.que)
  const r = f.respuesta.trim()
  if (que.startsWith('CORREO')) {
    if (!r) return 'sin respuesta'
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r) ? { datos: [{ campo: 'correo', valor: r.toLowerCase() }] } : { porque: `«${r}» no tiene forma de correo.` }
  }
  if (que.startsWith('TELEFONO')) {
    const t = r || f.erp10
    if (!t) return 'sin respuesta'
    const m = /\+?\d[\d .-]{7,}\d/.exec(t)
    const tel = m ? m[0].replace(/[ .-]/g, '') : null
    return tel && tel.replace('+', '').length >= 9 ? { datos: [{ campo: 'telefono', valor: tel }] } : { porque: `«${t}» no es un teléfono que valga.` }
  }
  return { porque: 'Sumied no sabe qué dato es este.' }
}

/** Lo que dice una fila, sin mirar las fichas. */
export function interpretarFila(f: FilaExcel, cat: Catalogo): Interpretado {
  if (f.hoja === 'quien') return quien(f)
  if (f.hoja === 'direccion') return direccion(f, cat)
  return noUrgente(f)
}

/** Las CP que hacen falta del catálogo para entender el Excel. */
export function codigosPostalesDe(filas: FilaExcel[]): string[] {
  const s = new Set<string>()
  for (const f of filas) {
    if (f.hoja !== 'direccion') continue
    for (const v of [f.cpPropuesto, f.respuesta]) { const c = codigoPostal(v); if (c) s.add(c) }
    for (const m of f.respuesta.matchAll(/\b\d{5}\b/g)) s.add(m[0])
  }
  return [...s].sort()
}

// ---------------------------------------------------------------------------------------------------------------------
// Con las fichas

/** La ficha de un código de Cegid: la que lo tiene, o la única sin código a la que Sumied propone ese código (mismo NIF). */
export function fichaDelCodigo(codigo: string, datos: DatosClientes): Cliente | null {
  const n = Number(codigo)
  if (!codigo || !Number.isInteger(n)) return null
  const con = datos.clientes.filter((c) => c.codigo === n)
  if (con.length === 1) return con[0]
  if (con.length > 1) return null
  const sin = datos.clientes.filter((c) => c.codigo === null && c.datos.some((d) => d.campo === 'codigo_cegid' && (d.propuesta === String(n) || d.opciones.includes(String(n)))))
  return sin.length === 1 ? sin[0] : null
}

const igualA = (campo: Campo, a: string | null | undefined, b: string) => {
  const x = (a ?? '').trim()
  if (campo === 'nif' || campo === 'correo') return x.toUpperCase().replace(/\s/g, '') === b.toUpperCase().replace(/\s/g, '')
  if (campo === 'telefono') return x.replace(/[^\d+]/g, '').replace(/^\+34/, '') === b.replace(/[^\d+]/g, '').replace(/^\+34/, '')
  return x === b.trim()
}

/** El Excel entero contra las fichas: lo que se va a guardar, lo que no se entiende y las filas sin respuesta. */
export function leerRespuestas(filas: FilaExcel[], datos: DatosClientes, cat: Catalogo): Lectura {
  const noEntendidos: NoEntendido[] = []
  const sinRespuesta: SinRespuesta[] = []
  const propuestos: Cambio[] = []
  let filasEntendidas = 0
  for (const f of filas) {
    const r = interpretarFila(f, cat)
    if (r === 'sin respuesta') { sinRespuesta.push({ hoja: f.hoja, fila: f.fila, codigo: f.codigo, cliente: f.cliente, que: f.que || 'Dirección' }); continue }
    const c = fichaDelCodigo(f.codigo, datos)
    const base = { hoja: f.hoja, fila: f.fila, codigo: f.codigo, cliente: f.cliente, respuesta: f.respuesta }
    if ('porque' in r) { noEntendidos.push({ ...base, porque: r.porque, partyId: c?.partyId ?? null }); continue }
    if (!c) { noEntendidos.push({ ...base, porque: `No hay ninguna ficha de cliente con el código ${f.codigo || '(vacío)'} de Cegid: hay que darla de alta antes.`, partyId: null }); continue }
    filasEntendidas++
    for (const d of r.datos) {
      const dato = c.datos.find((x) => x.campo === d.campo)
      const antes = dato?.ficha ?? null
      propuestos.push({ partyId: c.partyId, cliente: c.nombre, codigo: f.codigo, campo: d.campo, antes, nuevo: d.valor, igual: igualA(d.campo, antes, d.valor), hoja: f.hoja, fila: f.fila })
    }
  }
  // Dos filas que dicen cosas distintas del mismo dato de la misma ficha: ninguna se guarda.
  const clave = (x: Cambio) => `${x.partyId}|${x.campo}`
  const choques = new Set<string>()
  const vistos = new Map<string, Cambio>()
  for (const x of propuestos) {
    const v = vistos.get(clave(x))
    if (v && !igualA(x.campo, v.nuevo, x.nuevo)) choques.add(clave(x))
    if (!v) vistos.set(clave(x), x)
  }
  for (const k of choques) {
    const unos = propuestos.filter((x) => clave(x) === k)
    noEntendidos.push({ hoja: unos[0].hoja, fila: unos[0].fila, codigo: unos[0].codigo, cliente: unos[0].cliente, partyId: unos[0].partyId,
      respuesta: unos.map((x) => x.nuevo).join(' / '), porque: `Dos filas dicen cosas distintas del mismo dato (${unos.map((x) => `fila ${x.fila}`).join(', ')}).` })
  }
  let yaEstaban = 0
  const cambios: Cambio[] = []
  for (const x of vistos.values()) {
    if (choques.has(clave(x))) continue
    const dato = datos.clientes.find((c) => c.partyId === x.partyId)?.datos.find((d) => d.campo === x.campo)
    if (x.igual && dato?.fuentes.qbo != null && igualA(x.campo, dato.fuentes.qbo, x.nuevo)) { yaEstaban++; continue }
    cambios.push(x)
  }
  return { cambios, noEntendidos, sinRespuesta, yaEstaban, filasEntendidas, fichas: new Set(cambios.map((x) => x.partyId)).size }
}

const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`

/** «Vas a guardar N datos en N fichas. ¿Guardar?» */
export function preguntaGuardar(l: Lectura): string {
  return `Vas a guardar ${n(l.cambios.length, 'dato', 'datos')} en ${n(l.fichas, 'ficha', 'fichas')}. ¿Guardar?`
}

/** La línea de lo que ha leído. */
export function resumenLectura(l: Lectura): string {
  const partes = [`${n(l.cambios.length, 'dato', 'datos')} para guardar en ${n(l.fichas, 'ficha', 'fichas')}`]
  partes.push(`${n(l.noEntendidos.length, 'fila', 'filas')} sin entender`)
  partes.push(`${n(l.sinRespuesta.length, 'fila', 'filas')} sin respuesta`)
  if (l.yaEstaban) partes.push(`${n(l.yaEstaban, 'dato', 'datos')} que QBO ya había confirmado`)
  return partes.join(' · ')
}

/** De qué fuente queda apuntado cada dato guardado desde el Excel. */
export const fuenteExcel = (fichero: string) => `QBO (Excel «${fichero.slice(0, 80)}»)`
