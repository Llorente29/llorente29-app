// scripts/conta/erp10/prueba-esp9-99999.ts
//
// ESP9 (30/12) · Las facturas de una SOCIEDAD que Sumied paraba («métela a mano»): ¿cómo las guarda ERP10 cuando las mete una persona?
//   · ventas sin I.V.A. (exentas): cuota cero y base distinta de cero;
//   · ventas con suplidos: el total no es bases más cuotas;
//   · recibidas autoliquidadas (TipoFactura distinto de 1), una por cada tipo;
//   · recibidas al 0 %, y recibidas cuyo gasto no es la suma de sus bases (el I.V.A. que no se deduce).
// SOLO LEE la sociedad LEER_EMPRESA (escribir: false): ni un importe, ni un nombre, ni un número de factura. Salen códigos, signos y recuentos
// (scripts/conta/salida-segura.mjs), y del Swagger público, los campos de FacturaData.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=… LEER_EMITIDAS='número,número' npx tsx scripts/conta/erp10/prueba-esp9-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const MESES = ['2026-06', '2026-07', '2026-09', '2026-10', '2026-11', '2026-12']
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave.slice(0, 48)} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const cent = (x: unknown) => Math.round(Number(x ?? 0) * 100)
type F = Record<string, unknown>
const una = (j: unknown): F | null => {
  const x = Array.isArray(j) ? j[0] : ((j as { Datos?: unknown[] })?.Datos ? (j as { Datos: unknown[] }).Datos[0] : j)
  return x && typeof x === 'object' ? x as F : null
}
const suma = (f: F, que: string) => [1, 2, 3, 4, 5, 6, 7, 8].reduce((t, i) => t + cent(f[`${que}${i}`]), 0)

console.log('@@ # swagger')
try {
  const sw = await (await fetch(`${BASE}/swagger/docs/v1`)).json() as { definitions?: Record<string, { properties?: Record<string, { type?: string }> }> }
  for (const [def, d] of Object.entries(sw.definitions ?? {})) {
    if (!/^(facturadata|apuntefactura|apuntefacturadata|facturaapunte)$/.test(quitar(def))) continue
    for (const c of Object.keys(d.properties ?? {})) sal(`sw.${quitar(def).slice(0, 12)}.${quitar(c)}`, 1)
  }
} catch { sal('swagger.fallo', 1) }

if (!/^\d{1,6}$/.test(LEER)) { sal('falta.leer_empresa', 1); process.exit(1) }
const l = new ClienteErp10({
  base: BASE, nombreBd: k.nombre_bd, claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER,
  almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir: false, pausaMs: 150,
})

/** Los números de las paradas que se buscan, y los proveedores cuyas facturas anteriores se comparan (por la forma de su número). */
const PARADAS = String(process.env.LEER_EMITIDAS ?? '').split(',').map((x) => x.trim()).filter(Boolean)
const PROVEEDORES: [string, RegExp][] = [['gocard', /^GCSAS/i], ['anthro', /^PTPE/i], ['hub', /^001\/2026\//]]
const esta: Record<number, number> = {}

const vistas: Record<string, number> = {}
/** Los códigos de una factura y de su asiento: nunca un importe. */
async function ensenar(clase: string, corta: F): Promise<void> {
  const n = (vistas[clase] = (vistas[clase] ?? 0) + 1)
  if (n > 2) return
  const p = `${clase}${n}`
  console.log(`@@ # ${p}`)
  const ej = String(corta.Ejercicio ?? 2026), serie = String(corta.Serie).trim(), doc = Number(corta.Documento)
  const f = una((await l.get<unknown>(`/api/facturas/factura/${ej}/${serie}/${doc}`)).json) ?? corta
  sal(`${p}.serie`, Number(serie) || -1)
  const bases = suma(f, 'BaseImponible'), cuotas = suma(f, 'CuotaIVA'), total = cent(f.TotalFactura), ret = cent(f.CuotaRetencion)
  sal(`${p}.total_es_bases`, total === bases); sal(`${p}.total_es_bases_y_cuotas`, total === bases + cuotas - ret)
  sal(`${p}.totalgastos_es_bases`, cent(f.TotalGastosIngresos) === bases); sal(`${p}.totalgastos_es_total`, cent(f.TotalGastosIngresos) === total)
  sal(`${p}.totalgastos_es_total_menos_cuota`, cent(f.TotalGastosIngresos) === total - cuotas)
  for (const [c, v] of Object.entries(f)) {
    const s = `${p}.${quitar(c)}`
    if (v === null || v === undefined || v === '' || v === 0 || v === false || typeof v === 'object') continue
    if (v === true) { sal(`${s}.si`, 1); continue }
    if (/cuenta|cif|nif|nombre|direc|poblac|documento|numero|descrip|usuario/i.test(c)) continue
    if (/fecha/i.test(c)) { sal(`${s}.la_de_factura`, String(v) === String(f.FechaFactura)); continue }
    if (/^(base|cuota|total|importe)/i.test(c)) { sal(`${s}.signo`, Math.sign(Number(v))); continue }
    if (/^\d{1,3}$/.test(String(v))) { sal(`${s}.es`, Number(v)); continue }
    // Un código corto con letra (E1, F2, S1…): su letra y su cifra.
    const m = /^([A-Z])(\d)$/.exec(String(v).trim())
    if (m) { sal(`${s}.letra_${m[1].toLowerCase()}`, Number(m[2])); continue }
    sal(`${s}.largo`, String(v).length)
  }
  for (const [i, a] of ((f.Apuntes as F[] | undefined) ?? []).slice(0, 5).entries()) {
    sal(`${p}.ap${i + 1}.cuenta`, Number(String(a.Cuenta ?? '').slice(0, 3))); sal(`${p}.ap${i + 1}.signo`, Math.sign(Number(a.Importe ?? 0)))
  }
  const a = una((await l.get<unknown>(`/api/apuntes/asiento/${ej}/${serie}/${doc}`)).json)
  for (const [i, x] of ((a?.Detalles as F[] | undefined) ?? []).slice(0, 8).entries()) {
    sal(`${p}.as${i + 1}.${String(x.Cuenta ?? '').slice(0, 3)}.debe`, Math.sign(Number(x.Debe ?? 0))); sal(`${p}.as${i + 1}.${String(x.Cuenta ?? '').slice(0, 3)}.haber`, Math.sign(Number(x.Haber ?? 0)))
  }
}

try {
  sal('entrar', !!(await l.asegurarToken()))
  for (const m of MESES) {
    const fs = await l.facturasDelMes(m)
    const mm = m.slice(5)
    console.log(`@@ # mes.${mm}`)
    sal(`m${mm}.facturas`, fs.length)
    const tipos: Record<string, number> = {}
    for (const f of fs) { const t = `m${mm}.ta${Number(f.TipoAsiento ?? 0)}.tf${Number(f.TipoFactura ?? 0)}`; tipos[t] = (tipos[t] ?? 0) + 1 }
    for (const [t, n] of Object.entries(tipos)) sal(t, n)
    for (const f of fs) {
      const num = quitar(String(f.NumeroFactura ?? ''))
      // Las paradas: ¿está ya alguna en ERP10? (regla de oro: antes de mandar, mirar). La posición en la lista, no su número.
      PARADAS.forEach((x, i) => { if (num === quitar(x)) { esta[i] = Number(f.Documento); sal(`parada${i + 1}.doc`, Number(f.Documento)) } })
      const prov = PROVEEDORES.find(([, p]) => p.test(String(f.NumeroFactura ?? '')) && Number(f.TipoAsiento) === 2)
      if (prov) { sal(`${prov[0]}.tf${Number(f.TipoFactura ?? 0)}`, 1); await ensenar(prov[0], f); continue }
      const venta = Number(f.TipoAsiento) === 1, bases = suma(f, 'BaseImponible'), cuotas = suma(f, 'CuotaIVA'), total = cent(f.TotalFactura), tf = Number(f.TipoFactura ?? 0)
      const cuadra = total === bases + cuotas - cent(f.CuotaRetencion)
      if (venta && total !== 0 && cuotas === 0) await ensenar('exenta', f)
      else if (venta && !cuadra) await ensenar('suplido', f)
      else if (venta && tf !== 1) await ensenar(`ventatf${tf}`, f)
      else if (!venta && tf !== 1) await ensenar(`compratf${tf}`, f)
      else if (!venta && cuotas === 0 && total !== 0) await ensenar('compra0', f)
      else if (!venta && (!cuadra || cent(f.TotalGastosIngresos) !== bases)) await ensenar('compranodeduce', f)
    }
  }
  PARADAS.forEach((_, i) => sal(`parada${i + 1}.esta`, !!esta[i]))
  for (const [c, n] of Object.entries(vistas)) sal(`cuantas.${c}`, n)
} catch (err) {
  sal('parado', 1)
  const st = (err as { status?: number })?.status
  if (typeof st === 'number') sal('parado.http', st)
}
