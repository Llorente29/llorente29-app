// src/modules/conta/certificados/modelo.ts
//
// CRT02 · Certificados y notificaciones (Despacho), las cuentas de las pantallas: los tipos de lo que devuelve la base
// (20261211T2125_crt01_certificados, prefijo conta_cyn_), los textos de cada estado, «quedan N días» en hora de Madrid,
// las cifras de la bandeja (salen de las mismas filas que la lista) y el correo para pedir el apoderamiento. No lee
// nada: así se prueba con datos inventados.

export type EstadoNotificacion = 'sin_abrir' | 'abierta' | 'contestada' | 'archivada' | 'caducada'

export interface FilaBandeja {
  id: string; party_id: string; cliente: string | null; nif: string | null; organismo: string; via: string; tipo: string
  asunto: string; referencia: string | null; puesta_at: string; abrir_hasta: string; estado: EstadoNotificacion
  abierta_at: string | null; abierta_por: string | null; plazo_hasta: string | null; responsable_id: string | null
  responsable: string | null; tarea_id: string | null; origen: 'manual' | 'agente'
}

export interface FilaCaducidad {
  id: string; party_id: string; cliente: string | null; nif: string | null; tipo: string; titular_nombre: string
  caduca_el: string; quedan: number; donde: string; donde_detalle: string | null; emision_contratada: boolean
  renovacion_tarea: string | null; renovacion_estado: string | null
}

export interface FilaApoderamientoPendiente {
  party_id: string; cliente: string | null; nif: string | null; vigilancia_desde: string | null; que_pasa: string; pedido_at: string | null
}

export interface Certificado {
  id: string; party_id: string; tipo: string; titular_nombre: string; titular_nif: string | null; emisor: string
  emitido_el: string | null; caduca_el: string; donde: string; donde_detalle: string | null; nota: string | null
  baja: string | null; quedan: number
}

export interface Apoderamiento {
  id: string; party_id: string; organismo: string; para: string; codigo: string | null; estado: string
  desde: string | null; hasta: string | null; pedido_at: string | null
}

export interface FichaCliente {
  certificados: Certificado[]
  apoderamientos: Apoderamiento[]
  servicio: { vigilancia: boolean; emision: boolean; vigilancia_desde?: string | null }
  notificaciones: (Omit<FilaBandeja, 'estado' | 'cliente' | 'nif' | 'abierta_por' | 'responsable'> & { estado: string; estado_ver: EstadoNotificacion })[]
}

export interface Ajuste {
  account_id: string; aviso_dias: number[]; correo_un_dia: boolean; margen_dias: number
  plazos: Record<string, { dias: number; habiles: boolean }>; servicios_vigilancia: string[]; servicios_emision: string[]
  responsable_id: string | null
}

export const TIPOS_CERTIFICADO: Record<string, string> = {
  persona_fisica: 'Persona física',
  representante_pj: 'Representante de persona jurídica',
  representante_sin_personalidad: 'Representante de entidad sin personalidad',
  representante_unico: 'Administrador único o solidario',
  sello: 'Sello electrónico',
  empleado_publico: 'Empleado público',
  otro: 'Otro',
}

export const DONDE: Record<string, string> = {
  cliente: 'Lo tiene el cliente',
  despacho: 'En el despacho',
  custodio: 'En un custodio',
  no_se: 'No se sabe',
}

export const ORGANISMOS_APODERAMIENTO: Record<string, string> = {
  aeat: 'Hacienda (AEAT)',
  rea: 'Registro de apoderamientos (REA)',
  seg_social: 'Seguridad Social',
  otro: 'Otro',
}

export const PARA: Record<string, string> = {
  notificaciones: 'Recibir sus notificaciones',
  tramites: 'Hacer trámites en su nombre',
  red: 'Autorizado RED',
  otro: 'Otro',
}

export const TIPOS_NOTIFICACION: Record<string, string> = {
  requerimiento: 'Requerimiento',
  propuesta_liquidacion: 'Propuesta de liquidación',
  inicio_comprobacion: 'Inicio de comprobación',
  liquidacion: 'Liquidación',
  sancion: 'Sanción',
  providencia_apremio: 'Providencia de apremio',
  embargo: 'Embargo',
  otra: 'Otra',
}

export const ESTADOS: Record<EstadoNotificacion, string> = {
  sin_abrir: 'Sin abrir',
  abierta: 'Abierta, por contestar',
  contestada: 'Contestada',
  archivada: 'Archivada',
  caducada: 'Caducada sin abrir',
}

const MADRID = 'Europe/Madrid'

/** El día de Madrid (AAAA-MM-DD) de un instante. */
export function diaMadrid(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: MADRID, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** Días naturales de hoy (Madrid) a un día AAAA-MM-DD: negativo si ya pasó. */
export function diasHasta(dia: string, ahora: Date = new Date()): number {
  const a = Date.parse(`${diaMadrid(ahora)}T00:00:00Z`)
  const b = Date.parse(`${dia.slice(0, 10)}T00:00:00Z`)
  return Math.round((b - a) / 86_400_000)
}

/** DD/MM/AAAA de un día AAAA-MM-DD o de un instante (en Madrid). */
export function fecha(x: string | null | undefined): string {
  if (!x) return '—'
  const dia = x.length > 10 ? diaMadrid(new Date(x)) : x
  const [y, m, d] = dia.split('-')
  return `${d}/${m}/${y}`
}

/** «Para abrirla»: lo que queda de los 10 días, con su color. */
export function paraAbrirla(f: Pick<FilaBandeja, 'estado' | 'abrir_hasta' | 'abierta_at' | 'abierta_por'>, ahora: Date = new Date()):
  { texto: string; detalle: string; color: 'rojo' | 'ambar' | 'normal' | 'gris' } {
  if (f.estado === 'sin_abrir') {
    const q = diasHasta(diaMadrid(new Date(f.abrir_hasta)), ahora)
    const texto = q <= 0 ? 'Caduca hoy' : q === 1 ? 'Caduca mañana' : `Quedan ${q} días`
    return { texto, detalle: `hasta el ${fecha(f.abrir_hasta)}`, color: q <= 1 ? 'rojo' : q <= 3 ? 'ambar' : 'normal' }
  }
  if (f.estado === 'caducada') return { texto: `Caducó el ${fecha(f.abrir_hasta)}`, detalle: 'se dio por notificada', color: 'gris' }
  return { texto: `Abierta el ${fecha(f.abierta_at)}`, detalle: f.abierta_por ? `por ${f.abierta_por}` : '', color: 'gris' }
}

/** Las cifras de arriba de la bandeja: salen de las mismas filas (si una cifra dice 7, hay 7 filas). */
export function cifras(filas: Pick<FilaBandeja, 'estado' | 'abrir_hasta'>[], ahora: Date = new Date()) {
  const cuenta = (e: EstadoNotificacion) => filas.filter((f) => f.estado === e).length
  const urgentes = filas.filter((f) => f.estado === 'sin_abrir' && diasHasta(diaMadrid(new Date(f.abrir_hasta)), ahora) <= 3).length
  return { sin_abrir: cuenta('sin_abrir'), urgentes, abierta: cuenta('abierta'), contestada: cuenta('contestada'), caducada: cuenta('caducada'), todas: filas.length }
}

/** Qué pasa con un apoderamiento pendiente, en palabras. */
export function quePasa(q: string): string {
  if (q === 'pedido') return 'Pedido y sin firmar'
  if (q.startsWith('caduco:')) return `Caducó el ${q.slice(7)}`
  return 'Nunca lo ha dado'
}

/** Los grupos de «Certificados que caducan»: los ya caducados (todos, no se esconden), los de 30 días y el resto. */
export function gruposCaducidad<T extends { quedan: number }>(filas: T[]): { titulo: string; filas: T[] }[] {
  const g = [
    { titulo: 'Ya caducados', filas: filas.filter((f) => f.quedan < 0) },
    { titulo: 'En los próximos 30 días', filas: filas.filter((f) => f.quedan >= 0 && f.quedan <= 30) },
    { titulo: 'Más adelante', filas: filas.filter((f) => f.quedan > 30) },
  ]
  return g.filter((x) => x.filas.length > 0)
}

/** El correo para pedir el apoderamiento GENERALNOT (lo copia o lo abre quien lo pide: nada sale solo). */
export function correoApoderamiento(o: { cliente: string; despacho: string; nifDespacho: string | null }): { asunto: string; cuerpo: string } {
  const nif = o.nifDespacho ? o.nifDespacho : 'el NIF del despacho'
  return {
    asunto: 'Necesitamos un permiso para vigilar tus notificaciones de Hacienda',
    cuerpo: [
      'Hola:',
      '',
      `Para que ${o.despacho} pueda recibir y vigilar las notificaciones de Hacienda de ${o.cliente}, necesitamos que nos des un apoderamiento. Son unos minutos con tu certificado digital:`,
      '',
      '1. Entra en la sede de la Agencia Tributaria › Apoderamientos › Otorgar apoderamiento.',
      `2. Pon el NIF del despacho: ${nif}.`,
      '3. Elige el trámite GENERALNOT (recibir notificaciones) y la fecha de fin.',
      '',
      'Si te atascas, contesta a este correo y te llamamos.',
      '',
      o.despacho,
    ].join('\n'),
  }
}

/** Un mailto: con asunto y cuerpo (se abre en el programa de correo de quien lo pide). */
export function enlaceCorreo(para: string, c: { asunto: string; cuerpo: string }): string {
  return `mailto:${encodeURIComponent(para)}?subject=${encodeURIComponent(c.asunto)}&body=${encodeURIComponent(c.cuerpo)}`
}

/** Un texto libre no puede llevar una clave: Sumied nunca la guarda (la base también lo rechaza). */
export function pareceClave(texto: string): boolean {
  return /-----BEGIN [A-Z ]*(PRIVATE KEY|CERTIFICATE)/i.test(texto)
}
