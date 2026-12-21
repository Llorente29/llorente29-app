// tests/unit/modules/conta/gestoria/cuotas/aprobacion.test.ts
// CUO2 y CUO4 · Todo lo que se aprueba del cobro del mes, con la misma vara que la nota y que la base (supabase/functions/_shared/cobro/aprobacion.ts).
// Datos inventados.
import { describe, expect, it } from 'vitest'
import { loQueSeAprueba, type CargoGc, type ReciboCalculado, type TodoDelMes } from '../../../../../../supabase/functions/_shared/cobro/aprobacion'

const cuota = (id: string, party: string | null, cent: number, extra: Partial<CargoGc> = {}): CargoGc => ({ gc_id: id, tipo: 'cuota', gc_cliente: `CU-${id}`, party_id: party, cliente: null, cent, fecha: '2027-01-04', concepto: 'Gestión', pausada: false, ...extra })
const suelto = (id: string, party: string | null, cent: number, extra: Partial<CargoGc> = {}) => cuota(id, party, cent, { tipo: 'suelto', concepto: 'Certificado', ...extra })
const recibo = (party: string, cobrar: number | null, parado: string[] = []): ReciboCalculado => ({ party_id: party, cobrar_cent: cobrar, parado, lineas: [{ asignacionId: `l-${party}`, texto: 'Gestión', importeCent: cobrar }] })
const clientes = [{ id: 'a', nombre: 'Ana Inventada' }, { id: 'b', nombre: 'Beto Inventado' }, { id: 'c', nombre: 'Carla Inventada' }]
const todo = (gc: CargoGc[], x: Partial<TodoDelMes> = {}): TodoDelMes => ({ gc, extras: [], extras_esperan: 0, fuera: [], pausada: false, comparada: true, ...x })
const motivos = (p: { cliente: string | null; motivo: string }[]) => p.map((x) => `${x.cliente}: ${x.motivo}`)

describe('loQueSeAprueba · cuotas (CUO2)', () => {
  it('aprueba por cliente lo que calcula la nota cuando GoCardless cobra lo mismo al céntimo, y cuenta los cargos de GoCardless', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', 2420), recibo('b', 6050)], [], clientes, todo([cuota('S1', 'a', 2420), cuota('S2', 'b', 3025), cuota('S3', 'b', 3025)]))
    expect(a.problemas).toEqual([])
    expect([a.n, a.nCuotas, a.totalCent]).toEqual([2, 3, 8470])
    expect(a.clientes[1]).toMatchObject({ party_id: 'b', cobrar_cent: 6050, gc_cent: 6050, pausada: false, sueltos_cent: 0, extras_cent: 0, total_cent: 6050 })
  })

  it('no aprueba un cliente cuyo importe no es el de GoCardless, ni uno que GoCardless no cobra ese mes', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', 2420), recibo('b', 6050)], [], clientes, todo([cuota('S1', 'a', 2419)]))
    expect(motivos(a.problemas)).toEqual(['Ana Inventada: Sumied cobraría 24,20 € y GoCardless 24,19 €', 'Beto Inventado: Sumied le cobraría 60,50 € y GoCardless no le cobra nada en enero de 2027'])
  })

  it('tras la pausa, la primera aprobación se compara con lo que cobraban al pausarlas; después manda lo aprobado', () => {
    const gc = [cuota('S1', 'a', 2000, { pausada: true })]
    expect(loQueSeAprueba('2027-01', [recibo('a', 2420)], [], clientes, todo(gc, { pausada: true })).problemas).toHaveLength(1)
    const b = loQueSeAprueba('2027-01', [recibo('a', 2420), recibo('b', 1000)], [], clientes, todo(gc, { pausada: true, comparada: false }))
    expect(b.problemas).toEqual([])
    expect(b.clientes[0]).toMatchObject({ pausada: true, gc_cent: null, total_cent: 2420 })
    expect(b.totalCent).toBe(3420)
  })

  it('una nota parada queda fuera si GoCardless no le cobra; si le cobra, no se aprueba', () => {
    expect(loQueSeAprueba('2027-01', [recibo('a', null, ['Sin mandato activo'])], [], clientes, todo([])).fuera).toEqual([{ cliente: 'Ana Inventada', concepto: null, motivo: 'su nota está parada: Sin mandato activo' }])
    const a = loQueSeAprueba('2027-01', [recibo('a', null, ['Sin mandato activo'])], [], clientes, todo([cuota('S1', 'a', 2420)]))
    expect(a.n).toBe(0)
    expect(motivos(a.problemas)).toEqual(['Ana Inventada: GoCardless le cobra 24,20 € y su nota está parada: Sin mandato activo'])
  })

  it('frena lo que GoCardless cobra sin nota y lo que cobra a quien no tiene ficha (cuota o suelto)', () => {
    const a = loQueSeAprueba('2027-01', [], [{ cliente_id: 'c', cliente: 'Carla Inventada', porque: 'De baja en el CRM.' }], clientes,
      todo([cuota('S3', 'c', 1210), cuota('S9', null, 500, { gc_cliente: 'CU9' }), suelto('P9', null, 100, { gc_cliente: 'CU8', cliente: 'Pagador Inventado' })]))
    expect(motivos(a.problemas)).toEqual([
      'Carla Inventada: GoCardless le cobra 12,10 € y Sumied no le prepara nota (De baja en el CRM)',
      'Cliente de GoCardless CU9: GoCardless le cobra 5,00 € y no está atado a ninguna ficha de Sumied',
      'Pagador Inventado: GoCardless le cobra 1,00 € y no está atado a ninguna ficha de Sumied',
    ])
  })
})

describe('loQueSeAprueba · todo lo que se cobra (CUO4)', () => {
  it('suma cuotas, sueltos, atrasados y trabajos extra en un total único, con su desglose', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', 2420), recibo('b', 6050)], [], clientes, todo(
      [cuota('S1', 'a', 2420), suelto('P1', 'a', 4840), cuota('S2', 'b', 6050), suelto('P2', 'b', 6050, { tipo: 'atrasado' })],
      { extras: [{ id: 'e1', party_id: 'b', cliente: null, concepto: 'Escrito', cent: 12100, forma: 'aparte' }], extras_esperan: 1 }))
    expect(a.problemas).toEqual([])
    expect(a.desglose).toEqual({ cuotas: { n: 2, cent: 8470 }, sueltos: { n: 2, cent: 10890 }, extras: { n: 1, cent: 12100 } })
    expect(a.totalCent).toBe(31460)
    expect(a.clientes.reduce((s, c) => s + c.total_cent, 0)).toBe(a.totalCent)
    expect(a.extrasEsperan).toBe(1)
  })

  it('un cliente que solo tiene un cargo suelto también entra', () => {
    const a = loQueSeAprueba('2027-01', [], [], clientes, todo([suelto('P1', 'c', 5300)]))
    expect(a.clientes).toHaveLength(1)
    expect(a.clientes[0]).toMatchObject({ party_id: 'c', cobrar_cent: 0, gc_cent: null, sueltos_cent: 5300, total_cent: 5300 })
    expect([a.nCuotas, a.totalCent]).toEqual([0, 5300])
  })

  it('un cliente dejado fuera no entra ni impide aprobar, y se dice lo que GoCardless le cobra igualmente', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', 2420), recibo('b', 6050)], [], clientes, todo([cuota('S1', 'a', 2000), suelto('P1', 'a', 100), cuota('S2', 'b', 6050)], { fuera: [{ party_id: 'a', cliente: null, motivo: 'se va en enero' }] }))
    expect(a.problemas).toEqual([])
    expect(a.totalCent).toBe(6050)
    expect(a.fuera[0]!.motivo).toBe('dejado fuera de enero de 2027: se va en enero. GoCardless le cobrará 21,00 € igualmente')
  })

  it('un trabajo extra que va con la cuota de un cliente sin nota no se puede cobrar: impide aprobar', () => {
    const a = loQueSeAprueba('2027-01', [], [], clientes, todo([], { extras: [{ id: 'e1', party_id: 'c', cliente: null, concepto: 'Escrito', cent: 12100, forma: 'cuota' }] }))
    expect(motivos(a.problemas)).toEqual(['Carla Inventada: tiene trabajos extra por 121,00 € para cobrar con la cuota y no tiene nota en enero de 2027'])
  })
})
