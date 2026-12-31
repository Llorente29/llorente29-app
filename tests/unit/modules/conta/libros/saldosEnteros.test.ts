// tests/unit/modules/conta/libros/saldosEnteros.test.ts
//
// SAL2 (31/12) · Los saldos se leen enteros aunque la empresa tenga más de 1.000 cuentas. Una base de mentira con el tope de
// la API (1.000 filas por petición) y que devuelve cada petición en otro orden si no se le pide uno. Datos inventados (T11).

import { beforeEach, describe, expect, it, vi } from 'vitest'

type Fila = Record<string, unknown>
const TOPE = 1000
const datos: Record<string, Fila[]> = {}
const llamadas: { nombre: string; args: Fila; orden: string[] }[] = []

function consulta(nombre: string, args: Fila) {
  const orden: string[] = []
  let tramo: [number, number] = [0, TOPE - 1]
  llamadas.push({ nombre, args, orden })
  const vuelta = llamadas.length
  const clave = (f: Fila) => orden.map((c) => String(f[c] ?? '~')).join('|')
  const q = {
    select: () => q,
    order: (c: string) => { orden.push(c); return q },
    range: (a: number, b: number) => { tramo = [a, b]; return q },
    then: (ok: (r: { data: Fila[]; error: null }) => unknown) => {
      // Lo que el orden pedido no distingue sale distinto en cada petición, como puede hacer la base.
      const mezcladas = vuelta % 2 ? [...(datos[nombre] ?? [])] : [...(datos[nombre] ?? [])].reverse()
      const filas = mezcladas.sort((x, y) => (clave(x) < clave(y) ? -1 : clave(x) > clave(y) ? 1 : 0))
      return Promise.resolve(ok({ data: filas.slice(tramo[0], Math.min(tramo[1] + 1, tramo[0] + TOPE)), error: null }))
    },
  }
  return q
}
vi.mock('@/modules/conta/services/bd', () => ({ tabla: vi.fn(), rpc: vi.fn(), mensaje: (p: string) => p, rpcFilas: consulta }))

const { saldosCuentas } = await import('@/modules/conta/services/librosService')
const { leerSaldosTerceros } = await import('@/modules/conta/services/cifrasService')

const cuentaDe = (i: number, local: string | null = null): Fila => ({
  company_account_id: `id${i}`, code: String(43000000 + i), name: `Cuenta inventada ${i}`, template_code: null, location_id: local, brand_id: null,
  inicial_debe: 0, inicial_haber: 0, apertura_debe: 0, apertura_haber: 0, periodo_debe: i % 2 ? 10 : 0, periodo_haber: i % 2 ? 0 : 10,
  regularizacion_debe: 0, regularizacion_haber: 0, cierre_debe: 0, cierre_haber: 0,
})

beforeEach(() => { llamadas.length = 0 })

describe('SAL2 · los saldos, enteros', () => {
  it('2.300 cuentas: salen todas, una vez cada una, por código, y el Debe es igual al Haber', async () => {
    datos.conta_saldos_cuentas = Array.from({ length: 2300 }, (_, i) => cuentaDe(i))
    const s = await saldosCuentas('empresa', '2026-01-01', '2026-12-31')
    expect(s).toHaveLength(2300)
    expect(new Set(s.map((x) => x.code)).size).toBe(2300)
    expect(s.map((x) => x.code)).toEqual([...s.map((x) => x.code)].sort())
    expect(s.reduce((t, x) => t + x.periodoDebe, 0)).toBe(s.reduce((t, x) => t + x.periodoHaber, 0))
    expect(llamadas).toHaveLength(3)
  })

  it('por local, la misma cuenta en varios locales no se repite ni se pierde al pasar de página', async () => {
    datos.conta_saldos_cuentas = Array.from({ length: 501 }, (_, i) => [cuentaDe(i, 'l1'), cuentaDe(i, 'l2'), cuentaDe(i)]).flat()
    const s = await saldosCuentas('empresa', '2026-01-01', '2026-12-31', true)
    expect(new Set(s.map((x) => `${x.code}|${x.locationId}`)).size).toBe(1503)
    expect(s).toHaveLength(1503)
    expect(llamadas[0].args).toEqual({ p_company: 'empresa', p_desde: '2026-01-01', p_hasta: '2026-12-31', p_por_local: true })
  })

  it('con menos de 1.000 cuentas, una sola petición, como siempre', async () => {
    datos.conta_saldos_cuentas = Array.from({ length: 900 }, (_, i) => cuentaDe(i))
    expect(await saldosCuentas('empresa', '2026-01-01', '2026-12-31')).toHaveLength(900)
    expect(llamadas).toHaveLength(1)
  })

  it('lo que deben y se debe, también entero', async () => {
    datos.conta_saldos_terceros = Array.from({ length: 1200 }, (_, i) => ({ cuenta: String(43000000 + i), nombre: `Cliente inventado ${i}`, party_id: null, grupo: 'cliente', saldo_deudor: 1, saldo_acreedor: 0 }))
    const r = await leerSaldosTerceros('empresa', '2026-12-31')
    expect(r.fuente).toBe('base')
    expect(r.filas.reduce((t, x) => t + x.saldoDeudor, 0)).toBe(1200)
  })
})
