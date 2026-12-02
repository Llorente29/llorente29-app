// tests/unit/modules/conta/r23n/logo.test.ts
//
// A11 · El logo de la empresa en el resumen y el Excel: sus medidas se leen de la cabecera del PNG o del JPEG, y su tamaño
// mantiene la proporción (como mucho, el doble de ancho que de alto) sin deformarse. Logos inventados.

import { describe, expect, it } from 'vitest'
import { medidasDelLogo, tamanoDelLogo } from '@/modules/conta/gestoria/r23n/logo'
import { cabeceraJpeg, pngDePrueba } from './logoDePrueba'

describe('A11 · las medidas del logo', () => {
  it('de un PNG, su ancho y su alto (también con «data:…,» delante)', () => {
    expect(medidasDelLogo({ base64: pngDePrueba(300, 100), formato: 'PNG' })).toEqual({ ancho: 300, alto: 100 })
    expect(medidasDelLogo({ base64: `data:image/png;base64,${pngDePrueba(64, 64)}`, formato: 'PNG' })).toEqual({ ancho: 64, alto: 64 })
  })
  it('de un JPEG, las de su SOF', () => {
    expect(medidasDelLogo({ base64: cabeceraJpeg(1024, 512), formato: 'JPEG' })).toEqual({ ancho: 1024, alto: 512 })
  })
  it('sin logo o con algo que no es una imagen, null (sale como antes, sin logo)', () => {
    expect(medidasDelLogo(null)).toBeNull()
    expect(medidasDelLogo({ base64: '', formato: 'PNG' })).toBeNull()
    expect(medidasDelLogo({ base64: btoa('esto no es una imagen, es texto inventado'), formato: 'PNG' })).toBeNull()
    expect(medidasDelLogo({ base64: '%%%', formato: 'JPEG' })).toBeNull()
  })
})

describe('A11 · el tamaño del logo, sin deformar', () => {
  it('cuadrado o apaisado hasta 2:1: el alto pedido y el ancho por su proporción', () => {
    expect(tamanoDelLogo({ ancho: 100, alto: 100 }, 12)).toEqual({ ancho: 12, alto: 12 })
    expect(tamanoDelLogo({ ancho: 300, alto: 200 }, 40)).toEqual({ ancho: 60, alto: 40 })
    expect(tamanoDelLogo({ ancho: 200, alto: 100 }, 12)).toEqual({ ancho: 24, alto: 12 })
  })
  it('más ancho que 2:1: el doble del alto de ancho y el alto baja en la misma proporción', () => {
    const t = tamanoDelLogo({ ancho: 600, alto: 100 }, 12)!
    expect(t.ancho).toBe(24)
    expect(t.alto).toBe(4)
    expect(t.ancho / t.alto).toBeCloseTo(6)
  })
  it('alto: el pedido, nunca más', () => {
    expect(tamanoDelLogo({ ancho: 100, alto: 400 }, 40)).toEqual({ ancho: 10, alto: 40 })
  })
  it('sin medidas, null', () => {
    expect(tamanoDelLogo(null, 12)).toBeNull()
    expect(tamanoDelLogo({ ancho: 0, alto: 10 }, 12)).toBeNull()
  })
})
