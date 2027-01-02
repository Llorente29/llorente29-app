// supabase/functions/_shared/drive/control.ts
//
// CTL1 · QUE NINGÚN DOCUMENTO DEL CORREO SE PIERDA EN SILENCIO (Julio, 02/01/2027). De cada adjunto de un correo se dice UNA cosa:
// copiado, repetido, firma o logo, otro documento (nómina, DNI…) o FALTA con su porqué. Puro: la red entra por Puertas (tests/conta/ctl1/).
//   · Se abren los ZIP (también uno dentro de otro) y se copian las hojas de cálculo y los Word: llegan a la carpeta aunque Sumied no los lea.
//   · Un comprimido que no se puede abrir (con clave, roto, RAR) se copia tal cual y queda «a mano».

import { abrirMensaje, type Adjunto, type MensajeGmail } from '../../conta-crm-correo-gmail/correo.ts'
import { MIN_BYTES, porQueNoSeGuarda } from './guardar.ts'
import { esRelleno, FalloZip, leerZip, sacarDelZip } from './zip.ts'

/** Lo más grande que se trae. Gmail no recibe ficheros de más de unos 37 MB: por su tamaño no se queda fuera ninguno. */
export const MAX_BYTES = 40 * 1024 * 1024

/** e: qué ha pasado («abierto»: un ZIP mirado entero; lo de dentro va aparte). m: el porqué (lo traduce la pantalla). */
export interface Apunte { n: string; e: 'abierto' | 'copiado' | 'repetido' | 'logo' | 'otro' | 'falta' | 'a_mano'; m?: string }
export type EstadoCorreo = 'completo' | 'falta' | 'otros'
export interface AdjuntoCompleto extends Adjunto { /** El contenido, si Gmail ya lo manda dentro del mensaje (base64url). */ datos?: string }

const OFICINA = /\.(xlsx?|xlsm|xlsb|ods|csv|docx?|odt|rtf|txt|tiff?|heif|gif|bmp|p7m|facturae)$/i
const CERRADO = /\.(rar|7z|tar|gz|tgz|bz2)$/i
const ZIP_TIPO = /^application\/(x-)?zip(-compressed)?$/i
/** Lo que acompaña a un correo y no es un documento: invitaciones, tarjetas de visita y firmas digitales. */
const ACOMPANA = /\.(ics|vcf|p7s|asc)$/i

/** CTL3 · Una imagen que por su tamaño parece una firma, pero que por su nombre puede ser un tique o una foto: ante la duda, se copia. */
const PUEDE_SER = /^(img[_-]?\d|pxl_|photo|foto|20\d{2})|ticket|tique|factura|\bfra\b|scan|escane|whatsapp|recibo/i

export type Veredicto = { que: 'copiar' | 'abrir' } | { que: 'a_mano'; m: string } | { que: 'logo' | 'otro' | 'falta'; m: string }

/** Qué se hace con un adjunto. `soloLegible`: la carpeta de gastos de una empresa, donde solo sirve lo que se puede leer. */
export function mirarAdjunto(a: Adjunto, soloLegible = false): Veredicto {
  const n = a.nombre ?? ''
  if (ACOMPANA.test(n)) return { que: 'logo', m: 'acompana' }
  if (a.tamano > MAX_BYTES) return { que: 'falta', m: 'grande' }
  if (/\.zip$/i.test(n) || (ZIP_TIPO.test(a.tipo) && !/\.[a-z0-9]{2,8}$/i.test(n))) return { que: 'abrir' }
  const motivo = porQueNoSeGuarda({ ...a, tamano: Math.min(a.tamano, 1024 * 1024) })
  if (!motivo) return { que: 'copiar' }
  if (/firma|logo|icono/.test(motivo)) return PUEDE_SER.test(n) ? { que: 'copiar' } : { que: 'logo', m: 'logo' }
  if (/el nombre dice/.test(motivo)) return { que: 'otro', m: 'otro_documento' }
  // De aquí abajo, el formato. Una imagen de otro tipo y pequeña también es una firma.
  if (/^image\//i.test(a.tipo) && !PUEDE_SER.test(n) && a.tamano < (a.enLinea ? 150 * 1024 : MIN_BYTES)) return { que: 'logo', m: 'logo' }
  if (!soloLegible && OFICINA.test(n)) return porQueNoSeGuarda({ ...a, nombre: n.replace(/\.[^.]+$/, '.pdf'), tipo: 'application/pdf' }) ? { que: 'otro', m: 'otro_documento' } : { que: 'copiar' }
  if (!soloLegible && CERRADO.test(n)) return { que: 'a_mano', m: 'cerrado' }
  // CTL3 · Un formato que no se conoce también llega a la carpeta, y queda a la vista para que lo mire una persona.
  return soloLegible ? { que: 'falta', m: 'formato' } : { que: 'a_mano', m: 'formato_raro' }
}

/** Todos los ficheros de un mensaje, también los que Gmail manda sin nombre o con el contenido dentro: ninguno se salta sin decirlo. */
export function adjuntosDe(m: MensajeGmail): AdjuntoCompleto[] {
  const r: AdjuntoCompleto[] = abrirMensaje(m).adjuntos
  const vistos = new Set(r.map((a) => a.id))
  const mirar = (p: NonNullable<MensajeGmail['payload']>) => {
    const id = p.body?.attachmentId, tipo = (p.mimeType ?? '').toLowerCase()
    if (id ? !vistos.has(id) : p.filename && p.body?.data) {
      r.push({ id: id ?? '', nombre: p.filename || `adjunto sin nombre.${tipo.split('/')[1] ?? 'bin'}`, tipo: tipo || 'application/octet-stream', tamano: p.body?.size ?? 0, enLinea: p.filename ? null : 'sin nombre', ...(id ? {} : { datos: p.body?.data }) })
    } else for (const h of p.parts ?? []) mirar(h)
  }
  if (m.payload) mirar(m.payload)
  return r
}

const ENLACE = /https?:\/\/(?:drive\.google\.com\/(?:file|drive|open|folders)|docs\.google\.com\/(?:spreadsheets|document)|(?:www\.)?wetransfer\.com\/downloads|we\.tl\/|(?:www\.)?dropbox\.com\/(?:s|scl|sh|t)\/|1drv\.ms\/|[a-z0-9-]+\.sharepoint\.com\/|(?:www\.)?smash\.(?:com|gg)|fromsmash\.com\/)/i
/** ¿Manda los documentos con un enlace (Drive, WeTransfer, Dropbox…) en vez de adjuntos? Lo citado de otros correos no cuenta. */
export function traeEnlace(m: MensajeGmail): boolean {
  const a = abrirMensaje(m)
  const suyo = (a.html ?? a.texto ?? '').split(/<blockquote|class="gmail_quote|^>|-----Original/im)[0]
  return ENLACE.test(suyo)
}

export interface Puertas {
  bajar(a: AdjuntoCompleto): Promise<Uint8Array | null>
  copiar(f: { nombre: string; tipo: string; bytes: Uint8Array }): Promise<'guardado' | 'repetido'>
  cabe(tamano: number): boolean
  hayTiempo(): boolean
}

const TIPOS: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', xml: 'application/xml', csv: 'text/csv', zip: 'application/zip',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
}
const tipoDe = (n: string) => TIPOS[n.slice(n.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream'
export const DENTRO = ' › '
/** El nombre en Drive de lo que venía en un ZIP: «gastos - diciembre - ticket.pdf» (la carpeta de dentro dice si es emitida o recibida). */
export const nombreEnDrive = (n: string) => (n.includes(DENTRO) ? n.split(DENTRO).map((x, i, a) => (i < a.length - 1 ? x.replace(/\.zip$/i, '') : x)).join('/').split('/').filter(Boolean).join(' - ') : n)
const HONDO = 3
const MAX_DENTRO = 1000
const hecho = (x: Apunte) => x.e === 'copiado' || x.e === 'repetido'

/**
 * Trae los adjuntos de un correo. `previos`: lo que ya se sabe de una pasada anterior; lo copiado no se baja otra vez (por nombre y
 * NÚMERO de veces: dos adjuntos con el mismo nombre no son uno). `aMedias`: no ha dado tiempo; se sigue en la pasada siguiente.
 */
export async function traer(adjuntos: AdjuntoCompleto[], previos: Apunte[], p: Puertas, soloLegible = false): Promise<{ apuntes: Apunte[]; aMedias: boolean }> {
  const quedan = new Map<string, Apunte[]>()
  const abiertos = previos.filter((x) => x.e === 'abierto').map((x) => x.n)
  for (const x of previos) if (hecho(x) || x.e === 'a_mano') quedan.set(x.n, [...(quedan.get(x.n) ?? []), x])
  const yaEsta = (n: string) => quedan.get(n)?.shift() ?? null
  const apuntes: Apunte[] = []
  // Un ZIP ya mirado entero no se vuelve a bajar: sin esto, dos ZIP grandes en un correo no acabarían nunca.
  const deAbierto = (n: string) => {
    const i = abiertos.indexOf(n)
    if (i < 0) return null
    abiertos.splice(i, 1)
    for (const k of [...quedan.keys()]) if (k.startsWith(n + DENTRO)) quedan.delete(k)
    return previos.filter((x) => (x.n === n && x.e === 'abierto') || x.n.startsWith(n + DENTRO))
  }
  const pendiente = () => [...quedan.values()].flat()

  const copiar = async (nombre: string, tipo: string, bytes: Uint8Array, aMano?: string) => {
    const r = await p.copiar({ nombre, tipo, bytes })
    apuntes.push(aMano ? { n: nombre, e: 'a_mano', m: aMano } : { n: nombre, e: r === 'guardado' ? 'copiado' : 'repetido' })
  }
  /** true = se ha quedado a medias. */
  const abrir = async (ruta: string, z: Uint8Array, nivel: number): Promise<boolean> => {
    let dentro
    try { dentro = leerZip(z).filter((e) => !esRelleno(e.nombre)) } catch (x) {
      if (!(x instanceof FalloZip)) throw x
      await copiar(ruta, 'application/zip', z, `zip_${x.tipo}`); return false
    }
    if (dentro.some((e) => e.cifrado)) { await copiar(ruta, 'application/zip', z, 'zip_clave'); return false }
    if (dentro.length > MAX_DENTRO) { await copiar(ruta, 'application/zip', z, 'zip_grande'); return false }
    if (!dentro.length) { apuntes.push({ n: ruta, e: 'falta', m: 'vacio' }); return false }
    for (const e of dentro) {
      const nombre = `${ruta}${DENTRO}${e.nombre}`
      // Dentro de un ZIP no hay firmas ni logos: una foto pequeña es una foto.
      const tipo = tipoDe(e.nombre)
      const v = mirarAdjunto({ id: '', nombre: e.nombre.split('/').pop()!, tipo, tamano: e.tamano > MAX_BYTES ? e.tamano : Math.max(e.tamano, MIN_BYTES), enLinea: null }, soloLegible)
      if (v.que === 'logo' || v.que === 'otro' || v.que === 'falta') { apuntes.push({ n: nombre, e: v.que, m: v.m }); continue }
      const ya = v.que === 'abrir' ? null : yaEsta(nombre)
      if (ya) { apuntes.push(ya); continue }
      if (!p.hayTiempo()) return true
      if (!e.tamano) { apuntes.push({ n: nombre, e: 'falta', m: 'vacio' }); continue }
      let bytes: Uint8Array
      try { bytes = await sacarDelZip(z, e, MAX_BYTES) } catch (x) {
        if (!(x instanceof FalloZip)) throw x
        apuntes.push({ n: nombre, e: 'falta', m: `zip_${x.tipo}` }); continue
      }
      if (v.que === 'abrir' && nivel < HONDO) { if (await abrir(nombre, bytes, nivel + 1)) return true; continue }
      await copiar(nombre, tipo, bytes, v.que === 'copiar' ? undefined : v.que === 'a_mano' ? v.m : 'cerrado')
    }
    return false
  }

  for (const a of adjuntos) {
    const v = mirarAdjunto(a, soloLegible)
    if (v.que === 'logo' || v.que === 'otro' || v.que === 'falta') { apuntes.push({ n: a.nombre, e: v.que, m: v.m }); continue }
    const ya = yaEsta(a.nombre)
    if (ya) { apuntes.push(ya); continue }
    const abierto = v.que === 'abrir' ? deAbierto(a.nombre) : null
    if (abierto) { apuntes.push(...abierto); continue }
    if (!p.hayTiempo() || !p.cabe(a.tamano)) return { apuntes: [...apuntes, ...pendiente()], aMedias: true }
    const bytes = await p.bajar(a)
    if (!bytes?.length) { apuntes.push({ n: a.nombre, e: 'falta', m: 'vacio' }); continue }
    if (bytes.length > MAX_BYTES) { apuntes.push({ n: a.nombre, e: 'falta', m: 'grande' }); continue }
    if (v.que === 'abrir') {
      if (await abrir(a.nombre, bytes, 1)) return { apuntes: [...apuntes, ...pendiente()], aMedias: true }
      if (!apuntes.some((x) => x.n === a.nombre)) apuntes.push({ n: a.nombre, e: 'abierto' })
    }
    else await copiar(a.nombre, a.tipo, bytes, v.que === 'a_mano' ? v.m : undefined)
  }
  return { apuntes, aMedias: false }
}

/** Lo que trae el correo, sin copiar nada: cuando no se sabe de quién es, o lo ha copiado otra pasada (`copiado`). */
export function soloMirar(adjuntos: AdjuntoCompleto[], motivo: string | null, soloLegible = false): Apunte[] {
  return adjuntos.map((a) => {
    const v = mirarAdjunto(a, soloLegible)
    if (v.que === 'logo' || v.que === 'otro' || v.que === 'falta') return { n: a.nombre, e: v.que, m: v.m }
    if (motivo) return { n: a.nombre, e: 'falta', m: motivo }
    return v.que === 'copiar' ? { n: a.nombre, e: 'copiado' } : { n: a.nombre, e: 'falta', m: 'zip_sin_abrir' }
  })
}

export function estadoDe(apuntes: Apunte[]): EstadoCorreo {
  if (apuntes.some((x) => x.e === 'falta' || x.e === 'a_mano')) return 'falta'
  return apuntes.some((x) => x.e === 'otro') ? 'otros' : 'completo'
}

/** Lo que se busca en Gmail: todo lo que ha entrado con ficheros (o con un enlace a Drive), desde un instante y hasta otro. */
export function consultaControl(desde: Date, hasta: Date, spam = false): string {
  const s = (d: Date) => Math.floor(d.getTime() / 1000)
  return `(has:attachment OR has:drive OR filename:jpg OR filename:jpeg OR filename:png OR filename:heic OR filename:pdf OR wetransfer.com OR we.tl) -in:sent -in:drafts -in:chats after:${s(desde)} before:${s(hasta)}${spam ? ' in:spam' : ''}`
}
