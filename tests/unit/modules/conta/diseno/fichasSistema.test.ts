// tests/unit/modules/conta/diseno/fichasSistema.test.ts
//
// Paso 2 de Sumied (20/12) · Las fichas del sistema (.s-despacho en diseno/tokens.css) son las del lienzo aprobado y se leen
// con contraste. (26/12 · La barra clara, que las estrenó, se borró; las fichas siguen en la cinta y en el menú nuevo.)

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { textoFilaTrabajo } from '@/modules/conta/diseno/valores'

describe('Sistema · las fichas', () => {
  const css = readFileSync('src/modules/conta/diseno/tokens.css', 'utf8')
  const bloque = (selector: string) => {
    const i = css.indexOf(selector)
    expect(i, selector).toBeGreaterThan(0)
    return css.slice(i, css.indexOf('}', i))
  }
  const valor = (b: string, v: string) => new RegExp(`${v}:\\s*(#[0-9A-Fa-f]{6})`).exec(b)?.[1]?.toUpperCase()
  const claro = bloque('.s-despacho, .s-despacho .cx,')
  const oscuro = bloque(".s-despacho[data-tema='oscuro'], ")

  it('claro: las del lienzo', () => {
    expect([valor(claro, '--s-fondo'), valor(claro, '--s-superficie'), valor(claro, '--s-suave'), valor(claro, '--s-borde-decorativo'),
      valor(claro, '--s-tinta'), valor(claro, '--s-apoyo'), valor(claro, '--s-accion'), valor(claro, '--s-accion-suave'),
      valor(claro, '--s-ok'), valor(claro, '--s-duda'), valor(claro, '--s-falta'), valor(claro, '--s-oscuro')])
      .toEqual(['#F6F5F2', '#FFFFFF', '#F1EFEA', '#E3E1DB', '#17191F', '#5B616D', '#2450C8', '#EAF0FD', '#17744A', '#8A5000', '#B42318', '#121A2E'])
  })
  it('oscuro: las del lienzo', () => {
    expect([valor(oscuro, '--s-fondo'), valor(oscuro, '--s-superficie'), valor(oscuro, '--s-tinta'), valor(oscuro, '--s-accion'), valor(oscuro, '--s-ok'), valor(oscuro, '--s-falta')])
      .toEqual(['#0F1218', '#171B23', '#E9EBEF', '#8AACFF', '#62C897', '#F28B80'])
  })

  const lum = (h: string) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const contraste = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  for (const [nombre, b] of [['claro', claro], ['oscuro', oscuro]] as const) {
    it(`${nombre}: texto ≥ 4,5:1, controles ≥ 3:1`, () => {
      const v = (k: string) => valor(b, k) as string
      expect(contraste(v('--s-tinta'), v('--s-fondo'))).toBeGreaterThanOrEqual(4.5)
      expect(contraste(v('--s-apoyo'), v('--s-fondo'))).toBeGreaterThanOrEqual(4.5)
      expect(contraste(v('--s-sobre-accion'), v('--s-accion'))).toBeGreaterThanOrEqual(4.5)
      for (const [t, f] of [['--s-ok', '--s-ok-fondo'], ['--s-duda', '--s-duda-fondo'], ['--s-falta', '--s-falta-fondo']]) expect(contraste(v(t), v(f)), t).toBeGreaterThanOrEqual(4.5)
      expect(contraste(v('--s-borde-control'), v('--s-superficie'))).toBeGreaterThanOrEqual(3)
    })
  }
  it('la fila de trabajo dice cuántas aprueba', () => {
    expect(textoFilaTrabajo(12)).toEqual({ unaAUna: 'Una a una', aprobar: 'Aprobar 12' })
    expect(textoFilaTrabajo(1)).toEqual({ unaAUna: 'Revisar', aprobar: 'Aprobar' })
  })
})
