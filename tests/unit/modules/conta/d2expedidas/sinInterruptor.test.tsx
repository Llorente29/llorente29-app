// tests/unit/modules/conta/d2expedidas/sinInterruptor.test.tsx
//
// D2 · Sin el interruptor, las expedidas quedan EXACTAMENTE como hoy: EnPielNueva pinta la pantalla de hoy byte a byte
// fuera de una pestaña del núcleo y dentro de una sin el aspecto nuevo; la de la piel, solo con los dos. Y el CSS de las
// expedidas con la piel no pinta nada sin el aspecto nuevo (como piel.css).

import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { PestanaContexto, type PestanaDeTrabajo } from '@/modules/conta/diseno/plantillas/pestana'
import { EnPielNueva } from '@/modules/conta/piel/EnPielNueva'
import { _reiniciarParaPruebas } from '@/modules/conta/piel/useAspecto'

// 21/12 · El marco: sin la cinta verde, salvo en la prueba que la enciende.
const marco = vi.hoisted(() => ({ cinta: 'hoy' as 'hoy' | 'cinta' }))
vi.mock('@/modules/conta/cinta360/useVaEnLaCinta', () => ({ useVaEnLaCinta: () => marco.cinta }))
afterEach(() => { marco.cinta = 'hoy' })

const nada = () => {}
const pestana: PestanaDeTrabajo = { id: 'p', activa: true, ponerNombre: nada, ponerCambios: nada, esDeEstaPestana: () => true }
const hoy = <div className="s-pagina"><h1>Facturas</h1><table><tbody><tr><td>A-1</td></tr></tbody></table></div>
const nueva = <div className="pl-exp-lista">Facturas expedidas</div>
// D6 · De fábrica es el nuevo; `elegido` es lo que la persona eligió (si eligió algo).
const en = (url: string, x: ReactNode, conPestana = true, elegido?: 'hoy' | 'nuevo') => {
  _reiniciarParaPruebas(elegido)
  return renderToStaticMarkup(<MemoryRouter initialEntries={[url]}>{conPestana ? <PestanaContexto.Provider value={pestana}>{x}</PestanaContexto.Provider> : x}</MemoryRouter>)
}

describe('D2 · EnPielNueva', () => {
  it('fuera del núcleo, la de hoy tal cual (aunque se pida el aspecto nuevo)', () => {
    expect(en('/conta/ventas/facturas?aspecto=nuevo', <EnPielNueva hoy={hoy} nueva={nueva} />, false)).toBe(en('/conta/ventas/facturas', hoy, false))
  })
  it('en una pestaña del núcleo sin haber elegido nada, la nueva (D6: de fábrica)', () => {
    expect(en('/conta/ventas/facturas', <EnPielNueva hoy={hoy} nueva={nueva} />)).toBe('<div class="pl-exp-lista">Facturas expedidas</div>')
  })
  it('en una pestaña del núcleo con el aspecto anterior elegido, la de hoy tal cual', () => {
    expect(en('/conta/ventas/facturas', <EnPielNueva hoy={hoy} nueva={nueva} />, true, 'hoy')).toBe(en('/conta/ventas/facturas', hoy, true, 'hoy'))
    expect(en('/conta/ventas/facturas?aspecto=hoy', <EnPielNueva hoy={hoy} nueva={nueva} />)).toBe(en('/conta/ventas/facturas?aspecto=hoy', hoy))
  })
  it('en una pestaña del núcleo con el aspecto nuevo, la de la piel', () => {
    expect(en('/conta/ventas/facturas?aspecto=nuevo', <EnPielNueva hoy={hoy} nueva={nueva} />)).toBe('<div class="pl-exp-lista">Facturas expedidas</div>')
  })
  it('en la cinta verde, siempre la nueva, elija lo que elija la persona', () => {
    marco.cinta = 'cinta'
    expect(en('/conta/ventas/facturas?aspecto=hoy', <EnPielNueva hoy={hoy} nueva={nueva} />, false, 'hoy')).toBe('<div class="pl-exp-lista">Facturas expedidas</div>')
  })
})

describe('D2 · expedidasPiel.css solo pinta con el aspecto nuevo', () => {
  const css = readFileSync(resolve(__dirname, '../../../../../src/modules/conta/nucleo/emitida/expedidasPiel.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const sel = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && !s.startsWith('@')).flatMap((s) => s.split(',').map((x) => x.trim()))
  it('tiene reglas', () => expect(sel.length).toBeGreaterThan(40))
  it.each(sel)('«%s» va detrás del interruptor o es de una pieza de la piel', (s) => {
    expect(s.startsWith(":root[data-piel='nueva']") || /^\.pl-[a-z]/.test(s)).toBe(true)
  })
})

describe('D2 · la ficha de expedidas: la de hoy no cambia', () => {
  const src = readFileSync(resolve(__dirname, '../../../../../src/modules/conta/nucleo/emitida/FichaEmitida.tsx'), 'utf8')
  it('la piel va en su rama (pielNueva = el aspecto nuevo de la persona) y vuelve antes de la de hoy', () => {
    const rama = src.indexOf('if (pielNueva) {')
    const deHoy = src.indexOf('<div className="kf-ficha kf-emitida kr"')
    expect(rama).toBeGreaterThan(0)
    expect(deHoy).toBeGreaterThan(rama)
    expect(src).toMatch(/const pielNueva = useAspectoNuevo\(\)/)
    // Lo de hoy no lleva ninguna pieza de la piel.
    expect(src.slice(src.indexOf('  // ── E3 · Lo que se pinta: la ventana'), rama)).not.toMatch(/pl-/)
    expect(src.slice(deHoy)).not.toMatch(/pl-|CampoPl|BarraHerramientas/)
  })
})
