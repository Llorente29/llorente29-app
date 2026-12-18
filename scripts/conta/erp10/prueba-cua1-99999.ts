// scripts/conta/erp10/prueba-cua1-99999.ts
//
// CUA1 (18/12) · ¿Con qué fecha mete ERP10 cada documento de estimación en su trimestre del 303 y del 130? SOLO LECTURA de
// una empresa (LEER_EMPRESA): emitidas, recibidas, otros ingresos y otros gastos del ejercicio. Nada se escribe: el cliente
// no tiene «escribir» y la 99999 ni se abre.
// Saca, sin importes ni textos (scripts/conta/salida-segura.mjs):
//   · los campos de cada libro que son fechas, periodos o marcas (No303, Periodo…), por su nombre en minúsculas;
//   · cuántos documentos tienen cada fecha en un trimestre distinto del de «Fecha»;
//   · cada documento del ejercicio: «<libro>.a<actividad>.n<numero>» con un código de trimestres (una cifra por fecha, en el
//     orden de «<libro>.orden.<i>»; 0 si no tiene esa fecha), y las marcas que tenga a 1.
// Con el número y la actividad, el documento se busca en Sumied (conta_estimacion_erp10) y el importe se lee allí.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=… npx tsx scripts/conta/erp10/prueba-cua1-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const EJ = Number(process.env.EJERCICIO || new Date().getUTCFullYear())
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
if (!/^\d{1,6}$/.test(LEER)) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const l = new ClienteErp10({
  base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd,
  claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  // `pruebas: true` solo para que el NIF distinto no pare la lectura: este cliente NO escribe (escribir: false).
  lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER, almacen, escribir: false, pausaMs: 100,
})

const LIBROS = [
  ['e', '/api/facturasestimaciones/emitidas'],
  ['r', '/api/facturasestimaciones/recibidas'],
  ['oi', '/api/otros/ingresos'],
  ['og', '/api/otros/gastos'],
] as const

/** El trimestre de una fecha de ERP10 (AAAAMMDD entero o texto ISO) si es del ejercicio; 9 si es de otro; 0 si no hay. */
function trimestre(v: unknown): number {
  const s = String(v ?? '').trim()
  const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(s)
  if (!m || m[1] === '0000' || Number(m[2]) < 1 || Number(m[2]) > 12) return 0
  if (Number(m[1]) !== EJ) return 9
  return Math.ceil(Number(m[2]) / 3)
}
const clave = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 30)
const esMarca = (n: string) => /303|130|periodo|trimestre|liquid|declar|regulari|criterio|caja|tipofactura|clave340|rectific/i.test(n)

let bien = true
try {
  sal('entrar', !!(await l.asegurarToken()))
  for (const [lib, ruta] of LIBROS) {
    console.log(`@@ # cua1.${lib}`)
    let filas: Record<string, unknown>[] = []
    try {
      filas = await l.todas<Record<string, unknown>>(`${ruta}?$filter=${encodeURIComponent(`Ejercicio eq ${EJ}`)}`)
    } catch (err) {
      sal(`${lib}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${lib}.fallo.http`, st)
      bien = false; continue
    }
    sal(`${lib}.n`, filas.length)
    const campos = [...new Set(filas.flatMap((f) => Object.keys(f)))].sort()
    const fechas = campos.filter((c) => /fecha/i.test(c) && !/pago|cobro|vencim/i.test(c))
    const orden = ['Fecha', ...fechas.filter((c) => c !== 'Fecha')]
    orden.forEach((c, i) => sal(`${lib}.orden.${i}.${clave(c)}`, 1))
    const marcas = campos.filter((c) => esMarca(c) && !/fecha/i.test(c))
    for (const c of marcas) {
      const h = new Map<string, number>()
      for (const f of filas) { const v = f[c]; const x = typeof v === 'boolean' ? (v ? '1' : '0') : Number.isInteger(Number(v)) && v !== null && v !== '' ? String(Number(v)) : v == null || v === '' ? 'vacio' : 'texto'; h.set(x, (h.get(x) ?? 0) + 1) }
      for (const [x, n] of h) sal(`${lib}.marca.${clave(c)}.${x.replace('-', 'm')}`, n)
    }
    for (const c of orden.slice(1)) sal(`${lib}.distinto.${clave(c)}`, filas.filter((f) => trimestre(f[c]) !== 0 && trimestre(f[c]) !== trimestre(f.Fecha)).length)
    // Por trimestre de «Fecha», cuántos.
    for (let t = 1; t <= 4; t++) sal(`${lib}.t${t}.n`, filas.filter((f) => trimestre(f.Fecha) === t).length)
    // Cada documento: los trimestres de sus fechas, en el orden de arriba (p. ej. 344 = Fecha en el 3T y las otras dos en el 4T).
    for (const f of filas) {
      const cod = Number(orden.map((c) => trimestre(f[c])).join('')) || 0
      const base = `${lib}.a${Math.trunc(Number(f.Actividad) || 0)}.n${Math.trunc(Number(f.Numero) || 0)}`
      sal(base, cod)
      // En las recibidas, su TipoFactura (5 intracomunitaria, 7 inversión del sujeto pasivo…): decide su casilla del 303.
      if (lib === 'r' && Number.isInteger(Number(f.TipoFactura))) sal(`${base}.tf`, Number(f.TipoFactura))
      // En las emitidas, si lleva retención (sí/no, sin importe): el 130 [06] se compara documento a documento con Sumied.
      if (lib === 'e' && Number(f.CuotaRetencion ?? 0) !== 0) sal(`${base}.ret`, 1)
      for (const c of marcas) { const v = f[c]; if (v === true) sal(`${base}.${clave(c)}`, 1) }
    }
  }
} catch (err) {
  sal('fallo', 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('fallo.http', st)
  bien = false
}
process.exit(bien ? 0 : 1)
