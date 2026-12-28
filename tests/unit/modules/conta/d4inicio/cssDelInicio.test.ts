// tests/unit/modules/conta/d4inicio/cssDelInicio.test.ts
//
// D4b · El CSS del Inicio no pinta nada fuera del aspecto nuevo.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const raiz = resolve(__dirname, '../../../../../src/modules/conta/inicio')

describe('D4b · el CSS del Inicio (marco/inicio.css) solo pinta con el aspecto nuevo', () => {
  const css = readFileSync(`${raiz}/marco/inicio.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const sel = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && !s.startsWith('@')).flatMap((s) => s.split(',').map((x) => x.trim()))
  it('tiene reglas', () => expect(sel.length).toBeGreaterThan(40))
  it.each(sel)('«%s» va detrás del interruptor', (s) => expect(s.startsWith(":root[data-piel='nueva']")).toBe(true))
})
