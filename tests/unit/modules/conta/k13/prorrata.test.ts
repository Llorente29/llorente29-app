import { describe, expect, it } from 'vitest'
import { partirIvaDeducible, pctDeducibleDeLaFactura } from '@/modules/conta/lib/ivaDeducible'

// K13r · La prorrata del IVA (Julio, 05/12, como ERP10).
describe('K13r · el % deducible de una recibida', () => {
  it('sin casilla ni % propio: todo deducible (QBO)', () => {
    expect(pctDeducibleDeLaFactura({ propio: null, prorrata: false, prorrataEmpresa: 80 })).toBeNull()
    expect(pctDeducibleDeLaFactura({ propio: null, prorrata: null, prorrataEmpresa: null })).toBeNull()
  })
  it('con la casilla, el % de prorrata de la empresa', () => {
    expect(pctDeducibleDeLaFactura({ propio: null, prorrata: true, prorrataEmpresa: 80 })).toBe(80)
  })
  it('con la casilla y sin prorrata en la empresa, no cambia nada', () => {
    expect(pctDeducibleDeLaFactura({ propio: null, prorrata: true, prorrataEmpresa: null })).toBeNull()
  })
  it('el % propio de la factura (el coche al 50 %) manda sobre la prorrata', () => {
    expect(pctDeducibleDeLaFactura({ propio: 50, prorrata: true, prorrataEmpresa: 80 })).toBe(50)
    expect(pctDeducibleDeLaFactura({ propio: 0, prorrata: true, prorrataEmpresa: 80 })).toBe(0)
  })
  it('al 80 %, lo no deducible de 21,00 € de cuota va al gasto: 4,20 €', () => {
    expect(partirIvaDeducible(2100, 10000, pctDeducibleDeLaFactura({ propio: null, prorrata: true, prorrataEmpresa: 80 })))
      .toEqual({ cuota: 1680, base: 8000, cuotaNo: 420, baseNo: 2000 })
  })
})
