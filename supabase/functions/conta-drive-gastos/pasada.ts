// supabase/functions/conta-drive-gastos/pasada.ts
//
// DRV1 · UNA PASADA POR UNA CARPETA DE DRIVE, sin red ni base: todo entra por el puerto (index.ts pone Drive,
// Supabase y la lectura; las pruebas, dobles). Probado en tests/conta/drv1/pasadaDrive.test.ts.
//
//   1. Se listan los ficheros de la carpeta y sus subcarpetas.
//   2. Lo ya visto (mismo id de Drive y mismo md5) no se vuelve a mirar; un fallo se reintenta (cuántas veces lo dice la
//      base, según de quién sea el fallo: DRV3), después de lo nuevo.
//   3. Lo que no es un PDF ni una foto, o pasa de 10 MB, se apunta una vez y no se lee.
//   4. Lo subido a Drive antes del «desde» de la carpeta no se baja (es anterior a la carga).
//   6. VAR1 · Un PDF de varias páginas: antes de leerlo se pregunta cuántas facturas trae, y la respuesta se guarda (conta_drive_reparto): no se pregunta dos
//      veces ni se separa hoy de una manera y mañana de otra. Con varias, cada factura es un papel propio, con su estado y sus reintentos («id#n»), y el PDF
//      vuelve a mirarse mientras a alguna le falte. Si se sabe que trae varias y no cómo separarlas, NO se lee entero: se quedarían fuera todas menos una.
//   5. Lo demás, del más antiguo al más nuevo y con tope de ficheros y de tiempo por pasada: se baja, se guarda en
//      receipt-uploads, entra en la bandeja (canal drive; el mismo contenido que ya llegó por otro lado no entra dos
//      veces) y se lee como factura. Lo que no cabe queda para la siguiente pasada.

import { nombreSeguro, TIPOS_ADMITIDOS, MAX_BYTES } from '../_shared/facturasEntrada.ts'
import type { FicheroDrive } from '../_shared/drive/lector.ts'
import { ficheroReal } from '../_shared/ficheroReal.ts'
import type { Entendido, Parte } from '../_shared/variasFacturas.ts'
import type { ClaseFallo, CausaFallo } from '../_shared/lecturaFallo.ts'
import { ponerMarca, type Marca } from './marca.ts'

export type EstadoFichero = 'factura' | 'repetida' | 'repetido' | 'fuera' | 'no_es_factura' | 'error' | 'antiguo' | 'no_se_lee' | /** VAR1 · Un PDF con varias facturas: lo que vale es cómo está cada una. */ 'varias'
export type Carpeta = { id: string; accountId: string; folderId: string; desde: string; /** MIG1 · Qué ficheros no se leen, por su nombre o su ruta. */ saltar?: (f: FicheroDrive) => string | null; }
/** «enviado» (LOT1): se está leyendo en un lote. Solo cuenta como visto; en conta_drive_fichero entra cuando se sabe cómo acaba. */
export type Visto = { clave: string; estado: EstadoFichero | 'enviado'; intentos: number; /** DRV3 · Un fallo que ya no se reintenta. Si no se dice, a los MAX_INTENTOS. */ agotado?: boolean }

export interface PuertoDrive {
  listar(folderId: string): Promise<FicheroDrive[]>
  vistos(carpetaId: string): Promise<Visto[]>
  bajar(driveId: string): Promise<Uint8Array>
  sha256(b: Uint8Array): Promise<string>
  subir(ruta: string, bytes: Uint8Array, tipo: string): Promise<void>
  llegada(carpetaId: string, x: { ruta: string; nombre: string; tipo: string; bytes: number; sha256: string; driveId: string; rutaDrive: string; creado: string | null }): Promise<{ id: string; yaEstaba: boolean; estado?: string | null }>
  /** El estado «enviado» dice que va en un lote (LOT1): no se apunta aún. */
  leer(carpetaId: string, inboxId: string, f: { driveId: string; md5: string | null; nombre: string; ruta: string; creado: string | null }): Promise<{ estado: string; texto: string; /** DRV3 · Ha fallado la lectura, no el documento. */ caida?: boolean }>
  /** LOT1 · ¿Esa llegada está ya en un lote? */
  enLote?(inboxId: string): Promise<boolean>
  apuntar(carpetaId: string, x: { driveId: string; md5: string | null; nombre: string; ruta: string; creado: string | null; inboxId: string | null; estado: EstadoFichero; texto: string }): Promise<void>
  /** MIG1 · Cambia el nombre en Drive, con el permiso del despacho. Sin él, no está. */
  renombrar?(driveId: string, nombre: string): Promise<void>
  /** MIG1b · Cómo está en la contabilidad cada fichero de los que siguen en la carpeta (por su clave). Si está, la marca dice eso y no solo que se ha leído. */
  marcas?(carpetaId: string, presentes: ReadonlySet<string>): Promise<ReadonlyMap<string, Marca>>
  /** VAR1 · Lo que ya se sabe de los PDF de esa carpeta (por su clave). Sin él, cada PDF se lee entero. */
  repartos?(carpetaId: string): Promise<ReadonlyMap<string, Reparto>>
  /** VAR1 · El PDF abierto, para saber cuántas páginas tiene y sacar las de cada factura; null si no se deja abrir. */
  abrir?(bytes: Uint8Array): Promise<PdfAbierto | null>
  /** VAR1 · Cuántas facturas trae y dónde está cada una. El PDF ya está subido en esa ruta. */
  preguntar?(c: Carpeta, x: { ruta: string; md5: string | null; paginas: number }): Promise<Contestado>
  /** VAR1 · Guarda lo contestado y devuelve lo que queda guardado: si ya se sabía, lo de antes. Con «duda», el fichero queda en error y cuenta como intento suyo. */
  guardarReparto?(carpetaId: string, f: FicheroDrive, paginas: number, x: Entendido, uso: unknown): Promise<Reparto>
  /** VAR1 · Lo propuesto pasa a ser lo que vale. Si el PDF ya se leyó entero, la factura que salió de él pasa a ser la pieza que le toca. */
  activarReparto?(repartoId: string, /** El del PDF entero, por si ya llegó por otro lado. */ sha256: string): Promise<{ estado: 'varias' | 'a_mano' | 'leyendo'; texto: string; /** Las que ya tienen su papel. */ hechas: number[] }>
  ahora(): number
}

/** VAR1 · Lo guardado de un PDF. propuesto: se sabe cómo separarlo y aún no se ha hecho. a_mano: trae varias y no se sabe cuál es la que ya se leyó. */
export type Reparto = { id: string; estado: 'una' | 'propuesto' | 'varias' | 'duda' | 'a_mano'; partes: Parte[] }
export type PdfAbierto = { paginas: number; /** Se ve cuántas páginas tiene, pero no se pueden sacar. */ protegido?: boolean; cortar(paginas: readonly number[]): Promise<Uint8Array> }
export type Contestado = { que: 'contesta'; entendido: Entendido; uso: unknown } | { que: 'fallo'; clase: ClaseFallo; causa: CausaFallo }

export type Resumen = { enDrive: number; nuevos: number; facturas: number; repetidas: number; fuera: number; otros: number; fallos: number; quedan: number; /** LOT1 · Mandadas a leer en un lote. */ enviadas?: number; texto: string }

export const MAX_INTENTOS = 3
/** DRV3 · Tantas caídas seguidas y se deja la carpeta para la siguiente vuelta: la lectura no va, para nadie. */
export const CAIDAS_SEGUIDAS = 3
export const clave = (f: Pick<FicheroDrive, 'id' | 'md5'>) => `${f.id}:${f.md5 ?? ''}`
/** VAR1 · Un PDF con más páginas que estas no se mira solo: se dice, y lo separa una persona. */
export const MAX_PAGINAS = 100
/** VAR1 · La factura n (desde 1) de un PDF, como si fuera un fichero: con el md5 del PDF, para que si cambia el PDF sean otras. Igual que en _conta_drive_reparto_activar. */
export const pieza = (f: Pick<FicheroDrive, 'id' | 'md5'>, n: number) => ({ id: `${f.id}#${n}`, md5: `${f.md5 ?? ''}#${n}` })

const MARCA: Partial<Record<EstadoFichero, string>> = { factura: '[LEÍDA]', repetida: '[REPETIDA]', repetido: '[REPETIDA]' }
const MAX_MARCAS = 20

/**
 * MIG1 (Julio, 23/12) · El nombre con su marca, delante de la extensión, o null si no lleva o ya la tiene. La marca es para las personas: Sumied no
 * se fía de ella para saltarse un fichero, sabe los que ha visto por su id y su contenido, aunque les cambien el nombre o la carpeta.
 */
export function conMarca(nombre: string, estado: EstadoFichero): string | null {
  const m = MARCA[estado]
  if (!m || /\[(LEÍDA|REPETIDA)\]/u.test(nombre.normalize('NFC'))) return null
  const ext = /\.[A-Za-z0-9]{1,5}$/.exec(nombre)?.[0] ?? ''
  return `${nombre.slice(0, nombre.length - ext.length)} ${m}${ext}`
}

const POR_NOMBRE: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

/**
 * El tipo con el que se lee, o null si no es un PDF ni una foto. DRV4: si Drive dice otra cosa, el nombre basta para bajarlo (un correo mal hecho manda
 * los PDF como texto); al tenerlo se mira por dentro, y si no lo es no se lee.
 */
export function tipoLeible(f: Pick<FicheroDrive, 'tipo' | 'nombre'>): string | null {
  const t = f.tipo.toLowerCase() === 'image/jpg' ? 'image/jpeg' : f.tipo.toLowerCase()
  if ((TIPOS_ADMITIDOS as readonly string[]).includes(t)) return t
  if (t.startsWith('application/vnd.google-apps')) return null // un documento de Google no se baja así
  return POR_NOMBRE[/\.([a-z]{3,4})$/i.exec(f.nombre.trim())?.[1].toLowerCase() ?? ''] ?? null
}

const NO_ES_POR_DENTRO = 'Se llama como un PDF o una foto, pero por dentro no lo es: no se lee.'
/** DRV4 · Lo que se apartó sin bajarlo, cuando solo se miraba el tipo que decía Drive. Una vez más: si vuelve a apartarse, ya van dos. */
const otraOportunidad = (v: Visto, f: FicheroDrive) => v.estado === 'no_se_lee' && v.intentos < 2 && !(TIPOS_ADMITIDOS as readonly string[]).includes(f.tipo.toLowerCase())
  && f.tipo.toLowerCase() !== 'image/jpg' && tipoLeible(f) !== null

const seReintenta = (v: Visto) => v.estado === 'error' && !(v.agotado ?? v.intentos >= MAX_INTENTOS)

/** Un fichero por leer; con «piezas» (VAR1), solo esas facturas suyas. */
export type PorLeer = FicheroDrive & { tipoLeido: string; piezas?: number[] }

/** Lo que toca hacer con cada fichero de la lista. */
export function repartir(lista: readonly FicheroDrive[], vistos: readonly Visto[], desde: string, saltar?: Carpeta['saltar'], repartos: ReadonlyMap<string, Reparto> = new Map()) {
  const ya = new Map(vistos.map((v) => [v.clave, v]))
  const leer: PorLeer[] = []
  const apartar: { f: FicheroDrive; estado: EstadoFichero; texto: string }[] = []
  const desdeMs = Date.parse(`${desde}T00:00:00+01:00`)
  for (const f of lista) {
    const v = ya.get(clave(f)), reparto = repartos.get(clave(f))
    if (reparto?.estado === 'varias') {
      // Se mira cada factura, no el PDF: falta la que no se ha visto nunca y la que falló y aún se reintenta (también la que falló dentro de un lote).
      const faltan = reparto.partes.map((_, k) => k + 1).filter((n) => { const z = ya.get(clave(pieza(f, n))); return !z || seReintenta(z) })
      if (faltan.length) leer.push({ ...f, tipoLeido: 'application/pdf', piezas: faltan })
      continue
    }
    if (reparto?.estado === 'a_mano') continue // la mira una persona
    if (v && !otraOportunidad(v, f) && !seReintenta(v)) continue
    const tipo = tipoLeible(f)
    if (!tipo) { apartar.push({ f, estado: 'no_se_lee', texto: 'No es un PDF ni una foto: no se lee.' }); continue }
    if (f.bytes != null && f.bytes > MAX_BYTES) { apartar.push({ f, estado: 'no_se_lee', texto: 'Pasa de 10 MB: no se lee.' }); continue }
    if (f.creado && Date.parse(f.creado) < desdeMs) { apartar.push({ f, estado: 'antiguo', texto: 'Se subió a Drive antes de la fecha desde la que se carga.' }); continue }
    const no = saltar?.(f)
    if (no) { apartar.push({ f, estado: 'no_se_lee', texto: no }); continue }
    leer.push({ ...f, tipoLeido: tipo })
  }
  // Primero lo nuevo: uno que falla siempre no puede dejar a los demás sin leer.
  const otraVez = (f: FicheroDrive) => Number(ya.has(clave(f)))
  leer.sort((a, b) => otraVez(a) - otraVez(b) || (a.creado ?? '').localeCompare(b.creado ?? '') || a.id.localeCompare(b.id))
  return { leer, apartar }
}

const ESTADO: Record<string, EstadoFichero> = {
  factura: 'factura', pdf_sustituye_foto: 'factura', repetida: 'repetida', fuera: 'fuera', no_es_factura: 'no_es_factura', error: 'error',
}

/** Cómo queda el fichero según lo que dice la lectura. */
export const estadoDeLaLectura = (e: string): EstadoFichero => ESTADO[e] ?? 'factura'

/** «página 3», «páginas 4 y 5» o «páginas 4 a 6». */
export function paginasEnTexto(p: readonly number[]): string {
  if (p.length === 1) return `página ${p[0]}`
  const seguidas = p.every((n, i) => !i || n === p[i - 1] + 1)
  return seguidas && p.length > 2 ? `páginas ${p[0]} a ${p[p.length - 1]}` : `páginas ${p.slice(0, -1).join(', ')} y ${p[p.length - 1]}`
}

/** El nombre de una factura sacada de un PDF: el suyo, cuál es y de qué páginas sale. */
export const nombreDePieza = (nombre: string, n: number, deCuantas: number, paginas: readonly number[]) =>
  `${nombre.replace(/\.pdf$/iu, '')} (factura ${n} de ${deCuantas}, ${paginasEnTexto(paginas)}).pdf`

/** Suma en el resumen cómo ha acabado un papel. */
function contar(r: Resumen, estado: EstadoFichero): void {
  if (estado === 'factura') r.facturas++
  else if (estado === 'repetida' || estado === 'repetido') r.repetidas++
  else if (estado === 'fuera') r.fuera++
  else if (estado === 'error') r.fallos++
  else r.otros++
}

/**
 * VAR1 (Julio, 30/12) · Las facturas que faltan de un PDF que trae varias. Cada una entra como un papel propio, por el mismo camino que cualquier otro fichero
 * (misma lectura, mismos controles, misma comprobación de que no esté ya en Sumied o en Cegid), y se apunta por separado. La que falla no para a las demás, y la
 * que no cabe en el tiempo se queda sin apuntar: en las dos, la pasada siguiente sabe cuál es sin volver a preguntar nada. Devuelve si la lectura está caída.
 */
async function leerPiezas(c: Carpeta, f: PorLeer, partes: readonly Parte[], cuales: readonly number[], pdf: PdfAbierto, p: PuertoDrive, r: Resumen, hastaMs: number): Promise<boolean> {
  let caida = false
  for (const [i, n] of cuales.entries()) {
    if (p.ahora() >= hastaMs || caida) { r.quedan += cuales.length - i; break }
    r.nuevos++
    const z = pieza(f, n)
    const comun = { driveId: z.id, md5: z.md5, nombre: nombreDePieza(f.nombre, n, partes.length, partes[n - 1].paginas), ruta: f.ruta, creado: f.creado }
    let inboxId: string | null = null
    try {
      const bytes = await pdf.cortar(partes[n - 1].paginas)
      const sha = await p.sha256(bytes)
      const ruta = `${c.accountId}/drive/${c.id}/${f.id}/${n}-${sha.slice(0, 12)}-${nombreSeguro(f.nombre, 'application/pdf')}`
      await p.subir(ruta, bytes, 'application/pdf')
      const l = await p.llegada(c.id, { ruta, nombre: comun.nombre, tipo: 'application/pdf', bytes: bytes.length, sha256: sha, driveId: `${z.id}:${(f.md5 ?? '').slice(0, 8)}`, rutaDrive: f.ruta, creado: f.creado })
      inboxId = l.id
      if (l.yaEstaba && (!['recibido', 'leyendo', 'error'].includes(l.estado ?? '') || await p.enLote?.(l.id))) {
        await p.apuntar(c.id, { ...comun, inboxId, estado: 'repetido', texto: 'Ya estaba: el mismo fichero llegó antes.' })
        contar(r, 'repetido')
        continue
      }
      const x = await p.leer(c.id, l.id, comun)
      caida = x.caida === true
      if (x.estado === 'enviado') { r.enviadas = (r.enviadas ?? 0) + 1; continue }
      const estado = estadoDeLaLectura(x.estado)
      await p.apuntar(c.id, { ...comun, inboxId, estado, texto: x.texto })
      contar(r, estado)
    } catch (e) {
      await p.apuntar(c.id, { ...comun, inboxId, estado: 'error', texto: (e as Error).message.slice(0, 300) })
      r.fallos++
    }
  }
  return caida
}

/** Lo que hay que hacer con un PDF antes de leerlo. */
type Separado =
  | { que: 'entero'; subido: boolean }
  | { que: 'piezas'; partes: Parte[]; cuales: number[]; pdf: PdfAbierto }
  | { que: 'no_se_lee_ahora'; caida: boolean; /** Lo que se apunta en el PDF; sin él, ya está apuntado o se deja como estaba. */ apuntar?: string }

const NO_SE_ABRE = 'El PDF trae varias facturas y no se puede abrir para separarlas.'

/** Un PDF protegido no se puede separar aunque se sepa por dónde: es una duda más. */
export const siSePuedeCortar = (x: Entendido, pdf: Pick<PdfAbierto, 'protegido'>): Entendido =>
  (x.que === 'varias' && pdf.protegido ? { que: 'duda', motivo: `trae ${x.partes.length} facturas y está protegido` } : x)

export const demasiadasPaginas = (n: number): Entendido => ({ que: 'duda', motivo: `tiene ${n} páginas y no se ha mirado cuántas trae` })

/** VAR1 · ¿Se lee entero o por facturas? Lo que ya se sabe no se vuelve a preguntar; lo que se pregunta se guarda antes de leer nada. */
async function separar(c: Carpeta, f: PorLeer, bytes: Uint8Array, sha: string, ruta: string, sabido: Reparto | undefined, p: PuertoDrive): Promise<Separado> {
  if (!p.abrir || !p.preguntar || !p.guardarReparto || !p.activarReparto || sabido?.estado === 'una') return { que: 'entero', subido: false }
  const pdf = await p.abrir(bytes)
  if (!pdf) {
    if (sabido?.estado === 'varias') throw new Error(NO_SE_ABRE)
    return { que: 'entero', subido: false } // con contraseña o estropeado: lo dirá la lectura
  }
  let reparto = sabido
  let subido = false
  if (!reparto || reparto.estado === 'duda') {
    if (pdf.paginas < 2) return { que: 'entero', subido: false }
    if (pdf.paginas > MAX_PAGINAS) {
      await p.guardarReparto(c.id, f, pdf.paginas, demasiadasPaginas(pdf.paginas), null)
      return { que: 'no_se_lee_ahora', caida: false }
    }
    await p.subir(ruta, bytes, 'application/pdf')
    subido = true
    const x = await p.preguntar(c, { ruta, md5: f.md5, paginas: pdf.paginas })
    if (x.que === 'fallo') {
      if (x.clase === 'documento' && x.causa === 'fichero') return { que: 'entero', subido } // el proveedor no admite el fichero: lo dirá la lectura
      // Con la lectura caída no se apunta nada: el fichero sigue siendo nuevo y no gasta intentos (DRV3). Un tiempo agotado sí puede ser de este fichero.
      return { que: 'no_se_lee_ahora', caida: x.clase === 'caida', ...(x.clase === 'caida' && x.causa !== 'tiempo' ? {} : { apuntar: 'No se ha podido mirar cuántas facturas trae este PDF.' }) }
    }
    reparto = await p.guardarReparto(c.id, f, pdf.paginas, siSePuedeCortar(x.entendido, pdf), x.uso)
  }
  if (reparto.estado === 'una') return { que: 'entero', subido }
  if (reparto.estado === 'duda' || reparto.estado === 'a_mano') return { que: 'no_se_lee_ahora', caida: false } // nunca entero: consta que trae varias
  let cuales = f.piezas ?? reparto.partes.map((_, k) => k + 1)
  if (!f.piezas) { // al hacer la lista no constaba que estuviera separado: se separa ahora, o alguien lo ha hecho entre medias
    const a = await p.activarReparto(reparto.id, sha)
    if (a.estado !== 'varias') return { que: 'no_se_lee_ahora', caida: false }
    cuales = cuales.filter((n) => !a.hechas.includes(n)) // la que ya salió del PDF entero (de este papel o de otro igual)
  }
  return { que: 'piezas', partes: reparto.partes, cuales, pdf }
}

export async function pasarCarpeta(c: Carpeta, p: PuertoDrive, o: { limite: number; hastaMs: number }): Promise<Resumen> {
  const lista = await p.listar(c.folderId)
  // Los repartos, antes que lo visto: si alguien activa uno entre medias, se ve su fila y aún no su reparto, y no se hace nada hasta la vuelta siguiente.
  const repartos = await p.repartos?.(c.id) ?? new Map<string, Reparto>()
  const vistos = await p.vistos(c.id)
  const { leer, apartar } = repartir(lista, vistos, c.desde, c.saltar, repartos)
  const r: Resumen = { enDrive: lista.length, nuevos: 0, facturas: 0, repetidas: 0, fuera: 0, otros: apartar.length, fallos: 0, quedan: 0, texto: '' }
  for (const a of apartar) {
    await p.apuntar(c.id, { driveId: a.f.id, md5: a.f.md5, nombre: a.f.nombre, ruta: a.f.ruta, creado: a.f.creado, inboxId: null, estado: a.estado, texto: a.texto })
  }
  const ahora = new Map<string, EstadoFichero>()
  let hechos = 0
  let caidas = 0
  for (const f of leer) {
    if (hechos >= o.limite || p.ahora() >= o.hastaMs || caidas >= CAIDAS_SEGUIDAS) { r.quedan += leer.length - hechos; break }
    hechos++
    if (!f.piezas) r.nuevos++ // de un PDF con varias cuentan sus facturas, no él
    const comun = { driveId: f.id, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado }
    let inboxId: string | null = null
    try {
      const bytes = await p.bajar(f.id)
      if (bytes.length > MAX_BYTES) {
        await p.apuntar(c.id, { ...comun, inboxId: null, estado: 'no_se_lee', texto: 'Pasa de 10 MB: no se lee.' })
        r.otros++
        continue
      }
      // Lo que ya decía ser un PDF o una foto sigue su camino como siempre; lo que solo lo decía su nombre, si lo es de verdad.
      const dudoso = !(TIPOS_ADMITIDOS as readonly string[]).includes(f.tipo.toLowerCase()) && f.tipo.toLowerCase() !== 'image/jpg'
      const real = dudoso ? ficheroReal(bytes) : null
      if (dudoso && !real) {
        await p.apuntar(c.id, { ...comun, inboxId: null, estado: 'no_se_lee', texto: NO_ES_POR_DENTRO })
        ahora.set(clave(f), 'no_se_lee')
        r.otros++
        continue
      }
      if (real) f.tipoLeido = real.tipo
      const ruta = `${c.accountId}/drive/${c.id}/${f.id}/${nombreSeguro(f.nombre, f.tipoLeido)}`
      const contenido = real?.bytes ?? bytes
      const sha = await p.sha256(bytes)
      const s: Separado = f.tipoLeido === 'application/pdf' ? await separar(c, f, contenido, sha, ruta, repartos.get(clave(f)), p) : { que: 'entero', subido: false }
      if (s.que === 'no_se_lee_ahora') {
        caidas = s.caida ? caidas + 1 : 0
        if (s.apuntar) await p.apuntar(c.id, { ...comun, inboxId: null, estado: 'error', texto: s.apuntar })
        r.fallos++
        continue
      }
      if (s.que === 'piezas') {
        if (!f.piezas) r.nuevos--
        f.piezas = [] // desde aquí cada factura apunta su fallo; si se corta, la que no esté apuntada sigue pendiente
        caidas = await leerPiezas(c, f, s.partes, s.cuales, s.pdf, p, r, o.hastaMs) ? caidas + 1 : 0
        continue
      }
      if (!s.subido) await p.subir(ruta, contenido, f.tipoLeido) // el sha es el de lo que llegó: con él se sabe si ya vino por el correo
      const l = await p.llegada(c.id, { ruta, nombre: f.nombre, tipo: f.tipoLeido, bytes: bytes.length, sha256: sha, driveId: f.id, rutaDrive: f.ruta, creado: f.creado })
      inboxId = l.id
      if (l.yaEstaba && (!['recibido', 'leyendo', 'error'].includes(l.estado ?? '') || await p.enLote?.(l.id))) {
        await p.apuntar(c.id, { ...comun, inboxId, estado: 'repetido', texto: 'Ya estaba: el mismo fichero llegó antes.' })
        ahora.set(clave(f), 'repetido')
        r.repetidas++
        continue
      }
      const x = await p.leer(c.id, l.id, { driveId: f.id, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado })
      caidas = x.caida ? caidas + 1 : 0
      if (x.estado === 'enviado') { r.enviadas = (r.enviadas ?? 0) + 1; continue }
      const estado = estadoDeLaLectura(x.estado)
      await p.apuntar(c.id, { ...comun, inboxId, estado, texto: x.texto })
      ahora.set(clave(f), estado)
      contar(r, estado)
    } catch (e) {
      const texto = (e as Error).message.slice(0, 300)
      if (f.piezas) {
        console.error(`conta-drive-gastos · ${f.id} · ${texto}`)
        // Un PDF con varias que no se ha podido ni bajar: el fallo se apunta en las facturas que le faltan, que son las que se reintentan y de las que se avisa.
        for (const n of f.piezas) {
          const z = pieza(f, n)
          await p.apuntar(c.id, { ...comun, driveId: z.id, md5: z.md5, inboxId: null, estado: 'error', texto })
          r.nuevos++
          r.fallos++
        }
        continue
      }
      r.fallos++
      await p.apuntar(c.id, { ...comun, inboxId, estado: 'error', texto })
    }
  }
  await marcar(c.id, lista, new Map([...vistos.flatMap((v) => (v.estado === 'enviado' ? [] : [[v.clave, v.estado] as const])), ...ahora]), p, o.hastaMs)
  r.texto = textoResumen(r)
  return r
}

/**
 * MIG1b (Julio, 30/12) · Con qué permiso se pone la marca. Una carpeta que encontró Sumied ya se lee con el del despacho; una que puso una persona se lee
 * con la cuenta de servicio, que no puede escribir, y se marca con el del despacho. null: no hay permiso, y se lee igual, sin marca.
 * DRV5: tampoco se marca en una carpeta que es del cliente y solo está compartida con el despacho: vería cambiar el nombre de sus papeles.
 */
export async function permisoParaMarcar(automatica: boolean, deLeer: string, delDespacho: () => Promise<string>, esNuestra: () => Promise<boolean> = async () => true): Promise<string | null> {
  if (automatica) {
    try { return await esNuestra() ? deLeer : null } catch (e) { console.error(`conta-drive-gastos · de quién es la carpeta · ${(e as Error).message}`); return null }
  }
  try { return await delDespacho() } catch (e) { console.error(`conta-drive-gastos · permiso para marcar · ${(e as Error).message}`); return null }
}

/** Pone la marca a las que no la tengan, unas pocas por pasada. Si Drive no deja, se queda como estaba: la contabilidad no depende de ella. */
async function marcar(carpetaId: string, lista: readonly FicheroDrive[], estados: ReadonlyMap<string, EstadoFichero>, p: PuertoDrive, hastaMs: number): Promise<void> {
  if (!p.renombrar || p.ahora() >= hastaMs) return
  let contables: ReadonlyMap<string, Marca> | null = null
  if (p.marcas) {
    // Sin saber cómo está cada una no se marca ninguna: una marca que no es verdad es peor que ninguna.
    try { contables = await p.marcas(carpetaId, new Set(lista.map(clave))) } catch (e) { console.error(`conta-drive-gastos · cómo está cada una · ${(e as Error).message}`); return }
  }
  let k = 0
  for (const f of lista) {
    const estado = estados.get(clave(f)), contable = contables?.get(clave(f))
    const nombre = contables ? (contable ? ponerMarca(f.nombre, contable) : null) : estado ? conMarca(f.nombre, estado) : null
    if (!nombre) continue
    if (k++ >= MAX_MARCAS || p.ahora() >= hastaMs) return
    try { await p.renombrar(f.id, nombre) } catch (e) { console.error(`conta-drive-gastos · marcar ${f.id} · ${(e as Error).message}`) }
  }
}

const n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`

/** Lo que se enseña de una pasada: lo que trajo, nunca solo «Hecho» (regla 8). */
export function textoResumen(r: Resumen): string {
  if (!r.nuevos && !r.quedan) return `Nada nuevo en la carpeta (${n(r.enDrive, 'fichero', 'ficheros')} en Drive, ya vistos).`
  const partes = [
    r.facturas ? `${n(r.facturas, 'factura nueva', 'facturas nuevas')} para revisar` : null,
    r.enviadas ? `${n(r.enviadas, 'factura mandada', 'facturas mandadas')} a leer, que tardará unas horas` : null,
    r.repetidas ? n(r.repetidas, 'ya estaba', 'ya estaban') : null,
    r.fuera ? `${n(r.fuera, 'anterior', 'anteriores')} a la fecha de carga, sin apuntar` : null,
    r.otros ? n(r.otros, 'que no es una factura o no se lee', 'que no son facturas o no se leen') : null,
    r.fallos ? n(r.fallos, 'que no se ha podido leer (se reintenta)', 'que no se han podido leer (se reintentan)') : null,
  ].filter(Boolean)
  return `${partes.join('; ') || 'Sin facturas nuevas'}${r.quedan ? `. Quedan ${r.quedan} para la siguiente pasada` : ''}.`
}
