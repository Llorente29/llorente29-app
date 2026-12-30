// src/modules/conta/services/erp10ApiService.ts
//
// X10 (19/11) · Entrar en ERP10 desde Sumied, fase 1 (solo leer). X10b: la tarjeta
// «Conexión con ERP10» de la salida guarda las claves y el código de empresa de la
// sociedad abierta, y la prueba; el paso 3 lee los saldos de ERP10 sin subir un Excel. Lo que
// habla con ERP10 es la función conta-erp10-leer (en el servidor, con las claves en
// el Vault): aquí nunca hay claves.

import type { Pagina, PedirPagina } from '../../../../supabase/functions/_shared/erp10Traer'
import { supabase } from '@/lib/supabase'
import { hayBase, rpc, tabla } from '@/modules/conta/services/bd'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import type { FilaSumas } from '@/modules/conta/lib/traer'
import type { PorEjercicio } from '../../../../supabase/functions/_shared/erp10EstimacionTraer.ts'
import type { DocumentoErp10, EnvioErp10 } from '@/modules/conta/erp10/casar'
import { deLaFila, type DudaVista } from '@/modules/conta/erp10/dudas'
import { aSalidoHoy, type DatosLinea, type EnvioDeUnAsiento, type SalidoHoy } from '@/modules/conta/erp10/salidaSola'
import { getConnectorCredentialsStatus, saveConnectorCredentials } from '@/modules/integrations/services/connectorCredentialsService'

export type Fila = Record<string, unknown>
const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x : null)

/**
 * X10b (19/11, Julio): la conexión con ERP10 es de Sumied. Vive en Libros › Cierre ›
 * Salida a ERP10, en la tarjeta «Conexión con ERP10»: las claves de la cuenta (una vez,
 * en el Vault, por connector-credentials) y el código de empresa de la sociedad abierta.
 */
export interface ConexionErp10 {
  connectorId: string
  /** La conexión de la cuenta (las claves); null si todavía no hay. */
  cuentaId: string | null
  conClaves: boolean
  nombreBd: string
  config: Record<string, unknown>
  /** La conexión de la sociedad abierta (su código); null si no tiene. */
  sociedadId: string | null
  codigo: string
  estado: string | null
  ultimoFallo: string | null
  /**
   * X38 · El código de empresa de Ajustes › Salida a ERP10 (conta_erp10_salida_empresa): es el que usa la conexión, para
   * leer y para escribir. Null si la sociedad no tiene salida a ERP10 (entonces, el de la conexión de la sociedad).
   */
  codigoAjustes?: string | null
}

/** Lo que falta para comparar con ERP10, en palabras; null si no falta nada. */
export function loQueFalta(c: ConexionErp10 | null): string | null {
  if (!c) return null
  if (!c.conClaves) return 'Faltan las claves de ERP10.'
  if (!(c.codigoAjustes ?? c.codigo).trim()) return 'Falta el código de empresa de esta sociedad en ERP10.'
  return null
}

export async function leerConexionErp10(accountId: string, companyId: string): Promise<ConexionErp10> {
  hayBase()
  const { data: con, error: e0 } = await tabla('connector').select('id').eq('code', 'erp10').maybeSingle()
  if (e0) throw new Error(`No se ha podido leer el conector de ERP10: ${e0.message}`)
  if (!con) throw new Error('Esta base no tiene todavía el conector de ERP10.')
  const connectorId = String((con as Fila).id)
  const { data: ac, error: e1 } = await tabla('account_connector').select('id, scope, company_id, external_account_id, status, last_error, config')
    .eq('account_id', accountId).eq('connector_id', connectorId).in('scope', ['account', 'company'])
  if (e1) throw new Error(`No se ha podido leer la conexión con ERP10: ${e1.message}`)
  const filas = (ac ?? []) as Fila[]
  const cuenta = filas.find((x) => x.scope === 'account') ?? null
  const soc = filas.find((x) => x.scope === 'company' && x.company_id === companyId) ?? null
  let conClaves = false
  if (cuenta) {
    const r = await getConnectorCredentialsStatus(String(cuenta.id))
    conClaves = r.ok && r.hasCredentials
  }
  const config = ((cuenta?.config ?? {}) as Record<string, unknown>)
  const { data: z } = await tabla('conta_erp10_salida_empresa').select('codigo_erp10').eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
  const codigoAjustes = str((z as Fila | null)?.codigo_erp10)?.trim() ?? null
  return {
    codigoAjustes,
    connectorId, cuentaId: cuenta ? String(cuenta.id) : null, conClaves, nombreBd: String(config.nombre_bd ?? ''), config,
    sociedadId: soc ? String(soc.id) : null, codigo: soc ? String(soc.external_account_id ?? '') : '',
    estado: soc ? String(soc.status) : null, ultimoFallo: soc ? str(soc.last_error) : null,
  }
}

/** Las claves de la cuenta: las cuatro a la vez (o ninguna) y la base del despacho. Crea la conexión de la cuenta si no hay. */
export async function guardarClavesErp10(accountId: string, c: ConexionErp10, claves: Record<'client_id' | 'client_secret' | 'username' | 'password', string>, nombreBd: string, quien: string | null): Promise<string> {
  hayBase()
  const escritas = Object.values(claves).filter((v) => v.trim()).length
  if (escritas > 0 && escritas < 4) throw new Error('Escribe las cuatro claves a la vez: se guardan juntas.')
  if (escritas === 0 && !c.conClaves) throw new Error('Faltan las cuatro claves de ERP10.')
  if (!nombreBd.trim()) throw new Error('Falta la base del despacho.')
  const config = { ...c.config, nombre_bd: nombreBd.trim() }
  let id = c.cuentaId
  if (!id) {
    const { data, error } = await tabla('account_connector').insert({
      account_id: accountId, connector_id: c.connectorId, scope: 'account', status: 'connecting', config, created_by_name: quien,
    }).select('id').single()
    if (error) throw new Error(`No se han guardado las claves: ${error.message}`)
    id = String((data as Fila).id)
  }
  if (escritas === 0) {
    const { error } = await tabla('account_connector').update({ config, updated_at: new Date().toISOString() }).eq('id', id).eq('account_id', accountId)
    if (error) throw new Error(`No se ha guardado la base del despacho: ${error.message}`)
    return 'Guardada la base del despacho. Las claves siguen las de antes.'
  }
  const secretos = Object.fromEntries(Object.entries(claves).map(([k, v]) => [k, v.trim()]))
  const r = await saveConnectorCredentials({ accountConnectorId: id, secrets: secretos, config })
  if (!r.ok) throw new Error(`No se han guardado las claves: ${r.error}`)
  return 'Claves guardadas, cifradas. Ahora pon el código de empresa y pulsa «Probar».'
}

/** El código de empresa de la sociedad abierta (crea su conexión si no la tiene). */
export async function guardarCodigoErp10(accountId: string, companyId: string, c: ConexionErp10, codigo: string, quien: string | null): Promise<ConexionErp10> {
  hayBase()
  const limpio = codigo.trim()
  // La de la base, no la leída antes: entre dos «Probar» seguidos la pantalla puede no haber vuelto a leer
  // (X10b, e2e 44544902397: el segundo intentaba crearla otra vez y chocaba con account_connector_company_uq).
  const { data: ya, error: e0 } = await tabla('account_connector').select('id').eq('account_id', accountId).eq('connector_id', c.connectorId)
    .eq('scope', 'company').eq('company_id', companyId).maybeSingle()
  if (e0) throw new Error(`No se ha leído la conexión de la sociedad: ${e0.message}`)
  if (ya) c = { ...c, sociedadId: String((ya as Fila).id) }
  if (c.sociedadId) {
    const { error } = await tabla('account_connector').update({ external_account_id: limpio || null, status: 'connected', last_error: null, updated_at: new Date().toISOString() })
      .eq('id', c.sociedadId).eq('account_id', accountId)
    if (error) throw new Error(`No se ha guardado el código: ${error.message}`)
    return { ...c, codigo: limpio, estado: 'connected', ultimoFallo: null }
  }
  const { data, error } = await tabla('account_connector').insert({
    account_id: accountId, connector_id: c.connectorId, scope: 'company', company_id: companyId, external_account_id: limpio || null,
    status: 'connected', config: {}, created_by_name: quien,
  }).select('id').single()
  if (error) throw new Error(`No se ha guardado el código: ${error.message}`)
  return { ...c, sociedadId: String((data as Fila).id), codigo: limpio, estado: 'connected', ultimoFallo: null }
}

/**
 * X38 · Al cambiar el código de empresa en Ajustes › Salida a ERP10, la conexión de la sociedad pasa al mismo (la salida
 * sola la mira ahí). Sin conexión con ERP10 en la cuenta, no hace nada. Devuelve si la ha cambiado.
 */
export async function igualarCodigoDeLaConexion(accountId: string, companyId: string, codigo: string, quien: string | null): Promise<boolean> {
  const c = await leerConexionErp10(accountId, companyId).catch(() => null)
  if (!c || !c.cuentaId || !codigo.trim() || c.codigo === codigo.trim()) return false
  await guardarCodigoErp10(accountId, companyId, c, codigo.trim(), quien)
  return true
}

async function invocar(body: Fila): Promise<Fila> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-erp10-leer', { body })
  if (!error) return (data ?? {}) as Fila
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  throw new Error(str(cuerpo?.error) ?? (ctx?.status === 404 ? 'Entrar en ERP10 aún no está publicado en este entorno.' : `No se ha podido entrar en ERP10: ${error.message}`))
}

/** Lo que dice «Probar»: la frase y, debajo, lo que hay en ERP10 por mes (solo recuentos). */
export interface Probado {
  frase: string
  enErp10: {
    mes: string; asientos: number; lineas: number; facturas: number | null; tipos: { tipo: number | null; asientos: number; lineas: number }[]
    /** El resumen de ERP10 del mes (DescripcionTipoIntroduccion y Numero, que cuenta líneas), o por qué no se leyó. */
    resumen: Record<string, string | number>[] | { status: number; motivo: string | null }
  }[]
  pdf: { status: number; bytes: number; motivo: string | null }[]
  deSumied: { mes: string; partidas: number; clases: Record<string, number> }[]
  /** X10b · El último mes con apuntes en ERP10 (aunque los de ahora estén vacíos) y sus líneas. */
  ultimoConApuntes: { mes: string; lineas: number } | null
}
export async function probarErp10(companyId: string): Promise<Probado> {
  const d = await invocar({ company_id: companyId, accion: 'probar' })
  return {
    frase: String(d.frase ?? 'Conectada con ERP10.'),
    enErp10: (Array.isArray(d.enErp10) ? d.enErp10 : []) as Probado['enErp10'],
    pdf: (Array.isArray(d.pdf) ? d.pdf : []) as Probado['pdf'],
    deSumied: (Array.isArray(d.deSumied) ? d.deSumied : []) as Probado['deSumied'],
    ultimoConApuntes: d.ultimoConApuntes && typeof d.ultimoConApuntes === 'object' ? d.ultimoConApuntes as Probado['ultimoConApuntes'] : null,
  }
}

/** X38 · A qué empresa de ERP10 va la salida: su código (el de Ajustes) y el nombre que le da ERP10 (null si no lo dice). */
export interface EmpresaErp10 {
  codigo: string; nombre: string | null
  /** La empresa de pruebas del despacho (Ajustes), y si su NIF no es el de la sociedad (no para: se dice). */
  pruebas: boolean; nifDistinto: boolean
  /** El nombre de la sociedad de Sumied. */
  sociedad: string | null
}
export async function leerEmpresaErp10(companyId: string): Promise<EmpresaErp10> {
  const d = await invocar({ company_id: companyId, accion: 'empresa' })
  return { codigo: String(d.codigo ?? ''), nombre: str(d.nombre) ?? null, pruebas: d.pruebas === true, nifDistinto: d.nifDistinto === true, sociedad: str(d.sociedad) ?? null }
}

/** X38 · Una factura que ya está en ERP10 y su asiento, en texto para copiar (sin nombres ni NIF). Solo lee. */
/** A28 · Lo más que espera la pantalla a «Mirar» (la función contesta en menos de un minuto; con margen). */
export const MIRAR_ESPERA_MS = 100_000
export async function mirarFacturaErp10(companyId: string, ejercicio: string, serie: string, documento: number, o: { esperaMs?: number; invocar?: (b: Fila) => Promise<Fila> } = {}): Promise<string> {
  // A28 · Nunca «Leyendo la factura en ERP10…» para siempre: si no contesta a tiempo, se dice.
  let reloj: ReturnType<typeof setTimeout> | undefined
  const tope = new Promise<never>((_, no) => { reloj = setTimeout(() => no(new Error('ERP10 no ha contestado a tiempo. No se ha escrito nada: vuelve a pulsar «Mirar» dentro de un rato.')), o.esperaMs ?? MIRAR_ESPERA_MS) })
  try {
    const d = await Promise.race([(o.invocar ?? invocar)({ company_id: companyId, accion: 'mirar', ejercicio, serie, documento }), tope])
    const texto = String(d.texto ?? '').trim()
    if (!texto) throw new Error('ERP10 no ha devuelto nada de esa factura.')
    return texto
  } finally { clearTimeout(reloj) }
}

/**
 * X11 · Lo que da ERP10 de cada cosa que trae «Traer de ERP10» por fichero, medido leyendo:
 * rutas, totales, páginas, campos y tiempos (supabase/functions/_shared/erp10Medir.ts).
 * Sin nombres, NIF ni importes: el texto se pega tal cual en el PR.
 */
export interface Medido { ejercicio: string; peticiones: number; ms: number; cortada: boolean; texto: string }
export async function medirParaTraerErp10(companyId: string, ejercicio?: string): Promise<Medido> {
  const d = await invocar({ company_id: companyId, accion: 'medir', ...(ejercicio ? { ejercicio } : {}) })
  const m = (d.medida ?? {}) as Fila
  return { ejercicio: String(m.ejercicio ?? ejercicio ?? ''), peticiones: Number(m.peticiones ?? 0), ms: Number(m.ms ?? 0), cortada: m.cortada === true, texto: String(d.texto ?? '') }
}

/**
 * X12 · Una página de lo que trae «Traer de ERP10» por la conexión (conta-erp10-leer, accion traer).
 * Un freno (la lista, el NIF, las claves) o un permiso no se reintenta: lleva `noReintentar`.
 */
export async function traerPaginaErp10(companyId: string, p: PedirPagina): Promise<Pagina> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-erp10-leer', { body: { company_id: companyId, accion: 'traer', ...p } })
  if (!error) {
    const pag = (data as Fila | null)?.pagina as Pagina | undefined
    if (!pag || !Array.isArray(pag.filas)) throw new Error('ERP10 no ha contestado lo que se esperaba.')
    return pag
  }
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  const e = new Error(str(cuerpo?.error) ?? (ctx?.status === 404 ? 'Traer de ERP10 aún no está publicado en este entorno.' : `No se ha podido leer ERP10: ${error.message}`)) as Error & { noReintentar?: boolean }
  if (ctx && [400, 401, 403, 404, 409].includes(ctx.status)) e.noReintentar = true
  throw e
}

/** Lo que dice conta-erp10-leer «numero». `texto`: el número que saldría; `yaEstan`: los que ERP10 ya tiene de la serie, de ese en adelante. */
export interface NumeroEnErp10 { seguro: boolean; yaEstan: number[]; texto: string | null }

/**
 * EMI2 (30/12) · ¿Tiene ya la contabilidad de ERP10 el número que daría Sumied en esa serie? `seguro: false`: no se ha podido asegurar (o la
 * función publicada es la de antes): hay que releer ERP10 entero. Si ERP10 falla o no contesta, lanza.
 */
export async function mirarNumeroErp10(companyId: string, ejercicio: number, serie: string): Promise<NumeroEnErp10> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-erp10-leer', { body: { company_id: companyId, accion: 'numero', ejercicio, serie } })
  if (!error) {
    const d = (data ?? {}) as Fila
    return { seguro: d.seguro === true, yaEstan: Array.isArray(d.yaEstan) ? d.yaEstan.map(Number) : [], texto: str(d.texto) }
  }
  const ctx = (error as { context?: Response }).context
  if (ctx?.status === 400) return { seguro: false, yaEstan: [], texto: null }
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  throw new Error(str(cuerpo?.error) ?? `No se ha podido leer ERP10: ${error.message}`)
}

/** Los saldos de ERP10 de una sociedad entre dos días, sumados por cuenta (céntimos). */
export async function leerSaldosErp10(companyId: string, desde: string, hasta: string, pedidos: { serie: string; documento: number }[] = []): Promise<{ filas: FilaSumas[]; lineas: number; leidoEn: string; documentos: DocumentoErp10[] }> {
  const d = await invocar({ company_id: companyId, accion: 'saldos', desde, hasta, documentos: pedidos })
  const filas = (Array.isArray(d.filas) ? d.filas : []).map((f: Fila) => ({
    subcuenta: String(f.subcuenta ?? ''), nombre: String(f.nombre ?? ''), debe: Number(f.debe ?? 0), haber: Number(f.haber ?? 0),
    deudor: Number(f.deudor ?? 0), acreedor: Number(f.acreedor ?? 0),
  }))
  const documentos = (Array.isArray(d.documentos) ? d.documentos : []) as DocumentoErp10[]
  return { filas, lineas: Number(d.lineas ?? 0), leidoEn: String(d.leidoEn ?? new Date().toISOString()), documentos }
}

// ── X10b · Escribir en ERP10 (las recibidas) ─────────────────────────────────────────

/** Cómo va cada clase en esta sociedad: si ya salió su de prueba y si se comprobó después (X10c: por clase). */
export interface EstadoClase {
  /** Cuándo entró en ERP10 la primera (la de prueba); null si nunca. */
  primera: string | null
  /** Un «Darlo por igualado» posterior a la primera: ya se pueden sacar las demás. */
  comprobada: boolean
}
/** X10e · y el día del TPV (sus envíos llevan la marca del día: no cuentan como emitidas ni como asientos). */
export type ClaseConexion = 'recibida' | 'emitida' | 'asiento' | 'dia'
export type EstadoEscribir = Record<ClaseConexion, EstadoClase>
export async function leerEstadoEscribir(accountId: string, companyId: string): Promise<EstadoEscribir> {
  hayBase()
  const filas = await leerTodas<Fila>((a, b) => tabla('conta_erp10_envio').select('clase, dia, creado_en').eq('account_id', accountId).eq('company_id', companyId)
    .eq('estado', 'en_erp10').order('creado_en', { ascending: true }).order('id').range(a, b), 'lo que ha salido a ERP10')
  const { data: g, error: e2 } = await tabla('conta_erp10_igualado').select('igualado_en').eq('account_id', accountId).eq('company_id', companyId)
    .order('igualado_en', { ascending: false }).limit(1)
  if (e2) throw new Error(`No se ha podido leer lo igualado: ${e2.message}`)
  const ultimoIgualado = ((g ?? []) as Fila[])[0]?.igualado_en as string | undefined
  const de = (c: ClaseConexion): EstadoClase => {
    const primera = (filas.find((x) => (c === 'dia' ? x.dia === true && x.clase === 'emitida' : x.dia !== true && x.clase === c))?.creado_en as string | undefined) ?? null
    return { primera, comprobada: !!primera && !!ultimoIgualado && ultimoIgualado > primera }
  }
  return { recibida: de('recibida'), emitida: de('emitida'), asiento: de('asiento'), dia: de('dia') }
}

/** Lo que dice el servidor de cada factura. */
export interface Salido {
  entryId: string; numero: string; clase?: ClaseConexion
  estado: 'en_erp10' | 'ya_estaba' | 'en_marcha' | 'no_pudo' | 'duda'
  /** X31 · 2 · Lo que ya estaba en ERP10 y encaja: espera a una persona. */
  duda?: Record<string, unknown>
  serie?: string; documento?: number; enlazada?: boolean; pdf?: 'subido' | 'fallo' | null; porque?: string
  /** X10e · El cobro del día (de un solo asiento) y, si es el cobro aparte de un día, de cuál. */
  cobro?: { serie: string; documento: number; enlazado: boolean }; cobroDe?: string
}

/**
 * Saca a ERP10 los asientos pedidos (conta-erp10-escribir). X10c: solo se mandan sus ids; el
 * servidor arma cada factura desde la base. Para a los 40 s y devuelve los que no le han dado
 * tiempo: aquí se le vuelven a pedir hasta que no queda ninguno.
 */
export async function sacarAErp10(companyId: string, mes: string, entradas: string[], quien: string | null,
  avance?: (hechas: number, de: number) => void): Promise<{ salidas: Salido[]; sinApuntar: string | null }> {
  const salidas: Salido[] = []
  let pendientes = entradas
  let sinApuntar: string | null = null
  for (let vuelta = 0; pendientes.length && vuelta < 50; vuelta++) {
    avance?.(salidas.length, entradas.length)
    const d = await invocarEscribir({ company_id: companyId, mes, entradas: pendientes, quien })
    const rs = (Array.isArray(d.resultados) ? d.resultados : []) as Salido[]
    salidas.push(...rs)
    if (typeof d.sinApuntar === 'string') sinApuntar = d.sinApuntar
    const quedan = new Set((Array.isArray(d.quedan) ? d.quedan : []) as string[])
    pendientes = pendientes.filter((x) => quedan.has(x))
  }
  return { salidas, sinApuntar }
}

/** ESP5 · La salida sola tiene el turno de esta sociedad: se espera y se vuelve a pedir, como mucho tres minutos. */
async function invocarEscribir(body: Fila): Promise<Fila> {
  for (let n = 0; ; n++) {
    try { return await invocarUnaVez(body) }
    catch (e) {
      if (!(e instanceof Ocupada) || n >= 6) throw e
      await new Promise((r) => setTimeout(r, 5000))
    }
  }
}
class Ocupada extends Error {}

async function invocarUnaVez(body: Fila): Promise<Fila> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-erp10-escribir', { body })
  if (!error) return (data ?? {}) as Fila
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  if (cuerpo?.ocupada === true) throw new Ocupada(str(cuerpo.error) ?? 'La salida sola está metiendo facturas en ERP10 ahora mismo: vuelve a pulsar en un par de minutos.')
  throw new Error(str(cuerpo?.error) ?? (ctx?.status === 404 ? 'Sacar a ERP10 aún no está publicado en este entorno.' : `No se ha podido entrar en ERP10: ${error.message}`))
}

/** X10c · Lo que salió por la conexión (en ERP10, con su número): para casarlo en el paso 3. */
export async function leerEnviosErp10(accountId: string, companyId: string): Promise<EnvioErp10[]> {
  hayBase()
  const filas = await leerTodas<Fila>((a, b) => tabla('conta_erp10_envio').select('entry_id, clase, dia, erp10_serie, erp10_documento, cobro_serie, cobro_documento, partes').eq('account_id', accountId).eq('company_id', companyId)
    .eq('estado', 'en_erp10').order('id').range(a, b), 'lo que salió por la conexión')
  // X10e · Un día del TPV (su factura, o su cobro aparte) se casa como día; el de un solo asiento, con los dos números.
  return filas.filter((x) => x.erp10_documento != null)
    .map((x) => ({ entryId: String(x.entry_id), clase: x.dia === true ? 'dia' : String(x.clase), serie: String(x.erp10_serie ?? ''), documento: Number(x.erp10_documento),
      ...(x.cobro_documento != null ? { cobro: { serie: String(x.cobro_serie ?? ''), documento: Number(x.cobro_documento) } } : {}),
      // R16b · Un día repartido: todas sus facturas en ERP10 (la primera es la de arriba).
      ...(Array.isArray(x.partes) && x.partes.length > 1 ? { mas: (x.partes as Fila[]).filter((q) => q.documento != null && !(Number(q.documento) === Number(x.erp10_documento) && String(q.serie ?? '') === String(x.erp10_serie ?? ''))).map((q) => ({ serie: String(q.serie ?? ''), documento: Number(q.documento) })) } : {}) }))
}

// ── X10f · Lo validado sale solo a ERP10: lo que dicen la ficha, la barra y la lista de hoy ──────────

/**
 * ESP5 · Las rectificativas que ERP10 no guardó como se mandó y que nadie ha mirado, por asiento. Dejan de avisarse al dar el mes por
 * igualado después (la misma regla con la que vuelven a salir: rectificativaSinMirar). Sin la columna (staging antes de la tanda), ninguna.
 */
async function leerPorMirar(accountId: string, companyId: string): Promise<Map<string, string>> {
  const { data, error } = await tabla('conta_erp10_envio').select('entry_id, por_mirar, creado_en').eq('account_id', accountId).eq('company_id', companyId)
    .not('por_mirar', 'is', null).order('creado_en', { ascending: false }).limit(50)
  if (error) {
    if (error.code === '42703') return new Map()
    throw new Error(`No se ha podido leer lo que ERP10 no guardó bien: ${error.message}`)
  }
  const filas = (data ?? []) as Fila[]
  if (!filas.length) return new Map()
  const { data: ig, error: e2 } = await tabla('conta_erp10_igualado').select('igualado_en').eq('account_id', accountId).eq('company_id', companyId).order('igualado_en', { ascending: false }).limit(1)
  if (e2) throw new Error(`No se ha podido leer lo igualado: ${e2.message}`)
  const ultimo = Date.parse(String(((ig ?? []) as Fila[])[0]?.igualado_en ?? ''))
  return new Map(filas.filter((x) => !(ultimo > Date.parse(String(x.creado_en)))).map((x) => [String(x.entry_id), String(x.por_mirar)]))
}

/** Lo que la ficha necesita para su línea de ERP10 (salidaSola.lineaErp10), menos el estado y la fecha del asiento. */
export async function leerLineaErp10(accountId: string, companyId: string, entryId: string): Promise<Omit<DatosLinea, 'validado' | 'fecha'>> {
  hayBase()
  const [v, z, p, primera] = await Promise.all([
    tabla('conta_erp10_envio').select('estado, erp10_serie, erp10_documento, motivo, intentos, como').eq('account_id', accountId).eq('entry_id', entryId).maybeSingle(),
    tabla('conta_erp10_salida_empresa').select('encendida, desde').eq('account_id', accountId).eq('company_id', companyId).maybeSingle(),
    tabla('conta_erp10_salida_partida').select('erp10_documento').eq('account_id', accountId).eq('entry_id', entryId).eq('estado', 'salida').maybeSingle(),
    tabla('conta_erp10_envio').select('creado_en').eq('account_id', accountId).eq('company_id', companyId).eq('estado', 'en_erp10').order('creado_en', { ascending: true }).limit(1),
  ])
  for (const r of [v, z, p, primera]) if (r.error) throw new Error(`No se ha podido leer cómo va en ERP10: ${r.error.message}`)
  const e = v.data as Fila | null
  const aviso = e?.estado === 'en_erp10' ? (await leerPorMirar(accountId, companyId)).get(entryId) ?? null : null
  const desde = ((primera.data ?? []) as Fila[])[0]?.creado_en as string | undefined
  let pruebaHecha = false
  if (desde) {
    const { data: g, error } = await tabla('conta_erp10_igualado').select('id').eq('account_id', accountId).eq('company_id', companyId).gt('igualado_en', desde).limit(1)
    if (error) throw new Error(`No se ha podido leer lo igualado: ${error.message}`)
    pruebaHecha = ((g ?? []) as Fila[]).length > 0
  }
  const s = z.data as Fila | null
  const par = p.data as Fila | null
  return {
    envio: e ? {
      estado: e.estado as EnvioDeUnAsiento['estado'], serie: str(e.erp10_serie) ?? null, documento: e.erp10_documento == null ? null : Number(e.erp10_documento),
      motivo: str(e.motivo) ?? null, intentos: Number(e.intentos ?? 1), como: (e.como as EnvioDeUnAsiento['como']) ?? null, porMirar: aviso,
    } : null,
    salida: s ? { encendida: s.encendida === true, desde: String(s.desde) } : null,
    conElExcel: par ? { documento: par.erp10_documento == null ? null : Number(par.erp10_documento) } : null,
    pruebaHecha,
  }
}

/** La lista de hoy de «Salida a ERP10»: lo que ha pasado hoy por la conexión y lo que no ha salido (de cualquier día). */
export async function leerSalidoHoy(accountId: string, companyId: string): Promise<SalidoHoy[]> {
  hayBase()
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
  const porMirar = await leerPorMirar(accountId, companyId)
  const { data, error } = await tabla('conta_erp10_envio')
    .select('entry_id, estado, erp10_documento, motivo, intentos, como, cambiado_en, journal_entry(series, number, concept)')
    .eq('account_id', accountId).eq('company_id', companyId)
    .or(`cambiado_en.gte.${hoy}T00:00:00+01:00,estado.in.(no_pudo,duda)${porMirar.size ? `,entry_id.in.(${[...porMirar.keys()].join(',')})` : ''}`)
    .order('cambiado_en', { ascending: false }).limit(200)
  if (error) throw new Error(`No se ha podido leer lo que ha salido hoy: ${error.message}`)
  return ((data ?? []) as Fila[]).map((x) => aSalidoHoy({ ...x, por_mirar: porMirar.get(String(x.entry_id)) }))
}

// ── X31 · 2 · Lo que ya está en ERP10 y espera a una persona ──────────────────────────────────────

/**
 * Los envíos en duda de la sociedad, con su asiento. Si la base aún no tiene la columna (staging antes de que la tanda
 * llegue de main: la aplica solo en ROLLBACK desde la rama), no hay dudas que enseñar: no tumba la pantalla.
 */
export async function leerDudasErp10(accountId: string, companyId: string): Promise<DudaVista[]> {
  hayBase()
  const { data, error } = await tabla('conta_erp10_envio')
    .select('id, entry_id, clase, duda, motivo, journal_entry(series, number, concept, entry_date)')
    .eq('account_id', accountId).eq('company_id', companyId).eq('estado', 'duda')
    .order('cambiado_en', { ascending: false }).limit(200)
  if (error) {
    if (error.code === '42703') return []
    throw new Error(`No se ha podido leer lo que ya estaba en ERP10: ${error.message}`)
  }
  return ((data ?? []) as Fila[]).map(deLaFila).filter((x): x is DudaVista => x !== null)
}

/** X31 · 2 · Antes de mandar: el aviso si en ERP10 hay asientos del mes que no ha escrito Sumied (null si no hay). */
export async function leerIntercalados(companyId: string, mes: string): Promise<string | null> {
  // R16c · La pantalla lleva el mes como su día 1 (AAAA-MM-DD) y conta-erp10-leer lo pide AAAA-MM: sin recortarlo, decía
  // «falta mes (AAAA-MM)» y no se miraba nunca.
  const d = await invocar({ company_id: companyId, accion: 'intercalados', mes: mes.slice(0, 7) })
  return str(d.aviso)
}

/** «Es la misma, no la mandes»: queda unida a lo que ya está en ERP10. Con totales distintos, solo con la diferencia mirada. */
export async function decirEsLaMisma(envioId: string, mirada: boolean, quien: string | null): Promise<string> {
  const r = await rpc<{ texto?: string }>('conta_erp10_envio_es_la_misma', { p_envio: envioId, p_mirada: mirada, p_quien_nombre: quien })
  return r?.texto ?? 'Es la misma: no se manda.'
}

/** «Es otro, mándalo» (solo un asiento): sale en la siguiente salida. */
export async function decirEsOtro(envioId: string, quien: string | null): Promise<string> {
  const r = await rpc<{ texto?: string }>('conta_erp10_envio_es_otro', { p_envio: envioId, p_quien_nombre: quien })
  return r?.texto ?? 'Es otro: sale en la siguiente salida.'
}

/** REC1 · Lo que dice «Traer de ERP10» de un autónomo: lo que entraría (ensayo) o lo traído, con sus avisos. */
export interface TraidoDeErp10 {
  ensayo: boolean; texto: string; avisos: string[]
  /** Año a año: lo que entraría (o ha entrado), lo que ya estaba y lo que no entra. */
  porEjercicio: PorEjercicio[]
  /** GRP1 · `repartidas` / `repartidos`: de las que entran, cuántas van repartidas en varios grupos (con todas sus líneas). */
  recibidas: { nuevas: number; casadas: number; ya: number; no_entran: number; proveedores_nuevos: number; repartidas: number; corregidas: number }
  otros: { nuevos: number; ya: number; casados: number; renumerados: number; no_entran: number; repartidos: number }
  /** Cada actividad de ERP10, atada por epígrafe a una de Sumied o por qué no (lo suyo no se trae). */
  actividades: { numero: number; atada: boolean; texto: string }[]
}
/** REC1 · Las recibidas y los otros gastos de todo el histórico de la estimación de ERP10 (Julio, 13/12 14:18). Con ensayo no escribe nada. */
export async function traerEstimacionDeErp10(companyId: string, ensayo: boolean): Promise<TraidoDeErp10> {
  const d = await invocar({ company_id: companyId, accion: 'estimacion', ensayo })
  const n = (x: unknown) => (typeof x === 'number' ? x : 0)
  const r = (d.recibidas ?? {}) as Fila, o = (d.otros ?? {}) as Fila
  // ALT4 · Y los ingresos (emitidas y otros ingresos), con el mismo ensayo. Si fallan, los gastos ya han ido: se dice en un aviso y se repite el botón.
  let ing: Fila | null = null
  let avisoIng: string | null = null
  try { ing = await invocar({ company_id: companyId, accion: 'ingresos', ensayo }) } catch (e) {
    avisoIng = `Las emitidas y los otros ingresos NO se han traído (${e instanceof Error ? e.message : String(e)}). Vuelve a pulsar «Traer de ERP10»: lo que ya entró no se duplica.`
  }
  // ALT4c · Y los bienes de inversión. Si fallan, lo anterior ya ha ido: se dice y se repite el botón.
  let bie: Fila | null = null
  let avisoBie: string | null = null
  try { bie = await invocar({ company_id: companyId, accion: 'bienes', ensayo }) } catch (e) {
    avisoBie = `Los bienes de inversión NO se han traído (${e instanceof Error ? e.message : String(e)}). Vuelve a pulsar «Traer de ERP10»: lo que ya entró no se duplica.`
  }
  const leidasIng = (ing?.leidas ?? {}) as Fila
  const textoIng = ing ? `\nIngresos: ${n(leidasIng.emitidas)} emitidas y ${n(leidasIng.otrosIngresos)} otros ingresos leídos de ERP10. ${String(ing.texto ?? '')}`.trimEnd() : ''
  return {
    ensayo: d.ensayo !== false, texto: String(d.texto ?? '') + textoIng + (bie ? `\n${String(bie.texto ?? '')}` : ''),
    porEjercicio: Array.isArray(d.porEjercicio) ? d.porEjercicio as PorEjercicio[] : [],
    avisos: [...(Array.isArray(d.avisos) ? (d.avisos as unknown[]).map(String) : []), ...(Array.isArray(ing?.avisos) ? (ing!.avisos as unknown[]).map(String) : []), ...(avisoIng ? [avisoIng] : []),
      ...(Array.isArray(bie?.avisos) ? (bie!.avisos as unknown[]).map(String) : []), ...(avisoBie ? [avisoBie] : [])],
    recibidas: { nuevas: n(r.nuevas), casadas: n(r.casadas), ya: n(r.ya), no_entran: n(r.no_entran), proveedores_nuevos: n(r.proveedores_nuevos), repartidas: n(r.repartidas), corregidas: n(r.corregidas) },
    otros: { nuevos: n(o.nuevos), ya: n(o.ya), casados: n(o.casados), renumerados: n(o.renumerados), no_entran: n(o.no_entran), repartidos: n(o.repartidos) },
    actividades: Array.isArray(d.actividadesAtadas) ? (d.actividadesAtadas as Fila[]).map((a) => ({ numero: n(a.numero), atada: a.atada === true, texto: String(a.texto ?? '') })) : [],
  }
}

/** Cuántos asientos llevan más de una hora validados sin salir a ERP10, y si la empresa ya hizo su primera salida (K08: hasta entonces no ha fallado nada). */
export async function leerAtascadosErp10(accountId: string, companyId: string): Promise<{ sinSalir: number; primeraHecha: boolean }> {
  hayBase()
  const d = await rpc<Fila | null>('conta_erp10_atascados', { p_company: companyId })
  const sinSalir = Number(d?.sin_salir ?? 0)
  if (sinSalir === 0) return { sinSalir, primeraHecha: false }
  const primera = await tabla('conta_erp10_envio').select('creado_en').eq('account_id', accountId).eq('company_id', companyId).eq('estado', 'en_erp10').order('creado_en', { ascending: true }).limit(1)
  if (primera.error) throw new Error(`No se ha podido leer la salida a ERP10: ${primera.error.message}`)
  const desde = ((primera.data ?? []) as Fila[])[0]?.creado_en as string | undefined
  if (!desde) return { sinSalir, primeraHecha: false }
  const igualado = await tabla('conta_erp10_igualado').select('id').eq('account_id', accountId).eq('company_id', companyId).gt('igualado_en', desde).limit(1)
  if (igualado.error) throw new Error(`No se ha podido leer lo igualado: ${igualado.error.message}`)
  return { sinSalir, primeraHecha: ((igualado.data ?? []) as Fila[]).length > 0 }
}
