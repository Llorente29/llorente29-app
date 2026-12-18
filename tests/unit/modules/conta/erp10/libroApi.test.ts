// tests/unit/modules/conta/erp10/libroApi.test.ts
// API1 · De la factura leída para el libro al cuerpo de ERP10 (medido en la 99999, 17/12).
import { describe, expect, it } from 'vitest'
import { altaDeLeida, cuantasSalen, diferencias, siguienteNumero } from '../../../../../supabase/functions/_shared/erp10LibroApi'
import type { LeidaLibro } from '../../../../../supabase/functions/_shared/erp10LibroIngresos'

const x: LeidaLibro = {
  id: 'i1', entryId: null, serie: '1', numero: '2026/1/574', fecha: '2026-12-03', nif: 'B00000000', nombre: 'CLIENTE INVENTADO SL', grupo: '01',
  iva: [{ pct: 21, base: 10000, cuota: 2100 }], retencion: { base: 10000, pct: 15, cuota: 1500 }, base: 10000, cuotas: 2100, total: 10600,
  descripcion: 'Gestoría de diciembre', pdf: 'a/b.pdf',
}

describe('altaDeLeida', () => {
  it('arma el cuerpo con su Numero, su empresa y la retención', () => {
    const r = altaDeLeida(x, { actividad: 2, empresa: 1625, numero: 634 })
    if ('porque' in r) throw new Error(r.porque)
    expect(r.cuerpo).toMatchObject({
      Empresa: 1625, Numero: 634, Ejercicio: 2026, Fecha: 20261203, Actividad: 2, NumeroFactura: '2026/1/574', GrupoIngresos: '01',
      Base1: 100, Iva1: 21, Cuota1: 21, BaseRetencion: 100, PorcentajeRetencion: 15, CuotaRetencion: 15, TipoRetencion: 1, Total: 106,
    })
  })
  it('no va sin grupo, ni con un número de factura de más de 20 letras, ni sin Numero', () => {
    expect('porque' in altaDeLeida({ ...x, grupo: null }, { actividad: 2, empresa: 1, numero: 1 })).toBe(true)
    expect('porque' in altaDeLeida({ ...x, numero: '2026/1/5740000000000000' }, { actividad: 2, empresa: 1, numero: 1 })).toBe(true)
    expect('porque' in altaDeLeida(x, { actividad: 2, empresa: 1, numero: 0 })).toBe(true)
  })
})

describe('lo que se lee de vuelta', () => {
  it('sin diferencias si ERP10 guarda lo mandado', () => {
    const r = altaDeLeida(x, { actividad: 2, empresa: 1, numero: 5 })
    if ('porque' in r) throw new Error(r.porque)
    expect(diferencias(r.cuerpo, { ...r.cuerpo, GrupoIngresos: '01 ' })).toEqual([])
    expect(diferencias(r.cuerpo, { ...r.cuerpo, Total: 105.99, Fecha: 20261204 })).toEqual(['Total', 'Fecha'])
  })
})

describe('Numero y primera vez', () => {
  it('el siguiente al más alto, y 1 si no hay', () => {
    expect(siguienteNumero([])).toBe(1)
    expect(siguienteNumero([{ Numero: 633 }, { Numero: 12 }])).toBe(634)
  })
  it('en una empresa que no es de pruebas, la primera vez sale una sola', () => {
    expect(cuantasSalen({ pendientes: 58, yaSalioPorApi: false, esPruebas: false })).toBe(1)
    expect(cuantasSalen({ pendientes: 58, yaSalioPorApi: true, esPruebas: false })).toBe(58)
    expect(cuantasSalen({ pendientes: 58, yaSalioPorApi: false, esPruebas: true })).toBe(58)
    expect(cuantasSalen({ pendientes: 1, yaSalioPorApi: false, esPruebas: false })).toBe(1)
  })
})

// SYN1 · Al mandar queda su número de ERP10 y las dos huellas.
import { mandarUna, reintentarPdf } from '../../../../../supabase/functions/_shared/erp10LibroApi'
import { huellaSumied } from '../../../../../supabase/functions/_shared/erp10Huella'

describe('SYN1 · el vínculo al mandar', () => {
  it('una nueva: Numero siguiente, huella de Sumied igual a la de lo leído de vuelta', async () => {
    const guardadas: Record<string, unknown>[] = [{ Numero: 667, NumeroFactura: 'otra' }]
    const erp10 = {
      emitidasEstimacion: async (f: { numeroFactura?: string }) => (f.numeroFactura ? guardadas.filter((g) => g.NumeroFactura === f.numeroFactura) : guardadas),
      altaEmitidaEstimacion: async (c: Record<string, unknown>) => { guardadas.push(c) },
      subirPdfEmitidaEstimacion: async () => ({ status: 200 }),
    }
    const { r, vinculo } = await mandarUna(erp10 as never, { ...x, pdf: null }, { actividad: 2, empresa: 1, pdf: async () => null })
    expect(r.estado).toBe('escrita')
    expect(vinculo).toMatchObject({ documentoId: 'i1', ejercicio: 2026, actividad: 2, numero: 668 })
    expect(vinculo?.huellaSumied).toBe(await huellaSumied(x))
    expect(vinculo?.huellaErp10).toBe(vinculo?.huellaSumied)
  })
  it('ya estaba: apunta el número que ya tiene en ERP10', async () => {
    const fila = { ...(altaDeLeida(x, { actividad: 2, empresa: 1, numero: 640 }) as { cuerpo: Record<string, unknown> }).cuerpo }
    const erp10 = { emitidasEstimacion: async () => [fila], altaEmitidaEstimacion: async () => { throw new Error('no debe escribir') }, subirPdfEmitidaEstimacion: async () => ({ status: 200 }) }
    const { r, vinculo } = await mandarUna(erp10 as never, x, { actividad: 2, empresa: 1, pdf: async () => null })
    expect(r.estado).toBe('ya_estaba')
    expect(vinculo?.numero).toBe(640)
  })
  it('«Reintentar PDFs» apunta el número aunque el PDF ya esté', async () => {
    const fila = { ...(altaDeLeida(x, { actividad: 2, empresa: 1, numero: 668 }) as { cuerpo: Record<string, unknown> }).cuerpo }
    const erp10 = { emitidasEstimacion: async () => [fila], pdfEmitidaEstimacion: async () => ({ status: 200, bytes: 10 }), subirPdfEmitidaEstimacion: async () => ({ status: 200 }) }
    const r = await reintentarPdf(erp10 as never, { numero: x.numero, fecha: x.fecha }, { actividad: 2, empresa: 1, pdf: async () => null, leida: x })
    expect(r.pdf).toBe('ya_estaba')
    expect(r.vinculo?.numero).toBe(668)
  })
})

import { buscarNumeros } from '../../../../../supabase/functions/_shared/erp10VinculoNumeros'
describe('SYN1 · rellenar sin_numero (solo lectura)', () => {
  it('encuentra por NumeroFactura, dice la que no está y no escribe', async () => {
    const fila = { ...(altaDeLeida(x, { actividad: 2, empresa: 1, numero: 668 }) as { cuerpo: Record<string, unknown> }).cuerpo }
    const erp10 = { emitidasEstimacion: async (f: { numeroFactura?: string }) => (f.numeroFactura === x.numero ? [fila] : []) }
    const rs = await buscarNumeros(erp10 as never, [x, { ...x, id: 'i2', numero: '2026/1/999' }], { actividad: 2 })
    expect(rs.map((r) => r.estado)).toEqual(['encontrada', 'no_esta'])
    expect(rs[0].vinculo).toMatchObject({ documentoId: 'i1', numero: 668, ejercicio: 2026, actividad: 2 })
  })
  it('un fallo de ERP10 en una no para las demás', async () => {
    const erp10 = { emitidasEstimacion: async () => { throw new Error('500') } }
    const rs = await buscarNumeros(erp10 as never, [x], { actividad: 2 })
    expect(rs[0]).toMatchObject({ estado: 'fallo', motivo: '500' })
  })
})

// RECT1 (18/12, medido con erp10-prueba-estimacion.yml «rect1»): las de ERP10 llevan TipoFactura 1 y Clave340 1; sus rectificativas
// (serie 2) van en negativo, sin FacturaRectificativa; FacturaEmitida admite 4 tramos y su recargo.
describe('RECT1 · rectificativa, varios tipos y recargo por la API', () => {
  const alta = (y: LeidaLibro) => { const r = altaDeLeida(y, { actividad: 2, empresa: 1, numero: 9 }); if ('porque' in r) throw new Error(r.porque); return r.cuerpo }
  it('toda emitida va con TipoFactura 1 y Clave340 1, como las de ERP10', () => {
    expect(alta(x)).toMatchObject({ TipoFactura: 1, Clave340: 1 })
  })
  it('la rectificativa, en negativo y sin FacturaRectificativa', () => {
    const c = alta({ ...x, numero: '2026/2/20', rectificativa: true, iva: [{ pct: 21, base: -4000, cuota: -840 }], retencion: { base: -4000, pct: 15, cuota: -600 }, base: -4000, cuotas: -840, total: -4240 })
    expect(c).toMatchObject({ Base1: -40, Cuota1: -8.4, BaseRetencion: -40, CuotaRetencion: -6, Total: -42.4, ImporteIngreso1: -40, TotalBases: -40, TotalCuota: -8.4, TipoFactura: 1 })
    expect(c).not.toHaveProperty('FacturaRectificativa')
    // Una factura que no es rectificativa no va en negativo.
    expect('porque' in altaDeLeida({ ...x, iva: [{ pct: 21, base: -4000, cuota: -840 }], retencion: null, base: -4000, cuotas: -840, total: -4840 }, { actividad: 2, empresa: 1, numero: 9 })).toBe(true)
  })
  it('tres tipos (con el 0 %), cada uno en su tramo; y el recargo, en el suyo', () => {
    const c = alta({ ...x, iva: [{ pct: 21, base: 10000, cuota: 2100 }, { pct: 10, base: 5000, cuota: 500 }, { pct: 0, base: 3000, cuota: 0 }], retencion: null, base: 18000, cuotas: 2600, total: 20600 })
    expect(c).toMatchObject({ Base1: 100, Iva1: 21, Base2: 50, Iva2: 10, Cuota2: 5, Base3: 30, Iva3: 0, Cuota3: 0, TotalBases: 180, TotalCuota: 26, Total: 206 })
    const r = alta({ ...x, iva: [{ pct: 21, base: 10000, cuota: 2100, recargoPct: 5.2, recargo: 520 }], retencion: null, cuotas: 2100, total: 12620, recargo: 520 })
    expect(r).toMatchObject({ RecargoEquivalencia: true, BaseRecargo1: 100, PorcentajeRecargo1: 5.2, CuotaRecargo1: 5.2, Total: 126.2 })
  })
  it('lo leído de vuelta: el segundo tramo, el recargo y TipoFactura cuentan', () => {
    const c = alta({ ...x, iva: [{ pct: 21, base: 10000, cuota: 2100 }, { pct: 10, base: 5000, cuota: 500 }], retencion: null, base: 15000, cuotas: 2600, total: 17600 })
    expect(diferencias(c, { ...c })).toEqual([])
    expect(diferencias(c, { ...c, Base2: 49, TipoFactura: 0 })).toEqual(['Base2', 'TipoFactura'])
  })
})
