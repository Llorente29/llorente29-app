// tests/unit/modules/conta/r22/iva.test.ts
//
// R23r (30/11, decisión de Julio, opción A) · El IVA línea a línea (r22/iva.ts): cada línea redondeada, la cuota de cada
// tipo la suma de sus líneas, y la base de una línea que da su total. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { baseDeLinea, ivaDeLinea, resumenPorTipo } from '@/modules/conta/gestoria/r22/iva'

describe('R23r · el IVA línea a línea', () => {
  it('cada línea, redondeada', () => {
    expect(ivaDeLinea(165, 21)).toBe(35)
    expect(ivaDeLinea(62330, 21)).toBe(13089)
    expect(ivaDeLinea(0, 21)).toBe(0)
  })
  it('la cuota de un tipo es la suma de las de sus líneas, no el 21 % de la suma de las bases', () => {
    const ls = [2000, 40000, 20000, 165, 165].map((baseCent) => ({ baseCent, pct: 21 }))
    expect(resumenPorTipo(ls)).toEqual([{ tipo: 21, baseCent: 62330, ivaCent: 13090 }])
    expect(resumenPorTipo([{ baseCent: 10000, pct: 10 }, { baseCent: 10000, pct: 21 }]).map((x) => x.tipo)).toEqual([21, 10])
  })
  it('la base de una línea que da su total; ninguna, null', () => {
    expect(baseDeLinea(200, 21)).toBe(165)
    expect(baseDeLinea(9999, 21)).toBe(8264)
    expect(baseDeLinea(59996, 21)).toBeNull()
  })
})
