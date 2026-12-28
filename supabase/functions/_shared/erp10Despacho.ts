// supabase/functions/_shared/erp10Despacho.ts
//
// X10 (19/11) · El cliente de ERP10 de una sociedad, armado desde la base con la
// clave de servicio. Las claves están una vez, en la conexión de la CUENTA con el
// conector «erp10» (scope account, en el Vault: connector_secret_read). Cada
// sociedad tiene la suya (scope company): su código de empresa en
// external_account_id y su token en el Vault (connector_token_*).
//
// La lista cerrada son esas conexiones de sociedad de la cuenta, con el NIF de
// cada sociedad (company.tax_id). Nada más: Sumied no pide a Cegid la lista de
// empresas del despacho.
//
// No es la conexión de Diez: aquí todo filtra por connector.code = 'erp10', y
// diezDespacho.ts por 'diez' (tests/conta/erp10/conexiones.test.ts).

import { ClienteErp10, FRASES, FrenoErp10, type AlmacenToken, type EmpresaDeLaLista } from './erp10Cliente.ts'

export const CODIGO_CONECTOR = 'erp10'
/** SOC5 · Con esto empieza last_error cuando ERP10 niega la renovación y el token guardado sigue valiendo (la conexión sigue «connected»). */
export const RENOVACION_NEGADA = 'Renovación negada'
/** SOC5 · Una sociedad a la que ERP10 ha negado la entrada espera esto antes de volver a pedirla… */
export const ESPERA_SOCIEDAD_MS = 3 * 3600 * 1000
/** …y si en la última hora se la ha negado a estas sociedades de la cuenta, el problema es de la cuenta: esperan todas. */
export const ESPERA_CUENTA_MS = 3600 * 1000
export const NEGADAS_PARA_ESPERAR = 3

/** Lo que dice la conexión de una sociedad: su último fallo y cuándo. */
export type FalloDeConexion = { id: string; last_error: string | null; updated_at: string }

/** ¿Hay que esperar antes de pedirle otra entrada a ERP10 para esta sociedad? Puro. */
export function hayQueEsperar(filas: readonly FalloDeConexion[], estaId: string, ahora: number): boolean {
  const deLasClaves = filas.filter((f) => String(f.last_error ?? '').includes(FRASES.claves)).map((f) => ({ id: f.id, hace: ahora - Date.parse(f.updated_at) }))
  return deLasClaves.some((f) => f.id === estaId && f.hace < ESPERA_SOCIEDAD_MS) || deLasClaves.filter((f) => f.hace < ESPERA_CUENTA_MS).length >= NEGADAS_PARA_ESPERAR
}

const diaYHora = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).replace(', ', ' a las ')

/** El correo cuando ERP10 no renueva: qué pasa, cuántas sociedades y hasta cuándo. Puro. */
export function avisoNoRenueva(caducan: readonly string[], ahora: number): { asunto: string; texto: string } {
  const vivas = caducan.filter((x) => Date.parse(x) > ahora).sort()
  const sin = caducan.length - vivas.length
  const semana = vivas.filter((x) => Date.parse(x) < ahora + 7 * 24 * 3600 * 1000).length
  const n = (k: number) => (k === 1 ? '1 empresa' : `${k} empresas`)
  return {
    asunto: sin ? `ERP10 no deja entrar a Sumied: ${n(sin)} ya sin conexión` : 'ERP10 no renueva los permisos de Sumied',
    texto: [
      'ERP10 (Cegid) está negando a Sumied los permisos nuevos. No se arregla desde Sumied: hay que pedírselo a Cegid.', '',
      ...(sin ? [`  • Ya sin conexión: ${n(sin)}. No suben ni se traen facturas; lo pendiente espera y sale solo cuando vuelva.`] : []),
      ...(vivas.length ? [`  • Siguen conectadas: ${n(vivas.length)}. La primera se queda sin permiso el ${diaYHora(vivas[0])}; en los próximos siete días, ${n(semana)}.`] : []),
      '', 'Sumied lo vuelve a intentar solo, unas pocas veces por hora.',
    ].join('\n'),
  }
}

/** Un correo al día por cuenta, como mucho. Si no se puede avisar, se dice en el registro y se sigue. */
async function avisarQueNoRenueva(srv: Srv, accountId: string): Promise<void> {
  try {
    const { data, error } = await srv.from('account_connector').select('token_expires_at, status, connector!inner(code)')
      .eq('account_id', accountId).eq('scope', 'company').eq('connector.code', CODIGO_CONECTOR)
    if (error) throw new Error(error.message)
    const filas = (data ?? []) as { token_expires_at: string | null; status: string }[]
    const a = avisoNoRenueva(filas.filter((f) => f.status === 'down' || f.token_expires_at).map((f) => f.token_expires_at ?? '1970-01-01T00:00:00Z'), Date.now())
    const { error: e } = await srv.rpc('encolar_alerta', { p_kind: 'erp10_no_renueva', p_subject: a.asunto, p_message: a.texto,
      p_debounce_kind: `erp10_no_renueva-${accountId}`, p_debounce_window: '20 hours', p_account_id: accountId, p_severity: 'critico' })
    if (e) throw new Error(e.message)
  } catch (e) { console.warn(`erp10 · no se ha podido avisar de que no renueva: ${e instanceof Error ? e.message : String(e)}`) }
}
export const BASE_POR_DEFECTO = 'https://apicon.diezsoftware.com'

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any

export type ConexionErp10 = { id: string; companyId: string; codEmpresa: string; status: string }

/** La conexión de la cuenta (las claves). */
export async function conexionDeLaCuenta(srv: Srv, accountId: string): Promise<{ id: string; config: Record<string, unknown> } | null> {
  const { data, error } = await srv.from('account_connector')
    .select('id, config, status, connector!inner(code)')
    .eq('account_id', accountId).eq('scope', 'account').eq('connector.code', CODIGO_CONECTOR).maybeSingle()
  if (error) throw new Error(`no se ha podido leer la conexión con ERP10: ${error.message}`)
  return data ? { id: String(data.id), config: (data.config as Record<string, unknown> | null) ?? {} } : null
}

/** Cuántas sociedades se piden de una vez a la base: van en la dirección, y con más de 380 la respuesta ya no llegaba (28/12). */
export const SOCIEDADES_POR_PETICION = 100
/** Una lista de sociedades, en grupos que caben en una petición. */
export function enGrupos(ids: readonly string[]): string[][] {
  return Array.from({ length: Math.ceil(ids.length / SOCIEDADES_POR_PETICION) }, (_, i) => ids.slice(i * SOCIEDADES_POR_PETICION, (i + 1) * SOCIEDADES_POR_PETICION))
}

/** El NIF de cada sociedad de la cuenta, pedido por grupos. Si un grupo falla, falla todo: la lista cerrada va entera o no va. */
async function nifDeLasSociedades(srv: Srv, accountId: string, ids: readonly string[]): Promise<Map<string, string | null>> {
  const leidos = await Promise.all(enGrupos([...new Set(ids)]).map(async (grupo) => {
    const { data, error } = await srv.from('company').select('id, tax_id').eq('account_id', accountId).in('id', grupo)
    if (error) throw new Error(`no se han podido leer las sociedades: ${error.message}`)
    return (data ?? []) as { id: string; tax_id: string | null }[]
  }))
  return new Map(leidos.flat().map((c) => [c.id, c.tax_id]))
}

/** Las sociedades conectadas de la cuenta, con su código y su NIF: la lista cerrada. */
export async function sociedadesConectadas(srv: Srv, accountId: string): Promise<(ConexionErp10 & { nif: string | null })[]> {
  const { data, error } = await srv.from('account_connector')
    .select('id, company_id, external_account_id, status, connector!inner(code)')
    .eq('account_id', accountId).eq('scope', 'company').eq('connector.code', CODIGO_CONECTOR)
  if (error) throw new Error(`no se han podido leer las sociedades conectadas con ERP10: ${error.message}`)
  const filas = (data ?? []) as { id: string; company_id: string; external_account_id: string | null; status: string }[]
  if (!filas.length) return []
  const nif = await nifDeLasSociedades(srv, accountId, filas.map((f) => f.company_id))
  // Una conexión cuya sociedad no es de la cuenta no entra en la lista.
  return filas.filter((f) => nif.has(f.company_id)).map((f) => ({
    id: String(f.id), companyId: String(f.company_id), codEmpresa: String(f.external_account_id ?? '').trim(), status: String(f.status), nif: nif.get(f.company_id) ?? null,
  }))
}

/**
 * X38 · Las sociedades de la cuenta con su salida a ERP10 y su código de empresa (conta_erp10_salida_empresa, el de
 * Ajustes), con el NIF de cada una. `encendida`: si sale algo (para escribir hace falta).
 */
export async function sociedadesConSalida(srv: Srv, accountId: string): Promise<{ companyId: string; codEmpresa: string; encendida: boolean; nif: string | null; pruebas: boolean }[]> {
  const { data, error } = await srv.from('conta_erp10_salida_empresa').select('company_id, codigo_erp10, encendida, es_pruebas').eq('account_id', accountId)
  if (error) throw new Error(`no se ha podido leer la salida a ERP10: ${error.message}`)
  const filas = ((data ?? []) as { company_id: string; codigo_erp10: string | null; encendida: boolean; es_pruebas?: boolean | null }[]).filter((f) => String(f.codigo_erp10 ?? '').trim())
  if (!filas.length) return []
  const nif = await nifDeLasSociedades(srv, accountId, filas.map((f) => f.company_id))
  return filas.filter((f) => nif.has(f.company_id)).map((f) => ({ companyId: String(f.company_id), codEmpresa: String(f.codigo_erp10).trim(), encendida: f.encendida === true, nif: nif.get(f.company_id) ?? null, pruebas: f.es_pruebas === true }))
}

/**
 * X38 · La lista cerrada y el código de la sociedad, de las dos fuentes: el código de Ajustes (la salida a ERP10, que manda)
 * y, si la sociedad no tiene salida, el de su conexión de antes (account_connector de la sociedad). Puro: lo prueba
 * tests/conta/erp10/despacho.test.ts.
 */
export function listaYCodigo(conexiones: readonly (ConexionErp10 & { nif: string | null })[], salidas: readonly { companyId: string; codEmpresa: string; nif: string | null; pruebas?: boolean }[], companyId: string):
  { lista: EmpresaDeLaLista[]; codEmpresa: string | null; conexion: ConexionErp10 | null } {
  const porSociedad = new Map<string, EmpresaDeLaLista>()
  for (const c of conexiones) if (c.codEmpresa) porSociedad.set(c.companyId, { companyId: c.companyId, codEmpresa: c.codEmpresa, nif: c.nif })
  for (const z of salidas) porSociedad.set(z.companyId, { companyId: z.companyId, codEmpresa: z.codEmpresa, nif: z.nif, ...(z.pruebas ? { pruebas: true } : {}) })
  const conexion = conexiones.find((x) => x.companyId === companyId) ?? null
  const deLaSociedad = porSociedad.get(companyId)
  return { lista: [...porSociedad.values()], codEmpresa: deLaSociedad?.codEmpresa ?? (conexion ? conexion.codEmpresa : null), conexion }
}

/**
 * El cliente de ERP10 de una sociedad: solo para leer, salvo `escribir` (X10b). Sin conexión, null.
 * X38 · Vale para cualquier sociedad de la cuenta con su código de empresa de ERP10 en Ajustes (la salida a ERP10), no solo
 * para las que tenían conexión propia: las claves son las de la cuenta, y el NIF se comprueba igual al entrar. El token se
 * guarda en la conexión de la sociedad si la tiene; si no, vale para esta llamada.
 */
export async function clienteErp10(srv: Srv, accountId: string, companyId: string, o: { fetch?: typeof fetch; escribir?: boolean; /** SOC5 · Lo pide una persona: no se espera. */ insistir?: boolean } = {}): Promise<{ cliente: ClienteErp10; conexion: ConexionErp10 } | null> {
  const cuenta = await conexionDeLaCuenta(srv, accountId)
  if (!cuenta) return null
  const [conexiones, salidas] = await Promise.all([sociedadesConectadas(srv, accountId), sociedadesConSalida(srv, accountId)])
  const { lista: deLaLista, codEmpresa, conexion } = listaYCodigo(conexiones, salidas, companyId)
  if (codEmpresa === null) return null
  if (!codEmpresa) throw new FrenoErp10(FRASES.sinCodigo)
  const esta: ConexionErp10 = { id: conexion?.id ?? '', companyId, codEmpresa, status: conexion?.status ?? 'connected' }
  const { data: s, error } = await srv.rpc('connector_secret_read', { p_account_connector_id: cuenta.id })
  if (error || !s) throw new FrenoErp10('Faltan las claves de ERP10: escríbelas en la pantalla del conector')
  const sec = ((s as { secrets?: Record<string, string> }).secrets ?? {}) as Record<string, string>
  const cfg = { ...cuenta.config, ...((s as { config?: Record<string, unknown> }).config ?? {}) }
  if (!sec.client_id || !sec.client_secret || !sec.username || !sec.password) throw new FrenoErp10('Faltan las claves de ERP10: escríbelas en la pantalla del conector')
  // El token va con el código de la empresa que abrió (tokenConLaEmpresa): al cambiar el código, uno guardado no vale.
  const almacen: AlmacenToken = esta.id ? {
    leer: async () => {
      const { data } = await srv.rpc('connector_token_read', { p_account_connector_id: esta.id })
      const t = data as { token: string; expires_at: string } | null
      return t ? { token: t.token, expiresAt: t.expires_at } : null
    },
    guardar: async (token, expiresAt) => { await srv.rpc('connector_token_save', { p_account_connector_id: esta.id, p_token: token, p_expires_at: expiresAt }) },
    caida: async (motivo) => {
      await srv.rpc('connector_mark_down', { p_account_connector_id: esta.id, p_error: motivo })
      if (motivo === FRASES.claves) await avisarQueNoRenueva(srv, accountId)
    },
    renovacionNegada: async (motivo) => {
      const { error: e } = await srv.from('account_connector').update({ last_error: `${RENOVACION_NEGADA}: ${motivo}`.slice(0, 500), updated_at: new Date().toISOString() }).eq('id', esta.id)
      if (e) console.warn(`erp10 · no se ha podido apuntar la renovación negada: ${e.message}`)
      await avisarQueNoRenueva(srv, accountId)
    },
    // Una persona que pulsa «Probar» siempre pregunta a ERP10.
    ...(o.insistir ? {} : { noInsistir: async () => {
      const { data } = await srv.from('account_connector').select('id, last_error, updated_at, connector!inner(code)')
        .eq('account_id', accountId).eq('scope', 'company').eq('connector.code', CODIGO_CONECTOR)
      return hayQueEsperar((data ?? []) as FalloDeConexion[], esta.id, Date.now())
    } }),
  } : { leer: async () => null, guardar: async () => {}, caida: async () => {} }
  const cliente = new ClienteErp10({
    base: String(cfg.base_url ?? BASE_POR_DEFECTO), nombreBd: String(cfg.nombre_bd ?? ''),
    claves: { client_id: sec.client_id, client_secret: sec.client_secret, username: sec.username, password: sec.password, grant_type: sec.grant_type },
    lista: deLaLista, codEmpresa: esta.codEmpresa, almacen, fetch: o.fetch, pausaMs: 100, escribir: o.escribir === true,
  })
  return { cliente, conexion: esta }
}

/**
 * ALT3 · El cliente de ERP10 para una empresa que AÚN NO está en Sumied (modo alta de ClienteErp10): entra con las claves de la
 * cuenta del despacho en el código dado, toma su CIF de /api/parametros y solo permite GET. Sin conexión de la cuenta, null.
 */
export async function clienteErp10Alta(srv: Srv, accountId: string, codigo: string, o: { fetch?: typeof fetch } = {}): Promise<ClienteErp10 | null> {
  const cuenta = await conexionDeLaCuenta(srv, accountId)
  if (!cuenta) return null
  const { data: s, error } = await srv.rpc('connector_secret_read', { p_account_connector_id: cuenta.id })
  if (error || !s) throw new FrenoErp10('Faltan las claves de ERP10: escríbelas en la pantalla del conector')
  const sec = ((s as { secrets?: Record<string, string> }).secrets ?? {}) as Record<string, string>
  const cfg = { ...cuenta.config, ...((s as { config?: Record<string, unknown> }).config ?? {}) }
  if (!sec.client_id || !sec.client_secret || !sec.username || !sec.password) throw new FrenoErp10('Faltan las claves de ERP10: escríbelas en la pantalla del conector')
  return new ClienteErp10({
    base: String(cfg.base_url ?? BASE_POR_DEFECTO), nombreBd: String(cfg.nombre_bd ?? ''),
    claves: { client_id: sec.client_id, client_secret: sec.client_secret, username: sec.username, password: sec.password, grant_type: sec.grant_type },
    lista: [], codEmpresa: codigo, alta: true, almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, fetch: o.fetch, pausaMs: 100,
  })
}
