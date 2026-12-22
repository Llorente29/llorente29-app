// scripts/conta/erp10/prueba-bie-99999.ts
//
// ALT4c (19/12) · Medir los BIENES DE INVERSIÓN de la API de ERP10 antes de convertirlos a lo del BIE1. SOLO LECTURA, sin valores.
//   1. Del Swagger de apiCON (público): la ruta de inmovilizados y los campos de su modelo (y de los modelos anidados), con tipo y largo.
//   2. Si LEER_EMPRESA viene informada: GET /api/facturasestimaciones/inmovilizados/{empresa}; cuántos hay y, por campo, en cuántas
//      filas viene con valor (nunca el valor). El cliente no escribe.
//   ERP10_PRUEBAS='{…}' [LEER_EMPRESA=…] npx tsx scripts/conta/erp10/prueba-bie-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
type Prop = { type?: string; maxLength?: number; $ref?: string; items?: { $ref?: string; type?: string } }
type Def = { properties?: Record<string, Prop>; required?: string[] }

let bien = true
try {
  const r = await fetch(`${BASE}/swagger/docs/v1`)
  sal('swagger.http', r.status)
  const sw = (await r.json()) as { paths?: Record<string, Record<string, { responses?: Record<string, { schema?: { $ref?: string; items?: { $ref?: string } } }> }>>; definitions?: Record<string, Def> }
  const rutas = Object.keys(sw.paths ?? {}).filter((x) => /inmoviliz|bienes|amortiz/i.test(x))
  for (const ruta of rutas) for (const m of Object.keys(sw.paths![ruta])) sal(`ruta.${m}.${quitar(ruta).slice(0, 50)}`, 1)
  const nombre = (ref?: string) => ref?.split('/').pop()
  const vistas = new Set<string>()
  const volcar = (def: string, nivel: number) => {
    if (vistas.has(def) || nivel > 3) return
    vistas.add(def)
    const d = sw.definitions?.[def]
    const req = new Set(d?.required ?? [])
    for (const [campo, v] of Object.entries(d?.properties ?? {})) {
      const sub = nombre(v.$ref ?? v.items?.$ref)
      sal(`sw.${quitar(def).slice(0, 22)}.${quitar(campo).slice(0, 28)}.${req.has(campo) ? 'r' : 'o'}${(sub ? `ref${quitar(sub).slice(0, 14)}` : (v.type ?? '?')).slice(0, 22)}`, v.maxLength ?? 0)
      if (sub) volcar(sub, nivel + 1)
    }
  }
  for (const ruta of rutas) {
    const sch = sw.paths![ruta].get?.responses?.['200']?.schema
    const def = nombre(sch?.items?.$ref ?? sch?.$ref)
    sal(`modelo.${quitar(ruta).slice(0, 30)}.encontrado`, !!def)
    if (def) volcar(def, 0)
  }
} catch (err) {
  sal('swagger.fallo', 1); bien = false; void err
}

if (LEER) {
  const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
  for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
  if (!/^\d{1,6}$/.test(LEER)) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
  const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
  const l = new ClienteErp10({
    base: BASE, nombreBd: k.nombre_bd,
    claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
    lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER, almacen, escribir: false, pausaMs: 100,
  })
  try {
    sal('entrar', !!(await l.asegurarToken()))
    const r = await l.get<unknown>(`/api/facturasestimaciones/inmovilizados/${LEER}`)
    sal('inmov.http', r.status)
    const j = r.json as unknown
    const filas = (Array.isArray(j) ? j : Array.isArray((j as { Datos?: unknown })?.Datos) ? (j as { Datos: unknown[] }).Datos : j ? [j] : []) as Record<string, unknown>[]
    sal('inmov.n', filas.length)
    // ALT4c · valores de los campos de CLASE (no personales ni importes): cuántas filas tiene cada valor.
    for (const c of ['TipoElemento', 'Clasificacion', 'PorcentAmortizacionAnual']) {
      const cuenta = new Map<string, number>()
      for (const f of filas) { const v = String(f[c] ?? 'nulo').slice(0, 12).replace(/[^A-Za-z0-9.]/g, '_'); cuenta.set(v, (cuenta.get(v) ?? 0) + 1) }
      for (const [v, n] of cuenta) sal(`inmov.valor.${quitar(c).slice(0, 12)}.${v}`, n)
    }
    const campos = [...new Set(filas.flatMap((f) => Object.keys(f ?? {})))].sort()
    for (const c of campos) {
      sal(`inmov.campo.${quitar(c).slice(0, 30)}`, filas.filter((f) => f[c] !== null && f[c] !== undefined && f[c] !== '').length)
      const arr = filas.find((f) => Array.isArray(f[c]) && (f[c] as unknown[]).length)
      if (arr) {
        const sub = (arr[c] as Record<string, unknown>[])
        for (const s of [...new Set(sub.flatMap((x) => Object.keys(x ?? {})))].sort()) sal(`inmov.sub.${quitar(c).slice(0, 14)}.${quitar(s).slice(0, 24)}`, sub.filter((x) => x[s] !== null && x[s] !== undefined && x[s] !== '').length)
      }
    }
  } catch (err) {
    sal('inmov.fallo', 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('inmov.fallo.http', st)
    bien = false
  }
}
process.exit(bien ? 0 : 1)
