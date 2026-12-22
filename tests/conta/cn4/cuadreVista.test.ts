import { describe, it, expect } from 'vitest'
import { agruparEsperas, agruparPorGravedad, dondeSeCorrige, estadoDelCuadre, fraseDeLaEmpresa, fraseDeLaPasada, nombreDeCampo, tonoDelEstado, valorEnPalabras, type DiferenciaVista, type PasadaCuadre } from '@/modules/conta/erp10/cuadreVista'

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
  it('CN5a · una sociedad: sus facturas, con una frase que suma, y dónde se arregla cada una', () => {
    const r = { 'emitida.sumied': 12, 'emitida.erp10': 12, 'emitida.iguales': 9, 'emitida.distintas': 1, 'emitida.solo_sumied': 2, 'emitida.solo_erp10': 1, 'emitida.sin_libro': 1, 'emitida.diferencias': 5 }
    expect(fraseDeLaPasada(pasada({ estado: 'no_cuadra', recuentos: r, diferencias: 5 }))).toBe(
      'No cuadra: 5 facturas de 2026 (2 no están en ERP10, 1 está en ERP10 y no en Sumied, 1 de ERP10 con su asiento en Sumied, pero fuera del libro de emitidas, 1 no coincide). Iguales al céntimo: 9.')
    expect(fraseDeLaPasada(pasada({ recuentos: { 'emitida.iguales': 12 } }))).toBe('Cuadra: 12 facturas emitidas de 2026 iguales al céntimo en Sumied y en ERP10.')
    expect(valorEnPalabras('12100', 'solo_sumied', 1)).toContain('121,00')
    expect(dondeSeCorrige(d({ campo: 'solo_sumied', factura: 'CN5/1' }))).toContain('Salida a ERP10')
    expect(dondeSeCorrige(d({ campo: 'sin_libro', factura: 'CN5/2' }))).toBe('En Sumied: ponerla en el libro de emitidas')
    // CN5c · Las que faltan en los dos lados.
    expect(dondeSeCorrige(d({ campo: 'solo_cegid', factura: '2026/4/12' }))).toBe('En ERP10: pasarla de la facturación a la contabilidad')
    expect(dondeSeCorrige(d({ campo: 'salto', factura: '2026/1/2' }))).toBe('Buscar qué pasó con ese número')
    expect(nombreDeCampo('solo_cegid')).toContain('ni en ERP10 ni en Sumied')
    expect(dondeSeCorrige(d({ campo: 'sin_asiento', factura: 'CN5/3' }))).toContain('asiento')
    expect(dondeSeCorrige(d({ campo: 'solo_sumied', origen: 'sumied' }))).toBe('En Sumied')
  })
  it('CN5b · una sociedad entera: una cifra, su desglose que la suma, los saldos y lo que espera, aparte', () => {
    const r = {
      'emitida.iguales': 9, 'emitida.diferencias': 2, 'recibida.iguales': 4, 'recibida.diferencias': 1, 'cobro.iguales': 20, 'cobro.diferencias': 3, 'cobro.esperan': 0, 'cobro.esperan_sin_asiento': 7,
      'asiento.iguales': 5, 'asiento.diferencias': 0, 'asiento.esperan': 1, 'saldo.iguales': 30, 'saldo.distintos': 4, diferencias: 6,
    }
    expect(fraseDeLaPasada(pasada({ estado: 'no_cuadra', recuentos: r, diferencias: 6 }))).toBe(
      'No cuadra: 6 diferencias de 2026 (2 facturas emitidas, 1 recibida y 3 cobros y pagos). Por eso no son iguales los saldos de 4 cuentas. 8 esperan a pasar a ERP10, y se sabe por qué.')
    expect(nombreDeCampo('sin_libro', 'recibida')).toContain('libro de recibidas')
    expect(nombreDeCampo('sin_asiento', 'cobro')).toContain('no tiene su asiento')
    expect(dondeSeCorrige(d({ libro: 'recibida', campo: 'sin_libro', factura: 'CN5/2' }))).toBe('En Sumied: ponerla en el libro de recibidas')
    expect(dondeSeCorrige(d({ libro: 'cobro', campo: 'solo_sumied', origen: 'erp10', factura: '3/7' }))).toContain('allí ya no está')
    expect(dondeSeCorrige(d({ libro: 'cobro', campo: 'distinta', origen: 'erp10', factura: '3/7' }))).toBe('En Sumied: dejarlo como está en ERP10')
    const f = (orden: number, motivo: string, sumied: number) => ({ tipo: 'espera' as const, ejercicio: 2026, orden, cuenta: null, fecha: '2026-12-01', que: 'Cobro', sumied, erp10: null, motivo })
    const g = agruparEsperas([f(1, 'sin cliente', 100), f(2, 'su mes', 250), f(3, 'su mes', 50), { ...f(4, 'x', 1), tipo: 'saldo' }])
    expect(g.map((x) => [x.motivo, x.filas.length, x.total])).toEqual([['su mes', 2, 300], ['sin cliente', 1, 100]])
  })
  it('CN5a · «Cuadrar ahora» solo mira el año en curso: lo abierto del anterior se sigue diciendo', () => {
    const c = { ultima: pasada({ ejercicios: [2026], recuentos: { 'emitida.iguales': 12 } }), abiertas: [d({ ejercicio: 2025 }), d({ clave: 'b', ejercicio: 2025 })], resueltas: [] }
    expect(estadoDelCuadre(c)).toBe('no_cuadra')
    expect(fraseDeLaEmpresa(c)).toMatch(/^Cuadra: 12 facturas emitidas de 2026 .* De 2025, que esta pasada no ha mirado, siguen 2 abiertas\.$/)
    expect(estadoDelCuadre({ ...c, abiertas: [] })).toBe('cuadra')
    expect(estadoDelCuadre(null)).toBeNull()
  })
})
