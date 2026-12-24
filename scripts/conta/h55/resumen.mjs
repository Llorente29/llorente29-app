#!/usr/bin/env node
// scripts/conta/h55/resumen.mjs
//
// H55 · De las respuestas de ocr-albaran en modo «comparar» (una por línea, JSON) a «@@ clave valor»
// para la puerta de salida (scripts/conta/salida-segura.mjs): aciertos por campo, tokens, coste (en
// millonésimas de $), tiempo y cuántas suben al repaso. Las sesiones van numeradas (s01, s02…), sin id.
//
//   node scripts/conta/h55/resumen.mjs < medidas.jsonl | node scripts/conta/salida-segura.mjs

const CAMPOS = ['nif', 'numero', 'fecha', 'base', 'cuota', 'recargo', 'total', 'tipos']
const LINEAS = ['lineas_ref', 'lineas_leidas', 'lineas_emparejadas', 'lineas_descripcion', 'lineas_cantidad', 'lineas_precio']

let entrada = ''
process.stdin.setEncoding('utf8')
for await (const t of process.stdin) entrada += t
const medidas = entrada.split('\n').filter(Boolean).flatMap((l) => { try { return JSON.parse(l).medidas ?? [] } catch { return [{ error: 'respuesta' }] } })

const di = (k, v) => console.log(`@@ ${k} ${typeof v === 'boolean' ? Number(v) : Math.round(v ?? 0)}`)
const tot = { sesiones: 0, con_error: 0, leidas: 0, subidas: 0, validadas: 0, coste_micro_usd: 0, coste_primero_micro_usd: 0, ms: 0 }
const ac = Object.fromEntries([...CAMPOS, ...LINEAS].map((k) => [k, 0]))
const acPrimero = Object.fromEntries(CAMPOS.map((k) => [k, 0]))
const conTipos = { n: 0 }
const motivos = {}
// MIG1d · Lo que de verdad importa: de las que se guardarían solas («segura»), cuántas llevan mal algo de lo que distingue una factura.
const seguras = { n: 0, con_error: 0, distintas: 0 }
const CLAVES = ['nif', 'numero', 'fecha', 'total']
medidas.forEach((m, i) => {
  const s = `s${String(i + 1).padStart(2, '0')}`
  tot.sesiones++
  console.log(`@@ # ${s}`)
  if (m.error) { tot.con_error++; di(`${s}.error`, 1); return }
  if (m.referencia === 'validada') tot.validadas++
  di(`${s}.validada`, m.referencia === 'validada')
  for (const [paso, x] of [['primero', m.primero], ['repaso', m.repaso]]) {
    if (!x) continue
    di(`${s}.${paso}.tokens_entrada`, x.tokens_entrada); di(`${s}.${paso}.tokens_salida`, x.tokens_salida)
    di(`${s}.${paso}.coste_micro_usd`, (x.coste_usd ?? 0) * 1e6); di(`${s}.${paso}.ms`, x.ms)
    di(`${s}.${paso}.llamadas`, x.llamadas); di(`${s}.${paso}.cortada`, !!x.cortada)
    for (const mo of x.motivos ?? []) { di(`${s}.${paso}.repaso_${mo}`, 1); if (paso === 'primero') motivos[mo] = (motivos[mo] ?? 0) + 1 }
    tot.coste_micro_usd += (x.coste_usd ?? 0) * 1e6
    tot.ms += x.ms ?? 0
  }
  tot.coste_primero_micro_usd += (m.primero?.coste_usd ?? 0) * 1e6
  if (m.repaso) tot.subidas++
  if (m.primero?.aciertos) for (const k of CAMPOS) if (m.primero.aciertos[k] != null) acPrimero[k] += m.primero.aciertos[k]
  const a = m.aciertos
  di(`${s}.leida`, !!a)
  if (!a) return
  tot.leidas++
  if (a.tipos != null) conTipos.n++
  if (m.segura != null) {
    di(`${s}.segura`, m.segura)
    if (m.segura) seguras.n++
    if (m.segura && CLAVES.some((k) => a[k] === 0)) seguras.con_error++
    if (m.distintos?.length) seguras.distintas++
  }
  for (const k of [...CAMPOS, ...LINEAS]) { if (a[k] == null) continue; di(`${s}.${k}`, a[k]); ac[k] += a[k] }
})
console.log('@@ # total')
for (const [k, v] of Object.entries(tot)) di(k, v)
di('con_tipos_en_la_referencia', conTipos.n)
for (const [k, v] of Object.entries(seguras)) di(`seguras.${k}`, v)
for (const k of [...CAMPOS, ...LINEAS]) di(`aciertos.${k}`, ac[k])
for (const k of CAMPOS) di(`aciertos_sin_repaso.${k}`, acPrimero[k])
for (const [k, v] of Object.entries(motivos)) di(`motivo.${k}`, v)
if (tot.con_error) process.exitCode = 1
