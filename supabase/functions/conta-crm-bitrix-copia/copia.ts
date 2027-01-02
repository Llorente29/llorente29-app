// supabase/functions/conta-crm-bitrix-copia/copia.ts
//
// CRM05 · La copia de todo Bitrix24 en el CRM de Sumied (encargo 4, paso 1). Lo que no habla con nadie: qué se pide
// a Bitrix24 de cada tipo, cómo se normaliza cada fila para la base y cómo avanza el cursor. Lo prueba
// tests/unit/modules/conta/crm/copiaBitrix.test.ts con respuestas inventadas.
//
// SOLO LEE Bitrix24. Los únicos métodos que se llaman están en METODOS_DE_LECTURA, y una prueba busca en esta carpeta
// cualquier otro (add, update, delete, set, bind…) y se pone en rojo si aparece.

import { esCampoSensible, type CampoConEtiqueta } from '../conta-bitrix-leer/sensibles.ts'

/** Lo único que esta función pide a Bitrix24: todo lectura. */
export const METODOS_DE_LECTURA = [
  'crm.lead.fields', 'crm.lead.list', 'crm.contact.fields', 'crm.contact.list', 'crm.company.fields', 'crm.company.list',
  'crm.deal.fields', 'crm.deal.list', 'crm.item.fields', 'crm.item.list', 'crm.type.list', 'crm.category.list',
  'crm.status.list', 'user.get',
  // CRM06 · Las conversaciones de los canales abiertos: leer sesiones, su chat y su historial (no marca nada como leído).
  'crm.activity.list', 'imopenlines.dialog.get', 'imopenlines.session.history.get',
  // CRM07 · Las líneas de producto de cada negociación (de ahí sale el servicio que se cobra y el importe).
  'crm.item.productrow.list',
  // CRM08 · Los departamentos, para ver el equipo por departamentos (la foto, el cargo y el teléfono vienen en user.get).
  'department.get',
  // BCOP · Los comentarios de las fichas.
  'crm.timeline.comment.list',
] as const
export type MetodoDeLectura = typeof METODOS_DE_LECTURA[number]

/** Un tipo de ficha de Bitrix24 y cómo se lee. */
export interface Fuente {
  /** Clave en Sumied: lead, contact, company, deal o t<entityTypeId>. */
  tipo: string
  entityTypeId: number
  nombre: string
  nombrePlural: string
  /** crm.<x>.list (los cuatro de siempre) o crm.item.list (procesos inteligentes). */
  clasica: boolean
  /** Ruta de la ficha en el portal: /crm/deal/details/<id>/ */
  ruta: string
  /** ¿Tiene embudos y etapas? */
  conEmbudo: boolean
  orden: number
}

export const FUENTES_FIJAS: Fuente[] = [
  { tipo: 'lead', entityTypeId: 1, nombre: 'Prospecto de Bitrix', nombrePlural: 'Prospectos de Bitrix', clasica: true, ruta: 'crm/lead/details', conEmbudo: true, orden: 900 },
  { tipo: 'deal', entityTypeId: 2, nombre: 'Negociación de Bitrix', nombrePlural: 'Negociaciones de Bitrix', clasica: true, ruta: 'crm/deal/details', conEmbudo: true, orden: 901 },
  { tipo: 'contact', entityTypeId: 3, nombre: 'Contacto de Bitrix', nombrePlural: 'Contactos de Bitrix', clasica: true, ruta: 'crm/contact/details', conEmbudo: false, orden: 902 },
  { tipo: 'company', entityTypeId: 4, nombre: 'Empresa de Bitrix', nombrePlural: 'Empresas de Bitrix', clasica: true, ruta: 'crm/company/details', conEmbudo: false, orden: 903 },
]

/** Un proceso inteligente (crm.type.list) como fuente. */
export function fuenteDeProceso(t: { entityTypeId: number; title?: string }, i: number): Fuente {
  const nombre = (t.title ?? '').trim() || `Proceso ${t.entityTypeId}`
  return { tipo: `t${t.entityTypeId}`, entityTypeId: t.entityTypeId, nombre: nombre.slice(0, 60), nombrePlural: nombre.slice(0, 60),
    clasica: false, ruta: `crm/type/${t.entityTypeId}/details`, conEmbudo: true, orden: 910 + i }
}

/** Los campos que se piden: todos los del portal menos los sensibles (contraseñas, certificados, IBAN). */
export function camposQueSePiden(campos: Record<string, CampoConEtiqueta>): { select: string[]; fuera: string[] } {
  const select: string[] = []
  const fuera: string[] = []
  for (const [codigo, c] of Object.entries(campos)) (esCampoSensible(c, codigo) ? fuera : select).push(codigo)
  return { select, fuera }
}

/** El filtro y el orden de una página de cambios desde el cursor (incluido: se repite la última, la huella la salta). */
export function peticionDeCambios(f: Fuente, select: string[], desde: string | null, start: number): { metodo: MetodoDeLectura; cuerpo: Record<string, unknown> } {
  if (f.clasica) {
    return { metodo: `crm.${f.tipo}.list` as MetodoDeLectura,
      cuerpo: { select, filter: desde ? { '>=DATE_MODIFY': desde } : {}, order: { DATE_MODIFY: 'ASC', ID: 'ASC' }, start } }
  }
  return { metodo: 'crm.item.list',
    cuerpo: { entityTypeId: f.entityTypeId, select, filter: desde ? { '>=updatedTime': desde } : {}, order: { updatedTime: 'ASC', id: 'ASC' }, start } }
}

type Fila = Record<string, unknown>
const texto = (v: unknown) => (typeof v === 'string' || typeof v === 'number') ? String(v).trim() : ''
const primero = (v: unknown) => Array.isArray(v) ? texto((v.find((x) => texto((x as Fila)?.VALUE)) as Fila | undefined)?.VALUE) : ''
const vacio = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

/** La fila sin lo vacío (para no guardar cientos de campos en blanco). */
export function sinVacios(f: Fila): Fila {
  return Object.fromEntries(Object.entries(f).filter(([, v]) => !vacio(v)))
}

/** Lo que la base necesita de una ficha (conta_crm_bitrix_proyectar). */
export interface Normalizada {
  titulo: string
  categoria?: string
  etapa?: string
  responsable?: string
  telefono?: string
  correo?: string
  nif?: string
  importe?: number
  url: string
  creado?: string
}

/** Una fila de Bitrix24 → la fila para conta_crm_bitrix_guardar. */
export function normalizar(f: Fuente, fila: Fila, portal: string, campoNif: string | null): { id: string; n: Normalizada; datos: Fila; modificado: string | null } {
  const id = texto(f.clasica ? fila.ID : fila.id)
  const nombre = [texto(fila.NAME), texto(fila.SECOND_NAME), texto(fila.LAST_NAME)].filter(Boolean).join(' ')
  const titulo = f.clasica ? (texto(fila.TITLE) || nombre || texto(fila.COMPANY_TITLE)) : texto(fila.title)
  const n: Normalizada = { titulo, url: `https://${portal}/${f.ruta}/${id}/` }
  if (f.conEmbudo) {
    if (f.tipo === 'lead') { n.categoria = '0'; if (texto(fila.STATUS_ID)) n.etapa = `lead:${texto(fila.STATUS_ID)}` }
    else if (f.clasica) { n.categoria = texto(fila.CATEGORY_ID) || '0'; if (texto(fila.STAGE_ID)) n.etapa = `${f.tipo}:${texto(fila.STAGE_ID)}` }
    else { if (texto(fila.categoryId)) n.categoria = texto(fila.categoryId); if (texto(fila.stageId)) n.etapa = `${f.tipo}:${texto(fila.stageId)}` }
  }
  const resp = texto(f.clasica ? fila.ASSIGNED_BY_ID : fila.assignedById)
  if (resp) n.responsable = resp
  const tel = primero(fila.PHONE); if (tel) n.telefono = tel
  const correo = primero(fila.EMAIL); if (correo) n.correo = correo.toLowerCase()
  if (campoNif) { const nif = texto(fila[campoNif]).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (nif) n.nif = nif }
  const imp = Number(f.clasica ? fila.OPPORTUNITY : fila.opportunity)
  if (Number.isFinite(imp) && imp !== 0) n.importe = imp
  const creado = texto(f.clasica ? fila.DATE_CREATE : fila.createdTime); if (creado) n.creado = creado
  const modificado = texto(f.clasica ? fila.DATE_MODIFY : fila.updatedTime) || null
  return { id, n, datos: sinVacios(fila), modificado }
}

/** El cursor nuevo: la fecha de modificación más alta vista (o el de antes, si no se vio ninguna). */
export function cursorNuevo(antes: string | null, vistas: (string | null)[]): string | null {
  let max = antes
  for (const v of vistas) if (v && (!max || Date.parse(v) > Date.parse(max))) max = v
  return max
}

/** crm.status.list → la etapa de qué tipo y embudo es. Null: no es una etapa (orígenes, sectores…). */
export function etapaDe(entityId: string): { tipo: string; categoria: string } | null {
  if (entityId === 'STATUS') return { tipo: 'lead', categoria: '0' }
  if (entityId === 'DEAL_STAGE') return { tipo: 'deal', categoria: '0' }
  let m = /^DEAL_STAGE_(\d+)$/.exec(entityId)
  if (m) return { tipo: 'deal', categoria: m[1] }
  m = /^DYNAMIC_(\d+)_STAGE_(\d+)$/.exec(entityId)
  if (m) return { tipo: `t${m[1]}`, categoria: m[2] }
  return null
}

/** SEMANTICS de Bitrix24 → el cierre del paso en Sumied. */
export const cierreDe = (s: unknown) => s === 'S' ? 'ganado' : s === 'F' ? 'perdido' : null

/** La página siguiente de una lista de Bitrix24 (su «next»), o null si no hay más. */
export function siguiente(r: { next?: unknown } | null): number | null {
  return typeof r?.next === 'number' ? r.next : null
}

/** Las filas de una respuesta: crm.item.list trae {items: [...]}; las clásicas, la lista. */
export function filasDe(r: { result?: unknown } | null): Fila[] {
  const x = r?.result as unknown
  if (Array.isArray(x)) return x as Fila[]
  if (x && typeof x === 'object' && Array.isArray((x as { items?: unknown }).items)) return (x as { items: Fila[] }).items
  if (x && typeof x === 'object' && Array.isArray((x as { productRows?: unknown }).productRows)) return (x as { productRows: Fila[] }).productRows
  return []
}

/** El código del campo NIF del mapa confirmado de la conexión (empresas o contactos), si lo hay. */
export function campoNifDelMapa(mapa: unknown): string | null {
  const m = mapa as { campos?: { codigo?: string | null; campo?: string }[]; nif?: string | null } | null
  if (typeof m?.nif === 'string' && m.nif) return m.nif
  return m?.campos?.find((c) => c.campo === 'nif' && c.codigo)?.codigo ?? null
}

/** Sin permiso para crm.type.list: los procesos inteligentes que dicen las listas de etapas (DYNAMIC_<id>_STAGE_<cat>). */
export function procesosDeEstados(entityIds: string[]): number[] {
  const ids = new Set<number>()
  for (const e of entityIds) { const m = /^DYNAMIC_(\d+)_STAGE_\d+$/.exec(e); if (m) ids.add(Number(m[1])) }
  return [...ids].sort((a, b) => a - b)
}

/** Sin permiso para crm.category.list: los embudos de un tipo que dicen sus etapas, con nombre provisional. */
export function categoriasDeEtapas(tipo: string, etapas: { tipo: string; categoria: string }[]): { id: string; nombre: string; orden: number }[] {
  const ids = [...new Set(etapas.filter((e) => e.tipo === tipo).map((e) => e.categoria))].sort((a, b) => Number(a) - Number(b))
  return ids.map((id, i) => ({ id, nombre: id === '0' ? 'General' : `Embudo ${id}`, orden: i }))
}

// ── CRM06 · Las conversaciones de los canales abiertos (WhatsApp del número propio y ChatApp) ─────────────────────

/** Las sesiones de canales abiertos cambiadas desde el cursor (cada sesión es una actividad del CRM). */
export function peticionDeSesiones(desde: string | null, start: number): { metodo: MetodoDeLectura; cuerpo: Record<string, unknown> } {
  return { metodo: 'crm.activity.list', cuerpo: {
    filter: { PROVIDER_ID: 'IMOPENLINES_SESSION', ...(desde ? { '>=LAST_UPDATED': desde } : {}) },
    order: { LAST_UPDATED: 'ASC', ID: 'ASC' },
    select: SELECT_SESIONES,
    start } }
}

const SELECT_SESIONES = ['ID', 'OWNER_TYPE_ID', 'OWNER_ID', 'ASSOCIATED_ENTITY_ID', 'COMMUNICATIONS', 'SUBJECT', 'LAST_UPDATED', 'RESPONSIBLE_ID']

/**
 * CRM09 · Las sesiones hacia atrás: de la más reciente a la más antigua, desde «hasta» (incluida). Así lo que se
 * trae primero es lo de ahora, y lo viejo va llegando después.
 */
export function peticionDeSesionesAtras(hasta: string, start: number): { metodo: MetodoDeLectura; cuerpo: Record<string, unknown> } {
  return { metodo: 'crm.activity.list', cuerpo: {
    filter: { PROVIDER_ID: 'IMOPENLINES_SESSION', '<=LAST_UPDATED': hasta },
    order: { LAST_UPDATED: 'DESC', ID: 'DESC' },
    select: SELECT_SESIONES,
    start } }
}

/** Ahora, con el formato de fecha de Bitrix24 («2026-12-12T19:30:00+00:00»). */
export const ahoraBitrix = (d: Date = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, '+00:00')

/** CRM09 · El cursor de vuelta atrás: la fecha más antigua vista (la siguiente pasada sigue desde ahí). */
export function cursorAtras(antes: string, vistas: (string | null)[]): string {
  let min = antes
  for (const v of vistas) if (v && Date.parse(v) < Date.parse(min)) min = v
  return min
}

const TIPO_DE_DUENO: Record<string, string> = { '1': 'lead', '2': 'deal', '3': 'contact', '4': 'company' }

/** Una sesión → lo que necesita la base: la ficha copiada (externo_id), el teléfono, el nombre y quién la lleva en Bitrix24. */
export function chatDeSesion(a: Record<string, unknown>): { sesion: string; ficha: string | null; contacto: string; nombre: string; modificado: string | null; responsable: string | null } {
  const t = texto(a.OWNER_TYPE_ID)
  const tipo = TIPO_DE_DUENO[t] ?? (Number(t) >= 128 ? `t${t}` : null)
  const com = Array.isArray(a.COMMUNICATIONS) ? a.COMMUNICATIONS as Fila[] : []
  const tel = com.find((c) => texto(c.TYPE) === 'PHONE' && texto(c.VALUE)) ?? null
  const nombre = texto((com[0]?.ENTITY_SETTINGS as Fila | undefined)?.NAME) || texto(a.SUBJECT)
  return { sesion: texto(a.ASSOCIATED_ENTITY_ID), ficha: tipo && texto(a.OWNER_ID) ? `${tipo}:${texto(a.OWNER_ID)}` : null,
    contacto: tel ? texto(tel.VALUE).replace(/[^0-9]/g, '') : '', nombre, modificado: texto(a.LAST_UPDATED) || null,
    responsable: texto(a.RESPONSIBLE_ID) && texto(a.RESPONSIBLE_ID) !== '0' ? texto(a.RESPONSIBLE_ID) : null }
}

/** El texto de Bitrix sin sus etiquetas ([b], [url=…], [br]…). */
export const sinEtiquetas = (t: string) => t.replace(/\[br\]/gi, '\n').replace(/\[\/?[a-z]+(=[^\]]*)?\]/gi, '').trim()

/**
 * imopenlines.session.history.get → los mensajes: entrada si lo escribe el cliente (el usuario del conector),
 * salida si lo escribe un trabajador. Los del sistema (autor 0) y los vacíos no entran.
 */
export function mensajesDeHistorial(r: unknown): { id: string; direccion: 'entrada' | 'salida'; texto: string; momento: string }[] {
  const res = (r as { result?: { message?: unknown; users?: unknown } } | null)?.result
  const crudos = Array.isArray(res?.message) ? res!.message as Fila[] : Object.values((res?.message ?? {}) as Record<string, Fila>)
  const usuarios = (res?.users ?? {}) as Record<string, Fila>
  const out: { id: string; direccion: 'entrada' | 'salida'; texto: string; momento: string }[] = []
  for (const m of crudos) {
    const autor = texto(m.author_id ?? m.senderid)
    const t = sinEtiquetas(texto(m.text))
    const momento = texto(m.date)
    if (!autor || autor === '0' || !t || !momento) continue
    const u = usuarios[autor] ?? {}
    const cliente = u.connector === true || u.extranet === true || texto(u.external_auth_id) === 'imconnector'
    out.push({ id: texto(m.id), direccion: cliente ? 'entrada' : 'salida', texto: t, momento })
  }
  return out
}

export interface MensajeConFicheros { id: string; momento: string; ficheros: { id: string; nombre: string; bytes: number }[] }

/**
 * WAF1 · Los mensajes del cliente que traen ficheros, tengan texto o no. El mensaje dice los suyos en params (FILE_ID o fileId, según la versión de
 * Bitrix24) y `files` su nombre y tamaño. Un fichero del cliente que ningún mensaje reclama cuenta como un mensaje propio: no se pierde.
 */
export function ficherosDeHistorial(r: unknown): MensajeConFicheros[] {
  const res = (r as { result?: { message?: unknown; users?: unknown; files?: unknown } } | null)?.result
  const crudos = Array.isArray(res?.message) ? res!.message as Fila[] : Object.values((res?.message ?? {}) as Record<string, Fila>)
  const usuarios = (res?.users ?? {}) as Record<string, Fila>
  const files = new Map((Array.isArray(res?.files) ? res!.files as Fila[] : Object.values((res?.files ?? {}) as Record<string, Fila>)).map((f) => [texto(f.id), f]))
  const delCliente = (autor: string) => {
    const u = usuarios[autor] ?? {}
    return u.connector === true || u.extranet === true || texto(u.external_auth_id) === 'imconnector'
  }
  const uno = (id: string) => ({ id, nombre: texto(files.get(id)?.name) || `archivo-${id}`, bytes: Number(files.get(id)?.size) || 0 })
  const out: MensajeConFicheros[] = []
  const vistos = new Set<string>()
  for (const m of crudos) {
    const p = (m.params && !Array.isArray(m.params) ? m.params : {}) as Fila
    const de = p.FILE_ID ?? p.fileId
    const ids = (Array.isArray(de) ? de : de && typeof de === 'object' ? Object.values(de) : de ? [de] : []).map(texto).filter((x) => /^\d+$/.test(x))
    for (const id of ids) vistos.add(id)
    if (!ids.length || p.IS_DELETED === 'Y' || !texto(m.date) || !delCliente(texto(m.author_id ?? m.senderid ?? m.senderId))) continue
    out.push({ id: texto(m.id), momento: texto(m.date), ficheros: ids.map(uno) })
  }
  for (const [id, f] of files) {
    const momento = texto(f.date)
    if (!vistos.has(id) && /^\d+$/.test(id) && momento && delCliente(texto(f.authorid ?? f.authorId))) out.push({ id, momento, ficheros: [uno(id)] })
  }
  return out
}

/** WAF1 · La página siguiente del historial de una sesión (trae 200 mensajes como mucho); null si no hay más. */
export function paginaSiguiente(r: unknown): { LAST_ID: unknown; LAST_DATE?: unknown } | null {
  const x = (r as { result?: Fila } | null)?.result
  return x?.hasNextPage === true && x.nextId ? { LAST_ID: x.nextId, ...(x.nextDate ? { LAST_DATE: x.nextDate } : {}) } : null
}

// ── CRM07 · Las líneas de producto de las negociaciones y la definición de los campos ───────────────────────────

/** Una página de líneas de producto de varias negociaciones a la vez (ownerType D = negociación). */
export function peticionDeProductos(ids: string[], start: number): { metodo: MetodoDeLectura; cuerpo: Record<string, unknown> } {
  return { metodo: 'crm.item.productrow.list', cuerpo: { filter: { '=ownerType': 'D', '@ownerId': ids.map(Number) }, order: { id: 'ASC' }, start } }
}

/** Lo mismo, de una sola negociación (por si el portal no acepta la lista en el filtro). */
export function peticionDeProductosDeUna(id: string, start: number): { metodo: MetodoDeLectura; cuerpo: Record<string, unknown> } {
  return { metodo: 'crm.item.productrow.list', cuerpo: { filter: { '=ownerType': 'D', '=ownerId': Number(id) }, order: { id: 'ASC' }, start } }
}

export interface LineaDeProducto {
  id: string
  /** El producto del catálogo (0 o vacío: línea escrita a mano, sin producto). */
  producto_id: string | null
  nombre: string
  precio: number
  cantidad: number
  iva: number | null
  iva_incluido: boolean
  descuento: number
  orden: number
}

const numero = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }

/** Una línea de crm.item.productrow.list → lo que se guarda (y a qué negociación va). */
export function lineaDeProducto(x: Fila): { negociacion: string; linea: LineaDeProducto } {
  const prod = texto(x.productId)
  const iva = x.taxRate === null || x.taxRate === undefined || x.taxRate === '' ? null : numero(x.taxRate)
  return { negociacion: texto(x.ownerId), linea: {
    id: texto(x.id), producto_id: prod && prod !== '0' ? prod : null, nombre: texto(x.productName),
    precio: numero(x.price), cantidad: numero(x.quantity) || 1, iva, iva_incluido: x.taxIncluded === 'Y' || x.taxIncluded === true,
    descuento: numero(x.discountSum), orden: numero(x.sort) } }
}

/**
 * Las líneas leídas, agrupadas por negociación: una fila para conta_crm_bitrix_guardar_dato por cada negociación
 * pedida, también las que no tienen ninguna línea (así se sabe que se miró y no se vuelve a pedir).
 */
export function productosPorNegociacion(pedidas: { id: string; huella: string }[], lineas: Fila[]): { id: string; n: { huella_ficha: string; lineas: number }; datos: { lineas: LineaDeProducto[] } }[] {
  const por = new Map<string, LineaDeProducto[]>()
  for (const x of lineas) { const { negociacion, linea } = lineaDeProducto(x); if (!por.has(negociacion)) por.set(negociacion, []); por.get(negociacion)!.push(linea) }
  return pedidas.map((p) => {
    const ls = (por.get(p.id) ?? []).sort((a, b) => a.orden - b.orden || Number(a.id) - Number(b.id))
    return { id: `deal:${p.id}`, n: { huella_ficha: p.huella, lineas: ls.length }, datos: { lineas: ls } }
  })
}

/** ¿Las líneas que han vuelto son todas de las negociaciones pedidas? Si no, el portal ha ignorado el filtro. */
export const lineasDeLasPedidas = (ids: string[], lineas: Fila[]) => lineas.every((x) => ids.includes(texto(x.ownerId)))

type Campo = { type?: string; title?: string; formLabel?: string; listLabel?: string; isMultiple?: boolean; items?: unknown; settings?: unknown }

/**
 * La definición de los campos de un tipo, para leerlos sin adivinar: etiqueta, tipo, si es múltiple, las opciones
 * de las listas y, en los campos de enlace (type crm), a qué tipos de ficha apuntan. Sin los sensibles.
 */
export function camposParaGuardar(campos: Record<string, Campo>): Record<string, { etiqueta: string; tipo: string; multiple: boolean; opciones?: { id: string; valor: string }[]; enlaza?: string[] }> {
  const out: Record<string, { etiqueta: string; tipo: string; multiple: boolean; opciones?: { id: string; valor: string }[]; enlaza?: string[] }> = {}
  for (const [codigo, c] of Object.entries(campos)) {
    if (esCampoSensible(c as CampoConEtiqueta, codigo)) continue
    const etiqueta = texto(c.formLabel) || texto(c.listLabel) || texto(c.title) || codigo
    const d: { etiqueta: string; tipo: string; multiple: boolean; opciones?: { id: string; valor: string }[]; enlaza?: string[] } = { etiqueta, tipo: texto(c.type), multiple: c.isMultiple === true }
    if (Array.isArray(c.items)) d.opciones = (c.items as Fila[]).map((i) => ({ id: texto(i.ID ?? i.id), valor: texto(i.VALUE ?? i.value) }))
    if (d.tipo === 'crm' && c.settings && typeof c.settings === 'object') d.enlaza = enlazaDe(c.settings as Fila)
    out[codigo] = d
  }
  return out
}

/** Los ajustes de un campo de enlace ({LEAD: 'Y', DYNAMIC_1032: 'Y'…}) → los tipos de Sumied a los que apunta. */
export function enlazaDe(s: Fila): string[] {
  const tipos: string[] = []
  for (const [k, v] of Object.entries(s)) {
    if (v !== 'Y') continue
    const t = k === 'LEAD' ? 'lead' : k === 'CONTACT' ? 'contact' : k === 'COMPANY' ? 'company' : k === 'DEAL' ? 'deal' : /^DYNAMIC_(\d+)$/.exec(k)?.[1]
    if (t) tipos.push(/^\d+$/.test(t) ? `t${t}` : t)
  }
  return tipos
}

// ── CRM08 · El equipo con cara: foto, cargo, departamento y teléfono de cada usuario de Bitrix24 ─────────────────────

/** Lo que la base guarda de cada usuario, además de lo de siempre (conta_crm_bitrix_equipo). */
export interface PersonaDeBitrix {
  id: string; cargo: string | null; departamentos: string[]; telefono: string | null; movil: string | null
  tipo: string | null; foto: string | null; ultima: string | null
}

const limpio = (v: unknown): string | null => {
  const t = typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''
  return t ? t : null
}

/**
 * La dirección de la foto, completa y solo si es de fiar: https y con nombre de máquina (ni una IP ni localhost). Una
 * ruta relativa («/upload/…») se completa con el portal. No se limita al dominio del portal: Bitrix24 guarda las fotos
 * en su almacén de ficheros, con otro nombre (en QBO, un almacén S3 de su proveedor; medido el 12/12, las 25 fotos
 * estaban fuera de crm.asesoriaqbo.es y el filtro del portal las dejaba todas en null). Lo que se baja se comprueba
 * después: imagen jpg, png, webp o gif de hasta 3 MB (rutaDeFoto, FOTO_MAX_BYTES).
 */
export function fotoDeFiar(v: unknown, portal: string): string | null {
  const t = limpio(v)
  if (!t) return null
  let u: URL
  try { u = new URL(t.startsWith('/') ? `https://${portal}${t}` : t) } catch { return null }
  if (u.protocol !== 'https:' || u.username || u.password) return null
  const h = u.hostname.toLowerCase()
  if (!h.includes('.') || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return null
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.startsWith('[')) return null
  return u.toString()
}

/** Un usuario de user.get → lo que guarda conta_crm_bitrix_equipo. */
export function personaDeBitrix(u: Fila, portal: string): PersonaDeBitrix {
  const deps = Array.isArray(u.UF_DEPARTMENT) ? u.UF_DEPARTMENT : u.UF_DEPARTMENT != null ? [u.UF_DEPARTMENT] : []
  const ext = limpio(u.UF_PHONE_INNER)
  return {
    id: String(u.ID),
    cargo: limpio(u.WORK_POSITION),
    departamentos: deps.map((d) => limpio(d)).filter((d): d is string => !!d && d !== '0'),
    telefono: ext ? `ext. ${ext}` : limpio(u.WORK_PHONE),
    movil: limpio(u.PERSONAL_MOBILE),
    tipo: limpio(u.USER_TYPE),
    foto: fotoDeFiar(u.PERSONAL_PHOTO, portal),
    ultima: limpio(u.LAST_ACTIVITY_DATE),
  }
}

/** Un departamento de department.get → {id, nombre, padre, jefe, orden}. */
export function departamentoDeBitrix(d: Fila): { id: string; nombre: string; padre: string | null; jefe: string | null; orden: number } {
  const padre = limpio(d.PARENT)
  const jefe = limpio(d.UF_HEAD)
  return { id: String(d.ID), nombre: limpio(d.NAME) ?? `Departamento ${String(d.ID)}`, padre: padre && padre !== '0' ? padre : null,
    jefe: jefe && jefe !== '0' ? jefe : null, orden: Number(d.SORT ?? 0) || 0 }
}

/** Huella corta y estable de una dirección (va en el nombre del fichero: si la foto cambia en Bitrix24, cambia el nombre). */
export function huellaCorta(t: string): string {
  let h = 5381
  for (let i = 0; i < t.length; i++) h = (Math.imul(h, 33) ^ t.charCodeAt(i)) >>> 0
  return h.toString(36)
}

const EXTENSIONES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }
/** Tope de una foto: 3 MB. Una foto de perfil no pesa más; la que pese más no se guarda y se dice. */
export const FOTO_MAX_BYTES = 3 * 1024 * 1024

/** Dónde se guarda la foto en el bucket conta-crm, o null si lo bajado no es una imagen que se acepte. */
export function rutaDeFoto(cuenta: string, id: string, url: string, tipo: string | null): string | null {
  const ext = EXTENSIONES[(tipo ?? '').split(';')[0].trim().toLowerCase()]
  return ext ? `${cuenta}/equipo/${id}-${huellaCorta(url)}.${ext}` : null
}

// ── BCOP · Lo borrado en Bitrix24 ───────────────────────────────────────────────────────────────────────────────────

/** Por dónde va la vuelta que busca lo borrado: se guarda con los cursores. */
export interface VueltaBorradas { tipo: string | null; desde: number; hecha_at: string | null }
/** Una vuelta entera cada 6 horas: borrar una ficha es raro, y repasar los números de todas lleva muchas peticiones. */
export const BORRADAS_CADA_MS = 6 * 3600_000

export function vueltaDe(v: unknown): VueltaBorradas {
  const x = (v && typeof v === 'object' ? v : {}) as Partial<VueltaBorradas>
  return { tipo: typeof x.tipo === 'string' ? x.tipo : null, desde: Number.isFinite(x.desde) ? Number(x.desde) : 0, hecha_at: typeof x.hecha_at === 'string' ? x.hecha_at : null }
}

/** ¿Toca? Sí con una a medias, si no se ha hecho nunca o si la última acabó hace más de 6 horas. */
export const tocaBuscarBorradas = (v: VueltaBorradas, ahora = Date.now()) =>
  v.tipo !== null || !v.hecha_at || ahora - Date.parse(v.hecha_at) > BORRADAS_CADA_MS

/**
 * Solo los números de las fichas de un tipo, en orden, a partir de uno (o los que se piden, para confirmar). Con start 0
 * la respuesta trae además el total que cumple el filtro.
 */
export function peticionDeNumeros(f: Fuente, que: { desde: number } | { ids: string[] }, start: number): { metodo: MetodoDeLectura; cuerpo: Record<string, unknown> } {
  const campo = f.clasica ? 'ID' : 'id'
  const filter = 'ids' in que ? { [`@${campo}`]: que.ids.map(Number) } : { [`>${campo}`]: que.desde }
  return { metodo: f.clasica ? `crm.${f.tipo}.list` as MetodoDeLectura : 'crm.item.list',
    cuerpo: { ...(f.clasica ? {} : { entityTypeId: f.entityTypeId }), select: [campo], filter, order: { [campo]: 'ASC' }, start } }
}

export const numerosDe = (f: Fuente, r: { result?: unknown } | null): string[] =>
  filasDe(r).map((x) => texto(f.clasica ? x.ID : x.id)).filter((x) => /^[0-9]+$/.test(x))

/**
 * Si de golpe faltan muchas, lo más probable es que la clave haya dejado de verlas (un permiso, un filtro que el portal
 * no ha entendido) y no que las hayan borrado. Entonces no se da ninguna por borrada: se dice.
 */
export const faltanDemasiadas = (enLaCopia: number, enBitrix: number) => enLaCopia - enBitrix > Math.max(50, enLaCopia * 0.1)

// ── BCOP · Los comentarios de las fichas ────────────────────────────────────────────────────────────────────────────

export interface Comentario { id: string; at: string; autor: string; texto: string; ficheros: number }

/** El nombre del tipo de ficha que pide crm.timeline.comment.list: deal, lead…, o DYNAMIC_<n> en los procesos. */
export function peticionDeComentarios(ficha: string, start = 0): { metodo: MetodoDeLectura; cuerpo: Record<string, unknown> } {
  const [tipo, id] = ficha.split(':')
  return { metodo: 'crm.timeline.comment.list', cuerpo: {
    filter: { ENTITY_ID: Number(id), ENTITY_TYPE: /^t[0-9]+$/.test(tipo) ? `DYNAMIC_${tipo.slice(1)}` : tipo },
    select: ['ID', 'CREATED', 'AUTHOR_ID', 'COMMENT', 'FILES'], order: { ID: 'DESC' }, start } }
}

const TEXTO_MAX = 10_000

/** Los comentarios de una respuesta, del más nuevo al más antiguo. Uno sin texto ni ficheros no entra. */
export function comentariosDe(r: unknown): Comentario[] {
  const filas = Array.isArray(r) ? r as Fila[] : []
  return filas.flatMap((c) => {
    const id = texto(c.ID)
    const at = texto(c.CREATED)
    const ficheros = c.FILES && typeof c.FILES === 'object' ? Object.keys(c.FILES).length : 0
    const t = sinEtiquetas(texto(c.COMMENT).replace(/\[disk [^\]]*\]/gi, '').replace(/\[img[^\]]*\][^[]*\[\/img\]/gi, '[imagen]').replace(/\[\*\]/g, '· ')).replace(/\n{3,}/g, '\n\n')
    if (!/^[0-9]+$/.test(id) || !Number.isFinite(Date.parse(at)) || (!t && !ficheros)) return []
    return [{ id, at, autor: texto(c.AUTHOR_ID), texto: t.length > TEXTO_MAX ? `${t.slice(0, TEXTO_MAX)}…` : t, ficheros }]
  })
}

/** ¿Hay que pedir otra página? Solo si la hay y todavía no se ha llegado a lo que ya estaba. Mira los números, también los vacíos. */
export const quedanComentarios = (r: unknown, hay: boolean, ultimo: number): boolean =>
  hay && Array.isArray(r) && r.length > 0 && r.every((c) => Number((c as Fila).ID) > ultimo)

/**
 * Varias lecturas en una sola petición (batch de Bitrix24): cada una se comprueba contra METODOS_DE_LECTURA, como las
 * sueltas. Una que no esté en la lista para todo.
 */
export function loteDeLecturas(ps: Record<string, { metodo: MetodoDeLectura; cuerpo: Record<string, unknown> }>): { halt: 0; cmd: Record<string, string> } {
  const cmd: Record<string, string> = {}
  for (const [k, p] of Object.entries(ps)) {
    if (!(METODOS_DE_LECTURA as readonly string[]).includes(p.metodo)) throw new Error(`${p.metodo} no es de lectura: no se llama.`)
    const partes: string[] = []
    const meter = (clave: string, v: unknown) => {
      if (Array.isArray(v)) v.forEach((x, i) => meter(`${clave}[${i}]`, x))
      else if (v && typeof v === 'object') for (const [c, x] of Object.entries(v)) meter(clave ? `${clave}[${c}]` : c, x)
      else partes.push(`${encodeURIComponent(clave)}=${encodeURIComponent(String(v ?? ''))}`)
    }
    meter('', p.cuerpo)
    cmd[k] = `${p.metodo}?${partes.join('&')}`
  }
  return { halt: 0, cmd }
}
