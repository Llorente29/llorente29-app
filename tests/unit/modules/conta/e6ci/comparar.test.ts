// tests/unit/modules/conta/e6ci/comparar.test.ts
//
// E6ci · «Comparar años» (maqueta E6, estado 14): lo que sale de los dos informes (el del mes y el del mismo mes un año
// antes). Las cifras: tests/unit/modules/conta/e6ci/datos.ts.

import { describe, expect, it } from 'vitest'
import { aInformeCliente } from '@/modules/conta/lib/informeCliente'
import { cambio, comparar, ingresosMesAMes, tramoDelAnio, valorComparar } from '@/modules/conta/lib/analisisAnios'
import { informeOctubre, informeOctubreAnterior } from './datos'

const actual = () => aInformeCliente(informeOctubre())
const anterior = () => aInformeCliente(informeOctubreAnterior())
const fila = (c: ReturnType<typeof comparar>, id: string) => c.filas.find((f) => f.id === id)!

describe('E6ci · comparar años', () => {
  it('tres años, de enero al mes: el resultado de 2026 y 2025 es el de la base (−39.158,17 y −5.410,69)', () => {
    const c = comparar(actual(), anterior())
    expect(c.tramo).toBe('Enero – octubre')
    expect(c.anios).toEqual([2024, 2025, 2026])
    expect(fila(c, 'resultado').valores).toEqual([1616.57, -5410.69, -39158.17])
    expect(fila(c, 'ventas').valores).toEqual([300000, 1000, 160303.36])
    expect(fila(c, 'personal').valores[2]).toBe(-16611.98)
  })
  it('margen bruto = ventas + existencias + aprovisionamientos; EBITDA = explotación sin amortización ni deterioro', () => {
    const inf = actual()
    const l = (k: string) => inf.pyg.lineas.find((x) => x.codigo === k)!.anio
    const c = comparar(inf, null)
    expect(fila(c, 'margen').valores.at(-1)).toBeCloseTo(l('1') + l('2') + l('4'), 2)
    expect(fila(c, 'ebitda').valores.at(-1)).toBeCloseTo(l('=A') - l('8') - l('11'), 2)
    expect(fila(c, 'materiaPrima').valores.at(-1)).toBeCloseTo((-l('4') / l('1')) * 100, 6)
  })
  it('sin el informe del año pasado, dos años; un año sin apuntes no sale y se dice', () => {
    expect(comparar(actual(), null).anios).toEqual([2025, 2026])
    const vacio = informeOctubreAnterior()
    for (const l of vacio.pyg.lineas) l.anio_anterior = 0
    const c = comparar(actual(), aInformeCliente(vacio))
    expect(c.anios).toEqual([2025, 2026])
    expect(c.sinApuntes).toEqual([2024])
  })
  it('formato: euros sin decimales, % con uno, la variación en % o en puntos', () => {
    expect(valorComparar({ unidad: 'euros' }, -39158.17)).toBe('−39.158')
    expect(valorComparar({ unidad: 'pct' }, 36.04)).toBe('36,0 %')
    expect(valorComparar({ unidad: 'pct' }, null)).toBe('—')
    expect(cambio({ unidad: 'euros' }, 658210, 602119)).toBe('+9,3 %')
    expect(cambio({ unidad: 'euros' }, -171135, -162572)).toBe('+5,3 %')
    expect(cambio({ unidad: 'pct' }, 26, 27)).toBe('−1,0 p.')
    expect(cambio({ unidad: 'pct' }, 36, 35)).toBe('+1,0 p.')
    expect(cambio({ unidad: 'pct' }, null, 35)).toBe('')
    expect(tramoDelAnio('2026-01')).toBe('Enero')
  })
  it('ingresos mes a mes: de enero al mes, el año pasado y este, del mayor al 100 %', () => {
    const m = ingresosMesAMes(actual(), anterior())
    expect(m.map((x) => x.etiqueta)).toEqual(['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct'])
    expect(m[9].ahora).toBe(actual().serie.at(-1)!.ingresos)
    expect(m[0].antes).toBe(22000) // la serie de 2025 empieza en noviembre de 2024 (20.000): enero es el tercero
    expect(Math.max(...m.flatMap((x) => [x.altoAntes, x.altoAhora]))).toBe(1)
    expect(ingresosMesAMes(actual(), null).every((x) => x.antes === null)).toBe(true)
  })
})
