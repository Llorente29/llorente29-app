// tests/unit/modules/conta/d5inicio/sinInterruptor.test.ts
//
// D5 · Sin el interruptor «aspecto nuevo», nada cambia: el Inicio de cada módulo solo sale dentro de la rama nueva de
// InicioPage (la del D4b), y al elegir un módulo a la izquierda se abre, como siempre, la primera pantalla de su cinta.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const conta = resolve(__dirname, '../../../../../src/modules/conta')

describe('D5 · el Inicio de cada módulo, solo con el aspecto nuevo', () => {
  const src = readFileSync(`${conta}/inicio/InicioPage.tsx`, 'utf8')
  it('el del módulo sale dentro de `if (piel)`, antes de pintar lo de hoy', () => {
    const rama = src.indexOf('if (piel) {')
    const modulo = src.indexOf('<InicioDelModulo')
    expect(modulo).toBeGreaterThan(rama)
    expect(modulo).toBeLessThan(src.indexOf('<Cabecera nombre='))
  })
})

describe('D5 · elegir un módulo sin el aspecto nuevo: como siempre', () => {
  const src = readFileSync(`${conta}/nucleo/MarcoNucleo.tsx`, 'utf8')
  it('ir al Inicio va detrás de `aspectoNuevo`, y si no, sigue con la primera pantalla de su cinta', () => {
    const cuerpo = src.slice(src.indexOf('const elegirModulo = (m: Modulo) => {'))
    const fin = cuerpo.indexOf('\n  }\n')
    const f = cuerpo.slice(0, fin)
    expect(f).toMatch(/if \(aspectoNuevo && CON_INICIO\.has\(m\.id\)\) \{[^}]*irA\(INICIO\); return \}/)
    expect(f.indexOf('irA(INICIO)')).toBeLessThan(f.indexOf('if (primero) pulsar(primero)'))
  })
})
