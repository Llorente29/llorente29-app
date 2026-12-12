// src/modules/conta/services/cegidService.ts
//
// Q10 · respuesta 1 · La conexión con la facturación de Cegid (DiezREC) y lo que se lee de ella. Como la de ERP10
// (erp10ApiService.ts): las cuatro claves de la cuenta van cifradas en el Vault por connector-credentials (nunca en
// el navegador después de guardarlas, ni en el registro); cada sociedad lleva su código de empresa en Cegid. Lo que
// habla con Cegid es conta-cegid-leer (el servidor): aquí solo se le llama y se lee lo guardado (conta_cegid_*).

import { supabase } from '@/lib/supabase'
import type { IncidenciaCegid } from '../../../../supabase/functions/_shared/cegidMandar'
import type { CobroBanco, QueDecide } from '../../../../supabase/functions/_shared/cegidBanco'
import type { LineaPartida } from '../../../../supabase/functions/_shared/factura/partirCobro'
import { hayBase, rpc, tabla } from '@/modules/conta/services/bd'
import { getConnectorCredentialsStatus, saveConnectorCredentials } from '@/modules/integrations/services/connectorCredentialsService'

type Fila = Record<string, unknown>
const str = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))

export interface ConexionCegid {
  connectorId: string
  cuentaId: string | null
  conClaves: boolean
  sociedadId: string | null
  /** El código de empresa de esta sociedad en Cegid («empresa» del login). */
  codigo: string
}

export async function leerConexionCegid(accountId: string, companyId: string): Promise<ConexionCegid> {
  hayBase()
  const { data: con, error: e0 } = await tabla('connector').select('id').eq('code', 'diezrec').maybeSingle()
  if (e0) throw new Error(`No se ha podido leer el conector de la facturación de Cegid: ${e0.message}`)
  if (!con) throw new Error('Esta base no tiene todavía el conector de la facturación de Cegid.')
  const connectorId = String((con as Fila).id)
  const { data: ac, error: e1 } = await tabla('account_connector').select('id, scope, company_id, external_account_id')
    .eq('account_id', accountId).eq('connector_id', connectorId).in('scope', ['account', 'company'])
  if (e1) throw new Error(`No se ha podido leer la conexión con la facturación de Cegid: ${e1.message}`)
  const filas = (ac ?? []) as Fila[]
  const cuenta = filas.find((x) => x.scope === 'account') ?? null
  const soc = filas.find((x) => x.scope === 'company' && x.company_id === companyId) ?? null
  let conClaves = false
  if (cuenta) { const r = await getConnectorCredentialsStatus(String(cuenta.id)); conClaves = r.ok && r.hasCredentials }
  return { connectorId, cuentaId: cuenta ? String(cuenta.id) : null, conClaves, sociedadId: soc ? String(soc.id) : null, codigo: soc ? String(soc.external_account_id ?? '') : '' }
}

export type ClavesCegid = Record<'client_id' | 'client_secret' | 'username' | 'password', string>

/** Las cuatro claves, juntas. Crea la conexión de la cuenta si no la hay. */
export async function guardarClavesCegid(accountId: string, c: ConexionCegid, claves: ClavesCegid, quien: string | null): Promise<string> {
  hayBase()
  const escritas = Object.values(claves).filter((v) => v.trim()).length
  if (escritas < 4) throw new Error(escritas ? 'Escribe las cuatro claves a la vez: se guardan juntas.' : 'Faltan las cuatro claves.')
  let id = c.cuentaId
  if (!id) {
    const { data, error } = await tabla('account_connector').insert({
      account_id: accountId, connector_id: c.connectorId, scope: 'account', status: 'connecting', config: {}, created_by_name: quien,
    }).select('id').single()
    if (error) throw new Error(`No se han guardado las claves: ${error.message}`)
    id = String((data as Fila).id)
  }
  const r = await saveConnectorCredentials({ accountConnectorId: id, secrets: Object.fromEntries(Object.entries(claves).map(([k, v]) => [k, v.trim()])), config: {} })
  if (!r.ok) throw new Error(`No se han guardado las claves: ${r.error}`)
  return 'Claves guardadas, cifradas. Ahora pon el código de empresa y pulsa «Probar la conexión».'
}

/** El código de empresa de la sociedad en Cegid (crea su conexión si no la tiene). */
export async function guardarCodigoCegid(accountId: string, companyId: string, c: ConexionCegid, codigo: string, quien: string | null): Promise<string> {
  hayBase()
  const limpio = codigo.trim()
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(limpio)) throw new Error('El código de empresa es un número (o el nombre de la base de datos de Cegid), sin espacios.')
  const { data: ya, error: e0 } = await tabla('account_connector').select('id').eq('account_id', accountId).eq('connector_id', c.connectorId)
    .eq('scope', 'company').eq('company_id', companyId).maybeSingle()
  if (e0) throw new Error(`No se ha leído la conexión de la sociedad: ${e0.message}`)
  if (ya) {
    const { error } = await tabla('account_connector').update({ external_account_id: limpio, status: 'connected', last_error: null, updated_at: new Date().toISOString() })
      .eq('id', String((ya as Fila).id)).eq('account_id', accountId)
    if (error) throw new Error(`No se ha guardado el código: ${error.message}`)
  } else {
    const { error } = await tabla('account_connector').insert({ account_id: accountId, connector_id: c.connectorId, scope: 'company', company_id: companyId,
      external_account_id: limpio, status: 'connected', config: {}, created_by_name: quien })
    if (error) throw new Error(`No se ha guardado el código: ${error.message}`)
  }
  return `Guardado: esta empresa es la ${limpio} en la facturación de Cegid.`
}

async function invocar(body: Fila): Promise<Fila> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-cegid-leer', { body })
  if (!error) return (data ?? {}) as Fila
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  throw new Error(str(cuerpo?.error) ?? (ctx?.status === 404 ? 'Leer de la facturación de Cegid aún no está publicado en este entorno.' : `No se ha podido entrar en la facturación de Cegid: ${error.message}`))
}

/** «Probar la conexión»: entra y lee las series; no escribe nada. Devuelve su frase. */
export async function probarCegid(companyId: string): Promise<string> {
  const d = await invocar({ company_id: companyId, accion: 'probar' })
  return String(d.frase ?? 'Conectada.')
}

export const leerPaginaCegid = (companyId: string, que: 'clientes' | 'conceptos' | 'facturas', pagina: number, ejercicio?: number) =>
  invocar({ company_id: companyId, accion: 'leer', que, pagina, ejercicio }) as Promise<{ leidas: number; total: number | null; ultima: boolean }>
export const detalleCegid = (companyId: string, que: 'clientes' | 'conceptos', desde: number) =>
  invocar({ company_id: companyId, accion: 'detalle', que, desde }) as Promise<{ hechos: number; ultima: boolean }>
/** R23g · Justo antes de emitir: la última factura de cada serie, leída ahora de Cegid (la base no emite sin esto). Su frase. */
// A32 · `ejercicio`: el de la numeración con que se emite (lo de diciembre emitido en enero, el del año anterior). Sin él, el de hoy.
export async function leerUltimasCegid(companyId: string, series: readonly string[], ejercicio?: number): Promise<string> {
  const d = await invocar({ company_id: companyId, accion: 'ultimas', series: [...series], ...(ejercicio ? { ejercicio } : {}) })
  return String(d.frase ?? 'Leído de Cegid.')
}

/** F27 · Lo mismo que leerUltimasCegid, con lo leído: la última de cada serie y cuándo. */
export async function leerUltimasCegidDatos(companyId: string, series: readonly string[], ejercicio: number): Promise<{ leidas: { serie: string; ultimo: number | null }[]; leidoAt: string }> {
  const d = await invocar({ company_id: companyId, accion: 'ultimas', series: [...series], ejercicio })
  const leidas = (Array.isArray(d.leidas) ? d.leidas as Fila[] : []).map((x) => ({ serie: String(x.serie), ultimo: x.ultimo == null ? null : Number(x.ultimo) }))
  return { leidas, leidoAt: str(d.leido_at) ?? new Date().toISOString() }
}

/** Leerlo todo, por páginas: clientes (y sus conceptos fijos), conceptos (con su IVA y retención) y las facturas del ejercicio. */
export async function leerTodoCegid(companyId: string, ejercicio: number, avance: (frase: string) => void): Promise<string> {
  const cuenta: Record<string, number> = { clientes: 0, conceptos: 0, facturas: 0 }
  for (const que of ['clientes', 'conceptos', 'facturas'] as const) {
    for (let p = 0; p < 1000; p++) {
      avance(`Leyendo de Cegid los ${que}… (${cuenta[que]} leídos)`)
      const r = await leerPaginaCegid(companyId, que, p, que === 'facturas' ? ejercicio : undefined)
      cuenta[que] += r.leidas
      if (r.ultima) break
    }
  }
  for (const que of ['clientes', 'conceptos'] as const) {
    for (let desde = 0; desde < 100_000; desde += 25) {
      avance(`Leyendo de Cegid ${que === 'clientes' ? 'los conceptos fijos de cada cliente' : 'el IVA y la retención de cada concepto'}… (${Math.min(desde, cuenta[que])} de ${cuenta[que]})`)
      const r = await detalleCegid(companyId, que, desde)
      if (r.ultima) break
    }
  }
  return `Leído de Cegid: ${cuenta.clientes} clientes con sus conceptos fijos, ${cuenta.conceptos} conceptos y ${cuenta.facturas} facturas de ${ejercicio}. No se ha escrito nada en Cegid.`
}

// ── Lo guardado (para el cuadre y la tabla de equivalencias) ─────────────────────────────

export interface LeidoCegid {
  clientes: { codigo: number; nombre: string | null; nif: string | null; email?: string | null; conceptos: { codigoConcepto: string | null; descripcion: string | null; totalLinea: number | null; cantidad: number | null; importe: number | null }[] | null }[]
  conceptos: { codigo: string; descripcion: string | null; porIva: number | null; conRetencion: boolean | null; ivaIncluido: boolean | null }[]
  facturas: { ejercicio: number; serie: string; codigo: number; cliente: number | null; nif: string | null; fecha: number | null; total: number | null; retencion: number; porcentajeRetencion: number | null; lineas: Fila[] }[]
  leidoAt: string | null
  /** Respuesta 6 · Los clientes de Cegid con cuotas fijas que ya llevan «Facturar hasta» (conta_cegid_cuota_revisada). */
  revisados: number[]
}

async function todas(nombre: string, columnas: string, companyId: string, orden: string): Promise<Fila[]> {
  const r: Fila[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await tabla(nombre).select(columnas).eq('company_id', companyId).order(orden).range(i, i + 999)
    if (error) throw new Error(`No se ha podido leer lo leído de Cegid (${nombre}): ${error.message}`)
    const xs = (data ?? []) as Fila[]
    r.push(...xs)
    if (xs.length < 1000) return r
  }
}

export async function leerGuardadoCegid(companyId: string, ejercicio: number): Promise<LeidoCegid> {
  const [cl, co, fa, rv] = await Promise.all([
    todas('conta_cegid_cliente', 'codigo, nombre_comercial, nombre_fiscal, nif, email, conceptos, leido_at', companyId, 'codigo'),
    todas('conta_cegid_concepto', 'codigo, descripcion, por_iva, con_retencion, iva_incluido', companyId, 'codigo'),
    todas('conta_cegid_factura', 'ejercicio, serie, codigo, cliente, nif, fecha_cegid, total, retencion, porcentaje_retencion, lineas', companyId, 'codigo'),
    // Sin la tabla (antes de la 2200), ninguno: a nadie con cuotas fijas se le manda nada.
    todas('conta_cegid_cuota_revisada', 'cliente', companyId, 'cliente').catch(() => [] as Fila[]),
  ])
  return {
    clientes: cl.map((x) => ({ codigo: Number(x.codigo), nombre: str(x.nombre_fiscal) ?? str(x.nombre_comercial), nif: str(x.nif), email: str(x.email), conceptos: (x.conceptos as LeidoCegid['clientes'][number]['conceptos']) ?? null })),
    conceptos: co.map((x) => ({ codigo: String(x.codigo), descripcion: str(x.descripcion), porIva: x.por_iva == null ? null : Number(x.por_iva), conRetencion: (x.con_retencion as boolean | null) ?? null, ivaIncluido: (x.iva_incluido as boolean | null) ?? null })),
    facturas: fa.filter((x) => Number(x.ejercicio) === ejercicio).map((x) => ({ ejercicio: Number(x.ejercicio), serie: String(x.serie), codigo: Number(x.codigo), cliente: x.cliente == null ? null : Number(x.cliente),
      nif: str(x.nif), fecha: x.fecha_cegid == null ? null : Number(x.fecha_cegid), total: x.total == null ? null : Number(x.total), retencion: Number(x.retencion ?? 0), porcentajeRetencion: x.porcentaje_retencion == null ? null : Number(x.porcentaje_retencion), lineas: (x.lineas as Fila[]) ?? [] })),
    leidoAt: cl.reduce<string | null>((m, x) => { const t = str(x.leido_at); return t && (!m || t > m) ? t : m }, null),
    revisados: rv.map((x) => Number(x.cliente)),
  }
}

// ── Q10 · respuesta 3 · Mandar a Cegid (conta-cegid-mandar) ─────────────────────────────

async function mandarInvocar(body: Fila): Promise<Fila> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-cegid-mandar', { body })
  if (!error) return (data ?? {}) as Fila
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  throw new Error(str(cuerpo?.error) ?? (ctx?.status === 404 ? 'Mandar a Cegid aún no está publicado en este entorno.' : `No se ha podido mandar a Cegid: ${error.message}`))
}

/** R23 · «Retirar de Cegid»: borra de Cegid lo mandado del mes y comprueba que no queda nada. Devuelve su frase o lanza con el porqué. */
export async function retirarDeCegid(companyId: string, mes: string): Promise<string> {
  const r = await mandarInvocar({ company_id: companyId, accion: 'retirar', mes })
  return String(r.frase ?? 'Retirado de Cegid.')
}
/** R23 · «Volver a mandar a Cegid»: las mismas líneas que se retiraron, mientras Sumied no haya emitido nada del mes. */
export async function volverAMandarCegid(companyId: string, mes: string): Promise<string> {
  const r = await mandarInvocar({ company_id: companyId, accion: 'volver_a_mandar', mes })
  return String(r.frase ?? 'Vuelto a mandar a Cegid.')
}

/** R23k · «Cambiar el cliente» de una factura: sus líneas pasan de `de` a `a` (en Cegid, si siguen allí). Devuelve su frase o lanza. */
export async function cambiarClienteCegid(companyId: string, mes: string, serie: string, de: number, a: number): Promise<string> {
  const r = await mandarInvocar({ company_id: companyId, accion: 'cambiar_cliente', mes, serie, de, a })
  return String(r.frase ?? 'Cambiado.')
}
/** R23k · «Repartir un cobro entre dos clientes»: `cent` de la línea `clave` van al cliente `a`. Devuelve su frase o lanza. */
export async function repartirCobroCegid(companyId: string, mes: string, clave: string, a: number, cent: number): Promise<string> {
  const r = await mandarInvocar({ company_id: companyId, accion: 'repartir', mes, clave, a, cent })
  return String(r.frase ?? 'Repartido.')
}

/** Manda a Cegid los cobros de UN cliente; devuelve su frase o lanza con el porqué. */
export async function mandarClienteCegid(companyId: string, mes: string, cliente: number, cobros: string[], serie: '1' | '3'): Promise<string> {
  const r = await mandarInvocar({ company_id: companyId, accion: 'mandar', mes, cliente, cobros, serie })
  return String(r.frase ?? 'Mandado.')
}

/** Borra en Cegid lo mandado por Sumied este mes que aún no esté facturado (de un cliente, o de todos). */
export async function deshacerCegid(companyId: string, mes: string, cliente?: number): Promise<string> {
  const r = await mandarInvocar({ company_id: companyId, accion: 'deshacer', mes, ...(cliente ? { cliente } : {}) })
  return String(r.frase ?? 'Deshecho.')
}

export interface IncidenciaMandada { gcCobroId: string; cliente: number; incidencia: number | null; estado: string; total: number; serie: string; serieFactura: string | null
  /** R23 · Retirada de Cegid porque el mes lo emite Sumied (sigue «mandada»: es la misma línea). */
  retiradaAt?: string | null
  /** Respuesta 7 · El cobro del banco o con tarjeta del que sale (null: de GoCardless). */
  origen?: string | null
  /** R22a · El concepto de Cegid, el texto (el de GoCardless) y la base, para enseñar la factura antes de generarla. */
  concepto?: string | null
  texto?: string | null
  /** R21t · El «Texto en la factura» elegido con el concepto (lo que ve el cliente); sin él, el nombre del concepto. */
  textoFactura?: string | null
  base?: number | null
  /** A09 · Una línea partida como Cegid: su cantidad, su precio (hasta 4 decimales) y su retención en céntimos. */
  cantidad?: number | null
  precio?: number | null
  retencionCent?: number | null }
/** Lo mandado a Cegid de un mes (conta_cegid_incidencia, la 2336).
 *  R23 · respuesta 2 · Si no se puede leer, FALLA con su porqué: nunca devuelve una lista vacía en silencio (el 28/11, una
 *  lectura a medias contó 272 de 276 mandadas). Sin lo mandado no se deja retirar, volver a mandar ni emitir.
 *  R21j · Por páginas de 1000: con cada «Deshacer» el mes guarda las filas deshechas, y al pasar de 1000 filas
 *  la lectura de una sola vez cortaba lo mandado (28/11: 825 deshechas + 276 mandadas → «Mandar 97 cobros»). */
export async function leerMandadoCegid(companyId: string, mes: string): Promise<IncidenciaMandada[]> {
  const filas: Fila[] = []
  // A09 · Con la cantidad, el precio y la retención de una línea partida como Cegid (la 20261202T1700); antes de esa tanda, sin ellos.
  // R21t · Y el «Texto en la factura» elegido con el concepto (la 20261212T0506); antes de esa tanda, sin él.
  let columnas = 'gc_cobro_id, cliente, incidencia, estado, total, serie, serie_factura, origen_clave, concepto, texto, base, retirada_at, cantidad, precio, retencion_cent, texto_factura'
  for (let i = 0; ; i += 1000) {
    let { data, error } = await tabla('conta_cegid_incidencia').select(columnas).eq('company_id', companyId).eq('mes', mes).order('id').range(i, i + 999)
    if (error && i === 0 && String((error as { code?: string }).code) === '42703' && columnas.endsWith(', texto_factura')) {
      columnas = columnas.replace(', texto_factura', '')
      ;({ data, error } = await tabla('conta_cegid_incidencia').select(columnas).eq('company_id', companyId).eq('mes', mes).order('id').range(i, i + 999))
    }
    if (error && i === 0 && String((error as { code?: string }).code) === '42703') {
      columnas = 'gc_cobro_id, cliente, incidencia, estado, total, serie, serie_factura, origen_clave, concepto, texto, base, retirada_at'
      ;({ data, error } = await tabla('conta_cegid_incidencia').select(columnas).eq('company_id', companyId).eq('mes', mes).order('id').range(i, i + 999))
    }
    if (error) throw new Error(`No se ha podido leer lo mandado a Cegid de ${mes}: ${error.message}. Sin eso no se retira, no se vuelve a mandar ni se emite.`)
    const xs = (data ?? []) as Fila[]
    filas.push(...xs)
    if (xs.length < 1000) break
  }
  return filas.map((x) => ({ gcCobroId: String(x.gc_cobro_id), cliente: Number(x.cliente), incidencia: x.incidencia == null ? null : Number(x.incidencia), estado: String(x.estado), total: Number(x.total),
    serie: String(x.serie ?? '1'), serieFactura: str(x.serie_factura), origen: str(x.origen_clave),
    concepto: str(x.concepto), texto: x.texto == null ? null : String(x.texto), base: x.base == null ? null : Number(x.base), retiradaAt: str(x.retirada_at),
    ...(str(x.texto_factura) ? { textoFactura: str(x.texto_factura) } : {}),
    ...(x.precio != null ? { cantidad: Number(x.cantidad ?? 1), precio: Number(x.precio), retencionCent: Number(x.retencion_cent ?? 0) } : {}) }))
}

/** Q10 · respuesta 4 · Las incidencias del mes que hay en Cegid (las de Sumied y las de cualquiera), para el cuadre. Solo lee. */
export async function leerIncidenciasMesCegid(companyId: string, mes: string): Promise<{ incidencias: IncidenciaCegid[]; frase: string }> {
  const r = await mandarInvocar({ company_id: companyId, accion: 'leer_mes', mes })
  return { incidencias: (r.incidencias as IncidenciaCegid[] | undefined) ?? [], frase: String(r.frase ?? 'Leído de Cegid.') }
}

/**
 * Q10 · respuesta 4 · «Confirmar»: el concepto de Cegid de un cobro suelto o de una suscripción fuera de la tabla.
 * R21t · `texto`: el «Texto en la factura» (lo que ve el cliente en la línea); null o vacío: el nombre del concepto.
 */
export async function elegirConceptoCegid(companyId: string, que: 'cobro' | 'suscripcion', gcId: string, concepto: string, texto: string | null = null): Promise<string> {
  const r = await rpc<Fila | null>('conta_cegid_elegir_concepto', { p_company: companyId, p_que: que, p_gc_id: gcId, p_concepto: concepto, p_texto: texto })
  return String(r?.frase ?? `Confirmado: va al concepto ${concepto} de Cegid.`)
}

/** Q10 · respuesta 4 · «Atar al N»: la ficha es el cliente N de Cegid (conta_cobro_cliente.codigo_cliente). */
export async function atarFichaCegid(companyId: string, partyId: string, codigo: number, como: 'correo' | 'nombre' | 'a_mano'): Promise<string> {
  const r = await rpc<Fila | null>('conta_cegid_atar', { p_company: companyId, p_party: partyId, p_codigo: codigo, p_como: como })
  return String(r?.frase ?? `Atada al cliente ${codigo} de Cegid.`)
}

// ── Q10 · respuesta 7 · Lo cobrado por el banco y con tarjeta, a Cegid ─────────────────────────────

/** Lo cobrado por el banco y con tarjeta del mes, y en qué meses tiene factura en Cegid cada cliente. Solo lee. */
export async function leerBancoCegid(companyId: string, mes: string): Promise<{ cobros: CobroBanco[]; facturados: Record<string, string[]>; frase: string }> {
  const r = await mandarInvocar({ company_id: companyId, accion: 'banco_leer', mes })
  return { cobros: (r.cobros as CobroBanco[] | undefined) ?? [], facturados: (r.facturados as Record<string, string[]> | undefined) ?? {}, frase: String(r.frase ?? 'Leído.') }
}

/** Manda a Cegid UN cobro del banco o con tarjeta (sus líneas); devuelve su frase o lanza con el porqué. */
export async function mandarBancoCegid(companyId: string, mes: string, clave: string): Promise<string> {
  const r = await mandarInvocar({ company_id: companyId, accion: 'mandar_banco', mes, clave })
  return String(r.frase ?? 'Mandado.')
}

/**
 * Los tres botones de Julio: paga una factura que ya existe, facturar con este concepto o no es un cobro.
 * F3b-1 · Desde diciembre de 2026 (`sinCegid`), por conta-f3-apuntar: la decisión y su línea de factura se guardan juntas (sin
 * «Añadir»). Hasta noviembre, como siempre (conta_banco_decidir).
 */
export async function decidirBancoCegid(companyId: string, clave: string, decision: QueDecide, concepto: string | null, cliente: number | null, texto: string | null, factura: string | null = null,
  sinCegid = false): Promise<string> {
  if (sinCegid) {
    const r = await apuntarInvocar({ company_id: companyId, accion: 'decidir', clave, decision, concepto, cliente, texto, factura })
    return String(r.frase ?? 'Apuntado.')
  }
  const r = await rpc<Fila | null>('conta_banco_decidir', { p_company: companyId, p_clave: clave, p_decision: decision, p_concepto: concepto, p_cliente: cliente, p_texto: texto, p_factura: factura })
  return String(r?.frase ?? 'Apuntado.')
}

// ── F3b-1 · Lo decidido entra solo en lo que se emite (conta-f3-apuntar) ───────────────────────────

async function apuntarInvocar(body: Fila): Promise<Fila> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-f3-apuntar', { body })
  if (!error) return (data ?? {}) as Fila
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  throw new Error(str(cuerpo?.error) ?? (ctx?.status === 404 ? 'Apuntar lo cobrado en lo que se emite aún no está publicado en este entorno.' : `No se ha podido apuntar lo cobrado: ${error.message}`))
}

/**
 * F3b-1 · Desde diciembre de 2026: lo listo de GoCardless y lo decidido del banco y la tarjeta del mes, a lo que se emite (lo que
 * falta; lo que ya está se queda). Devuelve su frase o lanza con el porqué.
 */
export async function apuntarMesF3(companyId: string, mes: string): Promise<{ frase: string; lineasNuevas: number }> {
  const r = await apuntarInvocar({ company_id: companyId, accion: 'al_dia', mes })
  return { frase: String(r.frase ?? 'Apuntado.'), lineasNuevas: Number(r.lineas_nuevas ?? 0) }
}

/**
 * A09 · «Sí, como su factura de <mes>» y «Repartir a mano»: un cobro del banco o con tarjeta, a facturar al cliente en varias líneas
 * (concepto, texto, cantidad, precio de hasta 4 decimales y retención). La base lo vuelve a calcular como Cegid y lo guarda solo si
 * da lo cobrado al céntimo. Devuelve su frase o lanza con el porqué.
 */
export async function partirCobroBanco(companyId: string, clave: string, cliente: number, lineas: readonly LineaPartida[]): Promise<string> {
  const r = await rpc<Fila | null>('conta_banco_partir', { p_company: companyId, p_clave: clave, p_cliente: cliente,
    p_lineas: lineas.map((l) => ({ concepto: l.concepto, texto: l.texto, cantidad: l.cantidad, precio: l.precio, retencion: l.retencion })) })
  return String(r?.frase ?? 'Apuntado: se factura repartido en sus líneas.')
}

// ── R23m · El suplido recibido (regla de QBO del 30/11) ──────────────────────────────────────────

/** Una 555 de la empresa, con su saldo (acreedor: positivo) y si lleva el nombre buscado. */
export interface Cuenta555 { id: string; code: string; name: string; saldoCent: number; coincide: boolean }
/** Las 555 de la empresa (las que llevan ese nombre primero) y el código de la siguiente libre. Solo lee. */
export async function leerCuentas555(companyId: string, titular: string | null = null): Promise<{ siguiente: string | null; cuentas: Cuenta555[] }> {
  const r = await rpc<{ siguiente: string | null; cuentas: { id: string; code: string; name: string; saldo_cent: number; coincide: boolean }[] }>('conta_qbo_cuentas_555', { p_company: companyId, p_titular: titular })
  return { siguiente: r?.siguiente ?? null, cuentas: (r?.cuentas ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, saldoCent: Number(x.saldo_cent ?? 0), coincide: !!x.coincide })) }
}
/** «Es un suplido recibido»: a la 555 elegida (o la de ese nombre, o una nueva), con su asiento propuesto. Devuelve la frase o lanza. */
export async function suplidoRecibidoBanco(companyId: string, clave: string, titular: string, cuenta: string | null): Promise<string> {
  const r = await rpc<Fila | null>('conta_banco_suplido_recibido', { p_company: companyId, p_clave: clave, p_titular: titular, p_cuenta: cuenta })
  return String(r?.frase ?? 'Apuntado: es un suplido recibido.')
}

// ── R23n · La factura simplificada (serie S, sin destinatario) ──────────────────────────────────────────

/** «Factura simplificada» de un cobro del banco o con tarjeta: el texto de su línea y la nota interna (no sale en la factura). */
export async function simplificadaBanco(companyId: string, clave: string, texto: string, nota: string | null): Promise<string> {
  const r = await rpc<Fila | null>('conta_banco_simplificada', { p_company: companyId, p_clave: clave, p_texto: texto, p_nota: nota, p_concepto: null })
  return String(r?.frase ?? 'Apuntado: va en una factura simplificada.')
}
/** Cambia la nota interna de una factura simplificada (también ya emitida). */
export async function notaSimplificada(companyId: string, clave: string, nota: string | null): Promise<string> {
  const r = await rpc<Fila | null>('conta_banco_simplificada_nota', { p_company: companyId, p_clave: clave, p_nota: nota })
  return String(r?.frase ?? 'Nota guardada.')
}
