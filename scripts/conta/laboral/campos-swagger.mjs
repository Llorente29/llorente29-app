// scripts/conta/laboral/campos-swagger.mjs
//
// LAB2 · Los campos que da la API de laboral de Cegid (DiezNOM), una línea por esquema, desde el Swagger público ya
// guardado en un fichero (scripts/conta/diez/swagger.mjs). Sin credenciales y sin datos de nadie: solo nombres.
//
//   node scripts/conta/laboral/campos-swagger.mjs swagger-apinom.json

import { readFileSync } from 'node:fs'

const doc = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const tipo = (s) => {
  if (!s) return '—'
  if (s.$ref) return String(s.$ref).split('/').pop()
  if (s.type === 'array') return `${tipo(s.items)}[]`
  return s.format ?? s.type ?? '—'
}

// LCN1: todas las operaciones (también las de escribir), para la prueba de la lista blanca.
for (const [ruta, metodos] of Object.entries(doc.paths ?? {})) {
  for (const m of Object.keys(metodos)) console.log(`RUTA ${m.toUpperCase()} ${ruta}`)
}
for (const [ruta, metodos] of Object.entries(doc.paths ?? {})) {
  const get = metodos.get
  if (!get) continue
  // LCN1: con sus parámetros (* = obligatorio), para pedir cada lectura con lo que de verdad pide.
  const pide = (get.parameters ?? []).map((p) => `${p.name}${p.required ? '*' : ''}(${p.in})`).join(', ')
  console.log(`GET ${ruta} [${pide}] → ${tipo(Object.values(get.responses?.['200']?.content ?? {})[0]?.schema)}`)
}
for (const [nombre, s] of Object.entries(doc.components?.schemas ?? {})) {
  const campos = Object.entries(s.properties ?? {}).map(([k, v]) => `${k}:${tipo(v)}`)
  console.log(`ESQUEMA ${nombre} (${campos.length}): ${campos.join(', ')}`)
}
