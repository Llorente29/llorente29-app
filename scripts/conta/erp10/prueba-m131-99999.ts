// scripts/conta/erp10/prueba-m131-99999.ts
//
// M131 (19/12) · Medir qué da ERP10 por API para un autónomo en estimación objetiva (módulos). SOLO LECTURA, sin importes,
// sin nombres ni NIF: solo rutas, campos y recuentos de valores de campos de clase (Tipo*, Porcentaje*, Regimen*, Clave*…).
//   1. Del Swagger (público): rutas que hablen de módulos, signos, índices, objetiva, 131, actividades o parámetros, y sus campos.
//   2. Si LEER_EMPRESA viene: GET de las rutas de actividades/módulos con {empresa}; y emitidas, recibidas y otros gastos
//      e ingresos de 2025 y 2026: cuántas filas, campos con valor y, en los campos de clase, cuántas filas por valor.
//   ERP10_PRUEBAS='{…}' [LEER_EMPRESA=…] npx tsx scripts/conta/erp10/prueba-m131-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const limpio = (s: string, n = 56) => s.toLowerCase().replace(/[{}]/g, '').split('/').filter((x) => x && x !== 'api').join('.').replace(/[^a-z0-9.]/g, '').slice(0, n)
type Prop = { type?: string; maxLength?: number; $ref?: string; items?: { $ref?: string } }
type Def = { properties?: Record<string, Prop>; required?: string[] }
type Op = { responses?: Record<string, { schema?: { $ref?: string; items?: { $ref?: string } } }> }
type Fila = Record<string, unknown>
// Campos de clase: su valor es un código o un porcentaje, nunca un dato personal ni un importe.
const DE_CLASE = /^(tipo|porcentaje|regimen|clave|grupo|epigrafe|seccion|modulo|signo|indice|ejercicio|trimestre|periodo|actividad|codigoactividad|iae|recargo|exent|inversion|criterio|tipocontab|tabla|ivarepercutido|ivasoportado|alquiler|noini|no310|fecha(inicio|fin)$)/i

let bien = true
const rutasLeer: string[] = []
try {
  const r = await fetch(`${BASE}/swagger/docs/v1`)
  sal('swagger.http', r.status)
  const sw = (await r.json()) as { paths?: Record<string, Record<string, Op>>; definitions?: Record<string, Def> }
  const rutas = Object.keys(sw.paths ?? {})
  sal('swagger.rutas', rutas.length)
  const buscadas = /modul|signo|indice|objetiv|131|actividad|parametro|epigraf|iae|simplific|minorac|incentiv/i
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
  // Definiciones cuyo NOMBRE hable de módulos aunque ninguna ruta las nombre.
  for (const def of Object.keys(sw.definitions ?? {})) if (/modul|signo|objetiv|indicecorr|minorac/i.test(def)) { sal(`def.${quitar(def).slice(0, 40)}`, 1); volcar(def, 0) }
  for (const ruta of rutas) {
    if (!buscadas.test(ruta)) continue
    for (const m of Object.keys(sw.paths![ruta])) {
      sal(`ruta.${m}.${limpio(ruta)}`, 1)
      if (m === 'get' && /\{empresa\}|\{codigoempresa\}|\{codempresa\}/i.test(ruta)) rutasLeer.push(ruta)
    }
    const sch = sw.paths![ruta].get?.responses?.['200']?.schema
    const def = nombre(sch?.items?.$ref ?? sch?.$ref)
    if (def) { sal(`modelo.${limpio(ruta, 30)}.encontrado`, true); volcar(def, 0) }
  }
} catch (err) {
  sal('swagger.fallo', 1); bien = false; void err
}

const contar = (prefijo: string, filas: Fila[]) => {
  sal(`${prefijo}.n`, filas.length)
  const campos = [...new Set(filas.flatMap((f) => Object.keys(f ?? {})))].sort()
  for (const c of campos) {
    const con = filas.filter((f) => f[c] !== null && f[c] !== undefined && f[c] !== '' && f[c] !== 0 && f[c] !== false).length
    sal(`${prefijo}.campo.${quitar(c).slice(0, 30)}`, con)
    if (!DE_CLASE.test(c)) continue
    const cuenta = new Map<string, number>()
    for (const f of filas) { const v = String(f[c] ?? 'nulo').replace(/[^0-9a-z.,-]/gi, '_').slice(0, 8); cuenta.set(v, (cuenta.get(v) ?? 0) + 1) }
    if (cuenta.size > 25) { sal(`${prefijo}.valores.${quitar(c).slice(0, 24)}.distintos`, cuenta.size); continue }
    for (const [v, n] of cuenta) sal(`${prefijo}.valor.${quitar(c).slice(0, 24)}.${v}`, n)
  }
}

if (LEER) {
  const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
  for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
  if (!/^\d{1,6}$/.test(LEER)) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
  const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
  const l = new ClienteErp10({
    base: BASE, nombreBd: k.nombre_bd,
    claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
    // `pruebas: true` solo para que el NIF distinto no pare la lectura: este cliente NO escribe.
    lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER, almacen, escribir: false, pausaMs: 100,
  })
  try {
    sal('entrar', !!(await l.asegurarToken()))
    for (const ruta of ['/api/actividades', '/api/parametros', ...rutasLeer.filter((x) => /actividad/i.test(x))]) {
      const real = ruta.replace(/\{[^}]+\}/g, LEER)
      try {
        const r = await l.get<unknown>(real)
        sal(`leer.${limpio(ruta, 30)}.http`, r.status)
        const j = r.json as unknown
        const filas = (Array.isArray(j) ? j : Array.isArray((j as { Datos?: unknown })?.Datos) ? (j as { Datos: unknown[] }).Datos : j ? [j] : []) as Fila[]
        contar(`leer.${limpio(ruta, 30)}`, filas)
      } catch (err) {
        sal(`leer.${limpio(ruta, 30)}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`leer.${limpio(ruta, 30)}.fallo.http`, st)
      }
    }
    for (const ej of [2025, 2026]) {
      for (const [lib, ruta] of [['e', '/api/facturasestimaciones/emitidas'], ['r', '/api/facturasestimaciones/recibidas'], ['og', '/api/otros/gastos'], ['oi', '/api/otros/ingresos']] as const) {
        const p = `y${ej}.${lib}`
        try {
          let filas: Fila[] = []
          for (let intento = 1; ; intento++) {
            try { filas = await l.todas<Fila>(`${ruta}?$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}`); break } catch (err) {
              if (intento >= 3) throw err
              sal(`${p}.reintento`, intento); await new Promise((res) => setTimeout(res, 5000 * intento))
            }
          }
          contar(p, filas)
        } catch (err) {
          sal(`${p}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${p}.fallo.http`, st)
        }
      }
    }
  } catch (err) {
    sal('fallo', 1); bien = false; void err
  }
}
process.exit(bien ? 0 : 1)
