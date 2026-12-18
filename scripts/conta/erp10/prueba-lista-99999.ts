// scripts/conta/erp10/prueba-lista-99999.ts
//
// LISTA (18/12) · Qué autónomos en estimación tiene el despacho en ERP10, para elegir 2–3 que pasar a Sumied.
// SOLO LECTURA. El repositorio es público: NUNCA sale un nombre, un NIF ni un importe; solo códigos de empresa, recuentos
// y valores de campos de clasificación (porcentajes, tipos, claves).
//   ERP10_PRUEBAS='{…}' [EJERCICIO=2026] npx tsx scripts/conta/erp10/prueba-lista-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { ClienteDiezErp } from '../../../supabase/functions/_shared/erp10Empresas.ts'

const BASE = 'https://apicon.diezsoftware.com'
const EJ = Number(process.env.EJERCICIO || new Date().getUTCFullYear())
const sal = (clave: string, valor: number | boolean | string) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : valor}`)
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { sal(`secreto.falta.${c}`, 1); process.exit(1) }
const claves = { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password }

let bien = true
try {
  const sw = (await (await fetch(`${BASE}/swagger/docs/v1`)).json()) as { paths?: Record<string, Record<string, unknown>> }
  for (const r of Object.keys(sw.paths ?? {})) if (/empres|compan|cliente|tercer/i.test(r)) for (const m of Object.keys(sw.paths![r])) sal(`ruta.${m}.${r.replace(/[^A-Za-z0-9/{}]/g, '').replace(/\//g, '.')}`, 1)
} catch { sal('swagger.fallo', 1) }
const d = new ClienteDiezErp({
  claves,
  fetch: async (url, init) => { const r = await fetch(url, init); return { status: r.status, text: () => r.text() } },
})
let candidatas: string[] = []
try {
  const { empresas, total } = await d.lista()
  sal('lista.total', total ?? empresas.length)
  sal('lista.leidas', empresas.length)
  const cuenta = (f: (e: (typeof empresas)[number]) => string) => {
    const m = new Map<string, number>()
    for (const e of empresas) m.set(f(e), (m.get(f(e)) ?? 0) + 1)
    return [...m.entries()].map(([a, b]) => `${a}=${b}`).join(',')
  }
  sal('lista.por_contabilidad', cuenta((e) => `${e.contabilidad ?? 'ninguna'}${e.baja ? '+baja' : ''}`))
  sal('lista.por_facturacion', cuenta((e) => (e.facturacion ? (e.facturacionServicios ? 'servicios' : 'comercial') : 'no')))
  candidatas = empresas.filter((e) => e.contabilidad === 'directa' && !e.baja).map((e) => e.codigo)
  sal('lista.directa_sin_baja', candidatas.length)
  sal('lista.codigos_directa', candidatas.join(','))
} catch (err) {
  sal('lista.fallo', 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('lista.fallo.http', st); bien = false
}

const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const CLASIF = /iva|retenc|recarg|tipofactura|clave340|actividad|no303|tipogasto|moneda/i
const MAX = Number(process.env.MAX_EMPRESAS || 40)
for (const cod of candidatas.slice(0, MAX)) {
  const l = new ClienteErp10({
    base: BASE, nombreBd: k.nombre_bd, claves,
    lista: [{ companyId: 'x', codEmpresa: cod, nif: 'B00000000', pruebas: true }], codEmpresa: cod,
    almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: false, pausaMs: 100,
  })
  try {
    await l.asegurarToken()
    for (const [lib, ruta] of [['e', '/api/facturasestimaciones/emitidas'], ['r', '/api/facturasestimaciones/recibidas'], ['oi', '/api/otros/ingresos'], ['og', '/api/otros/gastos']] as const) {
      let filas: Record<string, unknown>[] = []
      for (let intento = 0; intento < 3; intento++) {
        try { filas = await l.todas<Record<string, unknown>>(`${ruta}?$filter=${encodeURIComponent(`Ejercicio eq ${EJ}`)}`); break } catch (err) { if (intento === 2) throw err }
      }
      sal(`c${cod}.${lib}.n`, filas.length)
      if (!filas.length) continue
      const campos = [...new Set(filas.flatMap((f) => Object.keys(f)))].sort()
      for (const c of campos) {
        if (!CLASIF.test(c)) continue
        const vals = new Map<string, number>()
        for (const f of filas) { const v = f[c]; if (v === null || v === undefined || v === '') continue; const t = typeof v === 'number' || typeof v === 'boolean' ? String(v) : String(v).length <= 12 && /^[\d.,-]+$/.test(String(v)) ? String(v) : null; if (t === null) { vals.set('otro', (vals.get('otro') ?? 0) + 1); continue } vals.set(t, (vals.get(t) ?? 0) + 1) }
        if (vals.size && vals.size <= 12) sal(`c${cod}.${lib}.${quitar(c).slice(0, 24)}`, [...vals.entries()].sort().map(([a, b]) => `${a}x${b}`).join('|'))
        else if (vals.size) sal(`c${cod}.${lib}.${quitar(c).slice(0, 24)}.distintos`, vals.size)
      }
    }
  } catch (err) {
    sal(`c${cod}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`c${cod}.fallo.http`, st); bien = false
  }
}
process.exit(bien ? 0 : 1)
