// tests/unit/modules/conta/estimacion/modelo131Guardar.test.ts
//
// M131T · Lo que se teclea en los datos-base: un personal asalariado vacío no se guarda como cero, y «1.200» no se guarda como 1,2.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.fn(async (nombre: string, args: { p_dato: Record<string, unknown> }) => ({ texto: nombre, args }))
vi.mock('@/modules/conta/services/bd', () => ({ mensaje: (t: string) => t, rpc: (n: string, a: { p_dato: Record<string, unknown> }) => rpc(n, a), tabla: vi.fn() }))
vi.mock('@/modules/conta/services/estimacionService', () => ({ leerEmitidas: vi.fn() }))
vi.mock('@/modules/conta/services/modelo130Service', () => ({ documentoVigente: vi.fn() }))
import { guardarModulos, type DatoBaseTecleado } from '@/modules/conta/services/modelo131Service'

const dato = (o: Partial<DatoBaseTecleado> = {}): DatoBaseTecleado => ({
  actividadId: 'a', ejercicio: 2026, momento: 'inicio', unidades: { no_asalariado: '1', superficie: '1200,50' }, vehiculos: '', asalariados: '0', porcentajePago: '', sinDatosBase: false, viviendaDt18: false,
  gastosExtraordinarios: '', reduccionesIva: '', cuotasOtrosPaises: '', indiceTransporte: '', pequenaDimension: '', poblacion: '', temporadaDias: '', temporadaDesde: '', temporadaHasta: '', inicioNueva: false, inicioDiscapacidad: false, ...o,
})
const guardado = () => rpc.mock.calls[0][1].p_dato
beforeEach(() => rpc.mockClear())

describe('guardarModulos', () => {
  it('sin el personal asalariado no se guarda; con «no se pueden determinar», sí', async () => {
    await expect(guardarModulos('c', dato({ asalariados: ' ' }))).rejects.toThrow(/personal asalariado \(0 si no hay\)/)
    expect(rpc).not.toHaveBeenCalled()
    await guardarModulos('c', dato({ asalariados: '', sinDatosBase: true }))
    expect(guardado().asalariados).toBe('0')
  })
  it('«1.200» se rechaza; «1200,50» y «0.8» valen', async () => {
    await expect(guardarModulos('c', dato({ unidades: { superficie: '1.200' } }))).rejects.toThrow(/dos maneras/)
    await guardarModulos('c', dato({ unidades: { superficie: '1200,50', carga: '0.8' } }))
    expect(guardado().unidades).toEqual({ superficie: 1200.5, carga: 0.8 })
  })
  it('pequeña dimensión: sí, no y sin contestar son tres cosas', async () => {
    for (const [v, r] of [['si', true], ['no', false], ['', null]] as const) {
      rpc.mockClear()
      await guardarModulos('c', dato({ pequenaDimension: v, poblacion: v ? 'hasta_2000' : '' }))
      expect([guardado().pequena_dimension, guardado().poblacion]).toEqual([r, v ? 'hasta_2000' : null])
    }
  })
})
