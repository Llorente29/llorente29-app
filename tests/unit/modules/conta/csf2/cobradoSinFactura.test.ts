// CSF2 (24/12) · «Cobrado sin factura»: una cifra, y su desglose suma esa cifra. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { aSinFactura, fraseSinFactura, noEsParaTi, porVia, totalSinFactura } from '@/modules/conta/facturacion/recibos/cobradoSinFactura'

const f = (clave: string, via: string, cent: number, x: Record<string, unknown> = {}) =>
  ({ clave, via, fecha: '2099-12-01', cent, party_id: null, nombre: 'Persona Inventada', concepto: 'Cuota', motivo: 'Aún no se ha preparado su factura.', puede_ser: null, ...x })

describe('CSF2 · cobrado sin factura', () => {
  const l = aSinFactura({ aplica: true, desde: '2099-11-01', cobros: 3, cent: 1, filas: [f('a', 'GoCardless', 6050), f('b', 'Banco', 18150, { puede_ser: '2099/1/12' }), f('c', 'GoCardless', 2541, { nombre: null })] })
  it('la cifra es la suma de las filas que se ven, no la que diga otro', () => {
    expect(totalSinFactura(l.filas)).toBe(26741)
    expect(fraseSinFactura(l.filas)).toBe('3 cobros sin factura: 267,41 €')
    expect(fraseSinFactura(l.filas.slice(0, 1))).toBe('1 cobro sin factura: 60,50 €')
  })
  it('el desglose por vía suma la cifra y los cobros', () => {
    const v = porVia(l.filas)
    expect(v).toEqual([{ via: 'Banco', n: 1, cent: 18150 }, { via: 'GoCardless', n: 2, cent: 8591 }])
    expect(v.reduce((t, x) => t + x.cent, 0)).toBe(totalSinFactura(l.filas))
  })
  it('la empresa que no se vigila no aplica; sin cliente, nulo; con la factura que puede ser', () => {
    expect(aSinFactura({ aplica: false })).toEqual({ aplica: false, desde: null, filas: [] })
    expect(aSinFactura(null).aplica).toBe(false)
    expect(l.filas[2].cliente).toBeNull()
    expect(l.filas[1].puedeSer).toBe('2099/1/12')
  })
  it('quien no es administrador ni encargado no ve un fallo; lo demás, sí', () => {
    expect(noEsParaTi('conta_cobrado_sin_factura: Solo un administrador o un encargado de la cuenta ve lo cobrado sin factura.')).toBe(true)
    expect(noEsParaTi('No tienes permiso para esta empresa. Pídeselo al administrador de tu despacho.')).toBe(true)
    expect(noEsParaTi('La base no contesta')).toBe(false)
    expect(noEsParaTi(null)).toBe(false)
  })
})
