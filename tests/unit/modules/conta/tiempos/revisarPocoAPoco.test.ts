// tests/unit/modules/conta/tiempos/revisarPocoAPoco.test.ts
//
// TIEMPOS3 (26/12) · Revisar enseña los clientes ya leídos sin esperar al último, y lo que es de la cuenta entera se lee una vez para todos.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const paraValidar = vi.hoisted(() => vi.fn())
vi.mock('@/modules/conta/documentos/paraValidarService', () => ({ leerParaValidar: paraValidar, validarEnBloque: vi.fn() }))
vi.mock('@/modules/conta/services/documentosService', () => ({
  leerDocumentos: async (id: string) => { vi.advanceTimersByTime(1000); return { filas: [{ id: `f-${id}`, tipo: 'factura', estado: 'para_mirar', proveedor: { nombre: 'Proveedor Inventado' }, numero: '1', fecha: '2026-01-01', total: 1 }] } },
  leerExtrasFacturas: async () => new Map(),
}))
vi.mock('@/modules/conta/services/diarioService', () => ({ leerSinValidar: async () => [], validar: vi.fn() }))
vi.mock('@/modules/conta/services/esperanService', () => ({ leerEsperan: async () => new Map() }))
vi.mock('@/modules/conta/services/bancosPantallas', () => ({ leerPorConfirmar: async () => [] }))
vi.mock('@/modules/conta/services/bancosService', () => ({ bancos: {} }))
vi.mock('@/modules/conta/services/hoyEmpresasService', () => ({ leerHoyEmpresas: async () => null }))
const regimen = vi.hoisted(() => vi.fn())
vi.mock('@/modules/conta/services/estimacionService', () => ({ leerRegimen: regimen }))
import { leerBandeja } from '@/modules/conta/services/bandejaService'

const empresas = Array.from({ length: 12 }, (_, i) => ({ id: `e${String(i).padStart(2, '0')}`, nombre: `Cliente Inventado ${i}` }))

describe('leerBandeja, poco a poco', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); paraValidar.mockReset().mockResolvedValue(new Map()); regimen.mockReset().mockResolvedValue('plan_general') })

  it('avisa de lo leído, en el orden de los clientes, y al final lo devuelve todo', async () => {
    const pasos: { ids: string[]; faltan: number }[] = []
    const r = await leerBandeja('cuenta', empresas, '2026-12-26', (l, faltan) => pasos.push({ ids: l.map((e) => e.id), faltan }))
    expect(r.map((e) => e.id)).toEqual(empresas.map((e) => e.id))
    expect(pasos.length).toBeGreaterThan(0)
    for (const p of pasos) {
      expect(p.ids).toEqual([...p.ids].sort())
      expect(p.faltan).toBeGreaterThan(0)
      expect(p.ids.length + p.faltan).toBe(12)
    }
  })
  it('todos los clientes comparten lo de la cuenta entera, y otra lectura empieza de cero', async () => {
    await leerBandeja('cuenta', empresas, '2026-12-26')
    const comunes = new Set(paraValidar.mock.calls.map((c) => c[6]))
    expect(paraValidar).toHaveBeenCalledTimes(12)
    expect(comunes.size).toBe(1)
    await leerBandeja('cuenta', empresas, '2026-12-26')
    expect(new Set(paraValidar.mock.calls.map((c) => c[6])).size).toBe(2)
  })
  it('AUT2 · las facturas de un autónomo de libros se ven, pero no se ofrecen para aprobar en bloque', async () => {
    regimen.mockImplementation(async (_: string, id: string) => (id === 'e00' ? 'directa_simplificada' : 'plan_general'))
    const r = await leerBandeja('cuenta', empresas, '2026-12-26')
    expect(r[0].items.recibidas).toHaveLength(1)
    expect(paraValidar.mock.calls.map((c) => c[1])).not.toContain('e00')
    expect(paraValidar).toHaveBeenCalledTimes(11)
  })
})
