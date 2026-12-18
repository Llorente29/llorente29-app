// scripts/conta/erp10/prueba-lista-99999.ts
//
// LISTA (18/12) · Qué autónomos en estimación tiene el despacho en ERP10, para elegir 2–3 que pasar a Sumied.
// SOLO LECTURA. El repositorio es público: NUNCA sale un nombre, un NIF ni un importe; solo códigos de empresa, recuentos
// y valores de campos de clasificación (porcentajes, tipos, claves).
//   ERP10_PRUEBAS='{…}' [EJERCICIO=2026] npx tsx scripts/conta/erp10/prueba-lista-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const EJ = Number(process.env.EJERCICIO || new Date().getUTCFullYear())
const sal = (clave: string, valor: number | boolean | string) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : valor}`)
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { sal(`secreto.falta.${c}`, 1); process.exit(1) }
const claves = { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password }

let bien = true
// apiCON no tiene lista de empresas y las claves del despacho (apierp) no están en esta prueba: se recorre un rango de
// códigos (LEER_EMPRESA = «desde-hasta») y se anotan los que tienen emitidas de estimación en el ejercicio.
const [DESDE, HASTA] = String(process.env.LEER_EMPRESA || '').split('-').map(Number)
if (!(DESDE >= 1 && HASTA >= DESDE && HASTA - DESDE <= 800)) { sal('rango.invalido', 1); process.exit(1) }
const mk = (cod: string) => new ClienteErp10({
  base: BASE, nombreBd: k.nombre_bd, claves,
  lista: [{ companyId: 'x', codEmpresa: cod, nif: 'B00000000', pruebas: true }], codEmpresa: cod,
  almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: false, pausaMs: 50,
})
const candidatas: string[] = []
const estados = new Map<string, number>()
const dados = String(process.env.LEER_NIF || '').split(',').filter((x) => /^\d{1,6}$/.test(x))
const codigos = dados.length ? dados : Array.from({ length: HASTA - DESDE + 1 }, (_, i) => String(DESDE + i))
let cursor = 0
const LIMITE = Date.now() + 7 * 60_000
let hechos = 0
await Promise.all(Array.from({ length: 6 }, async () => {
  while (cursor < codigos.length && Date.now() < LIMITE) {
    const cod = codigos[cursor++]
    let est = 'x'
    for (let intento = 0; intento < 1; intento++) {
      try {
        const filas = await mk(cod).todas<Record<string, unknown>>(`/api/facturasestimaciones/emitidas?$filter=${encodeURIComponent(`Ejercicio eq ${EJ}`)}`)
        est = filas.length > 0 ? 'con' : 'vacia'; if (filas.length) { candidatas.push(cod); sal(`hay.${cod}.emitidas`, filas.length) }
        break
      } catch (err) { est = `http${(err as { status?: number })?.status ?? 'err'}` }
    }
    hechos++
    estados.set(est, (estados.get(est) ?? 0) + 1)
  }
}))
sal('rango', `${DESDE}-${HASTA}`)
sal('recorridos', hechos)
sal('siguiente_cursor', DESDE + cursor)
sal('estados', [...estados.entries()].map(([a, c]) => `${a}=${c}`).join(','))
candidatas.sort((a, c) => Number(a) - Number(c))
sal('candidatas', candidatas.join(','))

const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const CLASIF = /iva|retenc|recarg|tipofactura|clave340|actividad|no303|tipogasto|moneda/i
const MAX = Number(process.env.MAX_EMPRESAS || 40)
for (const cod of candidatas.slice(0, MAX)) {
  const l = mk(cod)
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
        if (vals.size && vals.size <= 12) for (const [a, b] of [...vals.entries()].sort()) sal(`c${cod}.${lib}.${quitar(c).slice(0, 24)}.v${a.replace(/[^0-9]/g, 'p')}`, b)
        else if (vals.size) sal(`c${cod}.${lib}.${quitar(c).slice(0, 24)}.distintos`, vals.size)
      }
    }
  } catch (err) {
    sal(`c${cod}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`c${cod}.fallo.http`, st); bien = false
  }
}
process.exit(bien ? 0 : 1)
