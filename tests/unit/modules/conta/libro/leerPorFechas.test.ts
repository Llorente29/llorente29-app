// 26/12 · El Libro diario de una empresa con miles de asientos: se lee ENTERO, sin repetir y sin que la base monte el año
// una vez por página. La base de mentira da como mucho 1.000 filas, como la de verdad.
import { describe, expect, it } from 'vitest'
import { leerPorFechas, tramosDeFechas, TRAMOS_A_LA_VEZ, type Tramo } from '@/modules/conta/lib/leerPorFechas'
import { repartirEnvios } from '@/modules/conta/services/envioDiezService'
import type { EnvioAsiento } from '@/modules/conta/lib/enDiez'

type F = { id: string; fecha: string }
const dia = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10)
const libro = (porDia: (d: number) => number): F[] => Array.from({ length: 365 }, (_, d) => Array.from({ length: porDia(d) }, (_, i) => ({ id: `${d}-${i}`, fecha: dia(d) }))).flat()
  .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id))

async function leer(filas: F[]) {
  const pedidos: Tramo[] = []; let aLaVez = 0, tope = 0; const llegadas: F[][] = []
  const r = await leerPorFechas<F>({
    desde: '2026-01-01', hasta: '2026-12-31',
    primeras: async () => filas.slice(0, 1000),
    delTramo: async (t) => {
      pedidos.push(t); tope = Math.max(tope, ++aLaVez); await new Promise((s) => setTimeout(s, 1)); aLaVez--
      return filas.filter((f) => f.fecha >= t.desde && f.fecha <= t.hasta)
    },
    alLlegar: (x) => llegadas.push(x),
  })
  return { r, pedidos, tope, llegadas }
}

describe('leerPorFechas', () => {
  it('lee los 15.000 asientos, en orden y sin repetir', async () => {
    const filas = libro(() => 41)
    const { r, tope, llegadas, pedidos } = await leer(filas)
    expect(r.length).toBe(filas.length)
    expect(new Set(r.map((x) => x.id)).size).toBe(filas.length)
    expect(r.map((x) => x.fecha)).toEqual(filas.map((x) => x.fecha))
    expect(llegadas.map((x) => x.length)).toEqual([1000])
    expect(tope).toBe(TRAMOS_A_LA_VEZ)
    // Cada día, en un solo tramo, y ningún tramo pasa de una página.
    for (const t of pedidos) expect(filas.filter((f) => f.fecha >= t.desde && f.fecha <= t.hasta).length).toBeLessThanOrEqual(1000)
  })
  it('una empresa pequeña hace una sola lectura', async () => {
    const { r, pedidos, llegadas } = await leer(libro(() => 1))
    expect([r.length, pedidos.length, llegadas.length]).toEqual([365, 0, 0])
  })
  it('justo 1.000 asientos: ni falta ni sobra ninguno', async () => {
    expect((await leer(libro((d) => (d < 100 ? 10 : 0)))).r.length).toBe(1000)
  })
  it('más de 1.000 el mismo día (una apertura traída): están todos', async () => {
    expect((await leer(libro((d) => (d === 364 ? 2500 : 3)))).r.length).toBe(2500 + 364 * 3)
  })
  it('si falla un tramo, falla la lectura: nunca un libro a medias que parezca entero', async () => {
    const filas = libro(() => 41)
    await expect(leerPorFechas<F>({ desde: '2026-01-01', hasta: '2026-12-31', primeras: async () => filas.slice(0, 1000), delTramo: async () => { throw new Error('la base no contesta') } })).rejects.toThrow('la base no contesta')
  })
  it('los tramos no se pisan ni dejan huecos', () => {
    expect(tramosDeFechas('2026-01-01', '2026-01-10', 4)).toEqual([{ desde: '2026-01-07', hasta: '2026-01-10' }, { desde: '2026-01-03', hasta: '2026-01-06' }, { desde: '2026-01-01', hasta: '2026-01-02' }])
  })
})

describe('repartirEnvios', () => {
  it('da el envío de cada asiento y, del anulado, el de su contraasiento', () => {
    const e = (n: number) => ({ numero: n }) as unknown as EnvioAsiento
    const { envios, contras } = repartirEnvios(new Map([['a', e(1)], ['c', e(2)], ['ajeno', e(3)]]), ['a', 'b'], new Map([['b', 'c']]))
    expect([[...envios], [...contras]]).toEqual([[['a', e(1)]], [['b', e(2)]]])
  })
})
