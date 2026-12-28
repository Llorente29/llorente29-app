// tests/unit/modules/conta/d2expedidas/expedidasCss.test.ts
//
// D2 · El CSS de las expedidas no pinta nada fuera de sus piezas (como piel.css).

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('D2 · expedidasPiel.css solo pinta lo suyo', () => {
  const css = readFileSync(resolve(__dirname, '../../../../../src/modules/conta/nucleo/emitida/expedidasPiel.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const sel = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && !s.startsWith('@')).flatMap((s) => s.split(',').map((x) => x.trim()))
  it('tiene reglas', () => expect(sel.length).toBeGreaterThan(40))
  it.each(sel)('«%s» cuelga de la piel o es de una pieza suya', (s) => {
    expect(s.startsWith(":root[data-piel='nueva']") || /^\.pl-[a-z]/.test(s)).toBe(true)
  })
})
