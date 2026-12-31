// src/modules/conta/crm/clientes/ficha/v4/modeloV4.ts
//
// Ficha v4 · C v4.2, PR 1 (esqueleto). La parte pura de la ficha de tres columnas (docs/conta/crm/ficha_v4_diseno.md, en la
// rama crm/ficha-v4-maqueta): en qué pestaña cae cada sección registrada, el estado único de la cabecera, los vecinos de la
// lista de la que se viene (J/K) y las cuatro cifras de la cabecera. Sin React ni red: se prueba en
// tests/unit/modules/conta/crm/fichaV4.test.ts.
import type { RolFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

// ── Pestañas ─────────────────────────────────────────────────────────────────

export type IdPestana = 'actividad' | 'contabilidad' | 'obligaciones' | 'notificaciones' | 'cobros' | 'tramites' | 'documentos' | 'renta' | 'certificados' | 'mas'

/**
 * Las pestañas de la ficha, en su orden. Es EL sitio donde se cambia un nombre, un orden o dónde va cada sección.
 * La última («Datos y contrato») recoge todo lo que no tiene pestaña propia: no se pierde nada. Su id sigue siendo `mas`
 * para que los enlaces guardados (`?p=mas`) lleguen igual.
 */
export const PESTANAS: readonly { id: IdPestana; titulo: string; secciones: readonly string[] }[] = [
  { id: 'actividad', titulo: 'Actividad', secciones: ['actividad'] },
  // 21/12 · Una sola ficha del cliente: su contabilidad de Sumied (fichaCliente/).
  { id: 'contabilidad', titulo: 'Contabilidad', secciones: ['contabilidad'] },
  { id: 'obligaciones', titulo: 'Obligaciones', secciones: ['obligaciones'] },
  // 31/12 · Las cartas de los organismos a este cliente (notificaciones/ficha/).
  { id: 'notificaciones', titulo: 'Notificaciones', secciones: ['notificaciones'] },
  { id: 'cobros', titulo: 'Cobros', secciones: ['cobros', 'notas_cargo'] },
  { id: 'tramites', titulo: 'Trámites', secciones: ['tramites'] },
  { id: 'documentos', titulo: 'Documentos', secciones: ['documentos'] },
  { id: 'renta', titulo: 'Renta', secciones: ['renta'] },
  { id: 'certificados', titulo: 'Certificados', secciones: ['certificados'] },
  { id: 'mas', titulo: 'Datos y contrato', secciones: [] },
]

/** Las que solo salen si al cliente le aplican (una sociedad no tiene renta). Las demás están siempre. */
export const SOLO_SI_APLICA: readonly IdPestana[] = ['renta', 'certificados']

/** Lo que no es una sección pero vive en «Datos y contrato» (quién lo lleva, lo de Bitrix24): se llega con `ir('responsables')`. */
export const EXTRAS_DE_MAS = ['responsables', 'bitrix'] as const

/** La pestaña de una sección: la suya, o «Datos y contrato» si no tiene pestaña propia (Datos, Personas, Contratado…). */
export function pestanaDe(seccion: string): IdPestana {
  return PESTANAS.find((p) => p.secciones.includes(seccion))?.id ?? 'mas'
}

/** Las secciones de cada pestaña, en el orden que da la disposición (FD16) y solo las que se pintan. */
export function seccionesPorPestana<T extends { id: string }>(secciones: readonly T[]): Record<IdPestana, T[]> {
  const fuera = { actividad: [], contabilidad: [], obligaciones: [], notificaciones: [], cobros: [], tramites: [], documentos: [], renta: [], certificados: [], mas: [] } as Record<IdPestana, T[]>
  for (const s of secciones) fuera[pestanaDe(s.id)].push(s)
  return fuera
}

export const esPestana = (v: string | null | undefined): v is IdPestana => PESTANAS.some((p) => p.id === v)

/**
 * Una pestaña va en gris si NINGUNA de sus secciones es del área de «Ver como» (regla 7: se atenúa, no se oculta; se pulsa
 * igual). «Datos y contrato» nunca: siempre tiene Datos y Personas, que son de todas las áreas.
 */
export function pestanaTenue<T extends { roles: readonly RolFicha[] }>(seccionesDeLaPestana: readonly T[], area: string): boolean {
  if (area === 'todo' || !seccionesDeLaPestana.length) return false
  return !seccionesDeLaPestana.some((s) => s.roles.includes(area as RolFicha))
}

// ── Estado único de la cabecera ──────────────────────────────────────────────

export type TonoEstado = 'suspendido' | 'urgente' | 'aldia' | 'confirmar' | 'neutro'
export interface EstadoUnico { texto: string; tono: TonoEstado; detalle: string | null }

/**
 * Un solo estado, con su insignia: «Suspendido» (relleno, manda sobre todo), «Activo · 2 urgentes», «Activo · al día»,
 * «Inactivo», «Archivado». La insignia cuenta solo los urgentes (retoque 4 de la v4.2); el bloque, todos.
 * Revisión 2 (20/12) · «al día» solo si «Necesita atención» está vacía: con algo en ella (un trámite parado, por ejemplo)
 * y nada urgente, «Activo · N por atender», con la misma cuenta que el bloque (`pendientes`, el total de la atención).
 */
export function estadoUnico(e: { suspendido: boolean; archivado: boolean; estado: string | null | undefined; urgentes: number | null; pendientes?: number | null
  /** Sumied no lo tiene claro (sin cobro en GoCardless, pero activo en Bitrix24): no se dice «Inactivo», se pregunta. */
  revisar?: boolean }): EstadoUnico {
  if (e.suspendido) return { texto: 'Suspendido', tono: 'suspendido', detalle: 'Suspendido por impago: la banda de arriba dice desde cuándo, cuánto debe y cómo se levanta.' }
  if (e.archivado) return { texto: 'Archivado', tono: 'neutro', detalle: null }
  const activo = e.estado !== 'inactivo'
  if (!activo && e.revisar) return { texto: 'Por confirmar', tono: 'confirmar', detalle: 'Las fuentes no dicen lo mismo de este cliente: púlsalo para ver por qué.' }
  const base = activo ? 'Activo' : 'Inactivo'
  if (e.urgentes === null) return { texto: base, tono: 'neutro', detalle: null }
  if (e.urgentes > 0) return { texto: `${base} · ${e.urgentes} ${e.urgentes === 1 ? 'urgente' : 'urgentes'}`, tono: 'urgente', detalle: 'Los urgentes están arriba, en «Necesita atención».' }
  if (e.pendientes) return { texto: `${base} · ${e.pendientes} por atender`, tono: 'neutro', detalle: 'Nada urgente: lo que hay está arriba, en «Necesita atención».' }
  return activo ? { texto: 'Activo · al día', tono: 'aldia', detalle: 'Nada que atender.' } : { texto: base, tono: 'neutro', detalle: null }
}

// ── La lista de la que se viene (J/K) ────────────────────────────────────────

export interface ListaDeOrigen { ids: string[]; etiqueta: string }
export interface Vecinos { anterior: string | null; siguiente: string | null; posicion: number; total: number }

/** Los vecinos de un cliente en la lista de la que se viene; null si no está en ella. */
export function vecinosEn(lista: ListaDeOrigen | null, id: string): Vecinos | null {
  if (!lista) return null
  const i = lista.ids.indexOf(id)
  if (i < 0) return null
  return { anterior: i > 0 ? lista.ids[i - 1] : null, siguiente: i < lista.ids.length - 1 ? lista.ids[i + 1] : null, posicion: i + 1, total: lista.ids.length }
}

/** Lo guardado, si vale (ids de texto, sin repetir); si no, null. */
export function listaGuardada(texto: string | null): ListaDeOrigen | null {
  if (!texto) return null
  try {
    const v = JSON.parse(texto) as { ids?: unknown; etiqueta?: unknown }
    if (!Array.isArray(v.ids) || !v.ids.every((x) => typeof x === 'string' && x.length > 0)) return null
    return { ids: [...new Set(v.ids as string[])], etiqueta: typeof v.etiqueta === 'string' ? v.etiqueta : 'la lista' }
  } catch { return null }
}

// ── Las cifras de la cabecera ─────────────────────────────────────────

/** «20 dic» de un día AAAA-MM-DD (el plazo ya viene corregido a día hábil del calendario de Obligaciones). */
export function diaCortoDe(dia: string | null | undefined): string | null {
  if (!dia || !/^\d{4}-\d{2}-\d{2}/.test(dia)) return null
  const [a, m, d] = dia.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d)).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '')
}

/** «5 de enero» de un día AAAA-MM-DD. */
export function diaLargoDe(dia: string | null | undefined): string | null {
  if (!dia || !/^\d{4}-\d{2}-\d{2}/.test(dia)) return null
  const [a, m, d] = dia.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d)).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}

/** «Hace 6 días» → «6 días»; «hoy» y «ayer» igual; «hace 2 meses» → «2 meses». Para la casilla estrecha de «Contacto». */
export const contactoCorto = (h: string | null): string | null => (h ? h.replace(/^hace /, '') : null)

/** «Debe» va en rojo solo si es mayor que cero. */
export const debeEnRojo = (debeCent: number | null | undefined): boolean => (debeCent ?? 0) > 0

// ── Personas de contacto y Datos (columna izquierda) ─────────────────────────

export interface PersonaContacto { clave: string; nombre: string; papel: string; canal: 'telefono' | 'correo' | null; dato: string | null; telefono: string | null; correo: string | null }

/** La clave con la que se casa un contacto con su relación: el nombre, sin mayúsculas, tildes ni espacios de más. */
export const claveNombre = (n: string | null | undefined): string => (n ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * Las personas de contacto: los contactos vivos de su ficha en el CRM (Bitrix24), con el canal que tienen apuntado. El papel
 * sale de su relación confirmada con el cliente (CRM25: «Administrador · Firma los modelos»), casada por el nombre; sin
 * relación, «Contacto en Bitrix24». La base no guarda el canal PREFERIDO: se enseña el teléfono si lo hay y, si no, el correo.
 */
export function personasDeContacto(fuentes: readonly { tipo: string; externo_id: string; nombre: string | null; correo: string | null; telefono: string | null; borrado_externo_at: string | null }[],
  papeles: ReadonlyMap<string, string> = new Map()): PersonaContacto[] {
  return fuentes.filter((f) => f.tipo === 'contact' && !f.borrado_externo_at).map((f): PersonaContacto => {
    const telefono = f.telefono?.trim() || null
    const correo = f.correo?.trim() || null
    return {
      clave: f.externo_id, nombre: f.nombre?.trim() || `Contacto ${f.externo_id}`, papel: papeles.get(claveNombre(f.nombre)) ?? 'Contacto en Bitrix24',
      canal: telefono ? 'telefono' : correo ? 'correo' : null, dato: telefono ?? correo, telefono, correo,
    }
  }).sort((a, b) => (a.canal ? 0 : 1) - (b.canal ? 0 : 1) || a.nombre.localeCompare(b.nombre, 'es'))
}

export interface DatoLado {
  id: string; etiqueta: string; valor: string | null
  /** De dónde sale, si no es la ficha de Sumied: va en el title, nunca en el texto (D2). */
  fuente?: string | null
  /** En rojo (el certificado caducado). */
  rojo?: boolean
  /** Los seis de la maqueta, a la vista; el resto, bajo «Ver los N datos». */
  principal: boolean
}
type ConFuente = { valor: string; fuente: string | null } | null

/** Los datos de la columna izquierda, en su orden; los vacíos van con valor null (se enseñan con «Mostrar vacíos»). */
export function datosDeLado(e: {
  razon: string | null; nif: string | null; forma: string | null
  calle: string | null; cp: string | null; ciudad: string | null; provincia: string | null
  telefono: string | null; correo: string | null; web: string | null
  /** Datos reales (19/12) · Los que la maqueta muestra (v4/datosReales.ts: datosFiscalesLado), con su fuente si no es Sumied. */
  iva?: ConFuente; retencion?: ConFuente; formaCobro?: ConFuente; certificado?: ConFuente; certificadoCaducado?: boolean
}): DatoLado[] {
  const cf = (id: string, etiqueta: string, x: ConFuente | undefined, rojo = false): DatoLado => ({ id, etiqueta, valor: x?.valor ?? null, fuente: x?.fuente ?? null, rojo: rojo && !!x, principal: true })
  const lugar = [e.cp, e.ciudad].filter(Boolean).join(' ')
  const domicilio = [e.calle, lugar, e.provincia && e.provincia !== e.ciudad ? e.provincia : null].filter(Boolean).join(', ')
  return [
    // D2 · El orden de la maqueta: razón, NIF, IVA, retención, certificado y forma de cobro. El resto, bajo «Ver los N datos».
    { id: 'razon', etiqueta: 'Razón social', valor: e.razon?.trim() || null, principal: true },
    { id: 'nif', etiqueta: 'NIF', valor: e.nif?.trim() || null, principal: true },
    cf('iva', 'IVA', e.iva),
    cf('retencion', 'Retención', e.retencion),
    cf('certificado', 'Certificado', e.certificado, !!e.certificadoCaducado),
    cf('forma_cobro', 'Forma de cobro', e.formaCobro),
    { id: 'forma', etiqueta: 'Forma jurídica', valor: e.forma, principal: false },
    { id: 'domicilio', etiqueta: 'Domicilio fiscal', valor: domicilio || null, principal: false },
    { id: 'telefono', etiqueta: 'Teléfono', valor: e.telefono?.trim() || null, principal: false },
    { id: 'correo', etiqueta: 'Correo', valor: e.correo?.trim() || null, principal: false },
    { id: 'web', etiqueta: 'Web', valor: e.web?.trim() || null, principal: false },
  ]
}

/** El papel de cada persona relacionada con el cliente, por su nombre: «Administrador · Firma los modelos». Solo confirmadas. */
export function papelesPorNombre(rels: readonly { nombre: string; papel: string; detalle: string | null; propuesta: boolean }[]): Map<string, string> {
  const fuera = new Map<string, string>()
  for (const r of rels) if (!r.propuesta && !fuera.has(claveNombre(r.nombre))) fuera.set(claveNombre(r.nombre), r.detalle?.trim() ? `${r.papel} · ${r.detalle.trim()}` : r.papel)
  return fuera
}

// ── Revisión 2 del PR #1341 ──────────────────────────────────────────────────

/** ¿El nombre ya dice la forma jurídica («Talleres Ejemplo del Norte, S.L.»)? Entonces «Sociedad» al lado sobra. */
export const formaRedundante = (nombre: string): boolean => /(^|[\s,])(s\.?\s?l\.?(\s?u\.?)?|s\.?\s?a\.?(\s?u\.?)?|s\.?\s?c\.?(\s?p\.?)?|s\.?\s?coop\.?|c\.?\s?b\.?|s\.?\s?l\.?\s?l\.?\s?p\.?)\s*$/i.test(nombre.trim())

/** El teléfono y el correo del cliente, de una sola fuente para la cabecera y «Datos» (regla 30): los fiscales y, si no, los del CRM. */
export const telefonoDe = (fiscal: { phone?: string | null } | null | undefined, clave: { telefonos: string[] }): string | null => fiscal?.phone?.trim() || clave.telefonos[0] || null
export const correoDe = (fiscal: { email?: string | null } | null | undefined, clave: { correos: string[] }): string | null => fiscal?.email?.trim() || clave.correos[0] || null

/** El nombre con un espacio duro antes de su forma jurídica final («…,\u00a0S.L.»): la forma nunca queda sola en la línea de abajo. */
export const nombreSinCorte = (nombre: string): string =>
  nombre.replace(/[\s\u00a0]+((?:s\.?\s?l\.?(?:\s?u\.?)?|s\.?\s?a\.?(?:\s?u\.?)?|s\.?\s?c\.?(?:\s?p\.?)?|s\.?\s?coop\.?|c\.?\s?b\.?|s\.?\s?l\.?\s?l\.?\s?p\.?))\s*$/i,
    (_, forma: string) => `\u00a0${forma.replace(/\s+/g, '\u00a0')}`)

/** Un destino de WhatsApp de «¿A quién escribes por WhatsApp?». */
export interface DestinoWhatsApp { clave: string; nombre: string; papel: string; telefono: string; delCliente: boolean }

/**
 * Ficha v4 · PR 2 · A quién se le puede escribir por WhatsApp: el teléfono del cliente (el de «Datos», con telefonoDe:
 * regla 30) y el de cada persona de contacto, sin repetir el mismo número. Con más de uno, la cabecera pregunta «¿A quién?».
 */
export function destinosWhatsApp(cliente: { nombre: string; telefono: string | null }, personas: readonly PersonaContacto[]): DestinoWhatsApp[] {
  const digitos = (t: string) => t.replace(/\D/g, '').replace(/^(?:00)?34(?=\d{9}$)/, '')
  const vistos = new Set<string>()
  const out: DestinoWhatsApp[] = []
  const poner = (d: DestinoWhatsApp) => { const k = digitos(d.telefono); if (!k || vistos.has(k)) return; vistos.add(k); out.push(d) }
  if (cliente.telefono) poner({ clave: 'cliente', nombre: cliente.nombre, papel: 'Teléfono de la ficha', telefono: cliente.telefono, delCliente: true })
  for (const p of personas) if (p.telefono) poner({ clave: p.clave, nombre: p.nombre, papel: p.papel, telefono: p.telefono, delCliente: false })
  return out
}

/**
 * Revisión 2 (20/12, D1) · Una cifra de la cabecera con céntimos, compacta: «309,90 €» → «310 €» (el exacto va en el title y
 * en la etiqueta accesible). Así caben las cuatro en fila en la columna de 300 px, como la maqueta. Lo que no es un importe
 * con céntimos se queda tal cual. Redondea al euro más cercano (la mitad, hacia arriba).
 */
export function cifraCompacta(valor: string): string {
  const m = /^(-?)([\d.]+),(\d\d) €$/.exec(valor.trim())
  if (!m) return valor
  const cent = Number(m[2].replace(/\./g, '')) * 100 + Number(m[3])
  const euros = Math.round(cent / 100)
  return `${m[1]}${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 }).format(euros)} €`
}
