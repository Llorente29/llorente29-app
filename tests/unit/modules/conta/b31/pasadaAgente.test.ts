// tests/unit/modules/conta/b31/pasadaAgente.test.ts
//
// B31 · La pasada del agente de Bancos no se corta: si la conciliación cae, el cruce de los cobros de clientes (K14) se
// hace igual, el fallo queda apuntado con su motivo (bank_agente_fallo) y la pantalla lo dice en una frase clara.
// El texto del fallo es el que dio PostgREST el 10/12 a las 07:59 (QBO), tal cual.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ rpc: vi.fn(), conciliar: vi.fn(), filas: [] as unknown[] }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/modules/conta/services/bd', () => {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'order', 'limit', 'gte', 'lte', 'lt', 'is']) q[m] = () => q
  q.then = (r: (x: unknown) => unknown) => Promise.resolve({ data: h.filas, error: null }).then(r)
  return { rpc: h.rpc, tabla: () => q, mensaje: (p: string) => p }
})
vi.mock('@/modules/conta/services/bancosService', () => ({ bancos: { conciliarPendientes: h.conciliar } }))

import { pasarAgente } from '@/modules/conta/services/bancosPantallas'
import { frasesDeFallo, motivoClaro } from '@/modules/conta/lib/pasadaAgente'

const TIEMPO = 'No se ha podido leer lo pendiente de las facturas: canceling statement due to statement timeout'
const BIEN = { casadosSolos: 2, propuestos: 3, porAclarar: 1, antesDelCorte: 0, fallos: [] }
const llamadas = () => h.rpc.mock.calls.map((c) => c[0] as string)

beforeEach(() => {
  h.rpc.mockReset(); h.conciliar.mockReset(); h.filas = [{ summary: 'He casado yo 2; te propongo 3 y quedan 1 por aclarar.' }]
  h.rpc.mockImplementation(async (nombre: string) => {
    if (nombre === 'conta_banco_cobros_datos') return { aplica: false }
    if (nombre === 'bank_agente_registrar') return 'pasada-1'
    return null
  })
})

describe('B31 · motivoClaro', () => {
  it('el corte por tiempo del 10/12, en palabras de la oficina', () => {
    expect(motivoClaro(new Error(TIEMPO))).toBe('la base de datos ha tardado demasiado en responder')
    expect(motivoClaro(new Error('Failed to fetch'))).toBe('no hay conexión con Sumied')
  })
  it('también cuando ya llega cambiado por errorBase (lo que vio la e2e del B31 en staging)', () => {
    const visto = 'No se ha podido leer lo que queda por cobrar de cada factura: Está tardando más de lo normal. Vuelve a intentarlo en un momento.'
    expect(motivoClaro(new Error(visto))).toBe('la base de datos ha tardado demasiado en responder')
    expect(motivoClaro(new Error('No llega la respuesta del servidor. Comprueba la conexión y vuelve a intentarlo.'))).toBe('no hay conexión con Sumied')
  })
  it('sin dos puntos seguidos al final de la frase', () => {
    expect(frasesDeFallo({ conciliar: 'el banco no existe.', cobros: null })).toEqual(['Los movimientos se han leído, pero Sumied no ha podido conciliarlos: el banco no existe.'])
  })
  it('lo que no conoce, tal cual pero recortado, y nunca vacío', () => {
    expect(motivoClaro(new Error('el banco no existe'))).toBe('el banco no existe')
    expect(motivoClaro(new Error('x'.repeat(500))).length).toBe(200)
    expect(motivoClaro('')).toBe('un error sin explicación')
  })
  it('una frase por fallo, la de la conciliación primero', () => {
    expect(frasesDeFallo({ conciliar: 'la base de datos ha tardado demasiado en responder', cobros: null })).toEqual([
      'Los movimientos se han leído, pero Sumied no ha podido conciliarlos: la base de datos ha tardado demasiado en responder.',
    ])
    expect(frasesDeFallo({ conciliar: null, cobros: null })).toEqual([])
    expect(frasesDeFallo({ conciliar: 'a', cobros: 'b' })).toHaveLength(2)
  })
})

describe('B31 · pasarAgente', () => {
  it('si la conciliación cae, K14 corre igual, el fallo se apunta y no lanza', async () => {
    h.conciliar.mockRejectedValue(new Error(TIEMPO))
    const p = await pasarAgente('cuenta', 'empresa', '2026-12-10', 'extracto')
    expect(p.resultado).toBeNull()
    expect(p.fallos).toEqual({ conciliar: 'la base de datos ha tardado demasiado en responder', cobros: null })
    expect(llamadas()).toContain('conta_banco_cobros_datos')
    expect(llamadas()).not.toContain('bank_agente_registrar')
    const fallo = h.rpc.mock.calls.find((c) => c[0] === 'bank_agente_fallo')
    expect(fallo?.[1]).toMatchObject({ p_company: 'empresa', p_disparo: 'extracto', p_motivo: TIEMPO })
  })

  it('si sale, registra la pasada del día con su resumen y cruza los cobros después', async () => {
    h.conciliar.mockResolvedValue(BIEN)
    const p = await pasarAgente('cuenta', 'empresa', '2026-12-10', 'extracto')
    expect(p.resultado).toEqual(BIEN)
    expect(p.resumen).toContain('He casado yo 2')
    expect(p.fallos).toEqual({ conciliar: null, cobros: null })
    expect(llamadas()).toEqual(['conta_banco_cobros_datos', 'bank_agente_registrar'])
  })

  it('si fallan los cobros y la conciliación sale, se dice solo lo de los cobros y queda en el registro', async () => {
    h.conciliar.mockResolvedValue(BIEN)
    h.rpc.mockImplementation(async (nombre: string) => {
      if (nombre === 'conta_banco_cobros_datos') throw new Error('conta_banco_cobros_datos: canceling statement due to statement timeout')
      if (nombre === 'bank_agente_registrar') return 'pasada-1'
      return null
    })
    const p = await pasarAgente('cuenta', 'empresa', '2026-12-10', 'extracto')
    expect(p.fallos).toEqual({ conciliar: null, cobros: 'la base de datos ha tardado demasiado en responder' })
    const reg = h.rpc.mock.calls.find((c) => c[0] === 'bank_agente_registrar')
    expect((reg?.[1] as { p_resultado: Record<string, unknown> }).p_resultado.cobros_error).toContain('statement timeout')
  })

  it('si no se puede apuntar, no tapa lo que sí ha salido', async () => {
    h.conciliar.mockRejectedValue(new Error(TIEMPO))
    h.rpc.mockImplementation(async (nombre: string) => {
      if (nombre === 'conta_banco_cobros_datos') return { aplica: false }
      throw new Error('bank_agente_fallo: no existe')
    })
    const p = await pasarAgente('cuenta', 'empresa', '2026-12-10', 'diario')
    expect(p.fallos.conciliar).toBe('la base de datos ha tardado demasiado en responder')
  })
})
