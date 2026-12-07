// tests/unit/modules/conta/d1piel/pielCss.test.ts
//
// D1 · Sin el interruptor, piel.css no pinta nada: toda regla va debajo de :root[data-piel='nueva'] (que solo pone
// ConPiel a quien lleva el aspecto nuevo) o es de una pieza nueva .pl-*, que ninguna pantalla de hoy usa.

import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const CSS = readFileSync(resolve(__dirname, '../../../../../src/modules/conta/piel/piel.css'), 'utf8')

/** Los selectores de cada regla (también dentro de @media), sin comentarios. */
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

describe('D1 · piel.css solo pinta con el aspecto nuevo', () => {
  const todos = selectores(CSS)
  it('tiene reglas', () => expect(todos.length).toBeGreaterThan(100))
  it.each(todos)('«%s» va detrás del interruptor o es de una pieza nueva', (s) => {
    expect(s.startsWith(":root[data-piel='nueva']") || /^\.pl-[a-z]/.test(s)).toBe(true)
  })
  // D2 · En la fase 2 las pantallas pasan a la piel: puede usar las clases .pl-* el código que tira de la piel (importa de
  // piel/, que es lo que va detrás del interruptor) y el CSS cuyas reglas son todas de la piel (ver d2expedidas). Lo demás, no.
  it('ninguna pantalla de hoy usa las clases .pl-* (solo la piel y lo que va detrás del interruptor)', () => {
    const usadas = new Set<string>()
    const recorrer = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = resolve(dir, e.name)
        if (e.isDirectory()) { if (!p.endsWith('/piel')) recorrer(p) } else if (/\.(tsx?|css)$/.test(e.name)) {
          const texto = readFileSync(p, 'utf8')
          const dePiel = e.name.endsWith('.css')
            ? selectores(texto).every((x) => x.startsWith(":root[data-piel='nueva']") || /^\.pl-[a-z]/.test(x))
            : /from '@\/modules\/conta\/piel\//.test(texto)
          if (dePiel) continue
          for (const x of texto.matchAll(/["'\s.]pl-[a-z][a-z-]*/g)) usadas.add(`${p}: ${x[0]}`)
        }
      }
    }
    recorrer(resolve(__dirname, '../../../../../src'))
    expect([...usadas]).toEqual([])
  })
})
