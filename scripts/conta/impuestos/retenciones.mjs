#!/usr/bin/env node
// scripts/conta/impuestos/retenciones.mjs
//
// LOS DISEÑOS DE REGISTRO DEL 111 Y DEL 115, sacados de los Excel oficiales de la
// AEAT (dr111e16v18.xls y DR115e15v13.xls) y nunca escritos a mano. Los baja
// scripts/conta/fuentes.mjs (fuentes aeat-diseno-111 y aeat-diseno-115): el .xls
// queda tal cual en docs/conta/fuentes/aeat/ y sus celdas, como texto, en
// docs/conta/fuentes/textos/. De ese texto salen, fila a fila, el número, la
// posición, la longitud, el tipo, la descripción y la constante si la hay.
//
// Las casillas: el Excel del 115 las dice ([01]…[04]; la [05] es «Resultado a
// ingresar [03] - [04]»); el del 111 no, pero sus treinta campos de la liquidación
// (12 a 41) van en el orden de las casillas [01] a [30] del impreso. Lo ata la
// prueba (tests/conta/impuestos/retencionesFichero.test.ts) a su descripción.
//
// Escribe:
//   · docs/conta/referencia/dr111-115.json — los diseños, con la huella de cada Excel;
//   · supabase/functions/_shared/impuestos/drRetenciones.ts — lo mismo, para el generador.
//
//   node scripts/conta/impuestos/retenciones.mjs            → lee los textos y genera
//   node scripts/conta/impuestos/retenciones.mjs comprobar  → rehace el .ts desde el .json
//                                                             y falla si no es igual

import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

export const REFERENCIA = 'docs/conta/referencia/dr111-115.json'
export const MODULO = 'supabase/functions/_shared/impuestos/drRetenciones.ts'
export const DISENOS = {
  '111': { excel: 'dr111e16v18.xls', texto: 'aeat-diseno-111', version: '1.8', cabecera: 'M11100', pagina: 'dr M11101' },
  '115': { excel: 'DR115e15v13.xls', texto: 'aeat-diseno-115', version: '1.3', cabecera: 'DR 11500', pagina: 'DR 11501' },
}
const PRIMERA_111 = 12, ULTIMA_111 = 41

/** La casilla de un campo de la página 01. */
export function casillaDe(modelo, n, descripcion) {
  if (modelo === '111') return n >= PRIMERA_111 && n <= ULTIMA_111 ? String(n - PRIMERA_111 + 1).padStart(2, '0') : null
  if (/Resultado a ingresar/.test(descripcion)) return '05'
  return descripcion.match(/\[(\d{2})\]\s*$/)?.[1] ?? null
}

/** Las filas de una hoja del texto («## Hoja: <nombre>», celdas separadas por tabuladores). */
export function filasDe(texto, hoja) {
  const trozo = texto.split(/^## Hoja: /m).find((t) => t.split('\n')[0].trim() === hoja)
  if (!trozo) throw new Error(`Falta la hoja ${hoja}`)
  return trozo.split('\n').slice(1).map((l) => l.split('\t'))
}

export function camposDe(modelo, filas, esPagina) {
  const cab = filas.findIndex((f) => f.includes('Nº') && f.includes('Posic.'))
  if (cab < 0) throw new Error('Sin cabecera «Nº · Posic.»')
  const col = (re) => filas[cab].findIndex((x) => re.test(x))
  const [cN, cP, cL, cT, cD, cV, cC] = [/^Nº$/, /^Posic\.$/, /^Lon\.?$/, /^Tipo$/, /^Descripción$/, /^Validación$/, /^Contenido$/].map(col)
  const campos = [], entero = (x) => (/^\d+$/.test(x ?? '') ? Number(x) : null)
  for (const f of filas.slice(cab + 1)) {
    if (f.some((x) => /^total$/i.test(x.trim()))) {
      const n = f.find((x) => /^\d+$/.test(x))
      return { campos, total: n ? Number(n) : null }
    }
    if (entero(f[cN]) === null) continue
    const descripcion = f[cD] ?? ''
    const contenido = (cC >= 0 ? f[cC] : '') || ''
    campos.push({
      n: entero(f[cN]), pos: entero(f[cP]), lon: entero(f[cL]), tipo: f[cT] || null, descripcion,
      casilla: esPagina ? casillaDe(modelo, entero(f[cN]), descripcion) : null,
      constante: contenido.match(/^(?:Constante\s*)?"([^"]*)"$/)?.[1] ?? null,
      validacion: [cV >= 0 ? f[cV] : '', contenido].filter(Boolean).join(' ') || null,
    })
  }
  throw new Error('Sin la fila TOTAL')
}

export function moduloTs(ref) {
  return `// ${MODULO}
//
// NO SE TOCA A MANO: lo escribe scripts/conta/impuestos/retenciones.mjs desde
// ${REFERENCIA} (y este, desde los Excel oficiales de la AEAT del 111 y del 115).

import type { HojaDr } from './dr390e26.ts'

export interface DisenoRetenciones { version: string; sha256: string; cabecera: HojaDr; pagina: HojaDr }

export const DR_RETENCIONES: Readonly<Record<'111' | '115', DisenoRetenciones>> = ${JSON.stringify(ref.modelos, null, 2)}
`
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2] === 'comprobar') {
    const ref = JSON.parse(readFileSync(REFERENCIA, 'utf8'))
    if (readFileSync(MODULO, 'utf8') !== moduloTs(ref)) { console.error(`${MODULO} no es el que sale de ${REFERENCIA}.`); process.exit(1) }
    console.log(`${MODULO} = ${REFERENCIA}.`)
  } else {
    const modelos = {}
    for (const [modelo, d] of Object.entries(DISENOS)) {
      const texto = readFileSync(`docs/conta/fuentes/textos/${d.texto}.txt`, 'utf8')
      modelos[modelo] = {
        version: d.version, sha256: createHash('sha256').update(readFileSync(`docs/conta/fuentes/aeat/${d.excel}`)).digest('hex'),
        cabecera: camposDe(modelo, filasDe(texto, d.cabecera), false), pagina: camposDe(modelo, filasDe(texto, d.pagina), true),
      }
    }
    const ref = { fuente: Object.fromEntries(Object.entries(DISENOS).map(([m, d]) => [m, `docs/conta/fuentes/aeat/${d.excel}`])), modelos }
    writeFileSync(REFERENCIA, JSON.stringify(ref, null, 2) + '\n')
    writeFileSync(MODULO, moduloTs(ref))
    for (const [m, d] of Object.entries(modelos)) console.log(`${m} v${d.version}: cabecera ${d.cabecera.campos.length} campos, página 01 ${d.pagina.campos.length} campos / ${d.pagina.total} posiciones.`)
  }
}
