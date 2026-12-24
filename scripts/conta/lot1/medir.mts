// scripts/conta/lot1/medir.mts
//
// LOT1 · Los lotes de Anthropic, DE VERDAD, con el ocr-albaran de la rama servido en local (scripts/conta/e10/servir.mts: base de mentira) y las
// facturas inventadas del D01. Da vueltas como el reloj de Drive hasta que se leen, y dice cuántas vueltas, cuánto tardan, cuánto cuestan y si el
// número y el total son los del papel. Todo inventado (T11).
//
//   ANTHROPIC_API_KEY=… deno run -A --no-config scripts/conta/lot1/medir.mts

import { costeDe, type Uso } from '../../../supabase/functions/_shared/lecturaEscalado.ts'

const KEY = Deno.env.get('ANTHROPIC_API_KEY')
if (!KEY) { console.log('Falta la clave.'); Deno.exit(1) }
const CASOS = ['f01-mercancia.pdf', 'f03-retencion.pdf', 'f05-rectificativa.pdf', 'f09-torcida.jpg']
const ESPERA_MS = 25 * 60_000
const FICHEROS = Object.fromEntries(CASOS.map((c) => [`cuenta/${c}`, `tests/conta/d01/facturas-inventadas/${c}`]))
const escrito = await Deno.makeTempFile({ prefix: 'lot1-' })
const p = new Deno.Command('deno', {
  args: ['run', '-A', '--no-config', '--import-map=scripts/conta/e10/mapa.json', 'scripts/conta/e10/servir.mts', 'supabase/functions/ocr-albaran/index.ts'],
  env: { SUPABASE_URL: 'http://base-falsa', SUPABASE_SERVICE_ROLE_KEY: 'clave-interna', SUPABASE_ANON_KEY: 'anon', ANTHROPIC_API_KEY: KEY, E10_MODO: 'real', E10_FICHEROS: JSON.stringify(FICHEROS), E10_ESCRITO: escrito },
  stdout: 'null', stderr: 'inherit',
}).spawn()
for (let i = 0; i < 120; i++) {
  try { await fetch('http://localhost:8000', { method: 'OPTIONS' }).then((r) => r.body?.cancel()); break } catch { await new Promise((ok) => setTimeout(ok, 500)) }
}
const pedir = async (caso: string, lote?: unknown) => {
  const r = await fetch('http://localhost:8000', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer clave-interna', 'x-internal-key': 'clave-interna' },
    body: JSON.stringify({ account_id: 'cuenta', file_paths: [`cuenta/${caso}`], modo: 'factura', ...(lote ? { lote } : {}) }),
  })
  // deno-lint-ignore no-explicit-any
  return { http: r.status, j: await r.json() as any }
}
let mal = 0
const out = ['## LOT1 · Lectura por lotes, de verdad', '', '| Factura | Vueltas | Tarda | Lotes | Modelo | Igual que leída en el acto |', '|---|---|---|---|---|---|']
try {
  const t0 = Date.now()
  const filas = await Promise.all(CASOS.map(async (caso) => {
    const acto = await pedir(caso)
    let r = await pedir(caso, { lote: null, pedidas: [], hechas: [], lotes: [] }), vueltas = 1, estado = r.j.lote
    while (r.http === 202 && Date.now() - t0 < ESPERA_MS) {
      await new Promise((ok) => setTimeout(ok, 15_000))
      r = await pedir(caso, estado); vueltas++
      if (r.http === 202) estado = r.j.lote
    }
    const claves = (x: { j: { factura?: { factura?: { numeroClave?: string; fecha?: string; total?: number; proveedor?: { nif?: string } } } } }) => { const f = x.j.factura?.factura; return JSON.stringify([f?.numeroClave, f?.fecha, f?.total, f?.proveedor?.nif]) }
    const igual = r.http === 200 && claves(r) === claves(acto)
    if (!igual) mal++
    return { caso, vueltas, seg: Math.round((Date.now() - t0) / 1000), lotes: estado?.lotes?.length ?? 0, http: r.http, modelo: r.j.ai_model ?? '—', igual }
  }))
  const guardado = Deno.readTextFileSync(escrito)
  for (const f of filas) out.push(`| ${f.caso} | ${f.vueltas} | ${f.seg} s | ${f.lotes} | ${f.modelo} | ${f.igual ? 'sí' : `NO (http ${f.http})`} |`)
  // Lo que gastó cada llamada: las del acto y las de los lotes, por su service_tier.
  const gasto: Record<string, { n: number; usd: number }> = {}
  for (const m of guardado.matchAll(/"modelo":"([^"]+)","que":"[^"]+","usage":(\{(?:[^{}]|\{[^{}]*\})*\})/g)) {
    const u = JSON.parse(m[2]) as Uso
    const g = (gasto[u.service_tier ?? 'sin dato'] ??= { n: 0, usd: 0 })
    g.n++; g.usd += costeDe(m[1], u) ?? 0
  }
  out.push('', ...Object.entries(gasto).map(([k, g]) => `- ${k}: ${g.n} llamadas, ${g.usd.toFixed(5)} $`))
} finally { p.kill('SIGTERM') }
console.log(out.join('\n'))
const resumen = Deno.env.get('GITHUB_STEP_SUMMARY')
if (resumen) Deno.writeTextFileSync(resumen, out.join('\n') + '\n', { append: true })
if (mal) Deno.exit(1)
