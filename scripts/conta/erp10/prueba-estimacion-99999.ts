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
const claves = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const k of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!claves[k]) { console.log(`Falta «${k}» en el secreto ERP10_PRUEBAS.`); process.exit(1) }

async function llamar(metodo: 'GET' | 'POST', ruta: string, token: string | null, cuerpo?: unknown, form?: Record<string, string>) {
  if (metodo === 'POST' && ruta !== '/token' && !(ESCRIBE && ruta === RUTAS_ESTIMACION.emitida)) throw new Error(`${metodo} ${ruta}: esta prueba no escribe eso`)
  const cab: Record<string, string> = { accept: 'application/json' }
  if (token) cab.authorization = `Bearer ${token}`
  let body: string | undefined
  if (form) { cab['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString() }
  else if (cuerpo !== undefined) { cab['content-type'] = 'application/json'; body = JSON.stringify(cuerpo) }
  const r = await fetch(BASE + ruta, { method: metodo, headers: cab, body, redirect: 'manual', signal: AbortSignal.timeout(90_000) })
  const txt = await r.text()
  let json: unknown = txt
  try { json = txt ? JSON.parse(txt) : null } catch { /* texto */ }
  return { status: r.status, json }
}
const lista = (j: unknown): Record<string, unknown>[] => (Array.isArray(j) ? j : Array.isArray((j as { Items?: unknown })?.Items) ? (j as { Items: Record<string, unknown>[] }).Items : Array.isArray((j as { items?: unknown })?.items) ? (j as { items: Record<string, unknown>[] }).items : [])

const t = await llamar('POST', '/token', null, undefined, { grant_type: 'password', client_id: claves.client_id, client_secret: claves.client_secret, username: claves.username, password: claves.password, nombre_bd: claves.nombre_bd, cod_empresa: EMPRESA_PRUEBAS })
const token = (t.json as { access_token?: string })?.access_token
console.log(`## ERP10 · prueba de estimación en la empresa ${EMPRESA_PRUEBAS}\n\n- Entrar: HTTP ${t.status}${token ? ' (con token)' : ' (sin token)'}`)
if (!token) process.exit(1)
const p = await llamar('GET', '/api/parametros', token)
console.log(`- /api/parametros: HTTP ${p.status} · la empresa abierta ${(p.json as { CIF?: string })?.CIF ? 'dice su N.I.F.' : 'no dice N.I.F.'}`)
for (const [n, r] of [['actividades', '/api/actividades'], ['grupos de ingresos', '/api/grupoingresos'], ['grupos de gastos', '/api/grupogastos'], ['emitidas', RUTAS_ESTIMACION.leerEmitidas]] as const) {
  const x = await llamar('GET', r, token)
  console.log(`- ${n}: HTTP ${x.status} · ${lista(x.json).length} en la primera página`)
}
const f = emitidaDePrueba(new Date().toISOString().slice(0, 10))
const no = porQueNoVa(f)
const cuerpo = cuerpoEmitida(f)
console.log(`\n### Lo que se manda (inventado)\n\n\`\`\`json\n${JSON.stringify(cuerpo, null, 1)}\n\`\`\``)
if (no) { console.log(`\nNo va: ${no}`); process.exit(1) }
if (!ESCRIBE) { console.log('\nSOLO LECTURA: no se ha escrito nada (falta «escribir=si» y «confirmar=99999»).'); process.exit(0) }
const ya = await llamar('GET', `${RUTAS_ESTIMACION.leerEmitidas}?$filter=${encodeURIComponent(`NumeroFactura eq '${f.numero}'`)}`, token)
if (lista(ya.json).length) { console.log(`\nYa está en la ${EMPRESA_PRUEBAS} (${lista(ya.json).length}): no se manda otra.`); process.exit(0) }
const w = await llamar('POST', RUTAS_ESTIMACION.emitida, token, cuerpo)
const vuelta = w.json as Record<string, unknown> | null
console.log(`\n### Escrita\n\n- POST ${RUTAS_ESTIMACION.emitida}: HTTP ${w.status}`)
if (vuelta && typeof vuelta === 'object') {
  console.log(`- ERP10 devuelve: Ejercicio ${vuelta.Ejercicio}, Actividad ${vuelta.Actividad}, Numero ${vuelta.Numero}, NumeroFactura ${vuelta.NumeroFactura}, GrupoIngresos ${vuelta.GrupoIngresos}, Total ${vuelta.Total}, TipoRetencion ${vuelta.TipoRetencion}`)
  if (vuelta.Numero && vuelta.Actividad) {
    const l = await llamar('GET', RUTAS_ESTIMACION.leerEmitida(Number(vuelta.Ejercicio), Number(vuelta.Numero), Number(vuelta.Actividad)), token)
    const x = l.json as Record<string, unknown> | null
    console.log(`- Leída de vuelta: HTTP ${l.status} · Base1 ${x?.Base1} Iva1 ${x?.Iva1} Cuota1 ${x?.Cuota1} · retención ${x?.BaseRetencion}/${x?.PorcentajeRetencion}/${x?.CuotaRetencion} · Total ${x?.Total} · Grupo ${x?.GrupoIngresos}`)
  }
} else console.log(`- ERP10 contesta: ${String(w.json).slice(0, 300)}`)
process.exit(w.status >= 200 && w.status < 300 ? 0 : 1)
