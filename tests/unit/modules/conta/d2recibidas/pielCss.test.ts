// tests/unit/modules/conta/d2recibidas/pielCss.test.ts
//
// D2 · Sin el interruptor, los estilos de la lista y la ficha de recibidas con la piel nueva no pintan nada: toda regla
// va debajo de :root[data-piel='nueva'] (que solo pone ConPiel a quien lleva el aspecto nuevo) o es de una pieza nueva
// .pl-*, que ninguna pantalla de hoy usa (lo comprueba d1piel/pielCss.test.ts para todo src/).

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const DIR = resolve(__dirname, '../../../../../src/modules/conta/piel/recibidas')

/** Los selectores de cada regla (también dentro de @media y @container), sin comentarios. */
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

describe.each(['recibidas.css', 'ficha.css'])('D2 · %s solo pinta con el aspecto nuevo', (fichero) => {
  const todos = selectores(readFileSync(resolve(DIR, fichero), 'utf8'))
  it('tiene reglas', () => expect(todos.length).toBeGreaterThan(10))
  it.each(todos)('«%s» va detrás del interruptor o es de una pieza nueva', (s) => {
    expect(s.startsWith(":root[data-piel='nueva']") || /^\.pl-[a-z]/.test(s)).toBe(true)
  })
})
