// tests/unit/modules/conta/e6d/informeCliente.test.ts
//
// E6d (07/12) · Los datos del «Informe para el cliente». `informe_octubre_prueba.json` es lo que devuelve
// conta_informe_cliente para la empresa INVENTADA de supabase/staging/sql/20261214_e6d_informe_cliente_prueba.sql
// (T11), con las cifras de octubre de 2026 de Llorente29 Food copiadas en sus cuentas. La misma base las comprueba al
// céntimo en esa prueba; aquí, que el cliente las lee tal cual y que las comprobaciones saltan cuando algo no cuadra.

import { describe, expect, it, vi } from 'vitest'
import octubre from './informe_octubre_prueba.json'
import { aInformeCliente, comprobarInforme, lineaBalance, lineaPyg, resultado, type InformeCliente } from '@/modules/conta/lib/informeCliente'

const rpcMock = vi.fn()
vi.mock('@/modules/conta/services/bd', () => ({ rpc: (...a: unknown[]) => rpcMock(...a) }))
const { leerInformeCliente, primerDiaDelMes } = await import('@/modules/conta/services/informeClienteService')

const inf = (): InformeCliente => aInformeCliente(structuredClone(octubre))

describe('E6d · el JSON de la base, leído', () => {
  it('la PyG de octubre al céntimo, con el mes, el año y el año anterior', () => {
    const i = inf()
    expect(i.mes).toBe('2026-10')
    expect(i.periodos.anio).toEqual({ desde: '2026-01-01', hasta: '2026-10-31' })
    expect(i.periodos.anioAnterior).toEqual({ desde: '2025-01-01', hasta: '2025-10-31' })
    expect(lineaPyg(i, '1')?.mes).toBe(75803.36)
    expect(lineaPyg(i, '4')?.mes).toBe(-11560.13)
    expect(lineaPyg(i, '6')?.mes).toBe(-12611.98)
    expect(lineaPyg(i, '7')?.mes).toBe(-21207.18)
    expect(resultado(i, 'mes')).toBe(22620.69)
    expect(resultado(i, 'anio')).toBe(-39158.17)
    expect(resultado(i, 'anioAnterior')).toBe(-5410.69)
  })

  it('el balance: fondos propios con el resultado del año, y cuadra', () => {
    const i = inf()
    expect(lineaBalance(i, 'PNP.A.A1.VII')?.actual).toBe(-39158.17)
    expect(lineaBalance(i, 'PNP.A.A1.VII')?.anterior).toBe(-5410.69)
    expect(i.balance.sinSitio.actual).toEqual([])
    expect(comprobarInforme(i)).toEqual([])
  })

  it('los ratios sin sentido llegan en null con su motivo', () => {
    const r = inf().ratios.actual
    expect(r.fondosPropios).toBeLessThan(0)
    expect(r.roe).toEqual({ valor: null, motivo: expect.stringContaining('negativo') })
    expect(r.autonomia.valor).toBeNull()
    expect(r.fondoManiobra.valor).toBe(Math.round((r.activoCorriente - r.pasivoCorriente) * 100) / 100)
    expect(r.liquidez.valor).not.toBeNull()
  })

  it('la analítica con lo común sin repartir y lo sin asignar aparte; los avisos, con su tipo', () => {
    const i = inf()
    expect(i.analitica.porLocal.map((f) => f.tipo)).toEqual(['asignado', 'asignado', 'comun_sin_repartir', 'sin_asignar'])
    // Sin regla de reparto, lo común es un hueco: dentro del gasto sin local (Julio, 08/12).
    const sinLocal = i.avisos.find((a) => a.tipo === 'sin_local')
    expect(sinLocal && sinLocal.tipo === 'sin_local' ? [sinLocal.gastoSinLocal, sinLocal.gastoComun, sinLocal.comunSeReparte] : null).toEqual([27496.05, 13685.28, false])
    expect(i.avisos.map((a) => a.tipo).sort()).toEqual(['compras_bajas', 'local_sin_personal', 'nominas_faltan', 'sin_amortizaciones', 'sin_local'])
    const nominas = i.avisos.find((a) => a.tipo === 'nominas_faltan')
    expect(nominas && nominas.tipo === 'nominas_faltan' ? nominas.meses : null).toEqual(['2026-02'])
  })

  it('un aviso que este cliente no conoce no se inventa', () => {
    const j = structuredClone(octubre) as { avisos: unknown[] }
    j.avisos.push({ tipo: 'algo_nuevo', nivel: 'aviso' })
    expect(aInformeCliente(j).avisos.some((a) => (a.tipo as string) === 'algo_nuevo')).toBe(false)
  })
})

describe('E6d · las comprobaciones saltan', () => {
  it('si el balance no cuadra', () => {
    const i = inf()
    const total = i.balance.lineas.find((l) => l.codigo === '=ACT.TOTAL')!
    total.actual = Math.round((total.actual + 0.01) * 100) / 100
    expect(comprobarInforme(i)).toEqual([{ que: 'El balance a fin de mes no cuadra', diferencia: 0.01 }])
  })

  it('si un eje de la analítica no suma el resultado del mes', () => {
    const i = inf()
    i.analitica.porMarca = i.analitica.porMarca.filter((f) => f.tipo !== 'sin_asignar')
    expect(comprobarInforme(i).map((x) => x.que)).toEqual(['La analítica por marca no suma el resultado del mes'])
  })

  it('si la serie no acaba en el mes del informe', () => {
    const i = inf()
    i.serie = i.serie.slice(0, -1)
    expect(comprobarInforme(i).map((x) => x.que)).toEqual(['La serie no acaba en el mes del informe'])
  })
})

describe('E6d · el servicio', () => {
  it('pide el primer día del mes y el modelo abreviado por defecto', async () => {
    rpcMock.mockResolvedValueOnce(structuredClone(octubre))
    const i = await leerInformeCliente('e6d00000-0000-4000-8000-000000000011', '2026-10')
    expect(rpcMock).toHaveBeenCalledWith('conta_informe_cliente', { p_company: 'e6d00000-0000-4000-8000-000000000011', p_mes: '2026-10-01', p_modelo: 'abreviado' })
    expect(resultado(i, 'mes')).toBe(22620.69)
  })

  it('un mes mal escrito no llega a la base', () => {
    expect(primerDiaDelMes('2026-10-15')).toBe('2026-10-01')
    expect(() => primerDiaDelMes('2026-13')).toThrow(/AAAA-MM/)
    expect(() => primerDiaDelMes('octubre')).toThrow(/AAAA-MM/)
  })
})
