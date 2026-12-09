// tests/unit/modules/conta/d4inicio/sinInterruptor.test.ts
//
// D4b · Sin el interruptor, el Inicio de hoy queda tal cual: el nuevo solo sale con el aspecto nuevo y dentro de una
// ventana del núcleo (useEnPielNueva), después de las mismas comprobaciones (empresa, cuenta), y su CSS no pinta nada
// sin el aspecto nuevo.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const raiz = resolve(__dirname, '../../../../../src/modules/conta/inicio')

describe('D4b · el Inicio de hoy no cambia', () => {
  const src = readFileSync(`${raiz}/InicioPage.tsx`, 'utf8')
  it('la rama nueva va con useEnPielNueva, tras las comprobaciones de siempre, y vuelve antes de pintar lo de hoy', () => {
    expect(src).toMatch(/const piel = useEnPielNueva\(\)/)
    const rama = src.indexOf('if (piel) {')
    expect(rama).toBeGreaterThan(src.indexOf('if (!accountId) return null'))
    expect(rama).toBeLessThan(src.indexOf('<Cabecera nombre='))
  })
})

describe('D4b · el CSS del Inicio (marco/inicio.css) solo pinta con el aspecto nuevo', () => {
  const css = readFileSync(`${raiz}/marco/inicio.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const sel = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && !s.startsWith('@')).flatMap((s) => s.split(',').map((x) => x.trim()))
  it('tiene reglas', () => expect(sel.length).toBeGreaterThan(40))
  it.each(sel)('«%s» va detrás del interruptor', (s) => expect(s.startsWith(":root[data-piel='nueva']")).toBe(true))
})
