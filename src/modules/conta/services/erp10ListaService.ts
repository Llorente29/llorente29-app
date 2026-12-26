// src/modules/conta/services/erp10ListaService.ts
//
// E7b · La conexión «ERP10 del despacho» (la lista de empresas, API DiezERP) de Despacho › Empresas: una por despacho
// (account_connector del conector «erp10_empresas», scope account, en la cuenta del despacho). Las claves van al Vault por
// connector-credentials y no vuelven nunca; «Probar» y «Leer la lista de ERP10 ahora» los hace el servidor
// (conta-erp10-empresas). Aquí nunca hay claves guardadas.

import { supabase } from '@/lib/supabase'
import { hayBase, tabla } from '@/modules/conta/services/bd'
import { getConnectorCredentialsStatus, saveConnectorCredentials } from '@/modules/integrations/services/connectorCredentialsService'

type Fila = Record<string, unknown>
const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x : null)

export const CONECTOR_LISTA = 'erp10_empresas'

/** Las cuatro claves, con lo que dice la pantalla de cada una. */
export const CLAVES_LISTA = [
  ['client_id', 'Identificador de cliente', 'Viene en el correo de Cegid con el acceso a la API.'],
  ['client_secret', 'Clave de cliente', 'Del mismo correo de Cegid.'],
  ['username', 'Usuario de ERP10', 'El usuario del despacho con el que se entra en ERP10.'],
  ['password', 'Contraseña de ese usuario', 'La de ese usuario de ERP10. Se guarda cifrada y no se vuelve a enseñar.'],
] as const
export type ClaveLista = (typeof CLAVES_LISTA)[number][0]

export interface ConexionLista {
  connectorId: string
  /** La conexión del despacho; null si aún no hay. */
  conexionId: string | null
  conClaves: boolean
}

export async function leerConexionLista(despacho: string, conector: string = CONECTOR_LISTA): Promise<ConexionLista> {
  hayBase()
  const { data: con, error: e0 } = await tabla('connector').select('id').eq('code', conector).maybeSingle()
  if (e0) throw new Error(`No se ha podido leer el conector de ERP10: ${e0.message}`)
  if (!con) throw new Error('Esta base no tiene todavía esta conexión con ERP10.')
  const connectorId = String((con as Fila).id)
  const { data: ac, error: e1 } = await tabla('account_connector').select('id').eq('account_id', despacho).eq('connector_id', connectorId).eq('scope', 'account').maybeSingle()
  if (e1) throw new Error(`No se ha podido leer la conexión con ERP10: ${e1.message}`)
  const conexionId = ac ? String((ac as Fila).id) : null
  let conClaves = false
  if (conexionId) {
    const r = await getConnectorCredentialsStatus(conexionId)
    conClaves = r.ok && r.hasCredentials
  }
  return { connectorId, conexionId, conClaves }
}

/** Las cuatro claves, juntas (crea la conexión del despacho si no la hay). */
export async function guardarClavesLista(despacho: string, c: ConexionLista, claves: Record<ClaveLista, string>, quien: string | null): Promise<string> {
  hayBase()
  const limpias = Object.fromEntries(Object.entries(claves).map(([k, v]) => [k, v.trim()])) as Record<ClaveLista, string>
  const escritas = Object.values(limpias).filter(Boolean).length
  if (escritas < 4) throw new Error(escritas === 0 ? 'Escribe las cuatro claves.' : 'Faltan claves: se guardan las cuatro juntas.')
  let id = c.conexionId
  if (!id) {
    const { data, error } = await tabla('account_connector').insert({
      account_id: despacho, connector_id: c.connectorId, scope: 'account', status: 'connecting', config: {}, created_by_name: quien,
    }).select('id').single()
    if (error) throw new Error(`No se han guardado las claves: ${error.message}`)
    id = String((data as Fila).id)
  }
  const r = await saveConnectorCredentials({ accountConnectorId: id, secrets: limpias, config: {} })
  if (!r.ok) throw new Error(`No se han guardado las claves: ${r.error}`)
  return 'Claves guardadas, cifradas. Ahora pulsa «Probar».'
}

async function invocar(body: Fila): Promise<Fila> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-erp10-empresas', { body })
  if (!error) return (data ?? {}) as Fila
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  throw new Error(str(cuerpo?.error) ?? (ctx?.status === 404 ? 'Leer la lista de ERP10 aún no está publicado en este entorno.' : `No se ha podido hablar con ERP10: ${error.message}`))
}

/** «Probar»: la frase (el código del despacho y cuántas empresas tiene la lista). */
export async function probarLista(despacho: string): Promise<string> {
  const r = await invocar({ despacho, accion: 'probar' })
  return str(r.frase) ?? 'Conectada con ERP10.'
}

/** «Leer la lista de ERP10 ahora»: lo que ha pasado, en palabras. */
export async function leerListaErp10(despacho: string): Promise<string> {
  const r = await invocar({ despacho, accion: 'leer' })
  return str(r.frase) ?? 'Lista leída de ERP10.'
}
