// scripts/conta/erp10/prueba-sal40-99999.ts
//
// PAGOS PENDIENTES (22/12) · ¿Debe Sumied a cada proveedor lo mismo que ERP10? SOLO LECTURA de LEER_EMPRESA, sin importes ni nombres: suma
//   los apuntes de 2026 (con su apertura) de cada cuenta 40/41 y saca cuántas quedan con saldo y la HUELLA (sha-256, 16 hex) de «cuenta|céntimos»,
//   al 31/10 y a día de hoy, entera y en 64 cajas por cuenta, para casarla con la de Sumied.
import { createHash } from 'node:crypto'
import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const sal = (c: string, v: number | string) => console.log(`@@ ${c} ${v}`)
const sha = (x: string) => createHash('sha256').update(x).digest('hex')
if (!/^\d{1,6}$/.test(LEER)) { sal('falta.leer_empresa', 1); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
const l = new ClienteErp10({
  base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd,
  claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  // `pruebas: true` solo para que el NIF distinto no pare la lectura: este cliente NO escribe.
  lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER,
  almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: false, pausaMs: 100,
})
const cts = (v: unknown) => Math.round((Number(v ?? 0) || 0) * 100)
const s31 = new Map<string, number>(), hoy = new Map<string, number>()
const vistos = new Set<string>()
let repes = 0
try {
  await l.asegurarToken()
  for (let m = 1; m <= 12; m++) for (const [a, b] of [[1, 8], [9, 16], [17, 24], [25, new Date(Date.UTC(2026, m, 0)).getUTCDate()]]) {
    const f = (d: number) => 20260000 + m * 100 + d
    const ruta = (o: string) => `/api/apuntes?$filter=${encodeURIComponent(`Fecha ge ${f(a)} and Fecha le ${f(b)}`)}${o}`
    for (let i = 1; ; i++) {
      try {
        // Con orden y, si ERP10 no sabe ordenar los asientos, sin él: lo repetido se nota (vistos).
        const filas = await l.todas<Record<string, unknown>>(ruta(i % 2 ? '&$orderby=Serie,Documento' : ''), undefined, true)
        for (const x of filas) {
          const c = `${x.Serie}/${x.Documento}/${x.Fecha}`
          if (vistos.has(c)) { repes++; continue }
          vistos.add(c)
          for (const d of (Array.isArray(x.Detalles) ? x.Detalles : []) as Record<string, unknown>[]) {
            const cu = String(d.Cuenta ?? '').replace(/\D/g, '')
            if (!/^4[01]/.test(cu)) continue
            const v = cts(d.Haber) - cts(d.Debe)
            // Los asientos de las dos que no coinciden: serie, documento, día y la huella de su importe.
            if (cu === '40000001' || cu === '40000002') sal(`d${cu.slice(-1)}.${String(x.Serie).trim() || 'x'}.${x.Documento}.${x.Fecha}`, sha(String(v)).slice(0, 16))
            hoy.set(cu, (hoy.get(cu) ?? 0) + v)
            if (Number(x.Fecha) <= 20261031) s31.set(cu, (s31.get(cu) ?? 0) + v)
          }
        }
        break
      } catch (err) { if (i >= 8) throw err; await new Promise((r) => setTimeout(r, 4000 * i)) }
    }
  }
  sal('asientos', vistos.size); sal('repetidos', repes)
  for (const [n, mapa] of [['s31', s31], ['hoy', hoy]] as const) {
    const con = [...mapa].filter(([, v]) => v !== 0).map(([c, v]) => `${c}|${v}`)
    sal(`${n}.con_saldo`, con.length); sal(`${n}.huella`, sha(con.sort().join('\n')).slice(0, 16))
    const cajas = new Map<number, string[]>()
    for (const x of con) { const q = parseInt(sha(x.split('|')[0]).slice(0, 2), 16) % 64; cajas.set(q, [...(cajas.get(q) ?? []), x]) }
    for (const [q, xs] of [...cajas].sort((x, y) => x[0] - y[0])) sal(`${n}.caja${q}`, sha(xs.sort().join('\n')).slice(0, 16))
  }
} catch (err) { sal('fallo', 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('fallo.http', st); process.exit(1) }
