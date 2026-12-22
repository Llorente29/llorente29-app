// scripts/conta/erp10/prueba-soc347-99999.ts
//
// 347 de una SOCIEDAD (22/12) · ¿Da Sumied el mismo 347 que ERP10? SOLO LECTURA de LEER_EMPRESA, sin importes, nombres ni N.I.F.:
//   la API de ERP10 no tiene rutas de modelos (CN0); su 347 sale de sus facturas (/api/facturas). Aquí se cuentan, por clave (B ventas:
//   cuenta 43/44; A compras: 40/41), las marcas que haya del 347 y, por tercero, bases + cuotas (una autoliquidada, solo la base), aparte
//   lo que lleva retención. De la lista «clave|NIF|céntimos» sale una HUELLA (sha-256, 16 hex), entera y en 64 cajas por NIF, para casarla
//   con la que da Sumied (scripts/conta/produccion/cuentas/347-lo-traido-z4r10c.sql) y saber dónde no coincide.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=… [EJERCICIOS=2026] npx tsx scripts/conta/erp10/prueba-soc347-99999.ts

import { createHash } from 'node:crypto'
import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { limitesMes } from '../../../supabase/functions/_shared/diezCliente.ts'

const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const EJS = String(process.env.EJERCICIOS || '2026').split(',').map((x) => Number(x.trim())).filter((x) => x >= 2000 && x <= 2100)
const sal = (clave: string, valor: number | boolean | string) =>
  console.log(`@@ ${clave} ${typeof valor === 'string' ? valor : typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const UMBRAL = 300506 // 3.005,06 € en céntimos
type Fila = Record<string, unknown>
const num = (v: unknown) => Number(v ?? 0) || 0
const cent = (v: number) => Math.round(v * 100)
const sha = (x: string) => createHash('sha256').update(x).digest('hex')
const huella = (ls: string[]) => sha([...ls].sort().join('\n')).slice(0, 16)

if (!/^\d{1,6}$/.test(LEER)) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const l = new ClienteErp10({
  base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd,
  claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  // `pruebas: true` solo para que el NIF distinto no pare la lectura: este cliente NO escribe.
  lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER,
  almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: false, pausaMs: 100,
})

let bien = true
try {
  sal('entrar', !!(await l.asegurarToken()))
  for (const ej of EJS) {
    const filas: Fila[] = []
    for (let m = 1; m <= 12; m++) {
      const [a, b] = limitesMes(`${ej}${String(m).padStart(2, '0')}`)
      const ruta = `/api/facturas?$filter=${encodeURIComponent(`Fecha ge ${a} and Fecha le ${b}`)}&$orderby=Serie,Documento`
      // ERP10 falla a ratos con la misma petición: hasta seis intentos.
      for (let i = 1; ; i++) {
        try { filas.push(...await l.todas<Fila>(ruta)); break } catch (err) {
          if (i >= 6) throw err
          await new Promise((r) => setTimeout(r, 6000 * i))
        }
      }
    }
    const lib = { a: new Map<string, { sin: number; ret: number; isp: number; n: number }>(), b: new Map<string, { sin: number; ret: number; isp: number; n: number }>() }
    const cuenta = new Map<string, number>()
    const mas = (c: string) => cuenta.set(c, (cuenta.get(c) ?? 0) + 1)
    for (const f of filas) {
      const dos = String(f.CuentaCliente ?? '').replace(/\D/g, '').slice(0, 2)
      const c = dos === '43' || dos === '44' ? 'b' : dos === '40' || dos === '41' ? 'a' : null
      if (!c) { mas('sin_saber'); continue }
      mas(`${c}.n`)
      for (const [campo, v] of Object.entries(f)) if (/347|metalic|arrend|inmueb/i.test(campo)) mas(`${c}.${campo.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24)}.${v === true ? 'si' : v === false ? 'no' : v == null || v === '' || v === 0 ? 'vacio' : 'lleno'}`)
      let base = 0, cuota = 0
      for (let i = 1; i <= 8; i++) { base += cent(num(f[`BaseImponible${i}`])); cuota += cent(num(f[`CuotaIVA${i}`])) + cent(num(f[`CuotaRecargo${i}`])) }
      const ret = cent(num(f.CuotaRetencion))
      const isp = c === 'a' && cuota !== 0 && Math.abs(cent(num(f.TotalFactura)) + ret - base) <= 1
      const nif = String(f.CifCliente ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '')
      if (!nif) mas(`${c}.sin_nif`)
      if (ret) mas(`${c}.con_ret`); if (isp) mas(`${c}.isp`)
      const t = lib[c].get(nif) ?? { sin: 0, ret: 0, isp: 0, n: 0 }
      const imp = base + (isp ? 0 : cuota)
      if (ret) t.ret += imp; else if (isp) t.isp += imp; else t.sin += imp
      t.n++; lib[c].set(nif, t)
    }
    console.log(`@@ # soc347.${ej}`)
    for (const [c, n] of [...cuenta].sort()) sal(`y${ej}.${c}`, n)
    for (const c of ['a', 'b'] as const) {
      const p = `y${ej}.${c}`
      const ts = [...lib[c]].filter(([nif]) => nif)
      sal(`${p}.terceros`, ts.length)
      const pasan = ts.filter(([, t]) => Math.abs(t.sin) > UMBRAL)
      sal(`${p}.pasan`, pasan.length)
      sal(`${p}.pasan_con_ret`, ts.filter(([, t]) => Math.abs(t.sin + t.ret) > UMBRAL).length)
      sal(`${p}.h_pasan`, huella(pasan.map(([nif, t]) => `${c}|${nif}|${t.sin}`)))
      sal(`${p}.h_pasan_ret`, huella(ts.filter(([, t]) => Math.abs(t.sin + t.ret) > UMBRAL).map(([nif, t]) => `${c}|${nif}|${t.sin + t.ret}`)))
      sal(`${p}.h_todos`, huella(ts.map(([nif, t]) => `${c}|${nif}|${t.sin}|${t.ret}|${t.isp}`)))
      const cajas = new Map<number, string[]>()
      for (const [nif, t] of ts) { const q = parseInt(sha(nif).slice(0, 2), 16) % 64; cajas.set(q, [...(cajas.get(q) ?? []), `${c}|${nif}|${t.sin}|${t.ret}|${t.isp}`]) }
      for (const [q, ls] of [...cajas].sort((x, y) => x[0] - y[0])) sal(`${p}.caja${q}`, huella(ls))
    }
  }
} catch (err) {
  bien = false
  sal('fallo', 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('fallo.http', st)
}
process.exit(bien ? 0 : 1)
