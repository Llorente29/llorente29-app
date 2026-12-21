// ALT8c · El 303 del 1T 2026 del 22 en ERP10 (captura de Julio, 20/12): el TipoFactura 3 es intracomunitaria y un tramo exento no suma
// su base en la [28]. Datos INVENTADOS (T11), con las mismas formas.
import { describe, expect, it } from 'vitest'
import { casillas303Libro } from '../../../supabase/functions/_shared/erp10Cuadre303'
import { tipoFacturaRecibida } from '../../../supabase/functions/_shared/erp10CuadreSumiedLibros'
import type { DocCuadre } from '../../../supabase/functions/_shared/erp10Cuadre'

const rec = (o: Partial<DocCuadre> = {}): DocCuadre => ({
  libro: 'recibida', ejercicio: 2026, actividad: 1, numero: 1, fecha: '2026-02-15', nif: 'B00000431', factura: 'x',
  tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }], retencion: null, total: 12100, grupo: '14', tipoFactura: 1, clave340: 0, ...o,
})

describe('ALT8c · 303 según ERP10', () => {
  it('el TipoFactura 3 va a [10]/[11] y [36]/[37], como el 5', () => {
    const c = casillas303Libro([], [rec({ tipoFactura: 3, tramos: [{ base: 2522, pct: 2100, cuota: 530, recargo: 0 }], total: 2522 })], 2026, 1)
    expect(c).toEqual({ '10': 2522, '11': 530, '36': 2522, '37': 530 })
  })
  it('un tramo al 0 % sin cuota no suma su base en la [28] (también negativo)', () => {
    const c = casillas303Libro([], [
      rec({ tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }, { base: 180, pct: 0, cuota: 0, recargo: 0 }] }),
      rec({ numero: 2, tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }, { base: -1478, pct: 0, cuota: 0, recargo: 0 }] }),
    ], 2026, 1)
    expect(c).toEqual({ '28': 20000, '29': 4200 })
  })
  it('Sumied: una autoliquidada con TipoFactura 3 de ERP10 se queda con su 3', () => {
    const f = { id: 'a', tax_total: 5.3, grand_total: 25.22, tax_base_total: 25.22, withholding_amount: 0, issuer_tax_id: 'IE0000000LH' }
    expect(tipoFacturaRecibida(f, [], new Map([['a', 3]]))).toBe(3)
  })
})
