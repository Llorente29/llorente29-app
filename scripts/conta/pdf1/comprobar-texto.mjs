#!/usr/bin/env node
// scripts/conta/pdf1/comprobar-texto.mjs <rutas.txt> [--carpeta=<dir>]
//
// PDF1 · La segunda mitad de la comprobación de los 54 PDF rehechos: lo que dice el TEXTO de cada PDF, leído con pdfjs como
// lo lee cualquiera (copiar y pegar, un buscador, un lector de facturas). Cada uno tiene que decir, en su retención,
// «Retención IRPF <n> %» y a su lado «-<importe> €» (el importe de su factura, con su signo escrito) y ninguno puede llevar
// la basura de antes (`" 1 2 6 , 0 0`). SOLO LEE.
//
// <rutas.txt>: las líneas de la segunda consulta de comprobar-54.sql, «ruta;número;retención en céntimos».
// Los PDF se bajan del almacén (conta-documentos) con SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno; o, con
// --carpeta, se leen de una carpeta donde ya están bajados (con el nombre del final de su ruta).
// Sale con 0 si los 54 dicen lo que tienen que decir; con 1, y cuáles no, si no.
import { readFileSync, existsSync } from 'node:fs'
import { join, basename } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const fichero = process.argv.slice(2).find((x) => !x.startsWith('--'))
const carpeta = process.argv.find((x) => x.startsWith('--carpeta='))?.slice('--carpeta='.length)
if (!fichero) { console.error('Uso: node scripts/conta/pdf1/comprobar-texto.mjs <rutas.txt> [--carpeta=<dir>]'); process.exit(2) }
const filas = readFileSync(fichero, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('linea')).map((l) => {
  const [ruta, numero, cent] = l.split(';')
  return { ruta, numero, cent: Number(cent) }
})
const url = process.env.SUPABASE_URL, clave = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!carpeta && (!url || !clave)) { console.error('Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (o --carpeta=<dir> con los PDF ya bajados).'); process.exit(2) }

const euros = (cent) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }).format(cent / 100)} €`
async function bytesDe(ruta) {
  if (carpeta) {
    const p = join(carpeta, basename(ruta))
    if (!existsSync(p)) throw new Error(`no está en la carpeta (${p})`)
    return new Uint8Array(readFileSync(p))
  }
  const r = await fetch(`${url}/storage/v1/object/conta-documentos/${ruta.split('/').map(encodeURIComponent).join('/')}`, { headers: { Authorization: `Bearer ${clave}`, apikey: clave } })
  if (!r.ok) throw new Error(`el almacén contesta ${r.status}`)
  return new Uint8Array(await r.arrayBuffer())
}
async function texto(b) {
  const d = await getDocument({ data: b, verbosity: 0 }).promise
  const partes = []
  for (let p = 1; p <= d.numPages; p++) partes.push(...(await (await d.getPage(p)).getTextContent()).items.map((x) => x.str ?? ''))
  return partes.join('|')
}

const mal = []
let bien = 0
for (const f of filas) {
  try {
    const t = await texto(await bytesDe(f.ruta))
    const esperado = `-${euros(f.cent)}`
    const re = new RegExp(`Retención IRPF [0-9,]+ %\\|[\\s|]*${esperado.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
    if (!re.test(t)) mal.push(`${f.numero}: no dice «Retención IRPF … %» con «${esperado}» al lado`)
    else if (/" ?1 ?2|"\s\d\s\d/.test(t)) mal.push(`${f.numero}: lleva la basura de antes (comillas y cifras con espacios)`)
    else bien++
  } catch (e) {
    mal.push(`${f.numero}: ${e instanceof Error ? e.message : String(e)}`)
  }
}
console.log(`PDF1 · texto de los PDF: ${bien} de ${filas.length} dicen «-<importe> €» en su retención.`)
if (mal.length) { console.log(mal.map((m) => `  ✗ ${m}`).join('\n')); process.exit(1) }
if (filas.length !== 54) { console.log(`  ✗ tenían que ser 54 y la lista trae ${filas.length}.`); process.exit(1) }
