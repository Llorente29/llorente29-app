// scripts/conta/erp10/prueba-pdf-99999.ts
//
// ALT4b (19/12) · Medir cómo contesta getfile de ERP10 (emitida y recibida de estimación) y si los otros gastos/ingresos tienen
// el suyo en el Swagger. SOLO LECTURA; nunca imprime contenido ni valores: solo forma (códigos, largos, marcas).
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=1 [EJERCICIO=2026 ACTIVIDAD=2] npx tsx scripts/conta/erp10/prueba-pdf-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const EJ = Number(process.env.EJERCICIO ?? new Date().getFullYear())
const ACT = Number(process.env.ACTIVIDAD ?? 2)
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

try {
  const r = await fetch(`${BASE}/swagger/docs/v1`)
  const sw = (await r.json()) as { paths?: Record<string, Record<string, { produces?: string[] }>> }
  for (const ruta of Object.keys(sw.paths ?? {}).filter((x) => /getfile|download|descargar/i.test(x) && /estimacion/i.test(x)))
    for (const m of Object.keys(sw.paths![ruta])) sal(`ruta.${m}.${quitar(ruta).slice(0, 60)}`, (sw.paths![ruta][m].produces ?? []).length)
} catch { sal('swagger.fallo', 1) }

if (!/^\d{1,6}$/.test(LEER)) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const l = new ClienteErp10({
  base: BASE, nombreBd: k.nombre_bd,
  claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER, almacen, escribir: false, pausaMs: 200,
})

// Forma de lo que contesta: comillas JSON, base64, %PDF tras decodificar.
function forma(clave: string, status: number, txt: string) {
  sal(`${clave}.http`, status)
  sal(`${clave}.largo`, txt.length)
  if (status !== 200) return
  sal(`${clave}.empieza_comilla`, txt.startsWith('"'))
  let s = txt
  try { const j = JSON.parse(txt); if (typeof j === 'string') s = j; else sal(`${clave}.json_no_texto`, 1) } catch { sal(`${clave}.no_json`, 1) }
  sal(`${clave}.es_base64`, /^[A-Za-z0-9+/=\s]+$/.test(s) && s.length > 0)
  sal(`${clave}.pdf_tras_base64`, Buffer.from(s, 'base64').subarray(0, 5).toString('latin1') === '%PDF-')
  sal(`${clave}.pdf_directo`, s.startsWith('%PDF'))
  sal(`${clave}.bytes_decod`, Buffer.from(s, 'base64').length)
}

try {
  sal('entrar', !!(await l.asegurarToken()))
  const em = await l.emitidasEstimacion({ ejercicio: EJ, actividad: ACT, top: 5 })
  sal('emitidas.n', em.length)
  for (const [i, f] of em.slice(0, 4).entries()) {
    const n = Number(f.Numero)
    for (let t = 1; t <= 3; t++) {
      const g = await l.get<unknown>(`/api/facturasestimaciones/emitida/getfile/${EJ}/${n}/${ACT}`)
      forma(`emi${i}.t${t}`, g.status, g.txt)
      if (g.status === 200) break
    }
  }
  const re = await l.recibidasEstimacion({ ejercicio: EJ, actividad: ACT, top: 5 })
  sal('recibidas.n', re.length)
  for (const [i, f] of re.slice(0, 4).entries()) {
    const n = Number(f.Numero)
    for (let t = 1; t <= 3; t++) {
      const g = await l.get<unknown>(`/api/facturasestimaciones/recibida/getfile/${EJ}/${LEER}/${n}/${ACT}`)
      forma(`rec${i}.t${t}`, g.status, g.txt)
      if (g.status === 200) break
    }
  }
} catch (err) { sal('fallo', 1); console.log(String((err as Error).message).slice(0, 120).replace(/[0-9A-Z]{9}/g, 'X')) }
