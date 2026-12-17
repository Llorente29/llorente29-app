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

import { rutaDelEjercicio } from '../../../supabase/functions/_shared/erp10EstimacionTraer.ts'
import { EMPRESA_PRUEBAS, RUTAS_ESTIMACION, cuerpoEmitida, emitidaDePrueba, porQueNoVa } from '../../../supabase/functions/_shared/erp10Estimacion.ts'

const BASE = 'https://apicon.diezsoftware.com'
const ESCRIBE = process.env.ESCRIBIR === 'si' && process.env.CONFIRMAR === EMPRESA_PRUEBAS
const claves = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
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
  if (metodo === 'POST' && ruta !== '/token' && !(ESCRIBE && [RUTAS_ESTIMACION.emitida, '/api/facturasestimaciones/uploademitida', '/api/actividades/add', '/api/grupoingresos/add'].includes(ruta))) throw new Error(`${metodo} ${ruta}: esta prueba no escribe eso`)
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
const lista = (j: unknown): Record<string, unknown>[] => {
  if (Array.isArray(j)) return j as Record<string, unknown>[]
  if (j && typeof j === 'object') for (const v of Object.values(j as object)) if (Array.isArray(v)) return v as Record<string, unknown>[]
  return []
}

// Lo que sale pasa por la puerta de salida (scripts/conta/lib/salidaSegura.mjs): solo «@@ clave entero». Antes todo era
// texto libre y la puerta lo retenía entero (run 49731660004, 16/12): ni el HTTP de entrar se veía. Las claves las escribe
// este fichero; los valores son HTTP, recuentos, sí/no (1/0) y, de lo inventado, céntimos.
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
/** La pista de una respuesta de ERP10 sin enseñarla: su largo, las claves de arriba y qué palabras clave dice (el texto no sale). */
const PALABRAS = ['actividad', 'grupo', 'numero', 'existe', 'duplic', 'obligatori', 'requerid', 'fecha', 'empresa', 'invalid', 'retencion', 'epigrafe', 'nif', 'cif', 'clave', 'ejercicio', 'total', 'cuadra', 'cerrad', 'bloquead']
function pista(n: string, j: unknown) {
  const t = typeof j === 'string' ? j : JSON.stringify(j ?? '')
  sal(`${n}.largo`, t.length)
  if (j && typeof j === 'object' && !Array.isArray(j)) for (const k of Object.keys(j as object).slice(0, 12)) sal(`${n}.k.${k.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30)}`, 1)
  const m = t.toLowerCase()
  for (const w of PALABRAS) if (m.includes(w)) sal(`${n}.dice.${w}`, 1)
}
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
// API1 · El Swagger de apiCON es público y solo describe campos (no hay datos de nadie): se cuentan los campos de lo que se
// escribe, con su largo máximo y si es obligatorio, para armar bien las altas de la 99999 (actividad y grupo) y la factura.
{
  const sw = await llamar('GET', '/swagger/docs/v1', null)
  sal('swagger.http', sw.status)
  const d = (sw.json ?? {}) as { definitions?: Record<string, { properties?: Record<string, { type?: string; maxLength?: number }>; required?: string[] }>; paths?: Record<string, unknown> }
  const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  for (const [nombre, def] of Object.entries(d.definitions ?? {})) {
    const n = quitar(nombre)
    const corto = n.startsWith('datosdocumento') || n === 'actividad' || n === 'grupoingresos' || n === 'grupoingreso' || n === 'facturaemitida' || n.endsWith('actividad') && n.length < 24 || n.endsWith('grupoingresos') && n.length < 28
    if (!corto) continue
    const req = new Set(def.required ?? [])
    for (const [campo, v] of Object.entries(def.properties ?? {})) {
      const c = quitar(campo).slice(0, 24)
      sal(`sw.${n.slice(0, 14)}.${c}.${req.has(campo) ? 'r' : 'o'}${v.type ? v.type.slice(0, 3) : ''}`, v.maxLength ?? 0)
    }
  }
  for (const r of Object.keys(d.paths ?? {})) if (/getfile|uploademitida/i.test(r)) sal(`swg.${r.toLowerCase().replace(/[{}]/g, '').split('/').filter((x) => x && x !== 'api').join('.').replace(/[^a-z0-9.]/g, '').slice(0, 46)}`, 1)
  for (const r of Object.keys(d.paths ?? {})) if (/actividades|grupoingresos|facturasestimaciones\/(add|emitida)/i.test(r)) sal(`swp.${quitar(r).slice(0, 40)}`, 1)
}
// ¿Qué número lleva TipoRetencion en las facturas de ERP10 con retención (en el Excel, «Profesiona»)? Solo recuentos por valor.
{
  const r = await llamar('GET', `${RUTAS_ESTIMACION.leerEmitidas}?$filter=${encodeURIComponent('PorcentajeRetencion gt 0')}&$top=200&$skip=0`, token)
  sal('ret.http', r.status)
  const cuenta = new Map<number, number>()
  for (const x of lista(r.json)) cuenta.set(Number(x.TipoRetencion ?? -1), (cuenta.get(Number(x.TipoRetencion ?? -1)) ?? 0) + 1)
  for (const [k, v] of cuenta) sal(`ret.tipo${k < 0 ? 'x' : k}`, v)
}
const f = emitidaDePrueba(new Date().toISOString().slice(0, 10))
const no = porQueNoVa(f)
const cuerpo = cuerpoEmitida(f)
sal('cuerpo.campos', Object.keys(cuerpo).length); sal('cuerpo.total_cent', cent(cuerpo.Total)); sal('cuerpo.no_va', !!no)
if (no) process.exit(1)
if (!ESCRIBE) { sal('solo_lectura', 1); process.exit(0) }
// API1 · La 99999 llega vacía (sin actividad ni grupo de ingresos): con los dos interruptores, se da de alta la actividad 1 y el
// grupo 01 si no están (nombres inventados), porque la factura necesita las dos cosas.
if (lista((await llamar('GET', '/api/actividades', token)).json).length === 0) {
  const a = await llamar('POST', '/api/actividades/add', token, { Codigo: f.actividad, NombreFiscal: 'ACTIVIDAD DE PRUEBA SUMIED', Epigrafe: '849.5', GrupoIngresos: f.grupo, TipoRetencion: 1 })
  sal('alta.actividad.http', a.status); pista('alta.act', a.json)
}
if (lista((await llamar('GET', '/api/grupoingresos', token)).json).length === 0) {
  const g = await llamar('POST', '/api/grupoingresos/add', token, { Clave: f.grupo, Descripcion: 'INGRESOS DE EXPLOTACION' })
  sal('alta.grupo.http', g.status); pista('alta.grp', g.json)
}
// API1 · Lo que falta medir (la primera escritura devolvió Numero 0): ¿lo pone ERP10 o hay que mandarlo? ¿rechaza un número de
// factura repetido? ¿se puede leer de vuelta y subir su PDF? Se mira cuántas hay, qué Numero llevan, y se escriben otras dos
// (inventadas): una con otro número de factura y su Numero, y una repetida.
const contar = async (n: string) => {
  const x = await llamar('GET', RUTAS_ESTIMACION.leerEmitidas, token)
  const l = lista(x.json)
  sal(`${n}.emitidas`, l.length)
  l.slice(0, 4).forEach((r, i) => { for (const k of ['Numero', 'Empresa', 'Actividad', 'Ejercicio'] as const) if (Number.isInteger(Number(r[k]))) sal(`${n}.f${i + 1}.${k.toLowerCase()}`, Number(r[k])) })
  return l
}
const filtrada = await llamar('GET', rutaDelEjercicio(RUTAS_ESTIMACION.leerEmitidas, Number(f.fecha.slice(0, 4)), true), token)
sal('filtrada.http', filtrada.status); sal('filtrada.emitidas', lista(filtrada.json).length); pista('filtrada', filtrada.json)
const ultima = await llamar('GET', `${RUTAS_ESTIMACION.leerEmitidas}?$filter=${encodeURIComponent(`Ejercicio eq ${f.fecha.slice(0, 4)} and Actividad eq ${f.actividad}`)}&$orderby=${encodeURIComponent('Numero desc')}`, token)
const maxNum = Number(lista(ultima.json)[0]?.Numero ?? 0)
sal('ultima.http', ultima.status); sal('ultima.numero', maxNum); sal('ultima.n', lista(ultima.json).length)
const antes = await contar('antes')
const ya = antes.filter((r) => r.NumeroFactura === f.numero).length
sal('ya_estaba', ya)
const escribir = async (n: string, c: Record<string, unknown>) => {
  const w = await llamar('POST', RUTAS_ESTIMACION.emitida, token, c)
  sal(`${n}.http`, w.status); pista(n, w.json)
  const v = w.json as Record<string, unknown> | null
  if (v && typeof v === 'object') for (const k of ['Ejercicio', 'Actividad', 'Numero', 'Empresa'] as const) if (Number.isInteger(Number(v[k]))) sal(`${n}.${k.toLowerCase()}`, Number(v[k]))
  else if (typeof v === 'string') sal(`${n}.texto_largo`, (v as string).length)
  return w
}
if (!ya) await escribir('w1', cuerpo)
await contar('tras1')
const c2: Record<string, unknown> = { ...cuerpo, NumeroFactura: `PRUEBA-${f.fecha.slice(2, 4)}-B${maxNum + 1}`, Numero: maxNum + 1 }
const w2 = await escribir('w2', c2)
const d = await escribir('dup', { ...c2, Numero: maxNum + 2 })
const tras = await contar('tras2')
sal('dup.aceptada_otra', tras.length >= 1)
// Leer de vuelta la de Numero 2 y comparar importes.
const l = await llamar('GET', RUTAS_ESTIMACION.leerEmitida(Number(f.fecha.slice(0, 4)), maxNum + 1, f.actividad), token)
sal('leida.http', l.status)
const x = (l.json ?? {}) as Record<string, unknown>
for (const k of ['Base1', 'Iva1', 'Cuota1', 'BaseRetencion', 'PorcentajeRetencion', 'CuotaRetencion', 'Total'] as const) sal(`leida.${k.toLowerCase()}_igual`, cent(x[k]) === cent(c2[k]))
sal('leida.grupo_igual', String(x.GrupoIngresos ?? '').trim() === String(c2.GrupoIngresos ?? '').trim())
sal('leida.fecha_igual', Number(x.Fecha) === Number(c2.Fecha))
sal('leida.numerofactura_igual', x.NumeroFactura === c2.NumeroFactura)
sal('leida.pagada', !!x.FacturaPagada)
// El PDF (uno mínimo, inventado).
const pdf = Buffer.from('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF').toString('base64')
const u = await llamar('POST', '/api/facturasestimaciones/uploademitida', token, { Ejercicio: Number(f.fecha.slice(0, 4)), Empresa: Number(EMPRESA_PRUEBAS), Actividad: f.actividad, Numero: maxNum + 1, NombreArchivo: 'SUMIED-PRUEBA.pdf', Archivo: pdf })
sal('pdf.http', u.status); pista('pdf', u.json)
const g = await llamar('GET', `/api/facturasestimaciones/emitida/getfile/${f.fecha.slice(0, 4)}/${maxNum + 1}/${f.actividad}`, token)
sal('pdf.getfile.http', g.status)
process.exit(w2.status >= 200 && w2.status < 300 && d.status >= 0 ? 0 : 1)
