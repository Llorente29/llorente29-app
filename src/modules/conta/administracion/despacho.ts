// src/modules/conta/administracion/despacho.ts
//
// Configuración › Datos e imagen del despacho (maqueta E6, estado 1; decisión de Julio del 07/12, 23:50). Lo que no es
// pantalla: el menú de la izquierda, leer y guardar los datos y la imagen, el logotipo del despacho (logoDelDespacho:
// el suyo o, si falta, el de su empresa) y sacar los dos colores de un logotipo. Lo puro se prueba sin base
// (tests/unit/modules/conta/administracion/configuracionMenu.test.ts).

import { rpc, tabla, mensaje } from '@/modules/conta/services/bd'
import { supabase } from '@/lib/supabase'
import { urlDelLogo } from '@/modules/conta/services/esqueletoService'
import type { UsuarioDespacho } from './usuarios'

// ── El menú de la izquierda ──────────────────────────────────────────────────────────────────────────────────────────

export type IdApartado =
  | 'datos' | 'certificados' | 'modelos' | 'automatico' | 'valores' | 'agenda'
  | 'correo' | 'avisos' | 'pantalla' | 'ia'
  | 'asistente'

export interface Apartado { id: IdApartado; nombre: string; titulo: string; listo: boolean }
export interface GrupoMenu { nombre: string; apartados: readonly Apartado[] }

/** Los tres bloques de ERP10 (Instalación, Usuario y la puesta en marcha que añade Sumied), en el orden de la maqueta. */
export const MENU: readonly GrupoMenu[] = [
  { nombre: 'Despacho', apartados: [
    { id: 'datos', nombre: 'Datos e imagen', titulo: 'Datos e imagen del despacho', listo: true },
    { id: 'certificados', nombre: 'Certificados digitales', titulo: 'Certificados digitales', listo: false },
    { id: 'modelos', nombre: 'Modelos y depósito', titulo: 'Modelos y depósito de cuentas', listo: true },
    { id: 'automatico', nombre: 'Lo que se contabiliza solo', titulo: 'Lo que se contabiliza solo', listo: false },
    { id: 'valores', nombre: 'Valores para las empresas', titulo: 'Valores para las empresas', listo: false },
    { id: 'agenda', nombre: 'Agenda', titulo: 'Agenda', listo: false },
  ] },
  { nombre: 'Mi usuario', apartados: [
    { id: 'correo', nombre: 'Correo y firma', titulo: 'Correo y firma', listo: false },
    { id: 'avisos', nombre: 'Avisos', titulo: 'Avisos', listo: false },
    { id: 'pantalla', nombre: 'Pantalla y favoritos', titulo: 'Pantalla y favoritos', listo: false },
    { id: 'ia', nombre: 'Conexión con tu IA', titulo: 'Conexión con tu IA', listo: true },
  ] },
  { nombre: 'Puesta en marcha', apartados: [
    { id: 'asistente', nombre: 'Asistente', titulo: 'Asistente de puesta en marcha', listo: false },
  ] },
]

export const APARTADOS: readonly Apartado[] = MENU.flatMap((g) => g.apartados)

/** El apartado que se abre: el pedido si existe y funciona; si no, «Datos e imagen». */
export function apartadoQueSeAbre(pedido: string | null | undefined): IdApartado {
  const a = APARTADOS.find((x) => x.id === pedido)
  return a && a.listo ? a.id : 'datos'
}

// ── Los datos ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Lo que se edita en «Datos e imagen». Todo texto (vacío = sin poner), como lo ve la persona. */
export interface DatosDespacho {
  nombre: string
  razonSocial: string
  nif: string
  correo: string
  telefono: string
  /** La dirección de Sumied (<dirección>.sumied.com): se guarda aparte, con su función de siempre. */
  direccion: string
  empresaId: string | null
  colorPrincipal: string
  colorAcento: string
  pie: string
  listadoFecha: boolean
  listadoHora: boolean
  listadoUsuario: boolean
  listadoFilasAlternas: boolean
}

/** Los colores de Sumied, si el despacho no ha puesto los suyos. */
export const COLOR_PRINCIPAL = '#0b4f7c'
export const COLOR_ACENTO = '#12bfae'

export interface EmpresaDeLaCuenta { id: string; nombre: string; codigo: string | null; logoPath: string | null }

/** Datos generales del presentador del depósito de cuentas: los de la cuenta del despacho (como antes). */
export interface Presentador {
  nif: string | null; nombre: string | null; domicilio: string | null; codigoPostal: string | null; poblacion: string | null
  provincia: string | null; telefono: string | null; correo: string | null
}

const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const color = (v: unknown): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '')

/**
 * Pura: de la fila de `accounts`, lo GUARDADO de «Datos e imagen». Sin inventar nada. El correo y el teléfono son los
 * de contacto del despacho (contacto_email, contacto_telefono), aparte de los de cobro (Julio, 08/12).
 */
export function datosDeLaFila(f: Record<string, unknown> | null): DatosDespacho {
  const x = f ?? {}
  const si = (v: unknown, defecto: boolean) => (typeof v === 'boolean' ? v : defecto)
  return {
    nombre: txt(x.name) ?? '', razonSocial: txt(x.legal_name) ?? '', nif: txt(x.cif) ?? '', correo: txt(x.contacto_email) ?? '',
    telefono: txt(x.contacto_telefono) ?? '', direccion: txt(x.despacho_direccion) ?? '',
    empresaId: txt(x.despacho_empresa_id),
    colorPrincipal: color(x.despacho_color_principal), colorAcento: color(x.despacho_color_acento), pie: txt(x.despacho_pie) ?? '',
    listadoFecha: si(x.despacho_listado_fecha, true), listadoHora: si(x.despacho_listado_hora, true),
    listadoUsuario: si(x.despacho_listado_usuario, false), listadoFilasAlternas: si(x.despacho_listado_filas_alternas, false),
  }
}

/**
 * Pura · Lo que sale al abrir: lo guardado y, si el correo o el teléfono de contacto están vacíos, los de cobro
 * (billing_email, billing_phone) PROPUESTOS (Julio, 08/12: «la primera vez se proponen rellenadas con billing_email/
 * billing_phone, pero se guardan en las suyas»). Al guardar van a contacto_*; los de cobro no se tocan nunca.
 */
export function inicialDeLaFila(f: Record<string, unknown> | null): { datos: DatosDespacho; propuestos: { correo: boolean; telefono: boolean } } {
  const x = f ?? {}
  const datos = datosDeLaFila(f)
  const correo = !datos.correo && !!txt(x.billing_email)
  const telefono = !datos.telefono && !!txt(x.billing_phone)
  return {
    datos: { ...datos, correo: correo ? String(txt(x.billing_email)) : datos.correo, telefono: telefono ? String(txt(x.billing_phone)) : datos.telefono },
    propuestos: { correo, telefono },
  }
}

/** Pura: el presentador del depósito, de la fila de `accounts` (lo de antes); correo y teléfono, los de contacto o, sin ellos, los de cobro. */
export function presentadorDeLaFila(f: Record<string, unknown> | null): Presentador {
  const x = f ?? {}
  const b = x.billing_address && typeof x.billing_address === 'object' ? x.billing_address as Record<string, unknown> : {}
  return {
    nif: txt(x.cif), nombre: txt(x.legal_name), domicilio: txt(b.street), codigoPostal: txt(b.postalCode), poblacion: txt(b.city),
    provincia: txt(b.province), telefono: txt(x.contacto_telefono) ?? txt(x.billing_phone), correo: txt(x.contacto_email) ?? txt(x.billing_email),
  }
}

/** Pura: el administrador del despacho (el primero por número, con rol de administrador y sin baja). */
export function administradorDe(usuarios: Pick<UsuarioDespacho, 'numero' | 'nombre' | 'apellidos' | 'rol' | 'baja_el'>[]): string | null {
  const admin = [...usuarios].sort((a, z) => a.numero - z.numero).find((u) => u.rol === 'admin' && !u.baja_el)
  return admin ? [admin.nombre, admin.apellidos].map(txt).filter(Boolean).join(' ') || null : null
}

/** Pura: ¿hay algo cambiado respecto a lo guardado? */
export function hayCambios(a: DatosDespacho, b: DatosDespacho): boolean {
  return (Object.keys(a) as (keyof DatosDespacho)[]).some((k) => a[k] !== b[k])
}

/**
 * Pura: por qué no se puede guardar (lo mismo que comprueba la base, dicho antes de llamarla), o null. Las frases son
 * las de conta_despacho_datos_poner.
 */
export function porQueNoSeGuarda(d: DatosDespacho): string | null {
  const nif = d.nif.replace(/[\s.-]/g, '').toUpperCase()
  if (!d.nombre.trim()) return 'Falta el nombre comercial del despacho.'
  if (d.nombre.trim().length > 120) return 'El nombre comercial no puede pasar de 120 letras.'
  if (nif && !/^[A-Z0-9]{9}$/.test(nif)) return 'El NIF tiene 9 letras o cifras (por ejemplo B00000000).'
  if (d.correo.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.correo.trim())) return 'El correo de contacto no está bien escrito.'
  if (d.telefono.trim() && (!/^[0-9 +().-]+$/.test(d.telefono.trim()) || d.telefono.trim().length > 30)) return 'El teléfono solo lleva cifras, espacios y + ( ) - (hasta 30).'
  if ((d.colorPrincipal && !/^#[0-9a-f]{6}$/i.test(d.colorPrincipal)) || (d.colorAcento && !/^#[0-9a-f]{6}$/i.test(d.colorAcento))) return 'Los colores van como #0b4f7c.'
  if (d.pie.trim().length > 200) return 'El texto al pie no puede pasar de 200 letras.'
  return null
}

/** Pura: lo que se manda a conta_despacho_datos_poner. */
export function aLaBase(d: DatosDespacho): Record<string, unknown> {
  return {
    nombre: d.nombre, razon_social: d.razonSocial, nif: d.nif, correo: d.correo, telefono: d.telefono, empresa: d.empresaId,
    color_principal: d.colorPrincipal || null, color_acento: d.colorAcento || null, pie: d.pie,
    listado_fecha: d.listadoFecha, listado_hora: d.listadoHora, listado_usuario: d.listadoUsuario, listado_filas_alternas: d.listadoFilasAlternas,
  }
}

/** Pura: la línea de arriba de un listado según las casillas («Fecha y hora · usuario · página 1 de 3»). */
export function lineaDelListado(d: Pick<DatosDespacho, 'listadoFecha' | 'listadoHora' | 'listadoUsuario'>): string {
  const cuando = d.listadoFecha && d.listadoHora ? 'Fecha y hora' : d.listadoFecha ? 'Fecha' : d.listadoHora ? 'Hora' : null
  return [cuando, d.listadoUsuario ? (cuando ? 'usuario' : 'Usuario') : null, cuando || d.listadoUsuario ? 'página 1 de 3' : 'Página 1 de 3']
    .filter(Boolean).join(' · ')
}

export interface Configuracion {
  esAdmin: boolean
  /** Lo guardado. */
  datos: DatosDespacho
  /** Lo que sale al abrir (lo guardado y, si faltan, el correo y el teléfono de cobro propuestos) y qué es propuesto. */
  inicial: DatosDespacho
  propuestos: { correo: boolean; telefono: boolean }
  presentador: Presentador
  administrador: string | null
  empresas: EmpresaDeLaCuenta[]
  /** El logotipo propio del despacho (accounts.logo_url), o null. */
  logoDespacho: string | null
}

/**
 * La fila de la cuenta, con «*»: las columnas del despacho llegan con la 20261215T0100; hasta que esté aplicada no están,
 * no se piden por nombre y la pantalla sale con lo de fábrica (como el logo de la empresa en esqueletoService).
 */
const COLUMNAS = '*'

/** Las empresas de la cuenta, con su código de ERP10 si sale allí (conta_erp10_salida_empresa). */
export async function leerEmpresas(cuenta: string): Promise<EmpresaDeLaCuenta[]> {
  type Codigo = { company_id: string; codigo_erp10: string | null }
  const [{ data, error }, codigos] = await Promise.all([
    tabla('company').select('id, legal_name, trade_name, logo_path').eq('account_id', cuenta).order('legal_name'),
    tabla('conta_erp10_salida_empresa').select('company_id, codigo_erp10').eq('account_id', cuenta)
      .then((r: { data: unknown }) => (r.data ?? []) as Codigo[], (): Codigo[] => []),
  ])
  if (error) throw new Error(mensaje('No se han podido leer las empresas', error))
  const cod = new Map<string, string | null>((codigos as Codigo[]).map((c) => [c.company_id, txt(c.codigo_erp10)]))
  return ((data ?? []) as Record<string, unknown>[]).map((e) => ({
    id: String(e.id), nombre: txt(e.legal_name) ?? txt(e.trade_name) ?? 'Sin nombre', codigo: cod.get(String(e.id)) ?? null, logoPath: txt(e.logo_path),
  }))
}

/** Todo lo que pinta Configuración. */
export async function leerConfiguracion(cuenta: string): Promise<Configuracion> {
  const [esAdmin, usuarios, fila, empresas] = await Promise.all([
    rpc<boolean>('current_user_es_admin_de', { p_account: cuenta }).catch(() => false),
    rpc<UsuarioDespacho[]>('conta_usuarios_del_despacho', { p_account: cuenta }).catch(() => [] as UsuarioDespacho[]),
    tabla('accounts').select(COLUMNAS).eq('id', cuenta).maybeSingle(),
    leerEmpresas(cuenta).catch(() => [] as EmpresaDeLaCuenta[]),
  ])
  if (fila.error) throw new Error(mensaje('No se ha podido leer la configuración', fila.error))
  const f = (fila.data as Record<string, unknown> | null) ?? null
  const ini = inicialDeLaFila(f)
  return { esAdmin: esAdmin === true, datos: datosDeLaFila(f), inicial: ini.datos, propuestos: ini.propuestos, presentador: presentadorDeLaFila(f), administrador: administradorDe(usuarios ?? []), empresas, logoDespacho: txt(f?.logo_url) }
}

/** Guarda los datos y la imagen; si la dirección ha cambiado, también la dirección (con su función de siempre). */
export async function guardarConfiguracion(cuenta: string, d: DatosDespacho, direccionAntes: string): Promise<string> {
  const r = await rpc<{ texto?: string }>('conta_despacho_datos_poner', { p_account: cuenta, p_datos: aLaBase(d) })
  const textos = [String(r?.texto ?? 'Guardado.')]
  if (d.direccion !== direccionAntes) {
    const x = await rpc<{ texto?: string }>('conta_despacho_direccion_poner', { p_account: cuenta, p_direccion: d.direccion || null })
    if (x?.texto) textos.push(String(x.texto))
  }
  return textos.join(' ')
}

// ── El logotipo del despacho ────────────────────────────────────────────────────────────────────────────────────────

/** El bucket público de los logotipos de cuenta (accounts.logo_url), con sus políticas de 2026-06-14. */
export const BUCKET_DESPACHO = 'account-logos'
export const LOGO_TIPOS = ['image/png', 'image/jpeg', 'image/webp'] as const
export const LOGO_MAXIMO = 1024 * 1024

export type OrigenLogo = 'despacho' | 'empresa' | null

/**
 * Pura · La regla del logotipo (07/12): el del despacho (accounts.logo_url); si falta, el de la empresa del despacho
 * (company.logo_path); si tampoco, ninguno.
 */
export function elegirLogo(logoDespacho: string | null | undefined, rutaEmpresa: string | null | undefined): { origen: OrigenLogo; url: string | null; ruta: string | null } {
  if (txt(logoDespacho)) return { origen: 'despacho', url: String(logoDespacho).trim(), ruta: null }
  if (txt(rutaEmpresa)) return { origen: 'empresa', url: null, ruta: String(rutaEmpresa).trim() }
  return { origen: null, url: null, ruta: null }
}

/**
 * El logotipo del despacho para enseñarlo (pantalla, informe, factura): una URL que se puede abrir, y de dónde sale. El
 * de la empresa va en un bucket privado (company-logos): se firma por un día.
 */
export async function logoDelDespacho(cuenta: string): Promise<{ origen: OrigenLogo; url: string | null }> {
  const { data, error } = await tabla('accounts').select(COLUMNAS).eq('id', cuenta).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer el logotipo del despacho', error))
  const f = (data as Record<string, unknown> | null) ?? {}
  let ruta: string | null = null
  if (!txt(f.logo_url) && txt(f.despacho_empresa_id)) {
    const e = await tabla('company').select('logo_path').eq('account_id', cuenta).eq('id', String(f.despacho_empresa_id)).maybeSingle()
    ruta = txt((e.data as Record<string, unknown> | null)?.logo_path)
  }
  const elegido = elegirLogo(txt(f.logo_url), ruta)
  if (elegido.origen === 'empresa' && elegido.ruta) return { origen: 'empresa', url: await urlDelLogo(elegido.ruta) }
  return { origen: elegido.origen, url: elegido.url }
}

/** Lo que no deja subir, dicho para la persona; null si se puede. */
export function motivoLogoNoValido(f: { type: string; size: number }): string | null {
  if (!(LOGO_TIPOS as readonly string[]).includes(f.type)) return 'El logotipo tiene que ser PNG, JPG o WebP.'
  if (f.size > LOGO_MAXIMO) return `El logotipo pesa ${(f.size / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB y caben hasta 1 MB.`
  return null
}

/** La ruta en el bucket de una URL pública de account-logos, o null. */
export function rutaDeUrl(url: string | null | undefined): string | null {
  const m = `/object/public/${BUCKET_DESPACHO}/`
  const i = (url ?? '').indexOf(m)
  return i < 0 ? null : (url as string).slice(i + m.length)
}

/** Sube el logotipo del despacho (carpeta de la cuenta) y lo apunta. Devuelve la URL pública; el de antes se borra. */
export async function subirLogoDespacho(cuenta: string, fichero: File, anterior: string | null): Promise<string> {
  const motivo = motivoLogoNoValido(fichero)
  if (motivo) throw new Error(motivo)
  if (!supabase) throw new Error('No hay conexión con la base.')
  const huella = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await fichero.arrayBuffer())))
    .slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('')
  const ext = fichero.type === 'image/png' ? 'png' : fichero.type === 'image/webp' ? 'webp' : 'jpg'
  const ruta = `${cuenta}/despacho-${huella}.${ext}`
  const subida = await supabase.storage.from(BUCKET_DESPACHO).upload(ruta, fichero, { upsert: true, contentType: fichero.type })
  if (subida.error) throw new Error(mensaje('No se ha podido subir el logotipo', subida.error))
  const url = supabase.storage.from(BUCKET_DESPACHO).getPublicUrl(ruta).data.publicUrl
  await rpc('conta_despacho_logo_poner', { p_account: cuenta, p_url: url })
  const vieja = rutaDeUrl(anterior)
  if (vieja && vieja !== ruta && vieja.startsWith(`${cuenta}/despacho-`)) await supabase.storage.from(BUCKET_DESPACHO).remove([vieja]).catch(() => undefined)
  return url
}

/** Quita el logotipo propio del despacho (vuelve el de su empresa, si lo tiene). */
export async function quitarLogoDespacho(cuenta: string, anterior: string | null): Promise<void> {
  await rpc('conta_despacho_logo_poner', { p_account: cuenta, p_url: null })
  const vieja = rutaDeUrl(anterior)
  if (vieja && supabase && vieja.startsWith(`${cuenta}/despacho-`)) await supabase.storage.from(BUCKET_DESPACHO).remove([vieja]).catch(() => undefined)
}

// ── «Sacar del logotipo»: los dos colores ───────────────────────────────────────────────────────────────────────────

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`
const distancia = (a: number[], b: number[]) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)

/**
 * Pura · Los dos colores de un logotipo, de sus píxeles (RGBA, como los da un canvas). Se quitan el transparente y el
 * casi blanco (el fondo); se agrupan los parecidos y salen los dos grupos más grandes que se distinguen entre sí. Con
 * más color que gris, el gris (texto negro, sombras) va detrás. null si no hay nada que sacar; con un solo color, el
 * segundo es null.
 */
export function coloresDeLaImagen(px: ArrayLike<number>): { principal: string; acento: string | null } | null {
  const grupos = new Map<number, { n: number; r: number; g: number; b: number }>()
  for (let i = 0; i + 3 < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2], a = px[i + 3]
    if (a < 128) continue
    if (r > 235 && g > 235 && b > 235) continue
    const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)
    const x = grupos.get(k) ?? { n: 0, r: 0, g: 0, b: 0 }
    x.n++; x.r += r; x.g += g; x.b += b
    grupos.set(k, x)
  }
  if (grupos.size === 0) return null
  const lista = [...grupos.values()].map((x) => {
    const c = [x.r / x.n, x.g / x.n, x.b / x.n]
    const sat = Math.max(...c) - Math.min(...c)
    return { n: x.n, c, peso: x.n * (sat > 40 ? 1 : 0.35) }
  }).sort((a, z) => z.peso - a.peso)
  const primero = lista[0]
  const segundo = lista.slice(1).find((x) => distancia(x.c, primero.c) > 60)
  return { principal: hex(primero.c[0], primero.c[1], primero.c[2]), acento: segundo ? hex(segundo.c[0], segundo.c[1], segundo.c[2]) : null }
}

/** Lee los píxeles de una imagen por su URL (con CORS: account-logos es público; company-logos, URL firmada). */
export function pixelesDeLaImagen(url: string, lado = 96): Promise<Uint8ClampedArray> {
  return new Promise((resolver, fallar) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const k = Math.min(1, lado / Math.max(img.width || lado, img.height || lado))
        const w = Math.max(1, Math.round((img.width || lado) * k)), h = Math.max(1, Math.round((img.height || lado) * k))
        const lienzo = document.createElement('canvas')
        lienzo.width = w; lienzo.height = h
        const ctx = lienzo.getContext('2d')
        if (!ctx) { fallar(new Error('No se ha podido leer el logotipo.')); return }
        ctx.drawImage(img, 0, 0, w, h)
        resolver(ctx.getImageData(0, 0, w, h).data)
      } catch { fallar(new Error('No se ha podido leer el logotipo.')) }
    }
    img.onerror = () => fallar(new Error('No se ha podido abrir el logotipo.'))
    img.src = url
  })
}
