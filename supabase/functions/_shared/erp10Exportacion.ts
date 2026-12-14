// supabase/functions/_shared/erp10Exportacion.ts
//
// A01 · «IMPORTACIÓN EMPRESA», COMO EN ERP10 › ADMINISTRACIÓN (Julio, 05/12, 19:40: «descargarlos de ERP10 y
// darlos de alta en Sumied … inactivos … en Administración de ERP10 hay un descargar empresa e importar
// empresa, sería ideal eso»). Lee lo que saca «Exportación de datos de empresa» de ERP10 y lo deja en la
// forma que escribe Sumied. Puro: no abre ficheros ni toca la base; recibe el texto del .SDM y una
// `Consulta` sobre el .SDB (en el servidor, sql.js; en las pruebas, tablas hechas a mano).
//
// Lo medido el 05/12 en las dos muestras que mandó Julio (con python, solo leyendo):
//   · El .zip lleva dos ficheros: EXP<letra><código>.SDM (la cabecera) y <letra><código>.SDB (la empresa).
//     El .SDM son seis líneas: 14 · versión (27010) · fecha (AAAAMMDD) · código · nombre · aplicación.
//   · Aplicación SDMCON = Contabilidad (una sociedad, plan general: tablas C<código de 5>nnn, unas 246);
//     SDMEST = Estimación (un autónomo en estimación directa: tablas E<código de 5>nnn, unas 110).
//   · El .SDB es SQLite cuando en «Tipo destino» se elige SQLite. Si se eligió InterBase, no es SQLite y
//     el servidor no lo lee: se pide volver a exportarla con SQLite (Julio, 19:50).
//   · Contabilidad (C01455, sociedad nueva, sin movimientos):
//       012 los datos de la empresa (NOMEMP, VIAEMP, DOMEMP, NUMEMP, PISEMP, PUEEMP, POSEMP, POBEMP,
//           PROEMP, TELEMP, CIFEMP, DIG = dígitos de las subcuentas, CCC, PERGAN);
//       020 ejercicios (COD, INI, FIN en AAAAMMDD); 004 series (1 expedidas, 2 recibidas, 3 tesorería…);
//       411/412/413 grupos, subgrupos y cuentas del plan; 415 las subcuentas (COD, NOM, NIF, DIR, POS,
//           POB, PRO, TEL…), terceros incluidos; 527 bancos (NOM, CCC = IBAN);
//       006 la cabecera de cada factura y 007 las líneas de cada asiento (EJE, SER, COD, LIN, CTA, DEB,
//           HAB, FEC, DES, CONTRA, ASITIP, JUS). En la muestra están vacías: esa parte va SIN MEDIR con
//           datos de verdad (la forma, de sus columnas).
//   · Estimación (E00949): 006 el titular (NOM, NIF, DIRVIA, DIR, DIRNUM, DIRPIS, DIRPUE, POS, POB, PRO,
//     TEL, CCC), 002 actividades, 112 proveedores
//     (COD, NOM, NIF, DIR, POS, POB, PRO), 027 bancos, 010 recibidas, 009 emitidas, 019 gastos,
//     024 ingresos. No hay asientos: el autónomo en estimación lleva libros, no diario.

import type { Apunte } from './diezCliente.ts'

/**
 * Lo que hay en el .SDB: sus tablas y sus filas.
 * IMP3 (14/12) · `columnas`: solo esas (las que no tiene la tabla, se saltan); `cuantas`: el número de filas sin leerlas. Con el
 * fichero de la autónoma (21.176 emitidas) leer las tablas enteras para contar y sacar los años se llevaba 1,9 s de CPU de los
 * 2 que tiene la función. Una consulta sin ellas (las pruebas, tablas hechas a mano) da las filas enteras y las cuenta.
 */
export interface Consulta {
  tablas(): string[]
  filas(tabla: string, columnas?: readonly string[]): Record<string, unknown>[]
  cuantas?(tabla: string): number
}

export type Aplicacion = 'contabilidad' | 'estimacion'

export interface CabeceraSdm {
  version: string
  fecha: string // AAAAMMDD
  codigo: number
  nombre: string
  aplicacion: Aplicacion | null
  textoAplicacion: string
}

export interface Direccion { via: string; calle: string; numero: string; piso: string; puerta: string; codigoPostal: string; poblacion: string; provincia: string }

export interface SubcuentaLeida { codigo: string; nombre: string; nif: string; direccion: string; codigoPostal: string; poblacion: string; provincia: string; telefono: string }

export interface EmpresaLeida {
  cabecera: CabeceraSdm
  nombre: string
  nif: string
  direccion: Direccion
  telefono: string
  /** Los dígitos de las subcuentas (Contabilidad: DIG de la 012; Estimación: 8). */
  digitos: number
  ejercicios: { codigo: string; inicio: string; fin: string }[] // fechas AAAA-MM-DD
  subcuentas: SubcuentaLeida[]
  bancos: { nombre: string; iban: string }[]
  /** Los asientos, en la forma de Diez (la misma que trae la conexión): los convierte convertirAsiento. */
  apuntes: Apunte[]
  /** Solo Estimación: cuántos documentos lleva cada libro (los trae erp10Libros.ts; la comprobación los cruza). */
  libros: { recibidas: number; emitidas: number; gastos: number; ingresos: number; actividades: number }
}

export class ErrorExportacion extends Error {}

const txt = (v: unknown) => (v == null ? '' : String(v)).replace(/\s+/g, ' ').trim()
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
/** AAAAMMDD (número o texto) → AAAA-MM-DD; '' si no es una fecha. */
export function fechaIso(v: unknown): string {
  const s = txt(v)
  if (!/^\d{8}$/.test(s)) return ''
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
}

/** La cabecera (.SDM): seis líneas. */
export function leerCabecera(texto: string): CabeceraSdm {
  const l = texto.split(/\r?\n/).map((x) => x.trim())
  const codigo = Number(l[3])
  if (l.length < 6 || !Number.isInteger(codigo) || codigo <= 0 || !l[4]) {
    throw new ErrorExportacion('La cabecera (.SDM) no es la de una exportación de empresa de ERP10.')
  }
  const app = l[5].toUpperCase()
  return {
    version: l[1], fecha: l[2], codigo, nombre: l[4], textoAplicacion: l[5],
    aplicacion: app === 'SDMCON' ? 'contabilidad' : app === 'SDMEST' ? 'estimacion' : null,
  }
}

const SQLITE = 'SQLite format 3\u0000'
/** ¿Es SQLite? (los 16 primeros bytes). Una exportación en InterBase no lo es. */
export function esSqlite(bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false
  for (let i = 0; i < 16; i++) if (bytes[i] !== SQLITE.charCodeAt(i)) return false
  return true
}

export const MENSAJE_INTERBASE =
  'No se puede leer: no está en SQLite (seguramente se exportó en InterBase). Vuelve a exportarla en ERP10 › Administración › Exportación empresa con «Tipo destino» SQLite.'

/** Los nombres de los dos ficheros dentro del .zip. */
export function ficherosDelZip(nombres: string[]): { sdm: string; sdb: string } {
  const sdm = nombres.find((n) => /\.sdm$/i.test(n))
  const sdb = nombres.find((n) => /\.sdb$/i.test(n))
  if (!sdm || !sdb) throw new ErrorExportacion('El .zip no lleva el .SDM y el .SDB de una exportación de empresa de ERP10.')
  return { sdm, sdb }
}

export const prefijoTablas = (c: CabeceraSdm) => `${c.aplicacion === 'estimacion' ? 'E' : 'C'}${String(c.codigo).padStart(5, '0')}`

function tabla(db: Consulta, prefijo: string, n: string, columnas?: readonly string[]): Record<string, unknown>[] {
  const nombre = `${prefijo}${n}`
  return db.tablas().includes(nombre) ? db.filas(nombre, columnas) : []
}

/** IMP3 · Cuántas filas tiene una tabla, sin leerlas si la consulta sabe contar. */
export function cuantasFilas(db: Consulta, nombre: string): number {
  if (!db.tablas().includes(nombre)) return 0
  return db.cuantas ? db.cuantas(nombre) : db.filas(nombre).length
}

/** Lee la empresa entera. Para si el .SDB no es de la empresa de la cabecera. */
export function leerExportacion(cab: CabeceraSdm, db: Consulta): EmpresaLeida {
  if (!cab.aplicacion) throw new ErrorExportacion(`Es una exportación de «${cab.textoAplicacion}»: Sumied lee las de Contabilidad (SDMCON) y Estimación (SDMEST).`)
  const pre = prefijoTablas(cab)
  if (!db.tablas().some((t) => t.startsWith(pre))) throw new ErrorExportacion(`El .SDB no es de la empresa ${cab.codigo} de la cabecera.`)
  const t = (n: string, columnas?: readonly string[]) => tabla(db, pre, n, columnas)
  return cab.aplicacion === 'contabilidad' ? leerContabilidad(cab, t) : leerEstimacion(cab, t, (n) => cuantasFilas(db, `${pre}${n}`))
}

type T = (n: string, columnas?: readonly string[]) => Record<string, unknown>[]

function leerContabilidad(cab: CabeceraSdm, t: T): EmpresaLeida {
  const e = t('012')[0] ?? {}
  const digitos = num(e.DIG) || 8
  const ejercicios = t('020').map((r) => ({ codigo: txt(r.COD), inicio: fechaIso(r.INI), fin: fechaIso(r.FIN) }))
    .filter((x) => /^\d{4}$/.test(x.codigo) && x.inicio && x.fin).sort((a, b) => a.codigo.localeCompare(b.codigo))
  const subcuentas = t('415').map((r) => ({
    codigo: txt(r.COD), nombre: txt(r.NOM), nif: txt(r.NIF), direccion: txt(r.DIR), codigoPostal: txt(r.POS) === '0' ? '' : txt(r.POS),
    poblacion: txt(r.POB), provincia: txt(r.PRO), telefono: txt(r.TEL),
  })).filter((s) => /^\d+$/.test(s.codigo)).sort((a, b) => a.codigo.localeCompare(b.codigo))
  const bancos = t('527').map((r) => ({ nombre: txt(r.NOM), iban: txt(r.CCC).replace(/\s+/g, '') })).filter((b) => b.nombre || b.iban)
  return {
    cabecera: cab, nombre: txt(e.NOMEMP) || cab.nombre, nif: txt(e.CIFEMP).toUpperCase(),
    direccion: { via: txt(e.VIAEMP), calle: txt(e.DOMEMP), numero: txt(e.NUMEMP), piso: txt(e.PISEMP), puerta: txt(e.PUEEMP), codigoPostal: num(e.POSEMP) ? String(num(e.POSEMP)).padStart(5, '0') : '', poblacion: txt(e.POBEMP), provincia: txt(e.PROEMP) },
    telefono: txt(e.TELEMP), digitos, ejercicios, subcuentas, bancos,
    apuntes: apuntesDeContabilidad(t), libros: { recibidas: 0, emitidas: 0, gastos: 0, ingresos: 0, actividades: 0 },
  }
}

/** Los asientos: las líneas de la 007, juntadas por ejercicio, serie y documento; el concepto, el de su primera línea. */
export function apuntesDeContabilidad(t: T): Apunte[] {
  const porClave = new Map<string, Record<string, unknown>[]>()
  for (const r of t('007')) {
    const k = `${txt(r.EJE)}/${txt(r.SER)}/${txt(r.COD)}`
    const xs = porClave.get(k)
    if (xs) xs.push(r); else porClave.set(k, [r])
  }
  const out: Apunte[] = []
  for (const lineas of porClave.values()) {
    lineas.sort((a, b) => num(a.LIN) - num(b.LIN))
    const p = lineas[0]
    const fechas = lineas.map((l) => num(l.FEC)).filter((f) => f > 0)
    out.push({
      Ejercicio: txt(p.EJE), Serie: txt(p.SER), Documento: num(p.COD), TipoAsiento: num(p.ASITIP) || undefined,
      Fecha: fechas.length ? Math.min(...fechas) : undefined, Descripcion: txt(p.DES),
      Debe: lineas.reduce((s, l) => s + num(l.DEB), 0), Haber: lineas.reduce((s, l) => s + num(l.HAB), 0),
      Detalles: lineas.map((l) => ({ Linea: num(l.LIN), Cuenta: txt(l.CTA), Debe: num(l.DEB), Haber: num(l.HAB), Descripcion: txt(l.DES), Contrapartida: txt(l.CONTRA), Justificante: txt(l.JUS) })),
    } as Apunte)
  }
  return out.sort((a, b) => String(a.Ejercicio).localeCompare(String(b.Ejercicio)) || Number(a.Serie) - Number(b.Serie) || Number(a.Documento) - Number(b.Documento))
}

function leerEstimacion(cab: CabeceraSdm, t: T, cuantas: (n: string) => number): EmpresaLeida {
  // El titular, en la 006 (la 001 son los datos de la aplicación, no de la persona).
  const e = t('006')[0] ?? {}
  const anios = new Set<string>()
  // IMP3 · Solo la columna del año: los libros enteros los lee erp10Libros.ts, por trozos.
  for (const n of ['009', '010', '019', '024']) for (const r of t(n, ['ANO'])) { const a = txt(r.ANO); if (/^\d{4}$/.test(a)) anios.add(a) }
  // Estimación no tiene plan: el proveedor entra como su subcuenta 400 y el cliente como su 430 (8 dígitos), con su código de
  // ERP10. IMP2: también los clientes (111) y los de formato antiguo (011, 012), sin repetir código.
  const sub = (pre: string, r: Record<string, unknown>, i: number) => ({
    codigo: `${pre}${String(num(r.COD) || i + 1).padStart(5, '0')}`, nombre: txt(r.NOM), nif: txt(r.NIF).toUpperCase(), direccion: txt(r.DIR),
    codigoPostal: txt(r.POS) === '0' ? '' : txt(r.POS), poblacion: txt(r.POB), provincia: txt(r.PRO), telefono: txt(r.TEL),
  })
  const vistas = new Set<string>()
  const subcuentas = [...t('112').map((r, i) => sub('400', r, i)), ...t('012').map((r, i) => sub('400', r, i)), ...t('111').map((r, i) => sub('430', r, i)), ...t('011').map((r, i) => sub('430', r, i))]
    .filter((s) => !vistas.has(s.codigo) && (vistas.add(s.codigo), true))
  const bancos = t('027').map((r) => ({ nombre: txt(r.NOM), iban: txt(r.CCC).replace(/\s+/g, '') })).filter((b) => b.nombre || b.iban)
  return {
    cabecera: cab, nombre: txt(e.NOM) || cab.nombre, nif: txt(e.NIF).toUpperCase(),
    direccion: { via: txt(e.DIRVIA), calle: txt(e.DIR), numero: txt(e.DIRNUM), piso: txt(e.DIRPIS), puerta: txt(e.DIRPUE), codigoPostal: num(e.POS) ? String(num(e.POS)).padStart(5, '0') : '', poblacion: txt(e.POB), provincia: txt(e.PRO) },
    telefono: txt(e.TEL), digitos: 8,
    ejercicios: [...anios].sort().map((a) => ({ codigo: a, inicio: `${a}-01-01`, fin: `${a}-12-31` })),
    subcuentas, bancos, apuntes: [],
    libros: { recibidas: cuantas('010'), emitidas: cuantas('009'), gastos: cuantas('019'), ingresos: cuantas('024'), actividades: cuantas('002') },
  }
}

/**
 * AUT1 · El «Tipo de régimen» que trae la exportación (company_tax_profile.tax_regime): Contabilidad (SDMCON) es plan
 * general; Estimación (SDMEST), directa simplificada. La cabecera no dice si es normal o simplificada (la tabla del titular
 * trae TIPREG, sin medir qué es cada código): la de casi todos los autónomos de QBO, y el resultado lo dice para mirarlo.
 * Lo mismo que src/modules/conta/estimacion/regimen.ts (regimenDeAplicacion); una prueba lo compara.
 */
export function regimenDeAlta(a: Aplicacion | null): 'plan_general' | 'directa_simplificada' | null {
  return a === 'contabilidad' ? 'plan_general' : a === 'estimacion' ? 'directa_simplificada' : null
}

/** Lo que va a la base al dar de alta (conta_importar_empresa_erp10_alta). */
export function datosDeAlta(e: EmpresaLeida, fichero: string) {
  return {
    codigo: e.cabecera.codigo, aplicacion: e.cabecera.aplicacion, version: e.cabecera.version, exportada: fechaIso(e.cabecera.fecha) || null,
    fichero, nombre: e.nombre, nif: e.nif, tipo: e.cabecera.aplicacion === 'estimacion' ? 'self_employed' : 'company',
    via: e.direccion.via, calle: e.direccion.calle, numero: e.direccion.numero,
    extra: [e.direccion.piso, e.direccion.puerta].filter((x) => x && x !== '0').join(' '),
    cp: e.direccion.codigoPostal, poblacion: e.direccion.poblacion, provincia: e.direccion.provincia, telefono: e.telefono,
    digitos: e.digitos,
  }
}

/** Una frase del resultado de una empresa. */
export function fraseResultado(r: { asientos: number; ejercicios: string[]; subcuentas: number; libros: EmpresaLeida['libros']; aplicacion: Aplicacion; existente?: boolean }): string {
  const anios = r.ejercicios.length ? (r.ejercicios.length === 1 ? r.ejercicios[0] : `${r.ejercicios[0]}–${r.ejercicios[r.ejercicios.length - 1]}`) : 'sin ejercicios'
  // IMP4 · Los libros, en la empresa que ya estaba en el despacho: ni alta, ni cambios en su ficha.
  if (r.existente) {
    return r.aplicacion === 'estimacion'
      ? `Traída a la empresa que ya estaba en el despacho (sin cambiar su ficha) · ${anios}.`
      : `Traída a la empresa que ya estaba en el despacho (sin cambiar su ficha) · ${r.asientos} asientos · ${anios}.`
  }
  if (r.aplicacion === 'estimacion') {
    // IMP2 · Los libros ya se traen: lo que ha entrado y si cuadra con ERP10 lo dice la comprobación, detrás de esta frase.
    return `Dada de alta, inactiva · tipo de régimen «Directa simplificada» (mira en su ficha si es normal) · ${r.subcuentas} proveedores y clientes · ${anios}.`
  }
  return `Dada de alta, inactiva · ${r.subcuentas} subcuentas · ${r.asientos} asientos · ${anios}.`
}

/** Un asiento ya convertido (diezMapeo): solo lo que mira aImportar. */
export interface AsientoConCuentas { lineas: { cuenta: string }[] }

const ES_TERCERO = /^4[0134]/
/**
 * Qué subcuentas se dan de alta y de qué terceros se guarda la ficha. Como en la traída de Diez, las
 * subcuentas que se usan (las de los asientos) y, además, las de terceros (40, 41, 43, 44), las que llevan
 * N.I.F. y las de bancos (57): el resto del plan de ERP10 es su plantilla, y Sumied ya tiene la suya.
 */
export function aImportar(e: EmpresaLeida, asientos: AsientoConCuentas[]) {
  const usadas = new Set(asientos.flatMap((a) => a.lineas.map((l) => l.cuenta)))
  const porCodigo = new Map(e.subcuentas.map((s) => [s.codigo, s]))
  const codigos = new Set<string>(usadas)
  for (const s of e.subcuentas) if (ES_TERCERO.test(s.codigo) || s.nif || /^57/.test(s.codigo)) codigos.add(s.codigo)
  const subcuentas = [...codigos].filter((c) => c.length === e.digitos).sort().map((code) => ({ code, nombre: porCodigo.get(code)?.nombre ?? '' }))
  const terceros = e.subcuentas.filter((s) => ES_TERCERO.test(s.codigo) || s.nif)
  return { subcuentas, terceros }
}
