// ALT8 · Las recibidas del alta, como están en ERP10: el TipoFactura viaja a la base, la retención con su % y sin cuota también, y el
// cuadre usa el TipoFactura guardado de cada traída. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { recibidaCorta } from '../../../supabase/functions/_shared/erp10EstimacionTraer'
import { tipoFacturaRecibida } from '../../../supabase/functions/_shared/erp10CuadreSumiedLibros'

const fila = (o: Record<string, unknown> = {}) => ({
  Ejercicio: 2026, Actividad: 1, Numero: 12, Fecha: '20260111', NombreProveedor: 'PROVEEDOR INVENTADO', CifProveedor: 'B00000000',
  NumeroFactura: 'F-1', GrupoGastos: '06', ImporteGasto1: 18, Base1: 18, Iva1: 0, Cuota1: 0, Total: 18, TipoFactura: 7, ...o,
})

describe('ALT8 · recibidaCorta', () => {
  it('lleva el TipoFactura de ERP10 tal cual (7, 3, 1); sin él, null', () => {
    expect(recibidaCorta(fila()).fila?.tipo_factura).toBe(7)
    expect(recibidaCorta(fila({ TipoFactura: 3 })).fila?.tipo_factura).toBe(3)
    expect(recibidaCorta(fila({ TipoFactura: 1 })).fila?.tipo_factura).toBe(1)
    expect(recibidaCorta(fila({ TipoFactura: undefined })).fila?.tipo_factura).toBeNull()
  })
  it('la retención con su % y sin cuota no se pierde (15 % y 0 €)', () => {
    expect(recibidaCorta(fila({ PorcentajeRetencion: 15, CuotaRetencion: 0, BaseRetencion: 0 })).fila?.retencion).toEqual({ base: 0, pct: 15, cuota: 0 })
  })
  it('sin %, sin base y sin cuota: sin retención (como antes)', () => {
    expect(recibidaCorta(fila({ PorcentajeRetencion: 0, CuotaRetencion: 0, BaseRetencion: 0 })).fila?.retencion).toBeNull()
  })
  it('los tramos negativos siguen con su signo (la base los guarda así)', () => {
    const r = recibidaCorta(fila({ Base1: 45.06, Iva1: 21, Cuota1: 9.46, Base2: -13.9, Base3: -0.88, Total: 39.74, ImporteGasto1: 30.28 })).fila
    expect(r?.tramos.map((t) => t.base)).toEqual([45.06, -13.9, -0.88])
  })
})

describe('ALT8 · el TipoFactura del cuadre: el guardado de la traída manda', () => {
  const rec = (o: Record<string, unknown> = {}) => ({ id: 'r1', issuer_tax_id: 'IE0000000LH', tax_base_total: 9.22, tax_total: 1.94, withholding_amount: null, grand_total: 9.22, ...o })
  it('una autoliquidada por los totales con tipo 3 guardado: 3 (no 5 por el país)', () => {
    expect(tipoFacturaRecibida(rec(), [], new Map([['r1', 3]]))).toBe(3)
    expect(tipoFacturaRecibida(rec(), [])).toBe(5)
  })
  it('una sin cuota con tipo 7 guardado: 7 (no 1)', () => {
    expect(tipoFacturaRecibida(rec({ tax_total: 0, issuer_tax_id: null, tax_base_total: 18, grand_total: 18 }), [], new Map([['r1', 7]]))).toBe(7)
  })
  it('sin tipo guardado de esa: lo de antes', () => {
    expect(tipoFacturaRecibida(rec(), [], new Map([['otra', 3]]))).toBe(5)
  })
})
