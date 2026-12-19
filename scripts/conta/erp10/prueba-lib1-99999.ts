// scripts/conta/erp10/prueba-lib1-99999.ts
//
// LIB1 (19/12) · Medir qué da ERP10 por API de: meses de actividad, libro de provisiones y suplidos, libro de IVA y cuenta de
// resultados. SOLO LECTURA, sin importes ni textos.
//   1. Del Swagger (público): rutas cuyo nombre hable de actividades, meses, suplidos, provisiones, libros, IVA, resultados,
//      listados o informes, y los campos de lo que devuelven (nombre, tipo, largo).
//   2. Si LEER_EMPRESA viene informada: GET de las rutas de actividades y meses (si existen): cuántas filas y, por campo, en
//      cuántas viene con valor (nunca el valor).
//   ERP10_PRUEBAS='{…}' [LEER_EMPRESA=…] npx tsx scripts/conta/erp10/prueba-lib1-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const limpio = (s: string, n = 56) => s.toLowerCase().replace(/[{}]/g, '').split('/').filter((x) => x && x !== 'api').join('.').replace(/[^a-z0-9.]/g, '').slice(0, n)
type Prop = { type?: string; maxLength?: number; $ref?: string; items?: { $ref?: string } }
type Def = { properties?: Record<string, Prop>; required?: string[] }
type Op = { responses?: Record<string, { schema?: { $ref?: string; items?: { $ref?: string } } }> }

let bien = true
const rutasLeer: string[] = []
try {
  const r = await fetch(`${BASE}/swagger/docs/v1`)
  sal('swagger.http', r.status)
  const sw = (await r.json()) as { paths?: Record<string, Record<string, Op>>; definitions?: Record<string, Def> }
  const rutas = Object.keys(sw.paths ?? {})
  sal('swagger.rutas', rutas.length)
  const buscadas = /actividad|mes|suplid|provis|libro|iva|resultad|listado|informe|cuenta|perdida|ganancia|epigraf|iae|estimacion/i
  const nombre = (ref?: string) => ref?.split('/').pop()
  const vistas = new Set<string>()
  const volcar = (def: string, nivel: number) => {
    if (vistas.has(def) || nivel > 2) return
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
    if (!buscadas.test(ruta)) continue
    for (const m of Object.keys(sw.paths![ruta])) {
      sal(`ruta.${m}.${limpio(ruta)}`, 1)
      if (m === 'get' && /actividad|mes/i.test(ruta) && /\{empresa\}|\{codigoempresa\}/i.test(ruta)) rutasLeer.push(ruta)
    }
    const sch = sw.paths![ruta].get?.responses?.['200']?.schema
    const def = nombre(sch?.items?.$ref ?? sch?.$ref)
    if (def) { sal(`modelo.${limpio(ruta, 30)}.encontrado`, true); volcar(def, 0) }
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
    for (const ruta of rutasLeer) {
      const real = ruta.replace(/\{[^}]+\}/g, LEER)
      try {
        const r = await l.get<unknown>(real)
        sal(`leer.${limpio(ruta, 30)}.http`, r.status)
        const j = r.json as unknown
        const filas = (Array.isArray(j) ? j : Array.isArray((j as { Datos?: unknown })?.Datos) ? (j as { Datos: unknown[] }).Datos : j ? [j] : []) as Record<string, unknown>[]
        sal(`leer.${limpio(ruta, 30)}.n`, filas.length)
        for (const c of [...new Set(filas.flatMap((f) => Object.keys(f ?? {})))].sort()) sal(`leer.${limpio(ruta, 20)}.campo.${quitar(c).slice(0, 30)}`, filas.filter((f) => f[c] !== null && f[c] !== undefined && f[c] !== '').length)
        // Años distintos (Ejercicio/Ano) para saber si llega 2025 y 2026; son números de año, no personales.
        for (const c of ['Ejercicio', 'Ano', 'Anio']) if (filas.some((f) => c in f)) {
          const cuenta = new Map<string, number>()
          for (const f of filas) { const v = String(f[c] ?? 'nulo').replace(/[^0-9a-z]/gi, '_').slice(0, 6); cuenta.set(v, (cuenta.get(v) ?? 0) + 1) }
          for (const [v, n] of cuenta) sal(`leer.${limpio(ruta, 20)}.anio.${v}`, n)
        }
      } catch (err) {
        sal(`leer.${limpio(ruta, 30)}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`leer.${limpio(ruta, 30)}.fallo.http`, st)
        bien = false
      }
    }
  } catch (err) {
    sal('fallo', 1); bien = false; void err
  }
}
process.exit(bien ? 0 : 1)
