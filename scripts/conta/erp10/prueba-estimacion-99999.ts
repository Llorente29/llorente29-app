// scripts/conta/erp10/prueba-estimacion-99999.ts
//
// AUT1 · ¿Se pueden subir a ERP10 sin Excel las facturas de un autónomo en estimación? La prueba, SOLO en la EMPRESA DE
// PRUEBAS del despacho (código 99999), con UNA factura emitida inventada de 1,00 € de base (supabase/functions/_shared/
// erp10Estimacion.ts: emitidaDePrueba y cuerpoEmitida). La lanza a mano quien coordina, con el OK de Julio
// (.github/workflows/erp10-prueba-estimacion.yml). Sin «escribir=si» y «confirmar=99999», SOLO LEE: entra, cuenta las
// actividades, los grupos y las emitidas de la empresa de pruebas, y enseña el cuerpo que se mandaría.
//
// Frenos:
//   · el código de empresa es 99999 y lo fija este fichero, no el secreto;
//   · solo GET, POST /token y, con los dos interruptores, UNA ruta de escritura: POST /api/facturasestimaciones/add/emitida;
//   · antes de escribir, busca la factura por su número entre las emitidas: si ya está, no manda otra;
//   · ni nombres, ni NIF, ni importes de la empresa salen en el registro (solo recuentos y lo que manda Sumied, inventado).
//
//   ERP10_PRUEBAS='{"client_id":…,"client_secret":…,"username":…,"password":…,"nombre_bd":…}' ESCRIBIR=no npx tsx scripts/conta/erp10/prueba-estimacion-99999.ts

import { EMPRESA_PRUEBAS, RUTAS_ESTIMACION, cuerpoEmitida, emitidaDePrueba, porQueNoVa } from '../../../supabase/functions/_shared/erp10Estimacion.ts'

const BASE = 'https://apicon.diezsoftware.com'
const ESCRIBE = process.env.ESCRIBIR === 'si' && process.env.CONFIRMAR === EMPRESA_PRUEBAS
// Las claves, por orden (Julio, 16/12: «algo que ya funciona no se repite»): las de la conexión de ERP10 que ya usa
// Sumied para esa cuenta (account_connector con su nombre_bd en la config y sus claves en el Vault, leídas con la clave
// de servicio: connector_secret_read es solo de service_role), y solo si no hay, el secreto ERP10_PRUEBAS de reserva.
async function clavesDeLaConexion(): Promise<Record<string, string> | null> {
  const url = process.env.SB_URL, key = process.env.SB_KEY, cuenta = process.env.CUENTA
  if (!url || !key || !cuenta) { console.log(`@@ claves.conexion.falta_entorno ${(url ? 0 : 1) + (key ? 0 : 2) + (cuenta ? 0 : 4)}`); return null }
  const cab = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }
  try {
    const rc = await fetch(`${url}/rest/v1/connector?code=eq.erp10&select=id`, { headers: cab })
    console.log(`@@ claves.conexion.connector_http ${rc.status}`)
    const c = await rc.json() as { id: string }[]
    if (!Array.isArray(c) || c.length !== 1) return null
    const filas = await fetch(`${url}/rest/v1/account_connector?account_id=eq.${encodeURIComponent(cuenta)}&connector_id=eq.${c[0].id}&select=id,config`, { headers: cab }).then((r) => r.json()) as { id: string; config: Record<string, unknown> | null }[]
    const con = Array.isArray(filas) ? filas.filter((f) => String(f.config?.nombre_bd ?? '').trim()) : []
    console.log(`@@ claves.conexion.filas ${Array.isArray(filas) ? filas.length : -1}`); console.log(`@@ claves.conexion.con_base ${con.length}`)
    if (con.length !== 1) return null
    const s = await fetch(`${url}/rest/v1/rpc/connector_secret_read`, { method: 'POST', headers: cab, body: JSON.stringify({ p_account_connector_id: con[0].id }) }).then((r) => r.json()) as { secrets?: Record<string, string> } | null
    const sec = s?.secrets ?? {}
    return { client_id: sec.client_id, client_secret: sec.client_secret, username: sec.username, password: sec.password, nombre_bd: String(con[0].config?.nombre_bd).trim() }
  } catch { console.log('@@ claves.conexion.excepcion 1'); return null }
}
const deLaConexion = await clavesDeLaConexion()
const claves = (deLaConexion ?? JSON.parse(process.env.ERP10_PRUEBAS || '{}')) as Record<string, string>
console.log(`@@ claves.de_la_conexion ${deLaConexion ? 1 : 0}`)
for (const k of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!claves[k]) { console.log(`@@ secreto.falta.${k} 1`); process.exit(1) }

// Para comparar el secreto con las claves del conector de Sumied sin enseñarlas: el largo de cada una, si lleva espacios
// alrededor, y una huella corta (16 hex de SHA-256) del client_id, que no es la contraseña (16/12, invalid_clientId).
{
  const { createHash } = await import('node:crypto')
  for (const k of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) {
    console.log(`@@ secreto.${k}.largo ${String(claves[k]).length}`)
    console.log(`@@ secreto.${k}.con_espacios ${String(claves[k]) !== String(claves[k]).trim() ? 1 : 0}`)
  }
  console.log(`@@ secreto.client_id.huella ${createHash('sha256').update(String(claves.client_id)).digest('hex').slice(0, 16)}`)
  // El client_secret es largo y al azar (64): su huella corta no lo descubre. La del password (6) sí: esa no sale.
  console.log(`@@ secreto.client_secret.huella ${createHash('sha256').update(String(claves.client_secret)).digest('hex').slice(0, 16)}`)
}

async function llamar(metodo: 'GET' | 'POST', ruta: string, token: string | null, cuerpo?: unknown, form?: Record<string, string>) {
  if (metodo === 'POST' && ruta !== '/token' && !(ESCRIBE && ruta === RUTAS_ESTIMACION.emitida)) throw new Error(`${metodo} ${ruta}: esta prueba no escribe eso`)
  const cab: Record<string, string> = { accept: 'application/json' }
  if (token) cab.authorization = `Bearer ${token}`
  let body: string | undefined
  if (form) { cab['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString() }
  else if (cuerpo !== undefined) { cab['content-type'] = 'application/json'; body = JSON.stringify(cuerpo) }
  // Sin red (o tiempo agotado): HTTP 0, y la traza no sale (la puerta la retendría igual).
  let r: Response
  try { r = await fetch(BASE + ruta, { method: metodo, headers: cab, body, redirect: 'manual', signal: AbortSignal.timeout(90_000) }) } catch { return { status: 0, json: null as unknown } }
  const txt = await r.text()
  let json: unknown = txt
  try { json = txt ? JSON.parse(txt) : null } catch { /* texto */ }
  return { status: r.status, json }
}
const lista = (j: unknown): Record<string, unknown>[] => (Array.isArray(j) ? j : Array.isArray((j as { Items?: unknown })?.Items) ? (j as { Items: Record<string, unknown>[] }).Items : Array.isArray((j as { items?: unknown })?.items) ? (j as { items: Record<string, unknown>[] }).items : [])

// Lo que sale pasa por la puerta de salida (scripts/conta/lib/salidaSegura.mjs): solo «@@ clave entero». Antes todo era
// texto libre y la puerta lo retenía entero (run 49731660004, 16/12): ni el HTTP de entrar se veía. Las claves las escribe
// este fichero; los valores son HTTP, recuentos, sí/no (1/0) y, de lo inventado, céntimos.
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const cent = (x: unknown) => Math.round(Number(x ?? 0) * 100)
/** Los errores de OAuth que se conocen, a una clave fija (el texto de ERP10 no sale). */
const ERRORES_TOKEN = ['invalid_grant', 'invalid_client', 'invalid_clientid', 'unauthorized_client', 'unsupported_grant_type', 'invalid_request']

console.log(`@@ # erp10.estimacion.${EMPRESA_PRUEBAS}`)
const t = await llamar('POST', '/token', null, undefined, { grant_type: 'password', client_id: claves.client_id, client_secret: claves.client_secret, username: claves.username, password: claves.password, nombre_bd: claves.nombre_bd, cod_empresa: EMPRESA_PRUEBAS })
const token = (t.json as { access_token?: string })?.access_token
sal('entrar.http', t.status); sal('entrar.token', !!token)
if (!token) {
  const err = String((t.json as { error?: unknown })?.error ?? '').toLowerCase()
  const conocido = ERRORES_TOKEN.find((e) => e === err)
  sal(conocido ? `entrar.error.${conocido}` : 'entrar.error.otro', 1)
  const desc = String((t.json as { error_description?: unknown })?.error_description ?? (typeof t.json === 'string' ? t.json : '')).toLowerCase()
  for (const [k, palabra] of [['usuario', 'usuario'], ['user', 'user'], ['password', 'password'], ['contrasena', 'contrase'], ['client', 'client'], ['base', 'base'], ['empresa', 'empresa'], ['bloqueado', 'bloque']] as const) if (desc.includes(palabra)) sal(`entrar.dice.${k}`, 1)
  process.exit(1)
}
const p = await llamar('GET', '/api/parametros', token)
sal('parametros.http', p.status); sal('parametros.con_nif', !!(p.json as { CIF?: string })?.CIF)
for (const [n, r] of [['actividades', '/api/actividades'], ['grupos_ingresos', '/api/grupoingresos'], ['grupos_gastos', '/api/grupogastos'], ['emitidas', RUTAS_ESTIMACION.leerEmitidas]] as const) {
  const x = await llamar('GET', r, token)
  sal(`${n}.http`, x.status); sal(`${n}.primera_pagina`, lista(x.json).length)
}
const f = emitidaDePrueba(new Date().toISOString().slice(0, 10))
const no = porQueNoVa(f)
const cuerpo = cuerpoEmitida(f)
sal('cuerpo.campos', Object.keys(cuerpo).length); sal('cuerpo.total_cent', cent(cuerpo.Total)); sal('cuerpo.no_va', !!no)
if (no) process.exit(1)
if (!ESCRIBE) { sal('solo_lectura', 1); process.exit(0) }
const ya = await llamar('GET', `${RUTAS_ESTIMACION.leerEmitidas}?$filter=${encodeURIComponent(`NumeroFactura eq '${f.numero}'`)}`, token)
sal('ya_estaba.http', ya.status); sal('ya_estaba', lista(ya.json).length)
if (lista(ya.json).length) process.exit(0)
const w = await llamar('POST', RUTAS_ESTIMACION.emitida, token, cuerpo)
const vuelta = w.json as Record<string, unknown> | null
sal('escrita.http', w.status)
if (vuelta && typeof vuelta === 'object') {
  for (const k of ['Ejercicio', 'Actividad', 'Numero', 'TipoRetencion'] as const) if (Number.isInteger(Number(vuelta[k]))) sal(`escrita.${k.toLowerCase()}`, Number(vuelta[k]))
  sal('escrita.numero_factura_igual', vuelta.NumeroFactura === cuerpo.NumeroFactura); sal('escrita.total_cent', cent(vuelta.Total))
  if (vuelta.Numero && vuelta.Actividad) {
    const l = await llamar('GET', RUTAS_ESTIMACION.leerEmitida(Number(vuelta.Ejercicio), Number(vuelta.Numero), Number(vuelta.Actividad)), token)
    const x = (l.json ?? {}) as Record<string, unknown>
    sal('leida.http', l.status)
    for (const k of ['Base1', 'Iva1', 'Cuota1', 'BaseRetencion', 'PorcentajeRetencion', 'CuotaRetencion', 'Total'] as const) sal(`leida.${k.toLowerCase()}_igual`, cent(x[k]) === cent(cuerpo[k]))
    sal('leida.grupo_igual', String(x.GrupoIngresos ?? '').trim() === String(cuerpo.GrupoIngresos ?? '').trim())
  }
}
process.exit(w.status >= 200 && w.status < 300 ? 0 : 1)
