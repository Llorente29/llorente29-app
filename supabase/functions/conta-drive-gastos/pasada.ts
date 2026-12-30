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
//   5. Lo demás, del más antiguo al más nuevo y con tope de ficheros y de tiempo por pasada: se baja, se guarda en
//      receipt-uploads, entra en la bandeja (canal drive; el mismo contenido que ya llegó por otro lado no entra dos
//      veces) y se lee como factura. Lo que no cabe queda para la siguiente pasada.

import { nombreSeguro, TIPOS_ADMITIDOS, MAX_BYTES } from '../_shared/facturasEntrada.ts'
import type { FicheroDrive } from '../_shared/drive/lector.ts'
import { ficheroReal } from '../_shared/ficheroReal.ts'
import { ponerMarca, type Marca } from './marca.ts'

export type EstadoFichero = 'factura' | 'repetida' | 'repetido' | 'fuera' | 'no_es_factura' | 'error' | 'antiguo' | 'no_se_lee'
export type Carpeta = { id: string; accountId: string; folderId: string; desde: string; /** MIG1 · Qué ficheros no se leen, por su nombre o su ruta. */ saltar?: (f: FicheroDrive) => string | null; /** VAR1 · Solo repasar estos ficheros (ids de Drive) por si traen varias facturas: lo que no, queda como estaba. */ repaso?: ReadonlySet<string> }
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
  /** VAR1 · Si ese PDF trae varias facturas, una pieza por factura; null si es una sola (o no se sabe: entonces se lee entero, como siempre). */
  partir?(c: Carpeta, bytes: Uint8Array, nombre: string): Promise<Pieza[] | null>
  /** VAR1 · Solo en repaso: la factura que ya salió de leer ese PDF entero (su número), o null si no salió ninguna. */
  anterior?(c: Carpeta, driveId: string, md5: string | null): Promise<{ numero: string | null } | null>
  ahora(): number
}

/** VAR1 · Una factura de un PDF que trae varias: su PDF y de qué páginas sale. */
export type Pieza = { bytes: Uint8Array; numero: string | null; paginas: number[] }

export type Resumen = { enDrive: number; nuevos: number; facturas: number; repetidas: number; fuera: number; otros: number; fallos: number; quedan: number; /** LOT1 · Mandadas a leer en un lote. */ enviadas?: number; texto: string }

export const MAX_INTENTOS = 3
/** DRV3 · Tantas caídas seguidas y se deja la carpeta para la siguiente vuelta: la lectura no va, para nadie. */
export const CAIDAS_SEGUIDAS = 3
export const clave = (f: Pick<FicheroDrive, 'id' | 'md5'>) => `${f.id}:${f.md5 ?? ''}`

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

/** Lo que toca hacer con cada fichero de la lista. */
export function repartir(lista: readonly FicheroDrive[], vistos: readonly Visto[], desde: string, saltar?: Carpeta['saltar']) {
  const ya = new Map(vistos.map((v) => [v.clave, v]))
  const leer: (FicheroDrive & { tipoLeido: string })[] = []
  const apartar: { f: FicheroDrive; estado: EstadoFichero; texto: string }[] = []
  const desdeMs = Date.parse(`${desde}T00:00:00+01:00`)
  for (const f of lista) {
    const v = ya.get(clave(f))
    if (v && !otraOportunidad(v, f) && !(v.estado === 'error' && !(v.agotado ?? v.intentos >= MAX_INTENTOS))) continue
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

/** El texto de una pieza en lo que se ve del fichero: «página 3» o «páginas 4 a 6». */
export const paginasEnTexto = (p: readonly number[]) => (p.length === 1 ? `página ${p[0]}` : `páginas ${p.join(', ')}`)

/**
 * VAR1 (Julio, 30/12) · Un PDF con varias facturas: cada una entra como un papel propio, con su lectura, sus controles y su comprobación de que no esté ya en
 * Sumied o en Cegid (las mismas de siempre: no hay otro camino). El fichero queda apuntado con la lista de lo que trae.
 * Las piezas se apuntan con el id del fichero y «#n»: nunca se confunden con un fichero de la carpeta.
 */
export async function leerPiezas(c: Carpeta, f: FicheroDrive & { tipoLeido: string }, piezas: readonly Pieza[], p: PuertoDrive, o: { hastaMs?: number; anterior?: { numero: string | null } | null } = {}): Promise<{ estado: EstadoFichero; texto: string; inboxId: string | null; caidas: boolean }> {
  const dichas: string[] = []
  let primera: string | null = null, alguna = false, caidas = false, fallo = false, sinHacer = 0
  // Si el PDF ya se leyó entero, su primera factura ya está: se salta la pieza que lleva ese número. Si no se sabe cuál es, no se hace nada (se revisa a mano).
  const norm = (x: string | null) => (x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  let saltar = -1
  if (o.anterior) {
    const n = norm(o.anterior.numero)
    saltar = n ? piezas.findIndex((z) => norm(z.numero) === n) : -1
    if (saltar < 0) return { estado: 'factura', texto: `Trae ${piezas.length} facturas y la lectura de siempre sacó una; no sé cuál es: revísalo a mano, no se ha leído nada más.`, inboxId: null, caidas: false }
  }
  for (let k = 0; k < piezas.length; k++) {
    const z = piezas[k]
    if (k === saltar) { dichas.push(`${paginasEnTexto(z.paginas)}: ya estaba leída`); continue }
    if (o.hastaMs != null && p.ahora() >= o.hastaMs) { sinHacer++; continue }
    const id = `${f.id}#${k + 1}`
    const nombre = `${f.nombre.replace(/\.pdf$/iu, '')} (factura ${k + 1} de ${piezas.length}).pdf`
    const apuntar = (inboxId: string | null, estado: EstadoFichero, texto: string) =>
      p.apuntar(c.id, { driveId: id, md5: null, nombre, ruta: f.ruta, creado: f.creado, inboxId, estado, texto })
    try {
      const sha = await p.sha256(z.bytes)
      const ruta = `${c.accountId}/drive/${c.id}/${f.id}/${k + 1}-${sha.slice(0, 12)}-${nombreSeguro(f.nombre, f.tipoLeido)}`
      await p.subir(ruta, z.bytes, 'application/pdf')
      const l = await p.llegada(c.id, { ruta, nombre, tipo: 'application/pdf', bytes: z.bytes.length, sha256: sha, driveId: id, rutaDrive: f.ruta, creado: f.creado })
      primera ??= l.id
      if (l.yaEstaba && (!['recibido', 'leyendo', 'error'].includes(l.estado ?? '') || await p.enLote?.(l.id))) {
        await apuntar(l.id, 'repetido', 'Ya estaba: el mismo fichero llegó antes.')
        dichas.push(`${paginasEnTexto(z.paginas)}: ya estaba`)
        alguna = true
        continue
      }
      const x = await p.leer(c.id, l.id, { driveId: id, md5: null, nombre, ruta: f.ruta, creado: f.creado })
      if (x.caida) caidas = true
      if (x.estado === 'enviado') { alguna = true; dichas.push(`${paginasEnTexto(z.paginas)}: mandada a leer`); continue }
      const estado = estadoDeLaLectura(x.estado)
      await apuntar(l.id, estado, x.texto)
      alguna = true
      if (estado === 'error') fallo = true
      dichas.push(`${paginasEnTexto(z.paginas)}: ${x.texto}`.slice(0, 160))
    } catch (e) {
      alguna = true
      fallo = true
      await apuntar(null, 'error', (e as Error).message.slice(0, 300))
      dichas.push(`${paginasEnTexto(z.paginas)}: ${(e as Error).message.slice(0, 80)}`)
    }
  }
  // Si alguna falló o no hubo tiempo, el fichero queda en «error»: se vuelve a pasar y las piezas ya leídas se reconocen por su contenido (mismo corte, mismo sha).
  const resto = sinHacer ? ` · ${sinHacer} sin leer aún` : ''
  const cabeza = `Trae ${piezas.length} facturas, cada una entra como un papel: ${dichas.join(' · ')}${resto}`.slice(0, 950)
  return { estado: fallo || sinHacer || !alguna ? 'error' : 'factura', texto: cabeza, inboxId: primera, caidas }
}

export async function pasarCarpeta(c: Carpeta, p: PuertoDrive, o: { limite: number; hastaMs: number }): Promise<Resumen> {
  const todos = await p.listar(c.folderId)
  const lista = c.repaso ? todos.filter((f) => c.repaso!.has(f.id)) : todos
  const vistos = c.repaso ? [] : await p.vistos(c.id)
  const { leer, apartar: apartarTodos } = repartir(lista, vistos, c.desde, c.saltar)
  const apartar = c.repaso ? [] : apartarTodos
  const r: Resumen = { enDrive: lista.length, nuevos: 0, facturas: 0, repetidas: 0, fuera: 0, otros: apartar.length, fallos: 0, quedan: 0, texto: '' }
  for (const a of apartar) {
    await p.apuntar(c.id, { driveId: a.f.id, md5: a.f.md5, nombre: a.f.nombre, ruta: a.f.ruta, creado: a.f.creado, inboxId: null, estado: a.estado, texto: a.texto })
  }
  const ahora = new Map<string, EstadoFichero>()
  let hechos = 0
  let caidas = 0
  for (const f of leer) {
    if (hechos >= o.limite || p.ahora() >= o.hastaMs || caidas >= CAIDAS_SEGUIDAS) { r.quedan = leer.length - hechos; break }
    hechos++
    r.nuevos++
    let inboxId: string | null = null
    try {
      const bytes = await p.bajar(f.id)
      if (bytes.length > MAX_BYTES) {
        if (!c.repaso) await p.apuntar(c.id, { driveId: f.id, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado, inboxId: null, estado: 'no_se_lee', texto: 'Pasa de 10 MB: no se lee.' })
        r.otros++
        continue
      }
      // Lo que ya decía ser un PDF o una foto sigue su camino como siempre; lo que solo lo decía su nombre, si lo es de verdad.
      const dudoso = !(TIPOS_ADMITIDOS as readonly string[]).includes(f.tipo.toLowerCase()) && f.tipo.toLowerCase() !== 'image/jpg'
      const real = dudoso ? ficheroReal(bytes) : null
      if (dudoso && !real) {
        if (c.repaso) continue
        await p.apuntar(c.id, { driveId: f.id, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado, inboxId: null, estado: 'no_se_lee', texto: NO_ES_POR_DENTRO })
        ahora.set(clave(f), 'no_se_lee')
        r.otros++
        continue
      }
      if (real) f.tipoLeido = real.tipo
      // VAR1 · Un PDF de varias páginas puede traer varias facturas: cada una, como un papel propio.
      if (p.partir && f.tipoLeido === 'application/pdf') {
        const piezas = await p.partir(c, real?.bytes ?? bytes, f.nombre)
        if (!piezas && c.repaso) continue // una sola factura: ya estaba leída, no se toca
        if (piezas && piezas.length > 1) {
          const anterior = c.repaso ? await p.anterior?.(c, f.id, f.md5) ?? null : null
          const v = await leerPiezas(c, f as FicheroDrive & { tipoLeido: string }, piezas, p, { hastaMs: o.hastaMs, anterior })
          if (v.caidas) caidas++; else caidas = 0
          await p.apuntar(c.id, { driveId: f.id, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado, inboxId: v.inboxId, estado: v.estado, texto: v.texto })
          ahora.set(clave(f), v.estado)
          if (v.estado === 'factura') r.facturas += piezas.length; else r.fallos++
          continue
        }
      }
      const sha = await p.sha256(bytes)
      const ruta = `${c.accountId}/drive/${c.id}/${f.id}/${nombreSeguro(f.nombre, f.tipoLeido)}`
      await p.subir(ruta, real?.bytes ?? bytes, f.tipoLeido) // el sha es el de lo que llegó: con él se sabe si ya vino por el correo
      const l = await p.llegada(c.id, { ruta, nombre: f.nombre, tipo: f.tipoLeido, bytes: bytes.length, sha256: sha, driveId: f.id, rutaDrive: f.ruta, creado: f.creado })
      inboxId = l.id
      if (l.yaEstaba && (!['recibido', 'leyendo', 'error'].includes(l.estado ?? '') || await p.enLote?.(l.id))) {
        await p.apuntar(c.id, { driveId: f.id, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado, inboxId, estado: 'repetido', texto: 'Ya estaba: el mismo fichero llegó antes.' })
        ahora.set(clave(f), 'repetido')
        r.repetidas++
        continue
      }
      const x = await p.leer(c.id, l.id, { driveId: f.id, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado })
      caidas = x.caida ? caidas + 1 : 0
      if (x.estado === 'enviado') { r.enviadas = (r.enviadas ?? 0) + 1; continue }
      const estado = estadoDeLaLectura(x.estado)
      await p.apuntar(c.id, { driveId: f.id, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado, inboxId, estado, texto: x.texto })
      ahora.set(clave(f), estado)
      if (estado === 'factura') r.facturas++
      else if (estado === 'repetida') r.repetidas++
      else if (estado === 'fuera') r.fuera++
      else if (estado === 'error') r.fallos++
      else r.otros++
    } catch (e) {
      r.fallos++
      if (c.repaso) continue // un repaso no cambia el estado de lo ya leído
      await p.apuntar(c.id, { driveId: f.id, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado, inboxId, estado: 'error', texto: (e as Error).message.slice(0, 300) })
    }
  }
  if (c.repaso) { r.texto = textoResumen(r); return r } // las marcas las pone la pasada de siempre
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
