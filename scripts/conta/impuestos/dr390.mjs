#!/usr/bin/env node
// scripts/conta/impuestos/dr390.mjs
//
// ANU1b · EL DISEÑO DE REGISTRO DEL 390, sacado del Excel oficial de la AEAT
// (docs/conta/fuentes/aeat/dr390e2026.xlsx, vers. 1.00) y nunca escrito a mano.
// De cada página (01, 02, 02B, 03, 04, 05, 06, 07 y 08) se leen, fila a fila, el
// número, la posición, la longitud, el tipo, la descripción, la casilla ([NNN]) y
// la constante si la hay. Las posiciones del Excel son fórmulas: se leen sus
// valores calculados, y el generador las comprueba una a una contra la longitud.
//
// Escribe:
//   · docs/conta/referencia/dr390e2026.json — el diseño, con la huella del Excel;
//   · supabase/functions/_shared/impuestos/dr390e26.ts — el mismo diseño, para el
//     generador (Deno y las pruebas).
//
//   node scripts/conta/impuestos/dr390.mjs            → lee el Excel y genera
//   node scripts/conta/impuestos/dr390.mjs comprobar  → rehace el .ts desde el .json
//                                                       y falla si no es igual

import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { leerExcel } from '../i01/dr303.mjs'

export const EXCEL = 'docs/conta/fuentes/aeat/dr390e2026.xlsx'
export const REFERENCIA = 'docs/conta/referencia/dr390e2026.json'
export const MODULO = 'supabase/functions/_shared/impuestos/dr390e26.ts'
/** Hoja del Excel → nombre de la página en el fichero. */
export const HOJAS = { 'Pág. 0': 'DP39000', 'Pág. 1': 'DP39001', 'Pág. 2': 'DP39002', 'Pág. 2 bis': 'DP3900B', 'Pág. 3': 'DP39003', 'Pág. 4': 'DP39004', 'Pág. 5': 'DP39005', 'Pág. 6': 'DP39006', 'Pág. 7': 'DP39007', 'Pág. 8': 'DP39008' }

/** Los campos de una hoja: las filas que empiezan por un número de orden (la de la cabecera, la «***» del cierre, incluidas). */
export function campos390(filas) {
  const cab = filas.findIndex((f) => f.includes('Nº') && f.includes('Posic.'))
  if (cab < 0) throw new Error('Sin cabecera «Nº · Posic.»')
  const col = (n) => filas[cab].indexOf(n)
  const [cN, cP, cL, cT, cD, cV, cC] = ['Nº', 'Posic.', 'Lon', 'Tipo', 'Descripción', 'Validación', 'Contenido'].map(col)
  const out = []
  const fin = filas.findIndex((f, i) => i > cab && /^total$/i.test(f[cN] ?? ''))
  for (const f of filas.slice(cab + 1, fin < 0 ? undefined : fin)) {
    if (!/^\d+$/.test(f[cN] ?? '')) continue
    const desc = f[cD] ?? ''
    const resto = [cV >= 0 ? f[cV] : null, cC >= 0 ? f[cC] : null].filter(Boolean).join(' ')
    const constante = (resto.match(/Constante\s*"([^"]*)"/i) ?? desc.match(/Constante[.\s]*"([^"]*)"/i) ?? resto.match(/^"([^"]*)"$/) ?? [])[1] ?? null
    const casilla = (desc.match(/\[(\d{1,3}|[JK]\d)\]\.?\s*$/) ?? [])[1] ?? null
    out.push({
      n: Number(f[cN]),
      pos: /^\d+$/.test(f[cP] ?? '') ? Number(f[cP]) : null,
      lon: /^\d+$/.test(f[cL] ?? '') ? Number(f[cL]) : null,
      tipo: f[cT] ?? null,
      descripcion: desc,
      casilla,
      constante,
      validacion: resto || null,
    })
  }
  const numero = fin < 0 ? undefined : filas[fin].slice(1).find((c) => /^\d+$/.test(c ?? ''))
  return { campos: out, total: numero ? Number(numero) : null }
}

export function moduloTs(ref) {
  return `// ${MODULO}
//
// NO SE TOCA A MANO: lo escribe scripts/conta/impuestos/dr390.mjs desde
// ${REFERENCIA} (y este, desde el Excel oficial de la AEAT
// dr390e2026.xlsx, vers. ${ref.version}, sha256 ${ref.sha256}).

export interface CampoDr { n: number; pos: number | null; lon: number | null; tipo: string | null; descripcion: string; casilla: string | null; constante: string | null; validacion: string | null }
export interface HojaDr { campos: CampoDr[]; total: number | null }

export const DR390E26 = ${JSON.stringify({ version: ref.version, sha256: ref.sha256, hojas: ref.hojas }, null, 2)} as const satisfies { version: string; sha256: string; hojas: Record<string, HojaDr> }
`
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2] === 'comprobar') {
    const ref = JSON.parse(readFileSync(REFERENCIA, 'utf8'))
    if (readFileSync(MODULO, 'utf8') !== moduloTs(ref)) { console.error(`${MODULO} no es el que sale de ${REFERENCIA}.`); process.exit(1) }
    console.log(`${MODULO} = ${REFERENCIA} (${Object.keys(ref.hojas).length} hojas).`)
  } else {
    const bytes = readFileSync(EXCEL)
    const hojas = leerExcel(EXCEL)
    const ref = {
      fuente: EXCEL, version: '1.00',
      sha256: createHash('sha256').update(bytes).digest('hex'),
      hojas: Object.fromEntries(Object.entries(HOJAS).map(([h, n]) => { if (!hojas[h]) throw new Error(`Falta la hoja ${h}`); return [n, campos390(hojas[h])] })),
    }
    writeFileSync(REFERENCIA, JSON.stringify(ref, null, 2) + '\n')
    writeFileSync(MODULO, moduloTs(ref))
    console.log(`Diseño 390 (sha256 ${ref.sha256.slice(0, 12)}…): ${Object.entries(ref.hojas).map(([h, v]) => `${h} ${v.campos.length} campos/${v.total}`).join(', ')}.`)
  }
}
