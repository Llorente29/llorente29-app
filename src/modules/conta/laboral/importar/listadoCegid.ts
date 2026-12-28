// src/modules/conta/laboral/importar/listadoCegid.ts
//
// LAB3c · Lee el «Listado de trabajadores» de Cegid (Excel o CSV) y lo deja listo para
// lab_listado_abrir / lab_listado_cargar. Puro: sin red ni base. Todo pasa en el navegador.
//
// Lo que trae el listado real (27/12, de todas las empresas a la vez) y se aguanta aquí:
//   · títulos encima de la cabecera y la cabecera repartida en dos filas («Coeficiente» / «T. Parcial»);
//   · «Nombre» dos veces (el de la empresa y el del trabajador): lo de entre «Empresa» y «Código» lleva «Empresa · » delante;
//   · columnas de descripción con la cabecera en blanco: se llaman «<columna anterior> (descripción)»;
//   · el 0 de Cegid es «sin dato» (afiliación, contrato, convenio, grupo…): no se manda;
//   · códigos postales que Excel deja sin su cero inicial; fechas como fecha o como número de Excel;
//   · filas de total, filas que solo dicen la empresa y filas vacías.
// Un PDF no se lee: se dice y se explica cómo sacarlo en Excel.

import * as XLSX from 'xlsx'

export type DatosFila = Record<string, string>
export interface FilaListado { fila: number; datos: DatosFila }

export interface ListadoLeido {
  /** Las columnas, con el nombre con el que se guardan (únicas). */
  columnas: string[]
  filas: FilaListado[]
  /** Hasta tres valores de ejemplo de cada columna (para decidir qué es). */
  ejemplos: Record<string, string[]>
  /** Cuántas filas se han dejado fuera y por qué. */
  fuera: { totales: number; soloEmpresa: number; vacias: number }
  /** Número de fila (1 = la primera del fichero) de la cabecera. */
  filaCabecera: number
  avisos: string[]
}

export class ErrorDeListado extends Error {}

export const norm = (t: unknown): string =>
  String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const texto = (c: unknown): string => {
  if (c === null || c === undefined) return ''
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? '' : fechaISO(c)
  return String(c).trim()
}

/** Medianoche local de una fecha de SheetJS, sin que un desfase de segundos la mande al día anterior. */
function fechaISO(d: Date): string {
  const x = new Date(d.getTime() + 12 * 3600 * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${x.getUTCFullYear()}-${p(x.getUTCMonth() + 1)}-${p(x.getUTCDate())}`
}

/** Número de Excel (días desde 1899-12-30) → AAAA-MM-DD. */
export function fechaDeSerie(n: number): string {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000)
  const p = (k: number) => String(k).padStart(2, '0')
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`
}

const DICE_FECHA = /(^| )(fecha|alta|final|baja|antiguedad|nacimiento|inicio|fin|vencimiento)( |$)/
const ES_CP = /(^| )(c p|cp|codigo postal)( |$)/
// Columnas en las que un 0 es un dato de verdad (o no se toca).
const CERO_VALE = /^(empresa|codigo|cod|ctr|nombre)( |$)|^empresa /

function valor(c: unknown, cab: string): string {
  if (c === null || c === undefined) return ''
  if (c instanceof Date) return texto(c)
  if (typeof c === 'number') {
    if (!Number.isFinite(c)) return ''
    if (DICE_FECHA.test(cab) && c > 20000 && c < 80000 && Number.isInteger(c)) return fechaDeSerie(c)
    if (c === 0 && !CERO_VALE.test(cab)) return ''
    return String(c)
  }
  const t = String(c).trim()
  if (t === '') return ''
  if (/^0+([.,]0+)?$/.test(t) && !CERO_VALE.test(cab)) return ''
  if (ES_CP.test(cab) && /^\d{4}$/.test(t)) return `0${t}`
  return t
}

/** Decodifica un CSV: UTF-8 y, si sale con «�», Windows-1252 (lo normal en Cegid). */
function textoDeCsv(bytes: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8').decode(bytes)
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(bytes) : utf8
}

const esPdf = (b: Uint8Array) => b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46

export function libroDelListado(bytes: ArrayBuffer | Uint8Array, nombre: string): XLSX.WorkBook {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (esPdf(u) || /\.pdf$/i.test(nombre)) {
    throw new ErrorDeListado('Un PDF no se puede leer. En Cegid, en «Listado de trabajadores», pulsa el botón XLS (el del Excel) en vez del PDF y sube ese fichero.')
  }
  if (/\.csv$/i.test(nombre) || /\.txt$/i.test(nombre)) return XLSX.read(textoDeCsv(u), { type: 'string', cellDates: true, raw: true })
  try {
    return XLSX.read(u, { type: 'array', cellDates: true })
  } catch {
    throw new ErrorDeListado('No he podido abrir el fichero. Sube el Excel (.xls o .xlsx) o un CSV que saques de «Listado de trabajadores».')
  }
}

const noVacia = (f: unknown[]) => f.some((c) => texto(c) !== '')
const cuantas = (f: unknown[]) => f.filter((c) => texto(c) !== '').length

/** La fila de cabecera: la primera con 5 o más celdas de texto (sin números) y datos justo debajo. */
export function filaDeCabecera(filas: unknown[][]): number {
  const tope = Math.min(filas.length, 40)
  for (let i = 0; i < tope; i++) {
    const f = filas[i]
    const n = cuantas(f)
    if (n < 5) continue
    if (f.some((c) => typeof c === 'number')) continue
    const sig = filas.slice(i + 1, i + 6).find((x) => noVacia(x))
    if (sig && cuantas(sig) >= Math.ceil(n / 2)) return i
  }
  throw new ErrorDeListado('No encuentro la fila de títulos de las columnas. ¿Es el «Listado de trabajadores» de Cegid? Tiene que traer una fila con el nombre de cada columna (Código, Nombre, N.I.F.…).')
}

/** Los nombres de las columnas, únicos: cabecera partida en dos filas, descripciones sin título y «Nombre» de la empresa. */
export function nombresDeColumnas(filas: unknown[][], iCab: number): string[] {
  const cab = filas[iCab] ?? []
  const arriba = iCab > 0 ? filas[iCab - 1] : []
  const partida = arriba.length > 0 && cuantas(arriba) <= 3 && arriba.every((c, i) => texto(c) === '' || (i > 0 && texto(c).length <= 20 && texto(cab[i]) !== ''))
  const ancho = Math.max(cab.length, ...filas.slice(iCab + 1, iCab + 200).map((f) => f.length))
  const base: string[] = []
  for (let i = 0; i < ancho; i++) {
    const c = texto(cab[i])
    const a = partida ? texto(arriba[i]) : ''
    base.push(a && c ? `${a} ${c}` : c || a)
  }
  // Sin título: la descripción de la columna de antes (si trae algo debajo), o «columna N».
  const conDatos = (i: number) => filas.slice(iCab + 1).some((f) => texto(f[i]) !== '')
  for (let i = 0; i < base.length; i++) {
    if (base[i]) continue
    if (!conDatos(i)) continue
    const previa = [...base.slice(0, i)].reverse().find((x) => x && !x.endsWith('(descripción)'))
    base[i] = previa ? `${previa} (descripción)` : `columna ${i + 1}`
  }
  // Entre «Empresa» y «Código» son datos de la empresa.
  const iEmp = base.findIndex((c) => norm(c) === 'empresa')
  const iCod = base.findIndex((c, i) => i > iEmp && /^(codigo|cod)$/.test(norm(c)))
  if (iEmp >= 0 && iCod > iEmp) for (let i = iEmp + 1; i < iCod; i++) if (base[i]) base[i] = `Empresa · ${base[i]}`
  const vistas = new Map<string, number>()
  return base.map((c) => {
    if (!c) return ''
    const n = (vistas.get(c) ?? 0) + 1
    vistas.set(c, n)
    return n === 1 ? c : `${c} (${n})`
  })
}

const ES_TOTAL = /^(total|totales|suma|subtotal|n[ºo.]? ?total)\b/i

export function leerListado(bytes: ArrayBuffer | Uint8Array, nombre: string): ListadoLeido {
  const libro = libroDelListado(bytes, nombre)
  const hoja = libro.SheetNames.map((n) => libro.Sheets[n]).find((h) => h && h['!ref'])
  if (!hoja) throw new ErrorDeListado('El fichero no trae ninguna hoja con datos.')
  const crudas = XLSX.utils.sheet_to_json(hoja, { header: 1, raw: true, defval: null, blankrows: true }) as unknown[][]
  const iCab = filaDeCabecera(crudas)
  const nombres = nombresDeColumnas(crudas, iCab)
  const columnas = nombres.filter(Boolean)
  const filas: FilaListado[] = []
  const ejemplos: Record<string, string[]> = Object.fromEntries(columnas.map((c) => [c, []]))
  const fuera = { totales: 0, soloEmpresa: 0, vacias: 0 }
  const cabNorm = nombres.map(norm)
  for (let r = iCab + 1; r < crudas.length; r++) {
    const f = crudas[r]
    if (!noVacia(f)) { fuera.vacias++; continue }
    const primero = texto(f.find((c) => texto(c) !== ''))
    const n = cuantas(f)
    if (ES_TOTAL.test(primero) && n <= 3) { fuera.totales++; continue }
    if (n === 1 && nombres.length > 2) { fuera.soloEmpresa++; continue }
    const datos: DatosFila = {}
    nombres.forEach((col, i) => {
      if (!col) return
      const v = valor(f[i], cabNorm[i])
      if (v !== '') {
        datos[col] = v
        if (ejemplos[col].length < 3 && !ejemplos[col].includes(v)) ejemplos[col].push(v)
      }
    })
    if (Object.keys(datos).length) filas.push({ fila: r + 1, datos })
    else fuera.vacias++
  }
  if (!filas.length) throw new ErrorDeListado('Encuentro las columnas, pero ninguna fila con datos debajo.')
  const avisos: string[] = []
  if (fuera.totales) avisos.push(`${fuera.totales} ${fuera.totales === 1 ? 'fila de total dejada' : 'filas de total dejadas'} fuera.`)
  if (fuera.soloEmpresa) avisos.push(`${fuera.soloEmpresa} ${fuera.soloEmpresa === 1 ? 'fila que solo dice la empresa dejada' : 'filas que solo dicen la empresa dejadas'} fuera.`)
  return { columnas, filas, ejemplos, fuera, filaCabecera: iCab + 1, avisos }
}

/** La huella del fichero (SHA-256), para reconocer el mismo listado dos veces. */
export async function huellaDelListado(bytes: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// ─────────────────────────── Qué es cada columna ───────────────────────────

/**
 * Propone el dato de cada columna por su nombre. Cada dato sale de una sola columna (el primero que lo pide gana).
 * Lo que no se reconoce queda sin asignar: se dice y se guarda igual.
 */
export function proponerMapeo(columnas: readonly string[]): Record<string, string> {
  const reglas: [RegExp, string][] = [
    [/^empresa (cif|nif)$|^cif$|^n i f empresa$|^nif empresa$/, 'empresa_nif'],
    [/^empresa$|^empresa (codigo|cod)$|^(codigo|cod) empresa$/, 'empresa_codigo'],
    [/^(codigo|cod|matricula|n trabajador|n empleado)$|^(codigo|cod) (del )?(trabajador|empleado)$/, 'trabajador_codigo'],
    [/^(nif|dni|nie|n i f|nif dni|documento)$|^n i f trabajador$/, 'nif'],
    [/^(nombre|nombre y apellidos|apellidos y nombre|trabajador|empleado)$/, 'nombre'],
    [/^(primer )?apellido ?1?$/, 'apellido1'], [/^segundo apellido$|^apellido 2$/, 'apellido2'],
    [/afiliacion|^naf$|^n ss$|seguridad social/, 'naf'],
    [/^(fecha )?alta$/, 'alta'],
    // «Final» de un listado de activos es el fin previsto de la relación (futuro): no es una baja. Una baja se dice «Baja».
    [/^(fecha )?final$/, 'contrato_fin'], [/^(fecha )?(de )?baja$/, 'baja'],
    [/antiguedad/, 'antiguedad'], [/nacimiento|^f nac/, 'nacimiento'],
    [/^(domicilio|direccion)$/, 'domicilio'], [/^(c p|cp|codigo postal)$/, 'cp'],
    [/^(poblacion|localidad|municipio|ciudad)$/, 'poblacion'], [/^provincia$/, 'provincia'],
    [/^telefono$/, 'telefono'], [/^(tel movil|telefono movil|movil)$/, 'movil'],
    [/^(correo electronico|correo|e mail|email)$/, 'email'], [/^iban$/, 'iban'],
    [/^contrato$/, 'contrato_codigo'],
    [/^(nacion|nacionalidad)$/, 'nacionalidad'], [/^sexo$/, 'sexo'],
    [/^nivel formativo descripcion$/, 'nivel_formativo'],
    [/^centro( de trabajo)? descripcion$/, 'centro'],
    [/^convenio$/, 'convenio'], [/^categoria$/, 'categoria'],
    [/^puesto( de trabajo)? descripcion$/, 'puesto'],
    [/coeficiente|t parcial|coef/, 'coef_parcial'],
    [/^(minusv|minusvalia|discapacidad)$/, 'discapacidad'],
    [/^grupo( de cotizacion)?$/, 'grupo_cotizacion'], [/^(c n o|cno|ocupacion)$/, 'ocupacion'],
  ]
  const usados = new Set<string>()
  const out: Record<string, string> = {}
  for (const col of columnas) {
    const n = norm(col)
    const r = reglas.find(([re]) => re.test(n))
    if (r && !usados.has(r[1])) { out[col] = r[1]; usados.add(r[1]) } else out[col] = ''
  }
  return out
}

const SOLO_NUMEROS = /^[\d.,\s-]+$/
const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/

/**
 * Si los ejemplos de una columna no parecen lo que se ha dicho que es, una frase corta para avisarlo (o null).
 * No bloquea: ayuda a ver un desplegable movido sin querer. Solo mira los ejemplos de la propia columna.
 */
export function avisoDeColumna(dato: string, ejemplos: readonly string[]): string | null {
  if (!dato || !ejemplos.length) return null
  const todos = (f: (e: string) => boolean) => ejemplos.every(f)
  const raro = (queEs: string) => `Los ejemplos no parecen ${queEs}.`
  if (['nacimiento', 'alta', 'baja', 'antiguedad', 'contrato_alta', 'contrato_fin', 'contrato_baja'].includes(dato))
    return todos((e) => FECHA_ISO.test(e) || /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(e)) ? null : raro('fechas')
  if (['poblacion', 'provincia', 'nombre', 'apellido1', 'apellido2', 'domicilio', 'puesto', 'centro', 'categoria_descripcion'].includes(dato))
    return todos((e) => SOLO_NUMEROS.test(e)) ? raro('un texto') : null
  if (dato === 'cp') return todos((e) => /^\d{5}$/.test(e)) ? null : raro('códigos postales')
  if (dato === 'naf') return todos((e) => /^\d{11,12}$/.test(e.replace(/\D/g, '')) ) ? null : raro('números de afiliación')
  if (dato === 'iban') return todos((e) => /^[A-Za-z]{2}\d{2}/.test(e.replace(/\s/g, ''))) ? null : raro('un IBAN')
  if (dato === 'email') return todos((e) => e.includes('@')) ? null : raro('correos')
  if (dato === 'nif' || dato === 'empresa_nif') return todos((e) => /^[A-Za-z0-9]{8,10}$/.test(e.replace(/[\s.-]/g, ''))) ? null : raro('un NIF')
  if (dato === 'empresa_codigo' || dato === 'trabajador_codigo') return todos((e) => e.length <= 12 && !/\s/.test(e)) ? null : raro('un código')
  return null
}
