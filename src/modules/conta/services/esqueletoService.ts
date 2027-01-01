// src/modules/conta/services/esqueletoService.ts
//
// S01 · Lo que el esqueleto lee de la base:
//   · las preferencias de la persona (conta_user_pref: una fila por cuenta y
//     usuario; RLS: cada uno la suya);
//   · lo que decide qué sale: el SECTOR de la empresa (G03: company.sector y
//     su paquete en sectores/sectores.ts; hasta que la columna esté,
//     company.is_hospitality, la marca explícita que pidió Julio el 17/10), si trabaja con Diez (conta_diez_base, y C07: con
//     «Enviar a Diez» encendido, conta_diez_envio_empresa) y qué
//     interruptores de producto tiene la CUENTA (feature_flags:
//     conta_facturacion, conta_laboral, conta_impuestos; sin caducidad).
//
// Nombres dentro de cadenas (regla 40): conta_user_pref y
// company.is_hospitality los crea 20261118T0400_s01_esqueleto.sql; el resto
// (company, conta_diez_base, feature_flags.feature_key/enabled/expires_at)
// existe hoy en producción, comprobado el 17/10 en information_schema.

import { aRegimen, esEstimacion, textoRegimenBarra } from '@/modules/conta/estimacion/regimen'
import { tabla, mensaje, rpc } from '@/modules/conta/services/bd'
import { loQueEnciendeLaEmpresa } from '@/modules/conta/sectores/sectores'
import { leerEnvioEmpresa } from '@/modules/conta/services/envioDiezService'
import { leerSalidaEmpresa } from '@/modules/conta/services/erp10Service'
import { supabase } from '@/lib/supabase'
import { aFila, deFila, type Preferencias } from '@/modules/conta/esqueleto/preferencias'
import { INTERRUPTORES, type Analitica, type Contexto } from '@/modules/conta/esqueleto/productos'
import { CONTA } from '@/config/navegacion'
import { crmContratado, INTERRUPTOR_CRM } from '@/modules/conta/crm/menu'
import type { Ejercicio } from '@/modules/conta/marco/periodo'
import { FORMATO_COLOR } from '@/modules/conta/marco/colorEmpresa'

const COLUMNAS = 'nivel, favoritos, cinta_oculta, densidad, barra_desplegada, documento_oculto'

/** Las preferencias guardadas, o null si la persona aún no tiene fila. */
export async function leerPreferencias(accountId: string, userId: string): Promise<Preferencias | null> {
  const { data, error } = await tabla('conta_user_pref').select(COLUMNAS)
    .eq('account_id', accountId).eq('user_id', userId).maybeSingle()
  if (error) throw new Error(mensaje('No se han podido leer tus preferencias', error))
  return data ? deFila(data as Record<string, unknown>) : null
}

/**
 * La primera vez de una persona: crea su fila con lo de serie, sin pisar la que ya haya. Si elige algo mientras esto va
 * de camino, su elección crea la fila antes y se queda. Devuelve lo que hay guardado.
 */
export async function crearPreferencias(accountId: string, userId: string, deSerie: Preferencias): Promise<Preferencias> {
  const { error } = await tabla('conta_user_pref')
    .upsert({ account_id: accountId, user_id: userId, ...aFila(deSerie) }, { onConflict: 'account_id,user_id', ignoreDuplicates: true })
  if (error) throw new Error(mensaje('No se han podido guardar tus preferencias', error))
  return await leerPreferencias(accountId, userId) ?? deSerie
}

/** Guarda un cambio (crea la fila si no la hay). Devuelve lo que quedó guardado. */
export async function guardarPreferencias(accountId: string, userId: string, cambio: Partial<Preferencias>): Promise<Preferencias> {
  const { data, error } = await tabla('conta_user_pref')
    .upsert({ account_id: accountId, user_id: userId, ...aFila(cambio) }, { onConflict: 'account_id,user_id' })
    .select(COLUMNAS).single()
  if (error) throw new Error(mensaje('No se han podido guardar tus preferencias', error))
  return deFila(data as Record<string, unknown>)
}

/** El sector y Diez de la empresa, e interruptores de la cuenta. */
export async function leerContexto(accountId: string, companyId: string | null, alSaberAnalitica?: (a: Analitica | null) => void): Promise<Contexto> {
  const [empresa, diez, flags, ejes] = await Promise.all([
    companyId
      // «*»: logo_path llega con la 0120; hasta que esté aplicada, la columna no está y no se pide por nombre.
      ? tabla('company').select('*').eq('account_id', accountId).eq('id', companyId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    companyId
      ? tabla('conta_diez_base').select('company_id').eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    tabla('feature_flags').select('feature_key, enabled, expires_at').eq('account_id', accountId).in('feature_key', [...INTERRUPTORES, CONTA.interruptor, INTERRUPTOR_CRM]),
    companyId ? leerEjes(accountId, companyId) : Promise.resolve(null),
  ])
  // F25 · La analítica se sabe aquí, antes que el resto (el despacho, Diez, ERP10…): se dice ya, para que la ficha
  // no tenga que esperar a todo ni pintar Local/Marca «por si acaso» y quitarlos después.
  alSaberAnalitica?.(ejes ? analiticaDe(ejes) : null)
  // C07 (Julio, 22/10): con «Enviar a Diez» apagado, las pantallas no hablan de Diez (tampoco su pestaña).
  const enviaADiez = companyId && diez.data ? (await leerEnvioEmpresa(accountId, companyId)).encendido : false
  // X04 · La salida a ERP10 encendida enciende su entrada (Libros › Cierre). Si no se puede leer, no sale.
  const erp10 = companyId ? await leerSalidaEmpresa(accountId, companyId).then((x) => x.encendida, () => false) : false
  if (empresa.error) throw new Error(mensaje('No se ha podido leer la empresa', empresa.error))
  if (diez.error) throw new Error(mensaje('No se ha podido saber si la empresa trabaja con Diez', diez.error))
  if (flags.error) throw new Error(mensaje('No se han podido leer los productos de la cuenta', flags.error))
  const ahora = Date.now()
  const encendidos = ((flags.data ?? []) as Record<string, unknown>[])
    .filter((f) => f.enabled === true && (f.expires_at == null || new Date(String(f.expires_at)).getTime() > ahora))
    .map((f) => String(f.feature_key))
  // El CRM se contrata aparte (01/01/2027): lo que diga su interruptor; sin fila, lo de serie, encendido en un despacho.
  const crmDeLaCuenta = (flags.data ?? []).some((f: Record<string, unknown>) => f.feature_key === INTERRUPTOR_CRM) ? encendidos.includes(INTERRUPTOR_CRM) : null
  const fila = empresa.data as Record<string, unknown> | null
  const asesoriaLeida = await esAsesoria(accountId)
  const asesoria = asesoriaLeida === true
  // GD · ¿Es una cuenta de demostración? Enciende «Tu cuenta» en Ajustes (nº71). Sin leer, no lo es.
  const demo = ((await tabla('accounts').select('is_demo').eq('id', accountId).maybeSingle()).data as { is_demo?: unknown } | null)?.is_demo === true
  // G03 · El sector de la empresa (company.sector; sin la columna, lo de hoy) y lo que enciende su paquete.
  const { sector, hosteleria, gestoria } = loQueEnciendeLaEmpresa(companyId ? fila : null, asesoria)
  // R05 · «Ventas por día» de la empresa (company_tax_profile.ventas_por_dia, R03). Sin leer, apagado: decide solo el sector.
  // AUT1 · Y su régimen (tax_regime, de la 0745; con «*», hasta que esté aplicada no se pide por nombre): con estimación,
  // Contabilidad enseña los libros de ingresos y gastos, no plan de cuentas ni asientos.
  const perfil = companyId
    ? ((await tabla('company_tax_profile').select('*').eq('account_id', accountId).eq('company_id', companyId).maybeSingle()).data as { ventas_por_dia?: unknown; tax_regime?: unknown } | null)
    : null
  const ventasPorDia = perfil?.ventas_por_dia === true
  const estimacion = esEstimacion(aRegimen(perfil?.tax_regime))
  const regimenBarra = textoRegimenBarra(aRegimen(perfil?.tax_regime))
  return {
    hosteleria,
    gestoria,
    ventasPorDia,
    sector,
    diez: !!diez.data && enviaADiez,
    erp10,
    interruptores: new Set(encendidos.filter((k) => (INTERRUPTORES as readonly string[]).includes(k))),
    // Sin fila y sin saber si es un despacho, no se sabe: nunca se dice «no lo tiene contratado» por una lectura que ha fallado.
    crmContratado: crmDeLaCuenta === null && asesoriaLeida === null ? undefined : crmContratado(crmDeLaCuenta, asesoria),
    soloCrm: crmDeLaCuenta === true && !encendidos.includes(CONTA.interruptor),
    logoEmpresa: typeof fila?.logo_path === 'string' && fila.logo_path ? await urlDelLogo(fila.logo_path) : null,
    // S02 · company.color llega con la 0460; con «*», hasta que esté aplicada no se pide por nombre.
    colorEmpresa: typeof fila?.color === 'string' && FORMATO_COLOR.test(fila.color) ? fila.color : null,
    analitica: ejes ? analiticaDe(ejes) : null,
    asesoria,
    demo,
    estimacion,
    regimenBarra,
  }
}

/**
 * P01 · ¿La cuenta es una asesoría? conta_despacho_soy (20261123T0100). Si la
 * función aún no está o no contesta, null: la pestaña no sale y nada más se
 * rompe, pero «no se sabe» no es «no lo es» (de ello depende el CRM de serie).
 */
async function esAsesoria(accountId: string): Promise<boolean | null> {
  try {
    const d = await rpc<{ asesoria?: boolean; clientes?: number } | null>('conta_despacho_soy', { p_account: accountId })
    return d?.asesoria === true || (d?.clientes ?? 0) > 0
  } catch {
    return null
  }
}

// ── S02 · Los ejercicios de la empresa (fiscal_year, C00), para el botón del periodo ──

/** Los ejercicios dados de alta, del más nuevo al más viejo. Si no se pueden leer, ninguno: el botón lo dice. */
export async function leerEjercicios(accountId: string, companyId: string): Promise<Ejercicio[]> {
  const { data, error } = await tabla('fiscal_year').select('code, starts_on, ends_on, status')
    .eq('account_id', accountId).eq('company_id', companyId).order('starts_on', { ascending: false })
  if (error) { console.error('[marco] no se han podido leer los ejercicios', error); return [] }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    codigo: String(r.code), desde: String(r.starts_on), hasta: String(r.ends_on), estado: r.status === 'closed' ? 'closed' : 'open',
  }))
}

/** S02 · Guarda el color de la empresa ('#RRGGBB'), o lo quita (null: el de serie de su inicial). */
export async function guardarColorEmpresa(accountId: string, companyId: string, color: string | null): Promise<void> {
  if (color !== null && !FORMATO_COLOR.test(color)) throw new Error('El color tiene que ser #RRGGBB.')
  const { error } = await tabla('company').update({ color }).eq('id', companyId).eq('account_id', accountId)
  if (error) throw new Error(mensaje('No se ha guardado el color de la empresa', error))
}

// ── S01 · La analítica de la empresa (conta_eje_analitico, 0130) ────────────

export type IdEje = 'local' | 'marca' | 'plataforma'
export interface FilaEje { eje: IdEje; activo: boolean; nombre: string; nombrePlural: string | null; updatedAt: string | null }

/** Los ejes guardados de la empresa. null si la tabla aún no está (la 0130 sin aplicar): entonces todo sale, como antes. */
export async function leerEjes(accountId: string, companyId: string): Promise<FilaEje[] | null> {
  const { data, error } = await tabla('conta_eje_analitico').select('eje, activo, nombre, nombre_plural, updated_at')
    .eq('account_id', accountId).eq('company_id', companyId)
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205' || /conta_eje_analitico/.test(error.message)) return null
    throw new Error(mensaje('No se ha podido leer la analítica de la empresa', error))
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    eje: String(r.eje) as IdEje, activo: r.activo === true, nombre: String(r.nombre),
    nombrePlural: typeof r.nombre_plural === 'string' ? r.nombre_plural : null, updatedAt: typeof r.updated_at === 'string' ? r.updated_at : null,
  }))
}

/** Sin fila = apagado. */
export function analiticaDe(filas: readonly FilaEje[]): Analitica {
  const de = (eje: IdEje) => {
    const f = filas.find((x) => x.eje === eje && x.activo)
    return f ? { nombre: f.nombre, plural: f.nombrePlural ?? `${f.nombre}s` } : null
  }
  return { local: de('local'), marca: de('marca'), plataforma: de('plataforma') }
}

/** Enciende, apaga o renombra un eje (crea la fila si no la hay). Devuelve lo que quedó. */
export async function guardarEje(accountId: string, companyId: string, eje: IdEje, cambio: { activo: boolean; nombre: string; nombrePlural: string | null }): Promise<FilaEje> {
  const nombre = cambio.nombre.trim()
  if (!nombre) throw new Error('El eje necesita un nombre.')
  if (nombre.length > 40) throw new Error('El nombre del eje cabe en 40 letras.')
  const { data, error } = await tabla('conta_eje_analitico')
    .upsert({ account_id: accountId, company_id: companyId, eje, activo: cambio.activo, nombre, nombre_plural: cambio.nombrePlural?.trim() || null, posicion: eje === 'local' ? 1 : eje === 'marca' ? 2 : 3 },
      { onConflict: 'company_id,eje' })
    .select('eje, activo, nombre, nombre_plural, updated_at').single()
  if (error) throw new Error(mensaje('No se ha guardado la analítica', error))
  const r = data as Record<string, unknown>
  return { eje, activo: r.activo === true, nombre: String(r.nombre), nombrePlural: typeof r.nombre_plural === 'string' ? r.nombre_plural : null, updatedAt: typeof r.updated_at === 'string' ? r.updated_at : null }
}

// ── S01 · El logo de la empresa (bucket company-logos, 0120) ────────────────

const BUCKET_LOGOS = 'company-logos'
export const LOGO_TIPOS = ['image/png', 'image/jpeg', 'image/webp'] as const
export const LOGO_MAXIMO = 1024 * 1024

/** La URL firmada del logo (un día). Si no se puede firmar, sin logo: la cabecera pone la inicial. */
export async function urlDelLogo(ruta: string): Promise<string | null> {
  if (!supabase) return null
  const { data, error } = await supabase.storage.from(BUCKET_LOGOS).createSignedUrl(ruta, 60 * 60 * 24)
  if (error || !data?.signedUrl) { console.error('[esqueleto] el logo de la empresa no se ha podido firmar', error); return null }
  return data.signedUrl
}

/** Lo que no deja subir, dicho para la persona; null si se puede. */
export function motivoLogoNoValido(f: { type: string; size: number }): string | null {
  if (!(LOGO_TIPOS as readonly string[]).includes(f.type)) return 'El logo tiene que ser PNG, JPG o WebP.'
  if (f.size > LOGO_MAXIMO) return `El logo pesa ${(f.size / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB y caben hasta 1 MB.`
  return null
}

/** Sube el logo de la empresa y lo apunta. Devuelve la ruta nueva; el de antes, si lo había, se borra. */
export async function subirLogoEmpresa(accountId: string, companyId: string, fichero: File, anterior: string | null): Promise<string> {
  const motivo = motivoLogoNoValido(fichero)
  if (motivo) throw new Error(motivo)
  if (!supabase) throw new Error('No hay conexión con la base.')
  const huella = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await fichero.arrayBuffer())))
    .slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('')
  const ext = fichero.type === 'image/png' ? 'png' : fichero.type === 'image/webp' ? 'webp' : 'jpg'
  const ruta = `${accountId}/${companyId}/${huella}.${ext}`
  const subida = await supabase.storage.from(BUCKET_LOGOS).upload(ruta, fichero, { upsert: true, contentType: fichero.type })
  if (subida.error) throw new Error(mensaje('No se ha podido subir el logo', subida.error))
  const { error } = await tabla('company').update({ logo_path: ruta }).eq('id', companyId).eq('account_id', accountId)
  if (error) throw new Error(mensaje('El logo se ha subido pero no se ha apuntado en la empresa', error))
  if (anterior && anterior !== ruta) await supabase.storage.from(BUCKET_LOGOS).remove([anterior]).catch(() => undefined)
  return ruta
}

/** Quita el logo de la empresa (y su fichero). */
export async function quitarLogoEmpresa(accountId: string, companyId: string, anterior: string | null): Promise<void> {
  const { error } = await tabla('company').update({ logo_path: null }).eq('id', companyId).eq('account_id', accountId)
  if (error) throw new Error(mensaje('No se ha podido quitar el logo', error))
  if (anterior && supabase) await supabase.storage.from(BUCKET_LOGOS).remove([anterior]).catch(() => undefined)
}
