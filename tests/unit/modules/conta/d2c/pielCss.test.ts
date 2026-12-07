// tests/unit/modules/conta/d2c/pielCss.test.ts
//
// D2c · Sin el interruptor, el CSS de la piel del asiento general, del libro diario y de la Gestión de extractos
// bancarios no pinta nada: toda regla va debajo de :root[data-piel='nueva'] (que solo pone ConPiel a quien lleva el
// aspecto nuevo).

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const RAIZ = resolve(__dirname, '../../../../../src/modules/conta')
const FICHEROS = ['nucleo/asiento/asientoGeneralPiel.css', 'libro/libroDiarioPiel.css', 'nucleo/conciliar/conciliarPiel.css']

function selectores(css: string): string[] {
  const limpio = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: string[] = []
  const re = /([^{}]+)\{/g
  let m: RegExpExecArray | null
  while ((m = re.exec(limpio))) {
    const s = m[1].trim()
    if (!s || s.startsWith('@')) continue
    out.push(...s.split(',').map((x) => x.trim()).filter(Boolean))
  }
  return out
}

describe.each(FICHEROS)('D2c · %s solo pinta con el aspecto nuevo', (f) => {
  const todos = selectores(readFileSync(resolve(RAIZ, f), 'utf8'))
  it('tiene reglas', () => expect(todos.length).toBeGreaterThan(20))
  it.each(todos)('«%s» va detrás del interruptor', (s) => expect(s.startsWith(":root[data-piel='nueva']")).toBe(true))
})
