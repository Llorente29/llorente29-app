// tests/unit/modules/conta/x40/modificarEntera.test.ts — X40 · «Modificar» una recibida contabilizada abre la factura
// ENTERA: lo que se le manda a la base, la factura leída con lo escrito encima (de donde sale su asiento con la misma
// propuesta que al validarla), las cuentas tocadas a mano, el aviso de los pagos, la cabecera que se ve y las
// contrapartidas que salen de su asiento. Cuentas, importes e ids inventados.

import { describe, expect, it } from 'vitest'
import { borradorDe } from '@/modules/conta/documentos/fichaRecibida'
import { avisoDePagos, cabeceraVista, cambiosDeLaFicha, conAMano, filaModificada, repartoDelAsiento } from '@/modules/conta/nucleo/recibida/modificarEntera'

const PROV = '00000000-0000-4000-8000-0000000000a1'
const OTRO = '00000000-0000-4000-8000-0000000000a2'
const LOCAL = '00000000-0000-4000-8000-0000000000c1'
const leida = borradorDe({ proveedorId: PROV, numero: 'F-1', fecha: '2026-11-10', vence: null, retencion: null, recargo: null, gasto: '62800000', local: null,
  formaPago: null, pagada: false, tipos: [{ tipo: 21, base: 100, cuota: 21 }], lineas: [], base: 100, cuota: 21 })
const CAB = { operacion: null, concepto: null, observaciones: null, fechaContable: null }

describe('X40 · lo que se le manda a la base: la factura entera, como está en la ficha', () => {
  it('sin tocar nada, la misma factura (la base solo guarda lo que cambia)', () => {
    expect(cambiosDeLaFicha(leida, CAB)).toEqual({
      proveedor: PROV, numero: 'F-1', fecha: '2026-11-10', fecha_contable: null, operacion: null,
      iva: [{ tipo: 21, base: 100, cuota: 21 }], retencion: null, gasto: [{ cuenta: '62800000', local: null, comun: true, importe: 100 }],
      concepto: null, observaciones: null,
    })
  })
  it('otra base y dos tipos, otra fecha, otro número y otro proveedor: todo va', () => {
    const b = { ...leida, proveedorId: OTRO, numero: 'F-1B', fecha: '2026-11-12',
      iva: [{ base: '150,00', tipo: '21', cuota: '31,50' }, { base: '50,00', tipo: '10', cuota: '5,00' }] }
    const c = cambiosDeLaFicha(b, CAB)
    expect(c.proveedor).toBe(OTRO)
    expect(c.numero).toBe('F-1B')
    expect(c.fecha).toBe('2026-11-12')
    expect(c.iva).toEqual([{ tipo: 21, base: 150, cuota: 31.5 }, { tipo: 10, base: 50, cuota: 5 }])
    expect(c.gasto).toEqual([{ cuenta: '62800000', local: null, comun: true, importe: 200 }])
  })
  it('la línea de IVA vacía (la segunda fila libre) no va', () => {
    const b = { ...leida, iva: [{ base: '100,00', tipo: '21', cuota: '21,00' }, { base: '', tipo: '10', cuota: '' }] }
    expect(cambiosDeLaFicha(b, CAB).iva).toEqual([{ tipo: 21, base: 100, cuota: 21 }])
  })
  it('dos contrapartidas con su local, la retención, y lo de la cabecera (la fecha contable igual a la de la factura no va)', () => {
    const b = { ...leida, gastos: [{ cuenta: '62800000', local: LOCAL, importe: '60,00' }, { cuenta: '62900000', local: '', importe: '40,00' }],
      retencion: { tipo: '15', importe: '15,00' } }
    const c = cambiosDeLaFicha(b, { operacion: 'interior', concepto: ' Luz ', observaciones: '', fechaContable: '2026-11-10' }, { retencionTipoId: 'r15' })
    expect(c.gasto).toEqual([{ cuenta: '62800000', local: LOCAL, comun: false, importe: 60 }, { cuenta: '62900000', local: null, comun: true, importe: 40 }])
    expect(c.retencion).toEqual({ tipo: 15, tipo_id: 'r15', base: 100, importe: 15 })
    expect(c).toMatchObject({ operacion: 'interior', concepto: 'Luz', observaciones: null, fecha_contable: null })
    expect(cambiosDeLaFicha(leida, { ...CAB, fechaContable: '2026-11-15' }).fecha_contable).toBe('2026-11-15')
  })
})

describe('X40 · la factura leída con lo escrito encima (de donde sale su asiento)', () => {
  const fila = { id: 'f', supplier_id: PROV, supplier: { name: 'Uno' }, invoice_number: 'F-1', invoice_date: '2026-11-10', grand_total: 121,
    entry_overrides: [{ posicion: 1, cuenta: '62800000' }], supplier_invoice_tax: [{ vat_pct: 21, base: 100, vat_amount: 21 }],
    supplier_invoice_line: [{ line_amount: 100, vat_pct: 21, expense_account_code: null }], withholding_rate_id: null, withholding_amount: null }
  it('el IVA, las líneas, el total, el reparto y sin asiento a mano guardado', () => {
    const c = cambiosDeLaFicha({ ...leida, iva: [{ base: '150,00', tipo: '21', cuota: '31,50' }, { base: '50,00', tipo: '10', cuota: '5,00' }] }, CAB)
    const x = filaModificada(fila, c)
    expect(x.grand_total).toBe(236.5)
    expect(x.supplier_invoice_tax).toEqual([{ vat_pct: 21, base: 150, vat_amount: 31.5 }, { vat_pct: 10, base: 50, vat_amount: 5 }])
    expect(x.supplier_invoice_line).toEqual([{ line_amount: 150, vat_pct: 21, expense_account_code: '62800000' }, { line_amount: 50, vat_pct: 10, expense_account_code: '62800000' }])
    expect(x.supplier_invoice_expense).toEqual([{ position: 0, account_code: '62800000', location_id: null, is_common: true, amount: 200 }])
    expect(x.entry_overrides).toBeNull()
    expect(x.invoice_date).toBe('2026-11-10')
  })
  it('otro proveedor: su ficha entra con él; la retención resta del total', () => {
    const c = cambiosDeLaFicha({ ...leida, proveedorId: OTRO, retencion: { tipo: '15', importe: '15,00' } }, CAB, { retencionTipoId: 'r15' })
    const x = filaModificada(fila, c, { name: 'Dos' })
    expect(x.supplier_id).toBe(OTRO)
    expect(x.supplier).toEqual({ name: 'Dos' })
    expect(x.withholding_rate_id).toBe('r15')
    expect(x.grand_total).toBe(106)
  })
  it('un abono sigue en negativo', () => {
    expect(filaModificada({ ...fila, grand_total: -121 }, cambiosDeLaFicha(leida, CAB)).grand_total).toBe(-121)
  })
})

describe('X40 · las cuentas tocadas a mano, solo en las de gasto', () => {
  const L = [{ cuenta: '62800000', debe: 100, haber: 0 }, { cuenta: '47200021', debe: 21, haber: 0 }, { cuenta: '40000071', debe: 0, haber: 121 }]
  it('la de gasto cambia; la del IVA y la del proveedor, no', () => {
    expect(conAMano(L, { 62800000: '62800001', 47200021: '62800001', 40000071: '41000001' }).map((l) => l.cuenta)).toEqual(['62800001', '47200021', '40000071'])
  })
})

describe('X40 · los pagos se quedan: lo que dice la ficha mientras se escribe', () => {
  it('sin pagos, nada', () => { expect(avisoDePagos(200, 0, 121)).toBeNull() })
  it('el mismo total, nada', () => { expect(avisoDePagos(121, 100, 121)).toBeNull() })
  it('por debajo de lo pagado: no se puede (ámbar, y no guarda)', () => {
    expect(avisoDePagos(90, 100, 121)).toEqual({ no: true, texto: 'Tiene 100,00 € pagados: el total no puede quedar en 90,00 €, por debajo. Cambia o quita un pago antes.' })
  })
  it('por encima: faltará lo que queda', () => {
    expect(avisoDePagos(142, 100, 121)).toEqual({ no: false, texto: 'Sus pagos se quedan (100,00 €): con el total nuevo faltarán 42,00 € por pagar.' })
  })
  it('justo lo pagado: la siguen cubriendo', () => {
    expect(avisoDePagos(100, 100, 121)?.texto).toBe('Sus pagos (100,00 €) siguen cubriendo el total nuevo.')
  })
})

describe('X40 · la cabecera que se ve y las contrapartidas de su asiento', () => {
  it('lo escrito encima de lo leído; lo no tocado, como estaba', () => {
    const l = { operacion: null, concepto: 'A', observaciones: 'B', marcaId: 'm' }
    expect(cabeceraVista(l, { concepto: 'C' })).toEqual({ operacion: null, concepto: 'C', observaciones: 'B', marcaId: 'm' })
    expect(cabeceraVista(null, { concepto: 'C' })).toBeNull()
  })
  it('las líneas de gasto del asiento, con su local, si suman la base', () => {
    const ap = [{ cuenta: '62800000', debe: 60, haber: 0, localId: LOCAL, comun: false }, { cuenta: '62900000', debe: 40, haber: 0, localId: null, comun: true },
      { cuenta: '47200021', debe: 21, haber: 0, localId: null, comun: true }, { cuenta: '40000071', debe: 0, haber: 121, localId: null, comun: true }]
    expect(repartoDelAsiento(ap, 100)).toEqual([{ cuenta: '62800000', local: LOCAL, importe: 60 }, { cuenta: '62900000', local: null, importe: 40 }])
    // Con el IVA no deducible dentro del gasto (no suman la base): null, y la ficha usa las guardadas.
    expect(repartoDelAsiento(ap.map((a) => (a.cuenta === '62900000' ? { ...a, debe: 50.5 } : a)), 100)).toBeNull()
  })
})
