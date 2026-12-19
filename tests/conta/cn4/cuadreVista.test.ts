import { describe, it, expect } from 'vitest'
import { agruparPorGravedad, fraseDeLaPasada, nombreDeCampo, tonoDelEstado, valorEnPalabras, type DiferenciaVista, type PasadaCuadre } from '@/modules/conta/erp10/cuadreVista'

const d = (p: Partial<DiferenciaVista>): DiferenciaVista => ({ clave: 'k', nivel: 1, libro: 'emitida', ejercicio: 2026, trimestre: 4, actividad: 1, numero: 1, campo: 'base_total', valor_sumied: null, valor_erp10: null, diferencia: null, origen: null, doc_id: null, presentado: false, gravedad: 3, vista_desde: '2026-12-19', vista_ultima: '2026-12-19', resuelta_en: null, ...p })
const pasada = (p: Partial<PasadaCuadre>): PasadaCuadre => ({ id: 'x', noche: '2026-12-19', origen: 'noche', ejercicios: [2026], estado: 'cuadra', motivo: null, recuentos: { 'emitida.sumied': 725, 'emitida.erp10': 725, 'recibida.sumied': 82, 'recibida.erp10': 82 }, diferencias: 0, empezado_en: '', terminado_en: null, ...p })

describe('CN4 · vista del cuadre', () => {
  it('agrupa por gravedad sin quitar ninguna fila (regla 7)', () => {
    const xs = [d({ clave: 'a', gravedad: 3 }), d({ clave: 'b', gravedad: 1 }), d({ clave: 'c', gravedad: 2 }), d({ clave: 'e', gravedad: 3, numero: 0 })]
    const g = agruparPorGravedad(xs)
    expect(g.map((x) => x.gravedad)).toEqual([1, 2, 3])
    expect(g.reduce((n, x) => n + x.filas.length, 0)).toBe(4)
  })
  it('los importes en euros y los % o textos tal cual', () => {
    expect(valorEnPalabras('12345', 'base_total', 1)).toContain('123,45')
    expect(valorEnPalabras('21', 'tramo.21.pct', 1)).toBe('21')
    expect(valorEnPalabras('0', 'tipo_factura', 1)).toBe('0')
    expect(valorEnPalabras('1000', '[05]', 2)).toContain('10,00')
    expect(valorEnPalabras(null, 'base_total', 1)).toBe('—')
  })
  it('las frases', () => {
    expect(fraseDeLaPasada(null)).toMatch(/Todavía no/)
    expect(fraseDeLaPasada(pasada({}))).toBe('0 diferencias en 807 documentos de Sumied y 807 de ERP10.')
    expect(fraseDeLaPasada(pasada({ estado: 'no_cuadra', diferencias: 1 }))).toMatch(/^1 diferencia /)
    expect(fraseDeLaPasada(pasada({ estado: 'no_se_pudo', motivo: 'ERP10 no contesta' }))).toBe('No se pudo cuadrar: ERP10 no contesta')
    expect(tonoDelEstado('no_cuadra')).toBe('mal')
    expect(nombreDeCampo('tramo.21.base')).toBe('Tramo 21: base')
  })
})
