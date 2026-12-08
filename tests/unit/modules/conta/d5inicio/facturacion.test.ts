// tests/unit/modules/conta/d5inicio/facturacion.test.ts
//
// D5 · El Inicio de Facturación (modulos/facturacion/vista.ts): lo emitido del mes como suma la lista (sin borradores, sin
// anuladas, sin los tiques dentro de un resumen), las cifras de Cobros y lo pendiente de facturar.

import { describe, expect, it } from 'vitest'
import { CATALOGO_FACTURACION, cobrosDelInicio, emitidoDelMes, pendienteDeFacturar } from '@/modules/conta/inicio/modulos/facturacion/vista'
import { COLUMNAS } from '@/modules/conta/inicio/marco/configInicio'
import type { FacturaVenta } from '@/modules/conta/lib/facturasVenta'
import type { FilaCobro } from '@/modules/conta/lib/cobros'

const fv = (id: string, fuente: 'sumied' | 'libro', fecha: string, total: number, guardado: FacturaVenta['guardado'] = 'emitida', extra: Partial<FacturaVenta> = {}): FacturaVenta => ({
  id, fuente, entryId: null, numero: id, serie: 'A', fecha, vence: null, cliente: 'C', nif: null, origen: 'a_mano', base: total, iva: 0, total, cobrado: 0, guardado, enviada: false,
  rectificativa: false, localId: null, estadoCobro: null, diez: null, ...extra,
} as FacturaVenta)

describe('D5 · Facturación', () => {
  it('lo de serie: tres tarjetas en una fila', () => expect(CATALOGO_FACTURACION.estandar.tarjetas.reduce((s, t) => s + COLUMNAS[t.tamano], 0)).toBe(12))
  it('emitido del mes: sin borradores, anuladas, tiques dentro de un resumen ni otros meses', () => {
    const fs = [fv('a', 'sumied', '2026-12-02', 100), fv('b', 'sumied', '2026-12-03', 50, 'anulada'), fv('c', 'sumied', '2026-12-04', 70, 'borrador'),
      fv('d', 'libro', '2026-12-01', 300), fv('e', 'libro', '2026-12-01', 30, 'emitida', { tpv: { dentro: true } as never }), fv('f', 'sumied', '2026-11-30', 999)]
    const e = emitidoDelMes(fs, '2026-12-08')
    expect([e.total, e.n]).toEqual([400, 2])
    expect(e.deSumied).toEqual({ total: 100, n: 1 })
    expect(e.delLibro).toEqual({ total: 300, n: 1 })
  })
  it('pendiente de facturar: los borradores (las mismas cifras que la lista)', () => {
    const p = pendienteDeFacturar([fv('c', 'sumied', '2026-12-04', 70, 'borrador'), fv('g', 'sumied', '2026-12-05', 30, 'borrador')], [], '2026-12-08')
    expect(p.borradores).toEqual({ total: 100, n: 2 })
  })
  it('cobros: las de Cobros (cobrado del mes, por cobrar y vencido)', () => {
    const f = (pendiente: number, estadoBase: string): FilaCobro => ({ id: estadoBase, clienteId: null, cliente: 'C', numero: null, fecha: null, vence: null, total: pendiente, cobrado: 0, pendiente, estadoBase,
      diasVencida: estadoBase === 'vencida' ? 12 : null, forma: 'transfer', localId: null, local: null, mandato: null, mandatoFirmado: null, conMandato: false, iban4: null, conCuenta: false, remesa: null, devuelto: null })
    const x = cobrosDelInicio([f(100, 'vencida'), f(50, 'por_cobrar')], 999.5, 4, '2026-12-08')
    expect(x.cobradoMes).toEqual({ importe: 999.5, n: 4 })
    expect(x.porCobrar).toEqual({ importe: 150, n: 2 })
    expect(x.vencido).toMatchObject({ importe: 100, n: 1, dias: 12 })
  })
})
