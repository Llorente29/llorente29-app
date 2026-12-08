// tests/unit/modules/conta/e6p/cintaListados.test.ts
//
// E6p (Julio, 08/12) · «Análisis» es lo que vende Sumied: en la cinta de Listados no acaba nunca en «Más ▾». Si a 1366 no
// cabe todo, pasan primero «Formato AEAT» y luego «Facturas recibidas» (lo de menos uso); después, los demás, del último
// al primero, como siempre.

import { describe, expect, it } from 'vitest'
import { MODULOS, ordenDeSalida, type Boton } from '@/modules/conta/nucleo/mapa'

const listados = MODULOS.find((m) => m.id === 'contabilidad')!.pestanas.find((p) => p.id === 'listados')!
const x = (id: string, extra: Partial<Boton> = {}): Boton => ({ id, etiqueta: id, icono: 'diario', ruta: id, prefijos: [id], ...extra })

describe('E6p · qué pasa antes a «Más ▾» en Listados', () => {
  const orden = ordenDeSalida(listados.grupos)
  it('primero «Formato AEAT», luego «Facturas recibidas»', () => {
    expect(orden.slice(0, 2).map((b) => b.etiqueta)).toEqual(['Formato AEAT', 'Facturas recibidas'])
  })
  it('«Análisis» no está en el orden de salida: se ve siempre', () => {
    const analisis = listados.grupos.flatMap((g) => g.botones).find((b) => b.id === 'analisis')!
    expect(analisis.siempreALaVista).toBe(true)
    expect(orden.some((b) => b.id === 'analisis')).toBe(false)
  })
  it('después, los demás del último al primero (Suplidos, R-Facturas recibidas…), todos menos «Análisis»', () => {
    expect(orden.slice(2, 5).map((b) => b.etiqueta)).toEqual(['Suplidos', 'R-Facturas recibidas', 'E-Facturas expedidas'])
    expect(orden).toHaveLength(listados.grupos.flatMap((g) => g.botones).length - 1)
  })
})

describe('E6p · el orden de salida en cualquier pestaña', () => {
  it('sin marcas, del último al primero (como hasta ahora)', () => {
    expect(ordenDeSalida([{ botones: [x('a'), x('b')] }, { botones: [x('c')] }]).map((b) => b.id)).toEqual(['c', 'b', 'a'])
  })
  it('lo de menos uso, antes y por su número; lo que va siempre a la vista, nunca', () => {
    const g = [{ botones: [x('a', { aMasAntes: 2 }), x('b'), x('c', { aMasAntes: 1 })] }, { botones: [x('d', { siempreALaVista: true }), x('e')] }]
    expect(ordenDeSalida(g).map((b) => b.id)).toEqual(['c', 'a', 'e', 'b'])
  })
})
