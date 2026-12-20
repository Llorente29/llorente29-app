// tests/unit/modules/conta/gestoria/cuotas/aprobacion.test.ts
// CUO2 · Lo que se aprueba del cobro del mes, con la misma vara que la nota (supabase/functions/_shared/cobro/aprobacion.ts). Datos inventados.
import { describe, expect, it } from 'vitest'
import { loQueSeAprueba, type ReciboCalculado } from '../../../../../../supabase/functions/_shared/cobro/aprobacion'
import type { SuscripcionGuardada } from '../../../../../../supabase/functions/_shared/cobro/gocardless'

const mensual = (cent: number, extra: Partial<SuscripcionGuardada> = {}): SuscripcionGuardada => ({ importeCent: cent, intervalo: 'monthly', cada: 1, estado: 'active', proximoCobro: '2027-01-04', inicio: null, ...extra })
const recibo = (party: string, cobrar: number | null, parado: string[] = []): ReciboCalculado => ({ party_id: party, cobrar_cent: cobrar, parado, lineas: [{ asignacionId: `l-${party}`, texto: 'Gestión', importeCent: cobrar }] })
const clientes = [{ id: 'a', nombre: 'Ana Inventada', gcCliente: 'CU1' }, { id: 'b', nombre: 'Beto Inventado', gcCliente: 'CU2' }, { id: 'c', nombre: 'Carla Inventada', gcCliente: 'CU3' }]

describe('CUO2 · loQueSeAprueba', () => {
  it('aprueba por cliente lo que calcula la nota cuando GoCardless cobra lo mismo al céntimo', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', 2420), recibo('b', 6050)], [], clientes, new Map([['CU1', [mensual(2420)]], ['CU2', [mensual(3025), mensual(3025)]]]))
    expect(a.problemas).toEqual([])
    expect(a.n).toBe(2)
    expect(a.nCuotas).toBe(2)
    expect(a.totalCent).toBe(8470)
    expect(a.clientes[1]).toMatchObject({ party_id: 'b', cobrar_cent: 6050, gc_cent: 6050, pausada: false })
  })

  it('no aprueba un cliente cuyo importe no es el de GoCardless, ni uno que GoCardless no cobra ese mes', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', 2420), recibo('b', 6050)], [], clientes, new Map([['CU1', [mensual(2401)]]]))
    expect(a.problemas.map((p) => p.motivo)).toEqual(['Sumied cobraría 24,20 € y GoCardless 24,01 €', 'Sumied le cobraría 60,50 € y GoCardless no le cobra nada en enero de 2027'])
  })

  it('una anual solo cuenta en su mes (la misma vara que la nota)', () => {
    const anual = mensual(30000, { intervalo: 'yearly', proximoCobro: '2027-03-04' })
    expect(loQueSeAprueba('2027-03', [recibo('a', 30000)], [], clientes, new Map([['CU1', [anual]]])).problemas).toEqual([])
    expect(loQueSeAprueba('2027-02', [recibo('a', 30000)], [], clientes, new Map([['CU1', [anual]]])).problemas).toHaveLength(1)
  })

  it('desde la pausa de Sumied (de la empresa) manda lo aprobado: no se compara con GoCardless, tampoco un cliente nuevo solo en Sumied', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', 2420), recibo('b', 1000)], [], clientes, new Map([['CU1', [mensual(2000, { estado: 'paused', pausadaPorSumied: true })]]]))
    expect(a.problemas).toEqual([])
    expect(a.pausada).toBe(true)
    expect(a.clientes[0]).toMatchObject({ pausada: true, gc_cent: null })
  })

  it('deja fuera una nota parada (sin impedir aprobar) y frena lo que GoCardless cobra sin nota y lo que cobra a quien no tiene ficha', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', null, ['Sin mandato activo'])], [{ cliente_id: 'c', cliente: 'Carla Inventada', porque: 'De baja en el CRM.' }], clientes,
      new Map([['CU1', [mensual(2420)]], ['CU3', [mensual(1210)]], ['CU9', [mensual(500)]]]))
    expect(a.n).toBe(0)
    expect(a.fuera.map((p) => `${p.cliente}: ${p.motivo}`)).toEqual(['Ana Inventada: su nota está parada: Sin mandato activo'])
    expect(a.problemas.map((p) => `${p.cliente}: ${p.motivo}`)).toEqual([
      'Carla Inventada: GoCardless le cobra 12,10 € y Sumied no le prepara nota (De baja en el CRM)',
      'Cliente de GoCardless CU9: GoCardless le cobra 5,00 € y no está atado a ninguna ficha de Sumied',
    ])
  })
})
