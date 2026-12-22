// scripts/conta/erp10/prueba-rect2-99999.ts
//
// ESP5 (22/12) · Las RECTIFICATIVAS de venta de una SOCIEDAD por la API de ERP10 (POST /api/facturas/add). Tres partes:
//   1 · El Swagger (público): los campos de FacturaData que hablan de rectificativa y de tipo.
//   2 · SOLO LECTURA de LEER_EMPRESA: cómo guarda ERP10 las rectificativas metidas a mano (LEER_EMITIDAS: sus documentos de la
//       serie 1): códigos, signos y si apuntan a su factura. Nunca un importe, un nombre ni un número de factura.
//   3 · EN LA EMPRESA DE PRUEBAS (99999, fijada aquí): si es de las que admiten facturas de sociedad y qué series tiene.
// La salida son solo recuentos (scripts/conta/salida-segura.mjs).
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=… LEER_EMITIDAS=… npx tsx scripts/conta/erp10/prueba-rect2-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const PRUEBAS = '99999'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const DOCS = String(process.env.LEER_EMITIDAS ?? '').split(',').map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x > 0)
const EJ = new Date().getUTCFullYear()
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave.slice(0, 48)} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const cliente = (cod: string, escribir: boolean) => new ClienteErp10({
  // `pruebas: true` solo para que el NIF distinto no pare la lectura.
  base: BASE, nombreBd: k.nombre_bd, claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  lista: [{ companyId: 'x', codEmpresa: cod, nif: 'B00000000', pruebas: true }], codEmpresa: cod, almacen, escribir, pausaMs: 100,
})
type F = Record<string, unknown>
const una = (j: unknown): F | null => {
  const x = Array.isArray(j) ? j[0] : ((j as { Datos?: unknown[] })?.Datos ? (j as { Datos: unknown[] }).Datos[0] : j)
  return x && typeof x === 'object' ? x as F : null
}
const fallo = (err: unknown, pre: string) => {
  sal(`${pre}.fallo`, 1)
  const st = (err as { status?: number })?.status
  if (typeof st === 'number') sal(`${pre}.fallo.http`, st)
}

console.log('@@ # swagger')
try {
  const sw = await (await fetch(`${BASE}/swagger/docs/v1`)).json() as { definitions?: Record<string, { properties?: Record<string, { type?: string; maxLength?: number; enum?: unknown[]; $ref?: string }> }> }
  for (const [def, d] of Object.entries(sw.definitions ?? {})) {
    if (quitar(def) !== 'facturadata') continue
    for (const [campo, v] of Object.entries(d.properties ?? {})) {
      if (!/rectif|tipo|clave|simplif|motivo|causa|sustit|diferenc/i.test(campo)) continue
      sal(`sw.${quitar(campo)}.${(v.type ?? 'ref').slice(0, 3)}`, v.maxLength ?? v.enum?.length ?? 0)
    }
  }
} catch (err) { fallo(err, 'swagger') }

if (/^\d{1,6}$/.test(LEER) && DOCS.length) {
  const l = cliente(LEER, false)
  for (const doc of DOCS.slice(0, 5)) {
    const p = `d${doc}`
    console.log(`@@ # leida.${doc}`)
    try {
      const r = await l.get<unknown>(`/api/facturas/factura/${EJ}/1/${doc}`)
      sal(`${p}.http`, r.status)
      const f = una(r.json)
      if (!f) continue
      const ref = String(f.NumeroFacturaRectificativa ?? '').trim()
      let o: F | null = null
      if (ref) {
        const b = await l.get<unknown>(`/api/facturas?$filter=${encodeURIComponent(`NumeroFactura eq '${ref.replace(/'/g, "''")}'`)}&$top=5&$skip=0`)
        sal(`${p}.buscar_por_numero.http`, b.status)
        o = una(b.json)
        if (o && String(o.NumeroFactura ?? '').trim() !== ref) { sal(`${p}.filtro_no_filtra`, 1); o = null }
        sal(`${p}.original_encontrada`, !!o)
      }
      for (const [c, v] of Object.entries(f)) {
        const n = `${p}.${quitar(c)}`
        if (v === null || v === undefined || v === '' || v === 0 || v === false) { if (/rectif/i.test(c)) sal(`${n}.vacio`, 1); continue }
        if (v === true) { sal(`${n}.si`, 1); continue }
        if (Array.isArray(v)) { sal(`${n}.filas`, v.length); continue }
        if (typeof v === 'object') continue
        if (/cuenta|cif|nif|nombre|direc|poblac|documento/i.test(c)) { sal(`${n}.lleno`, 1); continue }
        if (/fecha/i.test(c)) {
          // 1: la fecha de su asiento; 2: la de la factura que rectifica; 3: otra.
          sal(`${n}.cual`, String(v) === String(f.Fecha) ? 1 : o && String(v) === String(o.FechaFactura) ? 2 : 3); continue
        }
        if (typeof v === 'number') { sal(`${n}.${/^(base|cuota|total|importe)/i.test(c) ? 'signo' : 'es'}`, /^(base|cuota|total|importe)/i.test(c) ? Math.sign(v) : v); continue }
        if (/^\d{1,2}$/.test(String(v))) { sal(`${n}.es`, Number(v)); continue }
        sal(`${n}.largo`, String(v).length)
      }
      if (o) for (const [c, x, y] of [['bases', 'TotalBasesRectificativa', 'BaseImponible1'], ['cuotas', 'TotalCuotasRectificativa', 'CuotaIVA1']] as const) {
        sal(`${p}.rect_${c}_es_la_original`, Number(f[x] ?? 0) === Number(o[y] ?? 0))
      }
      if (o) sal(`${p}.misma_cuenta`, String(o.CuentaCliente) === String(f.CuentaCliente))
      for (const [i, a] of ((f.Apuntes as { Importe?: number }[] | undefined) ?? []).entries()) sal(`${p}.apunte${i + 1}.signo`, Math.sign(Number(a.Importe ?? 0)))
      const as = una((await l.get<unknown>(`/api/apuntes/asiento/${EJ}/1/${doc}`)).json)
      for (const x of ((as?.Detalles as { Cuenta?: string; Debe?: number; Haber?: number }[] | undefined) ?? [])) {
        const c = String(x.Cuenta ?? '').slice(0, 3)
        if (/^\d{3}$/.test(c)) { sal(`${p}.asiento.${c}.debe`, Math.sign(Number(x.Debe ?? 0))); sal(`${p}.asiento.${c}.haber`, Math.sign(Number(x.Haber ?? 0))) }
      }
    } catch (err) { fallo(err, p) }
  }
}

console.log(`@@ # pruebas.${PRUEBAS}`)
const e = cliente(PRUEBAS, false)
const mirar = async (n: string, ruta: string) => {
  try {
    const r = await e.get<{ ResultadosTotales?: number }>(ruta)
    sal(`${n}.http`, r.status); sal(`${n}.hay`, Number(r.json?.ResultadosTotales ?? -1))
    // Lo que contesta si no es para este tipo de empresa (sin sacar su texto).
    if (r.status !== 200) { sal(`${n}.es_de_sociedades`, /Est[aá]ndar|Sociedades/i.test(r.txt)); sal(`${n}.es_de_autonomos`, /Estimaciones|Aut[oó]nomos/i.test(r.txt)) }
    return una(r.json)
  } catch (err) { fallo(err, n); return null }
}
try { sal('entrar', !!(await e.asegurarToken())) } catch (err) { fallo(err, 'entrar') }
const par = await mirar('parametros', '/api/parametros')
sal('tipo_contabilidad', Number(par?.TipoContabilidad ?? -1)); sal('digitos', Number(par?.DigitosPlanContable ?? -1))
await mirar('facturas', '/api/facturas?$top=1&$skip=0')
await mirar('subcuentas', '/api/subcuentas?$top=1&$skip=0')
await mirar('estimacion', '/api/facturasestimaciones/emitidas?$top=1&$skip=0')
try { for (const s of (await e.series()) ?? []) if (/^\d{1,3}$/.test(s)) sal(`serie.s${s}`, 1) } catch (err) { fallo(err, 'series') }
