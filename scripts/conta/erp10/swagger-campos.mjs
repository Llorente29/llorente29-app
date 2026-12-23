// scripts/conta/erp10/swagger-campos.mjs
//
// UEV (21/12) · Lo que dice el Swagger PÚBLICO de apiCON de unos campos (descripción y valores), sin credenciales ni datos de nadie.
//   node scripts/conta/erp10/swagger-campos.mjs TipoFactura,Clave340,Pais
const CAMPOS = (process.argv[2] || 'TipoFactura').split(',').map((x) => x.trim()).filter(Boolean)
const BASE = 'https://apicon.diezsoftware.com'
let s = null
for (const c of ['/swagger/docs/v1', '/swagger/v1/swagger.json']) {
  try { const r = await fetch(BASE + c); if (r.ok) { s = await r.json(); break } } catch { /* siguiente */ }
}
if (!s) { console.log('Swagger: no se pudo leer'); process.exit(0) }
const defs = s.definitions ?? s.components?.schemas ?? {}
for (const [n, d] of Object.entries(defs)) {
  const p = d.properties ?? {}
  const hay = CAMPOS.filter((c) => c in p)
  if (!hay.length || !/estimac|emitid|recibid/i.test(n)) continue
  console.log(`== ${n}`)
  for (const c of hay) console.log(`  ${c}: ${JSON.stringify(p[c]).slice(0, 900)}`)
}
