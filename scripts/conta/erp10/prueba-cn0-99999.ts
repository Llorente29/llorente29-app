// scripts/conta/erp10/prueba-cn0-99999.ts
//
// CN0 (18/12) · Medir para el cuadre nocturno Sumied ↔ ERP10. SOLO LECTURA, sin importes ni textos.
//   1. Del Swagger de apiCON (público, solo describe rutas y campos): las rutas que hablen de 303, 130, liquidación, modelos,
//      impuestos o declaraciones (¿existe el «nivel 3» de la especificación?), con su método.
//   2. Los campos de /api/otros/ingresos, /api/otros/gastos y las dos facturas de estimación según el Swagger (nombre, tipo,
//      largo).
//   3. Si LEER_EMPRESA viene informada: los campos que de verdad trae cada libro (solo nombres, nunca valores) y cuántos
//      documentos tiene el ejercicio. El cliente no escribe (escribir: false).
//   ERP10_PRUEBAS='{…}' [LEER_EMPRESA=…] npx tsx scripts/conta/erp10/prueba-cn0-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const EJ = Number(process.env.EJERCICIO || new Date().getUTCFullYear())
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const limpio = (s: string, n = 48) => s.toLowerCase().replace(/[{}]/g, '').split('/').filter((x) => x && x !== 'api').join('.').replace(/[^a-z0-9.]/g, '').slice(0, n)
const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

type Def = { properties?: Record<string, { type?: string; maxLength?: number; $ref?: string; items?: { $ref?: string } }>; required?: string[] }
type Op = { responses?: Record<string, { schema?: { $ref?: string; items?: { $ref?: string } } }> }
let bien = true
try {
  const r = await fetch(`${BASE}/swagger/docs/v1`)
  sal('swagger.http', r.status)
  const sw = (await r.json()) as { paths?: Record<string, Record<string, Op>>; definitions?: Record<string, Def> }
  const rutas = Object.keys(sw.paths ?? {})
  sal('swagger.rutas', rutas.length)
  const buscadas = /303|130|liquid|modelo|impuesto|declaraci|iva|irpf|resumen|presentad|trimest/i
  for (const ruta of rutas) {
    if (!buscadas.test(ruta)) continue
    for (const m of Object.keys(sw.paths![ruta])) sal(`ruta.${m}.${limpio(ruta)}`, 1)
  }
  // Rutas de «otros» y de estimación: para saber qué libros se pueden leer y escribir.
  for (const ruta of rutas) if (/otros|facturasestimaciones/i.test(ruta)) for (const m of Object.keys(sw.paths![ruta])) sal(`libro.${m}.${limpio(ruta)}`, 1)
  // Campos de los modelos que devuelven las rutas de lectura de «otros» y de las facturas de estimación.
  const nombreDef = (ref?: string) => (ref ? ref.split('/').pop() : undefined)
  const vistas = new Set<string>()
  for (const ruta of ['/api/otros/ingresos', '/api/otros/gastos', '/api/facturasestimaciones/emitidas', '/api/facturasestimaciones/recibidas']) {
    const op = sw.paths?.[ruta]?.get
    const sch = op?.responses?.['200']?.schema
    const def = nombreDef(sch?.items?.$ref ?? sch?.$ref)
    sal(`modelo.${limpio(ruta, 30)}.encontrado`, !!def)
    if (!def || vistas.has(def)) continue
    vistas.add(def)
    const d = sw.definitions?.[def]
    const req = new Set(d?.required ?? [])
    for (const [campo, v] of Object.entries(d?.properties ?? {})) sal(`sw.${quitar(def).slice(0, 18)}.${quitar(campo).slice(0, 28)}.${req.has(campo) ? 'r' : 'o'}${(v.type ?? 'ref').slice(0, 3)}`, v.maxLength ?? 0)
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
    // `pruebas: true` solo para que el NIF distinto no pare la lectura: este cliente NO escribe.
    lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER, almacen, escribir: false, pausaMs: 100,
  })
  try {
    sal('entrar', !!(await l.asegurarToken()))
    for (const [lib, ruta] of [['e', '/api/facturasestimaciones/emitidas'], ['r', '/api/facturasestimaciones/recibidas'], ['oi', '/api/otros/ingresos'], ['og', '/api/otros/gastos']] as const) {
      console.log(`@@ # cn0.${lib}`)
      try {
        const filas = await l.todas<Record<string, unknown>>(`${ruta}?$filter=${encodeURIComponent(`Ejercicio eq ${EJ}`)}`)
        sal(`${lib}.n`, filas.length)
        // Por cada campo que aparece: en cuántas filas viene con valor (nunca el valor).
        const campos = [...new Set(filas.flatMap((f) => Object.keys(f)))].sort()
        for (const c of campos) sal(`${lib}.campo.${quitar(c).slice(0, 30)}`, filas.filter((f) => f[c] !== null && f[c] !== undefined && f[c] !== '').length)
      } catch (err) {
        sal(`${lib}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${lib}.fallo.http`, st)
        bien = false
      }
    }
  } catch (err) {
    sal('fallo', 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('fallo.http', st)
    bien = false
  }
}
process.exit(bien ? 0 : 1)
