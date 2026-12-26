// CN3b · «El 303 según ERP10»: casillas desde los documentos de ERP10 con las reglas de CUA1. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { cajasRecargo, casillas303Libro, casillas303SegunErp10, conTotales303, regularizacion303 } from '../../../supabase/functions/_shared/erp10Cuadre303'
import type { DocCuadre } from '../../../supabase/functions/_shared/erp10Cuadre'

const emit = (o: Partial<DocCuadre> = {}): DocCuadre => ({
  libro: 'emitida', ejercicio: 2026, actividad: 1, numero: 1, fecha: '2026-10-15', nif: 'A0000000X', factura: 'x', tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }],
  retencion: null, total: 12100, grupo: '01', tipoFactura: 0, clave340: 0, ...o,
})
const rec = (o: Partial<DocCuadre> = {}): DocCuadre => ({ ...emit({ libro: 'recibida', tipoFactura: 1 }), ...o })

describe('303 según ERP10', () => {
  it('emitidas por tramo: 4, 10, 21 y 0 %', () => {
    const c = casillas303Libro([
      emit({ tramos: [{ base: 1000, pct: 400, cuota: 40, recargo: 0 }, { base: 2000, pct: 1000, cuota: 200, recargo: 0 }] }),
      emit({ numero: 2 }), emit({ numero: 3, tramos: [{ base: -5000, pct: 0, cuota: 0, recargo: 0 }] }),
    ], [], 2026, 4)
    expect(c).toEqual({ '01': 1000, '03': 40, '04': 2000, '06': 200, '07': 10000, '09': 2100, '150': -5000 })
  })
  it('UEV1 · la venta a la UE (TipoFactura 5) al 0 % y sin cuota va a la [59]; con cuota, o con otro tipo, como siempre', () => {
    const c = casillas303Libro([
      emit({ nif: 'DE000000001', tipoFactura: 5, tramos: [{ base: 50000, pct: 0, cuota: 0, recargo: 0 }] }),
      emit({ numero: 2, nif: 'DE000000001', tipoFactura: 5 }),
      emit({ numero: 3, nif: 'DE000000001', tipoFactura: 1, tramos: [{ base: 30000, pct: 0, cuota: 0, recargo: 0 }] }),
      emit({ numero: 4, nif: 'DE000000001', tipoFactura: 5, tramos: [{ base: -2000, pct: 0, cuota: 0, recargo: 0 }] }),
      emit({ numero: 5, nif: '000000001', tipoFactura: 5, tramos: [{ base: 700, pct: 0, cuota: 0, recargo: 0 }] }),
    ], [], 2026, 4)
    expect(c).toEqual({ '59': 48000, '07': 10000, '09': 2100, '150': 30700 })
  })
  it('otro trimestre u otro ejercicio no cuentan; un recargo que no casa o un tipo raro, tampoco', () => {
    const c = casillas303Libro([
      emit({ fecha: '2026-09-30' }), emit({ ejercicio: 2025, fecha: '2025-11-01' }),
      emit({ tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 300 }] }), emit({ tramos: [{ base: 100, pct: 700, cuota: 7, recargo: 0 }] }),
    ], [rec({ tramos: [{ base: 500, pct: 0, cuota: 0, recargo: 0 }] })], 2026, 4)
    expect(c).toEqual({})
    // Con un recargo que no casa en un tramo, solo ese tramo se queda fuera.
    expect(casillas303Libro([emit({ tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 140 }, { base: 200, pct: 1000, cuota: 20, recargo: 0 }] })], [], 2026, 4)).toEqual({ '04': 200, '06': 20 })
  })
  it('REQ1: el recargo de equivalencia, en la casilla de su tipo; la recibida con recargo no se deduce', () => {
    const c = casillas303Libro([
      emit({ tramos: [{ base: 100000, pct: 2100, cuota: 21000, recargo: 5200 }] }),
      emit({ numero: 2, tramos: [{ base: 20000, pct: 1000, cuota: 2000, recargo: 280 }, { base: 10000, pct: 400, cuota: 400, recargo: 50 }] }),
      emit({ numero: 3, tramos: [{ base: -10000, pct: 2100, cuota: -2100, recargo: -520 }] }),
      emit({ numero: 4, tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 175 }] }),
    ], [rec({ tramos: [{ base: 30000, pct: 2100, cuota: 6300, recargo: 1560 }] })], 2026, 4)
    expect(c).toEqual({
      '07': 100000, '09': 21000, '22': 90000, '24': 4680, '04': 20000, '06': 2000, '19': 20000, '21': 280,
      '01': 10000, '03': 400, '168': 10000, '170': 50, '156': 10000, '158': 175,
    })
    expect(cajasRecargo({ base: 10000, pct: 1000, recargo: 520 })).toBeNull()
    expect(cajasRecargo({ base: 12345678, pct: 2100, recargo: 641977 })).toEqual(['22', '24'])
  })
  it('recibidas por TipoFactura: normal, intracomunitaria (5) e inversión del sujeto pasivo (7)', () => {
    const t = [{ base: 1000, pct: 2100, cuota: 210, recargo: 0 }]
    const c = casillas303Libro([], [rec({ tramos: t }), rec({ tipoFactura: 5, tramos: t }), rec({ tipoFactura: 7, tramos: t })], 2026, 4)
    expect(c).toEqual({ '28': 2000, '29': 420, '10': 1000, '11': 210, '36': 1000, '37': 210, '12': 1000, '13': 210 })
  })
  it('ALT8e: la 8 es intracomunitaria y la 11, inversión del sujeto pasivo: se declaran, no solo se deducen', () => {
    const t = [{ base: 1000, pct: 2100, cuota: 210, recargo: 0 }]
    expect(casillas303Libro([], [rec({ tipoFactura: 8, tramos: t })], 2026, 4)).toEqual({ '10': 1000, '11': 210, '36': 1000, '37': 210 })
    expect(casillas303Libro([], [rec({ tipoFactura: 11, tramos: t })], 2026, 4)).toEqual({ '12': 1000, '13': 210, '28': 1000, '29': 210 })
    expect(casillas303Libro([], [rec({ tipoFactura: 6, tramos: t })], 2026, 4)).toEqual({ '28': 1000, '29': 210 })
  })
  it('[27], [45] y [46] como las suma Sumied', () => {
    const c = conTotales303({ '09': 2100, '11': 210, '29': 100, '37': 50 })
    expect(c['27']).toBe(2310); expect(c['45']).toBe(150); expect(c['46']).toBe(2160)
  })
  it('regularización: el libro de hoy de los trimestres presentados menos lo presentado, solo del 2T al 4T', () => {
    const e = [emit({ fecha: '2026-02-01', tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }] })]
    const presentados = new Map([[1, { '07': 9000, '09': 1890 }]])
    const r = casillas303SegunErp10(e, [], 2026, 2, presentados)
    expect(r['07']).toBe(1000); expect(r['09']).toBe(210)
    expect(casillas303SegunErp10(e, [], 2026, 1, presentados)['07']).toBe(10000)
    expect(regularizacion303(() => ({}), presentados, 1)).toEqual({})
  })
})

describe('303 según ERP10 · bienes de inversión', () => {
  const t = [{ base: 1000, pct: 2100, cuota: 210, recargo: 0 }]
  const compras = [{ factura: 'F-1', fecha: '2026-10-15' }]
  it('la recibida que es la compra de un bien va a [30]/[31]', () => {
    expect(casillas303Libro([], [rec({ tramos: t, factura: 'F-1' })], 2026, 4, compras)).toEqual({ '30': 1000, '31': 210 })
    expect(casillas303Libro([], [rec({ tramos: t, factura: 'F-2' })], 2026, 4, compras)).toEqual({ '28': 1000, '29': 210 })
  })
  it('autoliquidada: inversión del sujeto pasivo [12]/[13]+[30]/[31]; intracomunitaria [10]/[11]+[38]/[39]', () => {
    expect(casillas303Libro([], [rec({ tipoFactura: 7, tramos: t, factura: 'F-1' })], 2026, 4, compras)).toEqual({ '12': 1000, '13': 210, '30': 1000, '31': 210 })
    expect(casillas303Libro([], [rec({ tipoFactura: 5, tramos: t, factura: 'F-1' })], 2026, 4, compras)).toEqual({ '10': 1000, '11': 210, '38': 1000, '39': 210 })
  })
})
