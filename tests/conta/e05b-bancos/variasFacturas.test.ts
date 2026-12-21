// tests/conta/e05b-bancos/variasFacturas.test.ts
//
// K7 (Julio, 21/12) · Casar un pago o un cobro con varias facturas del mismo tercero: el destino es el que ya arma el motor
// para varias (conciliacion.ts), con una sola es el de siempre, y lo que bank_casar rechazaría se dice antes. Datos inventados.
import { describe, expect, it, vi } from 'vitest'

const motor = vi.hoisted(() => ({ confirmar: vi.fn() }))
vi.mock('@/modules/conta/services/bancosService', () => ({ bancos: motor }))

import { casadoConFactura, casadoConFacturas, cobroConFacturas, porQueNo, type FacturaEmitidaPendiente } from '@/modules/conta/nucleo/bancos/factura'
import { casarConVarias } from '@/modules/conta/nucleo/bancos/conciliar'
import { fraseMientrasCorre } from '@/modules/conta/nucleo/bancos/pasada'
import type { MovimientoBanco } from '@/modules/conta/lib/bancosVista'
import type { FacturaPendiente } from '@/modules/conta/services/bancosPantallas'

const mov = (importeCent: number): MovimientoBanco => ({
  id: 'm1', cuentaId: 'b', fecha: '2026-11-16', importeCent, conceptoBanco: 'TRANSFERENCIA PROVEEDOR DE PRUEBA', conceptoLimpio: 'Proveedor de Prueba',
  estado: 'por_aclarar', confianza: null, porque: null, propuesta: null, casado: null, tarjeta: null, ticket: null, motivoIgnorado: null,
} as MovimientoBanco)
const r = (id: string, pendienteCent: number, proveedor = 'Proveedor de Prueba', cuenta = '40000501'): FacturaPendiente =>
  ({ id, numero: `F-${id}`, fecha: '2026-11-02', pendienteCent, proveedor, terceroId: 't1', cuentaTercero: cuenta })
const e = (id: string, pendienteCent: number, cuenta430 = '43000007'): FacturaEmitidaPendiente =>
  ({ id, numero: `E-${id}`, fecha: '2026-11-02', pendienteCent, cliente: 'Cliente de Prueba', alias: [], cuenta430, terceroId: 'c1' })

describe('K7 · varias facturas', () => {
  it('un pago con dos: el destino del motor («Pago a …», su 400, cada factura con lo que le queda)', () => {
    const c = casadoConFacturas(mov(-15000), [r('a', 10000), r('b', 5000)])
    expect(c.destino).toEqual({ tipo: 'factura_recibida', facturas: [{ id: 'a', importe: 100 }, { id: 'b', importe: 50 }], cuenta_tercero: '40000501', tercero_id: 't1', concepto: 'Pago a Proveedor de Prueba' })
    expect(c.importeCent).toBe(15000)
  })
  it('con una sola, el de siempre', () => {
    expect(casadoConFacturas(mov(-10000), [r('a', 10000)])).toEqual(casadoConFactura(mov(-10000), r('a', 10000)))
  })
  it('un cobro con dos: la 430 por todo el ingreso y cada factura con lo suyo', () => {
    const c = cobroConFacturas(mov(16000), [e('a', 10000), e('b', 5000)])
    expect(c.destino).toEqual({ tipo: 'factura_emitida', tercero_id: 'c1', concepto: 'Cobro de Cliente de Prueba', lineas: [{ cuenta: '43000007', importe: 160 }],
      facturas: [{ id: 'a', importe: 100 }, { id: 'b', importe: 50 }] })
  })
  it('lo que bank_casar rechazaría se dice antes', () => {
    expect(porQueNo(mov(-15000), [r('a', 10000)])).toBeNull()
    expect(porQueNo(mov(-15000), [r('a', 10000), r('b', 5000)])).toBeNull()
    expect(porQueNo(mov(-15001), [r('a', 10000), r('b', 5000)])).toMatch(/suman 150,00 € y el pago es de 150,01 €/)
    expect(porQueNo(mov(-15000), [r('a', 10000), r('b', 5000, 'Otro Proveedor', '40000999')])).toMatch(/proveedores distintos/)
    expect(porQueNo(mov(16000), [e('a', 10000), e('b', 5000)])).toBeNull()
    expect(porQueNo(mov(14000), [e('a', 10000), e('b', 5000)])).toMatch(/llegar para todas/)
  })
  it('casarConVarias: una llamada al motor, «probable» y sin regla; si no se puede, ni la intenta', async () => {
    motor.confirmar.mockReset().mockResolvedValue({ asiento: 'x', creado: true })
    const t = await casarConVarias(mov(-15000), [r('a', 10000), r('b', 5000)], 'Proveedor de Prueba')
    expect(motor.confirmar).toHaveBeenCalledTimes(1)
    expect(motor.confirmar.mock.calls[0][3]).toBe('probable')
    expect(motor.confirmar.mock.calls[0][4]).toBeNull()
    expect(t).toMatch(/2 facturas/)
    await expect(casarConVarias(mov(-15001), [r('a', 10000), r('b', 5000)], 'x')).rejects.toThrow(/suman/)
    expect(motor.confirmar).toHaveBeenCalledTimes(1)
  })
})

describe('K8 · la pasada se ve avanzar', () => {
  it('cuántos lleva y de cuántos, y que se puede seguir', () => {
    expect(fraseMientrasCorre({ hechas: 34, de: 120 })).toBe('Sumied está conciliando lo pendiente: lleva 34 de 120. Puedes seguir trabajando en la lista.')
    expect(fraseMientrasCorre(null)).toMatch(/^Sumied está conciliando lo pendiente… Puedes seguir/)
  })
})
