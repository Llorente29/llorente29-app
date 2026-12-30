// tests/conta/f27/numeroLibre.test.ts — EMI2 (30/12) · ¿Tiene ya ERP10 el número que se va a dar? (_shared/erp10NumeroLibre.ts), con un ERP10
// simulado. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { mirarNumero, numeroDeLaSerie, type LectorNumero, type PedidoNumero } from '../../../supabase/functions/_shared/erp10NumeroLibre'

type F = { NumeroFactura: string; CuentaCliente: string; Fecha: number }
const f = (NumeroFactura: string, x: Partial<F> = {}): F => ({ NumeroFactura, CuentaCliente: '43000901', Fecha: 20261229, ...x })
const P: PedidoNumero = { ejercicio: 2026, serie: '2', siguiente: 42, texto: '2026/2/42', control: '2026/2/41', desde: '2026-12-29', hasta: '2026-12-31' }

/** `filtra`: cómo trata ERP10 el filtro por número: lo aplica, lo ignora, contesta 400 o da vacío siempre. */
function erp(facturas: F[], filtra: 'si' | 'ignora' | '400' | 'vacio' = 'si', o: { dias?: number; cae?: boolean } = {}) {
  const rutas: string[] = []
  const lector: LectorNumero = {
    async get<T>(ruta: string) {
      const r = decodeURIComponent(ruta); rutas.push(r)
      if (o.cae) throw Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })
      const num = /NumeroFactura eq '([^']+)'/.exec(r)?.[1]
      const da = (d: F[], total = d.length) => ({ status: 200, json: { Datos: d, ResultadosTotales: total } as T })
      if (num) {
        if (filtra === '400') return { status: 400, json: { Message: 'no' } as T }
        return da(filtra === 'vacio' ? [] : filtra === 'ignora' ? facturas.slice(0, 20) : facturas.filter((x) => x.NumeroFactura === num))
      }
      if (o.dias && o.dias !== 200) return { status: o.dias, json: null as T }
      const [a, b] = [Number(/ge (\d+)/.exec(r)![1]), Number(/le (\d+)/.exec(r)![1])], pag = Number(/\$skip=(\d+)/.exec(r)![1])
      const d = facturas.filter((x) => x.Fecha >= a && x.Fecha <= b)
      return da(d.slice(pag * 200, pag * 200 + 200), d.length)
    },
  }
  return { lector, rutas, porDias: () => rutas.some((r) => r.includes('$orderby')) }
}

describe('EMI2 · preguntar por el número', () => {
  it('no está y el de control sí: libre, con dos preguntas y sin leer los días', async () => {
    const e = erp([f('2026/2/40'), f('2026/2/41')])
    expect(await mirarNumero(e.lector, P)).toEqual({ seguro: true, yaEstan: [], como: 'numero' })
    expect(e.rutas).toHaveLength(2)
  })
  it('ya está, tecleado a mano en ERP10 y con fecha de hace semanas: se dice', async () => {
    const e = erp([f('2026/2/41'), f('2026/2/42', { Fecha: 20261110 })])
    expect(await mirarNumero(e.lector, P)).toEqual({ seguro: true, yaEstan: [42], como: 'numero' })
  })
  it('una recibida con el mismo número no cuenta', async () => {
    expect((await mirarNumero(erp([f('2026/2/41'), f('2026/2/42', { CuentaCliente: '40000007' })]).lector, P)).yaEstan).toEqual([])
  })
})

describe('EMI2 · un «no está» solo vale si se puede comprobar', () => {
  const HAY = [f('2026/2/41'), f('2026/1/3185'), f('2026/2/42'), f('2026/2/43'), f('2026/2/44', { CuentaCliente: '41000001' })]
  for (const filtra of ['ignora', '400', 'vacio'] as const) {
    it(`ERP10 no filtra por número (${filtra}): lo busca en los días desde la última`, async () => {
      const e = erp(HAY, filtra)
      expect(await mirarNumero(e.lector, P)).toEqual({ seguro: true, yaEstan: [42, 43], como: 'dias' })
      expect(e.porDias()).toBe(true)
    })
  }
  it('sin ninguna de control (el ejercicio empieza): los días', async () => {
    const e = erp([], 'si')
    expect(await mirarNumero(e.lector, { ...P, control: null })).toEqual({ seguro: true, yaEstan: [], como: 'dias' })
  })
  it('lee todas las páginas de esos días', async () => {
    const e = erp([...Array.from({ length: 250 }, (_, i) => f(`2026/1/${3000 + i}`)), f('2026/2/42')], '400')
    expect((await mirarNumero(e.lector, P)).yaEstan).toEqual([42])
  })
  it('demasiadas facturas, o tampoco da los días: no es seguro (quien llama relee ERP10 entero)', async () => {
    const muchas = Array.from({ length: 700 }, (_, i) => f(`2026/1/${3000 + i}`))
    expect((await mirarNumero(erp(muchas, '400').lector, P)).seguro).toBe(false)
    expect((await mirarNumero(erp([], '400', { dias: 500 }).lector, P)).seguro).toBe(false)
  })
  it('ERP10 no contesta: lanza, y no se emite', async () => {
    await expect(mirarNumero(erp([], 'si', { cae: true }).lector, P)).rejects.toThrow()
  })
})

describe('EMI2 · el número de una serie', () => {
  it('solo el de ese ejercicio y esa serie', () => {
    expect(numeroDeLaSerie(' 2026/2/42 ', 2026, '2')).toBe(42)
    for (const x of ['2025/2/42', '2026/20/42', '2/42', 'FV-2026/2/42', '2026/2/42A', '']) expect(numeroDeLaSerie(x, 2026, '2')).toBeNull()
  })
})
