// tests/unit/modules/conta/qf2c/espera.test.ts
//
// 28/12 · La emisión sola de QBO espera a las devoluciones (_shared/factura/solo/espera.ts). Datos inventados (T11).
import { describe, expect, it, vi } from 'vitest'
import { apartar, cargosDelLote, finDelMes, leerSalidas, lineasDeApartado, mesQueEsperaba, type Salida } from '../../../../../supabase/functions/_shared/factura/solo/espera'
import type { LeidoDelLote } from '../../../../../supabase/functions/_shared/factura/loteQbo'

const linea = (gcCobroId: string, o: Record<string, unknown> = {}) => ({ gcCobroId, cliente: 1, incidencia: null, estado: 'mandada', total: 60.5, serie: '1', serieFactura: null, origen: null, ...o })
const leido = (lineas: ReturnType<typeof linea>[], facturados: string[] = []) => ({ mandado: lineas, facturados: new Set(facturados) }) as unknown as LeidoDelLote
const salida = (clave: string, o: Partial<Salida> = {}): Salida => ({ clave, cent: 6050, fecha: '2027-01-04', cobrado: true, saleEl: '2027-01-12', espera: false, ...o })
const mapa = (...s: Salida[]) => new Map(s.map((x) => [x.clave, x]))
const claves = (l: LeidoDelLote) => (l.mandado ?? []).map((x) => x.gcCobroId)

describe('Espera · qué cargos se preguntan', () => {
  it('los de GoCardless sin factura; ni banco, ni tarjeta, ni lo que pagó al final el banco, ni lo deshecho', () => {
    expect(cargosDelLote(leido([linea('PM1'), linea('PM1'), linea('PM2'), linea('mov:a'), linea('tpv:b'), linea('PM3', { origen: 'mov:c' }), linea('PM4', { estado: 'deshecha' })], ['PM2']))).toEqual(['PM1'])
  })
  it('sin respuesta de la base para un cargo, o con un error, no se arma', async () => {
    await expect(leerSalidas({ rpc: async () => ({ data: [], error: null }) }, 'e', ['PM1'])).rejects.toThrow('no ha dicho si esperan')
    await expect(leerSalidas({ rpc: async () => ({ data: null, error: { message: 'x' } }) }, 'e', ['PM1'])).rejects.toThrow('no he podido leer')
  })
  it('sin cargos no pregunta nada', async () => {
    const rpc = vi.fn(); expect((await leerSalidas({ rpc }, 'e', [])).size).toBe(0); expect(rpc).not.toHaveBeenCalled()
  })
})

describe('Espera · lo que se aparta', () => {
  it('lo que espera y lo devuelto sale del lote cargo a cargo; el otro cobro de ese cliente se queda', () => {
    const { leido: l, apartado } = apartar(leido([linea('PM1'), linea('PM2'), linea('PM3'), linea('mov:a')]),
      mapa(salida('PM1'), salida('PM2', { espera: true, saleEl: '2027-01-18' }), salida('PM3', { cobrado: false })))
    expect(claves(l)).toEqual(['PM1', 'mov:a'])
    expect(apartado).toEqual({ esperan: [{ saleEl: '2027-01-18', n: 1, cent: 6050 }], devueltos: { n: 1, cent: 6050 } })
  })
  it('un cargo repartido en dos líneas se aparta entero y se cuenta una vez', () => {
    const { leido: l, apartado } = apartar(leido([linea('PM1'), linea('PM1:l2')]), mapa(salida('PM1', { espera: true }), salida('PM1:l2', { espera: true })))
    expect(claves(l)).toEqual([]); expect(apartado.esperan).toEqual([{ saleEl: '2027-01-12', n: 1, cent: 6050 }])
  })
  it('sin días de espera (sin día), lo cobrado sale como siempre', () => {
    expect(claves(apartar(leido([linea('PM1')]), mapa(salida('PM1', { saleEl: null }))).leido)).toEqual(['PM1'])
  })
  it('la vuelta del mes anterior: sus cargos sin factura, también el que no salió en su día; ni el banco ni el vuelto a pasar en otro mes', () => {
    const { leido: l, apartado } = apartar(leido([linea('PM1'), linea('PM2'), linea('PM3'), linea('PM4'), linea('mov:a')]),
      mapa(salida('PM4', { fecha: '2027-02-02', saleEl: '2027-02-10', espera: true }), salida('PM1', { saleEl: '2027-01-29' }), salida('PM2', { saleEl: '2027-02-02' }), salida('PM3', { saleEl: '2027-02-05', espera: true })), finDelMes('2027-01'))
    expect(claves(l)).toEqual(['PM1', 'PM2']); expect(apartado.otroMes).toEqual({ n: 1, cent: 6050 })
    expect(lineasDeApartado(apartado).at(-1)).toContain('No salen solos')
    expect(apartado.esperan).toEqual([{ saleEl: '2027-02-05', n: 1, cent: 6050 }])
  })
})

describe('Espera · el mes anterior y el parte', () => {
  it('del 1 al 15, desde enero de 2027', () => {
    expect(mesQueEsperaba('2027-02-01')).toBe('2027-01'); expect(mesQueEsperaba('2027-02-15')).toBe('2027-01')
    expect(mesQueEsperaba('2027-02-16')).toBeNull(); expect(mesQueEsperaba('2027-01-04')).toBeNull(); expect(mesQueEsperaba('2028-01-03')).toBe('2027-12')
  })
  it('una cifra y su desglose por día, que la suma', () => {
    const l = lineasDeApartado({ esperan: [{ saleEl: '2027-01-12', n: 2, cent: 12100 }, { saleEl: '2027-01-18', n: 1, cent: 2420 }], devueltos: { n: 1, cent: 6050 } })
    expect(l[0]).toBe('Esperan por si el banco los devuelve: 3 cargos, 145,20 €. Su factura sale el 12/01/2027: 2, 121,00 € · 18/01/2027: 1, 24,20 €.')
    expect(l[1]).toContain('1 cargo, 60,50 €. No se facturan.')
    expect(lineasDeApartado(null)).toEqual([]); expect(lineasDeApartado({ esperan: [], devueltos: { n: 0, cent: 0 } })).toEqual([])
  })
})
