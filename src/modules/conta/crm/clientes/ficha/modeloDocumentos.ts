// src/modules/conta/crm/clientes/ficha/modeloDocumentos.ts
//
// FD14 · Documentos de la ficha (§4.14), sin pintar nada (tests/unit/modules/conta/crm/fichaGestoriaFD14.test.ts).
// Lo que devuelve conta_crm_documentos_cliente, el orden de los requeridos (falta y caducado primero; regla 7: se ven
// todos, también los que tiene), «3 de 6 requeridos», «caduca en N días» (≤30), el tipo de archivo mirado por su
// contenido (no por la extensión), el tope de tamaño, el requerido que encaja con el nombre de un adjunto y el texto de
// «Pedir al cliente».

export type EstadoDocumento = 'tiene' | 'caducado' | 'pedido' | 'falta'

export interface RequeridoCliente {
  id: string; nombre: string; tipo_cliente: string | null; caduca_meses: number | null
  estado: EstadoDocumento; archivo_id: string | null; caduca_el: string | null; pedido_at: string | null
}
export interface ArchivoCliente {
  id: string; nombre: string; ruta: string; tipo_mime: string | null; bytes: number | null
  subido_por: string | null; creado_at: string; requerido_id: string | null; caduca_el: string | null
  origen: 'subido' | 'correo'; origen_mensaje_id: string | null
  archivado_at: string | null; archivado_por: string | null; sustituido_por: string | null
}
export interface PeticionCliente { id: string; requeridos: string[]; para: string; creada_at: string; recordar_el: string; tarea_id: string | null }
export interface DocumentosCliente {
  tipo_cliente: string | null; requeridos: RequeridoCliente[]; archivos: ArchivoCliente[]; peticiones: PeticionCliente[]
  para: string | null; registro_id: string | null; puede_ajustar: boolean
}

/** El bucket conta-crm admite 25 MB; la acción «adjunto» de la función de Gmail, 20 MB. */
export const MAX_DOCUMENTO = 25 * 1024 * 1024
export const MAX_ADJUNTO_CORREO = 20 * 1024 * 1024
export const AVISO_CADUCA_DIAS = 30

export const ETIQUETA_ESTADO: Record<EstadoDocumento, string> = { tiene: 'Tiene', caducado: 'Caducado', pedido: 'Pedido', falta: 'Falta' }
export const TONO_ESTADO = { tiene: 'verde', caducado: 'rojo', pedido: 'azul', falta: 'ambar' } as const

const PESO: Record<EstadoDocumento, number> = { caducado: 0, falta: 1, pedido: 2, tiene: 3 }

const diaUtc = (iso: string): number => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))

/** Días que faltan hasta caducar (negativo: ya caducó). `hoy` en AAAA-MM-DD de Madrid. */
export function diasParaCaducar(caducaEl: string | null, hoy: string): number | null {
  if (!caducaEl) return null
  return Math.round((diaUtc(caducaEl) - diaUtc(hoy)) / 86_400_000)
}

/** Lo que se pinta junto al estado: «Caduca en 12 días», «Caducó el 03/12/2026», «Pedido el 15/12/2026»… */
export function lineaRequerido(r: RequeridoCliente, hoy: string): string | null {
  const d = diasParaCaducar(r.caduca_el, hoy)
  if (r.estado === 'caducado' && r.caduca_el) return `Caducó el ${fechaCorta(r.caduca_el)}`
  if (r.estado === 'tiene' && d != null && d <= AVISO_CADUCA_DIAS) return d === 0 ? 'Caduca hoy' : `Caduca en ${d} ${d === 1 ? 'día' : 'días'}`
  if (r.estado === 'tiene' && r.caduca_el) return `Vale hasta el ${fechaCorta(r.caduca_el)}`
  if (r.estado === 'pedido' && r.pedido_at) return `Pedido el ${fechaCorta(r.pedido_at.slice(0, 10))}`
  return null
}

/** Falta y caducado primero, luego pedido y lo que tiene; dentro, los que caducan antes y después por el orden del despacho. */
export function ordenarRequeridos(l: readonly RequeridoCliente[], hoy: string): RequeridoCliente[] {
  return l.map((r, i) => ({ r, i })).sort((a, b) => {
    const p = PESO[a.r.estado] - PESO[b.r.estado]
    if (p) return p
    const da = diasParaCaducar(a.r.caduca_el, hoy) ?? Infinity
    const db = diasParaCaducar(b.r.caduca_el, hoy) ?? Infinity
    return da - db || a.i - b.i
  }).map((x) => x.r)
}

/** «3 de 6 requeridos». */
export function contarRequeridos(l: readonly RequeridoCliente[]): { tiene: number; total: number; texto: string } {
  const tiene = l.filter((r) => r.estado === 'tiene').length
  return { tiene, total: l.length, texto: `${tiene} de ${l.length} requerido${l.length === 1 ? '' : 's'}` }
}

/** Los que se pueden pedir: los que faltan o caducaron (y no están ya pedidos). */
export const pedibles = (l: readonly RequeridoCliente[]): RequeridoCliente[] => l.filter((r) => r.estado === 'falta' || r.estado === 'caducado')

/** Los archivos vigentes, las versiones anteriores y los archivados, por separado (regla 7: nada se esconde). */
export function repartirArchivos(l: readonly ArchivoCliente[]): { vigentes: ArchivoCliente[]; anteriores: ArchivoCliente[]; archivados: ArchivoCliente[] } {
  return {
    vigentes: l.filter((a) => !a.archivado_at && !a.sustituido_por),
    anteriores: l.filter((a) => !a.archivado_at && !!a.sustituido_por),
    archivados: l.filter((a) => !!a.archivado_at),
  }
}

export function fechaCorta(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
}

export function tamanoLegible(bytes: number | null): string {
  if (bytes == null) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`
}

// ── El tipo por su contenido ────────────────────────────────────────────────────────────────────────────────────────

export type TipoContenido = 'pdf' | 'png' | 'jpeg' | 'gif' | 'webp' | 'heic' | 'zip' | 'office' | 'texto' | 'p12' | 'desconocido'

const empieza = (b: Uint8Array, firma: number[], desde = 0) => firma.every((x, i) => b[desde + i] === x)

/** Lo que dicen los primeros bytes. Office moderno (docx, xlsx) es un zip; el antiguo (doc, xls) es OLE. */
export function tipoPorContenido(b: Uint8Array): TipoContenido {
  if (empieza(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'
  if (empieza(b, [0x89, 0x50, 0x4e, 0x47])) return 'png'
  if (empieza(b, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (empieza(b, [0x47, 0x49, 0x46, 0x38])) return 'gif'
  if (empieza(b, [0x52, 0x49, 0x46, 0x46]) && empieza(b, [0x57, 0x45, 0x42, 0x50], 8)) return 'webp'
  if (empieza(b, [0x66, 0x74, 0x79, 0x70], 4) && [...b.slice(8, 12)].map((c) => String.fromCharCode(c)).join('').startsWith('hei')) return 'heic'
  if (empieza(b, [0x50, 0x4b, 0x03, 0x04])) return 'zip'
  if (empieza(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'office'
  if (b.length >= 2 && b[0] === 0x30 && b[1] === 0x82) return 'p12'
  if (b.length && [...b.slice(0, 512)].every((c) => c === 9 || c === 10 || c === 13 || (c >= 32 && c !== 127))) return 'texto'
  return 'desconocido'
}

const EXTENSIONES: Record<Exclude<TipoContenido, 'desconocido'>, string[]> = {
  pdf: ['pdf'], png: ['png'], jpeg: ['jpg', 'jpeg'], gif: ['gif'], webp: ['webp'], heic: ['heic', 'heif'],
  zip: ['zip', 'docx', 'xlsx', 'pptx', 'odt', 'ods'], office: ['doc', 'xls', 'ppt', 'msg'], texto: ['txt', 'csv', 'xml'],
  p12: ['p12', 'pfx'],
}

/** null si se puede guardar; si no, por qué, con contenido (regla 8). */
export function problemaArchivo(nombre: string, bytes: number, cabecera: Uint8Array, max = MAX_DOCUMENTO): string | null {
  if (bytes > max) return `«${nombre}» ocupa ${tamanoLegible(bytes)} y el máximo es ${tamanoLegible(max)}. Comprímelo o pídelo en partes.`
  if (bytes === 0) return `«${nombre}» está vacío.`
  const tipo = tipoPorContenido(cabecera)
  if (tipo === 'desconocido') return `«${nombre}» no es un PDF, una imagen, un documento de Office, un certificado ni texto: no se guarda.`
  const ext = (nombre.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? '').toLowerCase()
  if (ext && !EXTENSIONES[tipo].includes(ext)) {
    return `«${nombre}» dice ser .${ext} pero por dentro es ${tipo === 'zip' ? 'un zip' : tipo === 'office' ? 'un documento de Office antiguo' : tipo.toUpperCase()}: no se guarda. Revísalo antes de subirlo.`
  }
  return null
}

// ── Del correo a los documentos ─────────────────────────────────────────────────────────────────────────────────────

const llano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const PISTAS: [RegExp, RegExp][] = [
  [/encargo/, /encargo/], [/\b(dni|nie)\b/, /\b(dni|nie)\b/], [/titularidad|banc/, /titularidad|banc/], [/sepa|mandato/, /sepa|mandato/],
  [/\b03[67]\b|censal/, /censal|03[67]/], [/reta|seguridad social|\bss\b/, /reta/], [/escritura|constitucion/, /escritura|constitucion/],
  [/nif|cif/, /\bnif\b/], [/poder/, /poder/], [/certificad|\bp12\b|\bpfx\b/, /certificado/], [/estatuto/, /estatuto/],
]

/** El requerido que mejor encaja con el nombre de un adjunto (o null). Prefiere los que faltan. */
export function sugerirRequerido(nombreAdjunto: string, requeridos: readonly Pick<RequeridoCliente, 'id' | 'nombre' | 'estado'>[]): string | null {
  const n = llano(nombreAdjunto).replace(/[_.-]+/g, ' ')
  const candidatos = requeridos.filter((r) => PISTAS.some(([enAdjunto, enRequerido]) => enAdjunto.test(n) && enRequerido.test(llano(r.nombre))))
  const mejor = [...candidatos].sort((a, b) => PESO[a.estado] - PESO[b.estado])[0]
  return mejor?.id ?? null
}

// ── Pedir al cliente ─────────────────────────────────────────────────────────────────────────────────────────────────

/** El próximo lunes (al menos dentro de 3 días), en AAAA-MM-DD. */
export function proximoLunes(hoy: string): string {
  const d = new Date(diaUtc(hoy))
  do d.setUTCDate(d.getUTCDate() + 1)
  while (d.getUTCDay() !== 1 || (d.getTime() - diaUtc(hoy)) / 86_400_000 < 3)
  return d.toISOString().slice(0, 10)
}

/** Donde dice {enlace}, la base pone el del cliente para subirlos (conta_crm_papeles_pedir). */
export function textoPeticion(cliente: string, nombres: readonly string[]): { asunto: string; texto: string } {
  const lista = nombres.map((n) => `· ${n}`).join('\n')
  return {
    asunto: nombres.length === 1 ? `Nos falta un documento: ${nombres[0]}` : `Nos faltan ${nombres.length} documentos`,
    texto: `Hola, ${cliente}:\n\nPara tener tu expediente al día nos ${nombres.length === 1 ? 'falta' : 'faltan'}:\n\n${lista}\n\nPuedes ${nombres.length === 1 ? 'subirlo' : 'subirlos'} desde aquí, sin contraseña:\n\n{enlace}\n\nO contesta a este correo con ${nombres.length === 1 ? 'el documento adjunto' : 'los documentos adjuntos'}.\n\nGracias.`,
  }
}
