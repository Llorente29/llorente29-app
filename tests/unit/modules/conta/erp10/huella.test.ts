// tests/unit/modules/conta/erp10/huella.test.ts
// SYN1 · La huella de una emitida: igual desde Sumied y desde lo leído de ERP10; un céntimo distinto la cambia.
import { describe, expect, it } from 'vitest'
import { altaDeLeida } from '../../../../../supabase/functions/_shared/erp10LibroApi'
import { contenidoDeErp10, contenidoDeLeida, huellaErp10, huellaSumied } from '../../../../../supabase/functions/_shared/erp10Huella'
import type { LeidaLibro } from '../../../../../supabase/functions/_shared/erp10LibroIngresos'

const x: LeidaLibro = {
  id: 'i1', entryId: null, serie: '1', numero: '2026/1/574', fecha: '2026-12-03', nif: 'b00000000', nombre: 'CLIENTE INVENTADO SL', grupo: '01',
  iva: [{ pct: 21, base: 10000, cuota: 2100 }], retencion: { base: 10000, pct: 15, cuota: 1500 }, base: 10000, cuotas: 2100, total: 10600,
  descripcion: 'Gestoría de diciembre', pdf: null,
}
const cuerpo = (l: LeidaLibro) => {
  const r = altaDeLeida(l, { actividad: 2, empresa: 1, numero: 7 })
  if ('porque' in r) throw new Error(r.porque)
  return r.cuerpo
}

describe('huella de una emitida', () => {
  it('la misma factura leída de Sumied y de ERP10 da la misma huella', async () => {
    expect(await huellaErp10(cuerpo(x))).toBe(await huellaSumied(x))
    expect(contenidoDeErp10(cuerpo(x))).toEqual(contenidoDeLeida(x))
  })
  it('da la misma con dos tipos de I.V.A., sin retención y con espacios y textos largos', async () => {
    const y: LeidaLibro = {
      ...x, numero: '  2026/1/575 ', nombre: 'N'.repeat(60), retencion: null,
      iva: [{ pct: 21, base: 10000, cuota: 2100 }, { pct: 10, base: 5000, cuota: 500 }], base: 15000, cuotas: 2600, total: 17600,
    }
    expect(await huellaErp10({ ...cuerpo(y), NombreCliente: 'N'.repeat(40) })).toBe(await huellaSumied(y))
  })
  it('un céntimo distinto, o otro dato, la cambia', async () => {
    const h = await huellaSumied(x)
    const c = cuerpo(x)
    expect(await huellaErp10({ ...c, Total: 105.99 })).not.toBe(h)
    expect(await huellaErp10({ ...c, Cuota1: 21.01 })).not.toBe(h)
    expect(await huellaErp10({ ...c, Fecha: 20261204 })).not.toBe(h)
    expect(await huellaErp10({ ...c, CifCliente: 'B00000001' })).not.toBe(h)
    expect(await huellaErp10({ ...c, GrupoIngresos: '02' })).not.toBe(h)
    expect(await huellaSumied({ ...x, retencion: null, total: 12100 })).not.toBe(h)
  })
  it('es un SHA-256 en hexadecimal', async () => {
    expect(await huellaSumied(x)).toMatch(/^[0-9a-f]{64}$/)
  })
})
