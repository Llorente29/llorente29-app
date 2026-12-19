// tests/unit/modules/conta/estimacion/existencias.test.ts
//
// EXI1 · La variación de existencias del autónomo: si bajan, gasto grupo 02; si suben, ingreso grupo 09; el 31/12, así que solo el acumulado del 4T.
// Cifras inventadas (T11).
import { describe, expect, it } from 'vitest'
import { anotacionesExistencias, variacionExistencias, type Existencias } from '@/modules/conta/estimacion/existencias'
import { armarLibro, limitesTrimestre } from '@/modules/conta/estimacion/libro'

const e = (x: Partial<Existencias>): Existencias => ({ id: 'e1', actividadId: 'a1', ejercicio: 2026, inicial: 1000000, final: 800000, ...x })
const reglas = { porSerie: {}, actividadPorDefecto: null }
const libroDe = (tipo: 'gastos' | 'ingresos', es: Existencias[], t: 1 | 2 | 3 | 4) => {
  const { desde, hasta } = limitesTrimestre(2026, t, 'acumulado')
  return armarLibro({ tipo, facturas: [], otros: [], puestos: new Map(), actividades: [], reglas,
    grupos: [{ codigo: '02', descripcion: 'VARIACIÓN EXISTENCIAS GASTO', tipoOficial: '', casilla130: '02', noComputa: false }, { codigo: '09', descripcion: 'VARIACIÓN EXISTENCIAS POSITIVA', tipoOficial: '', casilla130: '01', noComputa: false }],
    extras: anotacionesExistencias(es, tipo, desde, hasta) })
}

describe('existencias del autónomo (EXI1)', () => {
  it('bajan de 10.000,00 a 8.000,00: 2.000,00 de gasto; no es ingreso', () => {
    expect(variacionExistencias(e({}))).toEqual({ tipo: 'gastos', importe: 200000 })
    expect(anotacionesExistencias([e({})], 'ingresos', '2026-01-01', '2026-12-31')).toEqual([])
    const a = anotacionesExistencias([e({})], 'gastos', '2026-01-01', '2026-12-31')
    expect(a.map((x) => [x.fecha, x.grupo, x.base])).toEqual([['2026-12-31', '02', 200000]])
  })
  it('suben de 8.000,00 a 9.500,00: 1.500,00 de ingreso (grupo 09)', () => {
    const x = e({ inicial: 800000, final: 950000 })
    expect(variacionExistencias(x)).toEqual({ tipo: 'ingresos', importe: 150000 })
    expect(anotacionesExistencias([x], 'ingresos', '2026-01-01', '2026-12-31').map((a) => [a.grupo, a.base])).toEqual([['09', 150000]])
    expect(anotacionesExistencias([x], 'gastos', '2026-01-01', '2026-12-31')).toEqual([])
  })
  it('iguales: nada', () => {
    expect(variacionExistencias(e({ final: 1000000 }))).toBeNull()
    expect(anotacionesExistencias([e({ final: 1000000 })], 'gastos', '2026-01-01', '2026-12-31')).toEqual([])
  })
  it('solo entra en el acumulado del 4T (va el 31/12), y el del año siguiente no', () => {
    expect(libroDe('gastos', [e({})], 3).porGrupo).toEqual([])
    expect(libroDe('gastos', [e({})], 4).porGrupo[0].base).toBe(200000)
    expect(libroDe('gastos', [e({ ejercicio: 2027 })], 4).porGrupo).toEqual([])
  })
  it('el libro de ingresos con las que suben lleva el grupo 09 en la casilla 01', () => {
    const l = libroDe('ingresos', [e({ inicial: 0, final: 500000 })], 4)
    expect(l.porGrupo.map((g) => [g.grupo, g.casilla130, g.base])).toEqual([['09', '01', 500000]])
  })
})
