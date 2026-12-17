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
