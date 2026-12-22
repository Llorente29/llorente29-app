// ALT8 · Las recibidas del alta, como están en ERP10: el TipoFactura viaja a la base, la retención con su % y sin cuota también, y el
// cuadre usa el TipoFactura guardado de cada traída. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { recibidaCorta } from '../../../supabase/functions/_shared/erp10EstimacionTraer'
import { docsRecibidasSumied, tipoFacturaRecibida, type EntradaRecibidas } from '../../../supabase/functions/_shared/erp10CuadreSumiedLibros'
import { comparar, deFilaErp10 } from '../../../supabase/functions/_shared/erp10Cuadre'
import type { ActividadLibro } from '../../../supabase/functions/_shared/estimacion/libro'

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

describe('ALT8 · el TipoFactura del cuadre: el guardado, donde no contradice al 303 de Sumied', () => {
  const rec = (o: Record<string, unknown> = {}) => ({ id: 'r1', issuer_tax_id: 'IE0000000LH', tax_base_total: 9.22, tax_total: 1.94, withholding_amount: null, grand_total: 9.22, ...o })
  it('ALT8d · con cuota, el guardado manda (como el 303 de Sumied y ERP10): 3 aunque no sea de la UE', () => {
    expect(tipoFacturaRecibida(rec(), [], new Map([['r1', 3]]))).toBe(3)
    expect(tipoFacturaRecibida(rec({ issuer_tax_id: 'GB000000000' }), [], new Map([['r1', 3]]))).toBe(3)
  })
  it('autoliquidada con 7 guardado: 7', () => {
    expect(tipoFacturaRecibida(rec(), [], new Map([['r1', 7]]))).toBe(7)
  })
  it('sin cuota (no entra en el 303) con tipo 7 guardado: 7', () => {
    expect(tipoFacturaRecibida(rec({ tax_total: 0, issuer_tax_id: null, tax_base_total: 18, grand_total: 18 }), [], new Map([['r1', 7]]))).toBe(7)
  })
  it('ALT8d · con cuota y el proveedor cobrando el I.V.A., con 7 guardado: 7 (el 303 la autoliquida, como ERP10); con 1 y total = base, 1', () => {
    expect(tipoFacturaRecibida(rec({ grand_total: 11.16 }), [], new Map([['r1', 7]]))).toBe(7)
    expect(tipoFacturaRecibida(rec({ issuer_tax_id: 'B00000431' }), [], new Map([['r1', 1]]))).toBe(1)
  })
  it('sin tipo guardado de esa: lo de antes', () => {
    expect(tipoFacturaRecibida(rec(), [], new Map([['otra', 3]]))).toBe(5)
  })
})

describe('ALT8 · el cuadre de lo traído como ERP10', () => {
  const act: ActividadLibro = { id: 'a1', numero: 1, descripcion: 'Actividad inventada', grupoIngresos: '01', grupoGastos: '06' }
  const factura = (o: Record<string, unknown> = {}) => ({
    id: 'r1', status: 'aprobada', doc_kind: 'invoice', invoice_number: 'F-1', invoice_date: '2026-05-10', created_at: '2026-12-19T10:00:00Z',
    issuer_tax_id: 'B00000000', supplier_id: null, tax_base_total: 7.56, tax_total: 1.59, surcharge_total: null, grand_total: 9.15,
    withholding_amount: null, withholding_base: null, withholding_rate_id: null, discarded_at: null, ...o,
  })
  const entrada = (f: Record<string, unknown>, tramos: Record<string, unknown>[]): EntradaRecibidas => ({
    ejercicio: 2026, facturas: [f], tramos: new Map([['r1', tramos]]), puestos: new Map([['r1', { grupo: '06', actividadId: 'a1', quien: null }]]),
    claves: new Map([['r1', { ejercicio: 2026, actividad: 1, numero: 176, origen: 'erp10' as const }]]), nifProveedor: new Map(),
    pctRetencion: new Map([['w15', 15]]), autoliquidadas: [], actividades: [act], actividadPorDefecto: 1,
  })
  const erp10 = (o: Record<string, unknown> = {}) => deFilaErp10('recibida', {
    Ejercicio: 2026, Actividad: 1, Numero: 176, Fecha: 20260510, CifProveedor: 'B00000000', NumeroFactura: 'F-1',
    Base1: 7.56, Iva1: 21, Cuota1: 1.59, Total: 9.15, GrupoGastos: '06', ImporteGasto1: 7.56, TipoFactura: 1, ...o,
  })!
  it('la retención del 15 % y 0 €, guardada con su tipo, cuadra con la de ERP10', () => {
    const s = docsRecibidasSumied(entrada(factura({ withholding_rate_id: 'w15', withholding_amount: 0 }), [{ vat_pct: 21, base: 7.56, vat_amount: 1.59 }]))
    expect(comparar(s, [erp10({ PorcentajeRetencion: 15, BaseRetencion: 0, CuotaRetencion: 0 })]).map((d) => d.campo)).toEqual([])
  })
  it('sin ella guardada, sale la diferencia (lo de antes del ALT8)', () => {
    const s = docsRecibidasSumied(entrada(factura(), [{ vat_pct: 21, base: 7.56, vat_amount: 1.59 }]))
    expect(comparar(s, [erp10({ PorcentajeRetencion: 15, BaseRetencion: 0, CuotaRetencion: 0 })]).map((d) => d.campo)).toEqual(['retencion.pct'])
  })
  it('los tramos negativos guardados con su signo cuadran con los de ERP10', () => {
    const f = factura({ tax_base_total: 30.28, tax_total: 9.46, grand_total: 39.74 })
    const s = docsRecibidasSumied(entrada(f, [{ vat_pct: 21, base: 45.06, vat_amount: 9.46 }, { vat_pct: 0, base: -13.9, vat_amount: 0 }, { vat_pct: 0, base: -0.88, vat_amount: 0 }]))
    const e = erp10({ Base1: 45.06, Cuota1: 9.46, Base2: -13.9, Iva2: 0, Base3: -0.88, Iva3: 0, Total: 39.74, ImporteGasto1: 30.28 })
    expect(comparar(s, [e]).map((d) => d.campo)).toEqual([])
  })
})
