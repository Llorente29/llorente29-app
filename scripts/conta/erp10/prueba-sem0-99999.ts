// scripts/conta/erp10/prueba-sem0-99999.ts
//
// SEM0 (19/12) · Medir para el semáforo de autónomos (SEM1). SOLO LECTURA, sin importes ni textos.
//   1. Swagger (público): rutas y campos de modelos cuyo nombre hable de prorrata, caja, trabajadores, alquileres, existencias,
//      módulos, régimen, intracomunitario… (¿existe en ERP10 el dato que pide el semáforo?).
//   2. Si LEER_EMPRESA viene informada: de /api/parametros y /api/actividades, qué campos traen valor y, si son enteros pequeños
//      (marcas 0..9), cuántas veces cada valor; de los cuatro libros del ejercicio, el mismo recuento por marca (TipoFactura,
//      Clave340, retención, operación…). Nunca valores libres.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=22 npx tsx scripts/conta/erp10/prueba-sem0-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const EJ = Number(process.env.EJERCICIO || new Date().getUTCFullYear())
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const limpio = (s: string, n = 48) => s.toLowerCase().replace(/[{}]/g, '').split('/').filter((x) => x && x !== 'api').join('.').replace(/[^a-z0-9.]/g, '').slice(0, n)
const CLAVES = /prorrat|caja|trabaj|emplead|nomina|alquil|arrend|local|existenc|inventar|modulo|objetiv|regimen|intracom|comunit|ue$|349|recargo|sii|suministro|retenc|bieninv|inmoviliz|operacion/i

let bien = true
try {
  const r = await fetch(`${BASE}/swagger/docs/v1`)
  sal('swagger.http', r.status)
  const sw = (await r.json()) as { paths?: Record<string, Record<string, unknown>>; definitions?: Record<string, { properties?: Record<string, unknown> }> }
  for (const ruta of Object.keys(sw.paths ?? {})) if (CLAVES.test(ruta)) for (const m of Object.keys(sw.paths![ruta])) sal(`ruta.${m}.${limpio(ruta)}`, 1)
  for (const [def, d] of Object.entries(sw.definitions ?? {})) {
    const campos = Object.keys(d.properties ?? {}).filter((c) => CLAVES.test(c))
    if (!campos.length) continue
    for (const c of campos) sal(`def.${quitar(def).slice(0, 16)}.${quitar(c).slice(0, 26)}`, 1)
  }
} catch (err) {
  sal('swagger.fallo', 1); bien = false; void err
}

type Fila = Record<string, unknown>
/** Por cada campo: en cuántas filas trae valor; si todos sus valores son enteros 0..9, cuántas filas hay con cada valor. */
function marcas(pre: string, filas: Fila[]) {
  sal(`${pre}.n`, filas.length)
  const campos = [...new Set(filas.flatMap((f) => Object.keys(f)))].sort()
  for (const c of campos) {
    const k = quitar(c).slice(0, 24)
    const con = filas.filter((f) => f[c] !== null && f[c] !== undefined && f[c] !== '')
    sal(`${pre}.c.${k}`, con.length)
    const vs = con.map((f) => f[c])
    if (vs.length && vs.every((v) => (typeof v === 'number' || typeof v === 'boolean') && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 9)) {
      for (const v of new Set(vs.map((x) => Number(x)))) sal(`${pre}.v.${k}.${v}`, vs.filter((x) => Number(x) === v).length)
    }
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
    lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER, almacen, escribir: false, pausaMs: 100,
  })
  try {
    sal('entrar', !!(await l.asegurarToken()))
    for (const [lib, ruta] of [['par', '/api/parametros'], ['act', '/api/actividades']] as const) {
      console.log(`@@ # sem0.${lib}`)
      try {
        const r = await l.get<unknown>(ruta)
        sal(`${lib}.http`, r.status)
        const j = r.json
        const dentro = (j && typeof j === 'object' && Array.isArray((j as Fila).datos)) ? ((j as Fila).datos as unknown[]) : (Array.isArray(j) ? j : [j])
        marcas(lib, dentro.filter((x): x is Fila => !!x && typeof x === 'object'))
      } catch (err) { sal(`${lib}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${lib}.fallo.http`, st); bien = false }
    }
    for (const [lib, ruta] of [['e', '/api/facturasestimaciones/emitidas'], ['r', '/api/facturasestimaciones/recibidas'], ['oi', '/api/otros/ingresos'], ['og', '/api/otros/gastos']] as const) {
      console.log(`@@ # sem0.${lib}`)
      try {
        marcas(lib, await l.todas<Fila>(`${ruta}?$filter=${encodeURIComponent(`Ejercicio eq ${EJ}`)}`))
      } catch (err) { sal(`${lib}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${lib}.fallo.http`, st); bien = false }
    }
  } catch (err) {
    sal('fallo', 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('fallo.http', st); bien = false
  }
}
process.exit(bien ? 0 : 1)
