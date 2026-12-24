// tests/unit/modules/conta/gestoria/cuotas/aprobacion.test.ts
// CUO2 y CUO4 · Todo lo que se aprueba del cobro del mes, con la misma vara que la nota y que la base (supabase/functions/_shared/cobro/aprobacion.ts).
// Datos inventados.
import { describe, expect, it } from 'vitest'
import { loQueSeAprueba, type CargoGc, type ReciboCalculado, type TodoDelMes } from '../../../../../../supabase/functions/_shared/cobro/aprobacion'

const cuota = (id: string, party: string | null, cent: number, extra: Partial<CargoGc> = {}): CargoGc => ({ gc_id: id, tipo: 'cuota', gc_cliente: `CU-${id}`, party_id: party, cliente: null, cent, fecha: '2027-01-04', concepto: 'Gestión', pausada: false, ...extra })
const suelto = (id: string, party: string | null, cent: number, extra: Partial<CargoGc> = {}) => cuota(id, party, cent, { tipo: 'suelto', concepto: 'Certificado', ...extra })
const recibo = (party: string, cobrar: number | null, parado: string[] = []): ReciboCalculado => ({ party_id: party, cobrar_cent: cobrar, parado, lineas: [{ asignacionId: `l-${party}`, texto: 'Gestión', importeCent: cobrar }] })
const clientes = [{ id: 'a', nombre: 'Ana Inventada' }, { id: 'b', nombre: 'Beto Inventado' }, { id: 'c', nombre: 'Carla Inventada' }]
const todo = (gc: CargoGc[], x: Partial<TodoDelMes> = {}): TodoDelMes => ({ gc, extras: [], extras_esperan: 0, fuera: [], pausada: false, comparada: true, cerrados: [], ...x })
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
    expect(a.clientes).toEqual([])
    // La cifra del mes sigue siendo la de GoCardless aunque aún no se pueda aprobar.
    expect([a.n, a.nCargos, a.totalCent]).toEqual([1, 1, 2420])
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

  it('un trabajo extra «con la cuota» de un cliente sin cuotas se aprueba solo (lleva su propia nota); con la nota parada, impide aprobar', () => {
    const extras = [{ id: 'e1', party_id: 'c', cliente: null, concepto: 'Escrito', cent: 12100, forma: 'cuota' }]
    const a = loQueSeAprueba('2027-01', [], [], clientes, todo([], { extras }))
    expect(a.problemas).toEqual([])
    expect(a.clientes[0]).toMatchObject({ party_id: 'c', cobrar_cent: 0, extras_cent: 12100, total_cent: 12100 })
    const b = loQueSeAprueba('2027-01', [recibo('c', null, ['Sin mandato activo'])], [], clientes, todo([], { extras }))
    expect(motivos(b.problemas)).toEqual(['Carla Inventada: tiene trabajos extra por 121,00 € para cobrar con la cuota y su nota está parada: Sin mandato activo'])
  })
})

describe('loQueSeAprueba · un cargo suelto que repite la cuota (EP1)', () => {
  it('avisa de ese cliente, no impide aprobar y no cambia el total', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', 5300), recibo('b', 8480)], [], clientes, todo(
      [cuota('S1', 'a', 5300, { concepto: 'Servicios Mensuales' }), suelto('P1', 'a', 5300, { concepto: 'SERVICIOS MENSUALES' }), cuota('S2', 'b', 8480), suelto('P2', 'b', 4840)]))
    expect(a.problemas).toEqual([])
    expect(motivos(a.avisos)).toEqual([expect.stringMatching(/^Ana Inventada: En GoCardless ya hay un cargo suelto de 53,00 € el 04\/01.*dos veces/)])
    expect(a.totalCent).toBe(5300 * 2 + 8480 + 4840)
  })
  it('con la suscripción pausada a mano solo queda el suelto: un cargo y ningún aviso', () => {
    const a = loQueSeAprueba('2027-01', [], [], clientes, todo([suelto('P1', 'a', 5300, { concepto: 'SERVICIOS MENSUALES' })]))
    expect([a.avisos, a.n, a.totalCent]).toEqual([[], 1, 5300])
  })
})

describe('loQueSeAprueba · una sola cifra (regla 9)', () => {
  it('el total es lo que cobra GoCardless, cuadre o no, con ficha o sin ella; los dejados fuera no cuentan', () => {
    const gc = [cuota('S1', 'a', 2000), cuota('S2', 'a', 500), suelto('P1', 'b', 5300), cuota('S9', null, 700, { gc_cliente: 'CU9' }), cuota('S3', 'c', 9900)]
    const a = loQueSeAprueba('2027-01', [recibo('a', 2600)], [], clientes, todo(gc, { fuera: [{ party_id: 'c', cliente: null, motivo: 'se va' }] }))
    expect(a.problemas).toHaveLength(2)
    expect([a.n, a.nCargos, a.totalCent]).toEqual([3, 4, 2000 + 500 + 5300 + 700])
    expect(a.desglose).toEqual({ cuotas: { n: 3, cent: 3200 }, sueltos: { n: 1, cent: 5300 }, extras: { n: 0, cent: 0 } })
  })
})

describe('loQueSeAprueba · volver a aprobar a mitad de mes', () => {
  const cerrado = { por_nota: false, party_id: 'a', cliente: 'Ana Inventada', cobrar_cent: 2420, lineas: [{ asignacionId: 'l-a', texto: 'Gestión', importeCent: 2420 }], gc: [{ gc_id: 'S1', tipo: 'cuota' as const, cent: 2420, fecha: '2027-01-04', concepto: 'Gestión' }, { gc_id: 'P0', tipo: 'suelto' as const, cent: 1, fecha: null, concepto: 'x' }] }

  it('a quien ya se le cargó lo aprobado se le conserva, aunque se haya ido, tenga el mandato cancelado o su suscripción ya no esté', () => {
    for (const [r, gc] of [[[], []], [[recibo('a', null, ['Sin mandato activo'])], [cuota('S1', 'a', 2420)]], [[recibo('a', 2420)], []]] as [ReciboCalculado[], CargoGc[]][]) {
      const a = loQueSeAprueba('2027-01', r, [], clientes, todo([...gc, suelto('P1', 'a', 500)], { cerrados: [cerrado] }))
      expect(a.problemas).toEqual([])
      expect(a.clientes[0]).toMatchObject({ cobrar_cent: 2420, gc_cent: null, pausada: true, sueltos_cent: 500, total_cent: 2920, lineas: cerrado.lineas })
      expect(a.clientes[0]!.gc.map((g) => g.gc_id)).toEqual(['S1', 'P1'])
    }
  })

  it('pero si GoCardless le cobra además otra cuota, no se aprueba', () => {
    const a = loQueSeAprueba('2027-01', [], [], clientes, todo([cuota('S1', 'a', 2420), cuota('S7', 'a', 1000)], { cerrados: [cerrado] }))
    expect(motivos(a.problemas)).toEqual(['Ana Inventada: ya se le cobró lo aprobado (24,20 €) y GoCardless le cobra además 10,00 €'])
  })

  it('si a mitad de mes se le añade una cuota y Sumied y GoCardless coinciden, se aprueba el importe nuevo', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', 3420)], [], clientes, todo([cuota('S1', 'a', 2420), cuota('S7', 'a', 1000)], { cerrados: [cerrado] }))
    expect(a.problemas).toEqual([])
    expect(a.clientes[0]).toMatchObject({ cobrar_cent: 3420, gc_cent: 3420, pausada: false })
  })

  it('cobrado con la nota de Sumied, si su suscripción le cobra otra vez no se aprueba; en pausa, sí', () => {
    const cerrados = [{ ...cerrado, por_nota: true }]
    expect(motivos(loQueSeAprueba('2027-01', [recibo('a', 2420)], [], clientes, todo([cuota('S1', 'a', 2420)], { cerrados })).problemas)).toEqual(['Ana Inventada: ya se le cobró lo aprobado (24,20 €) y GoCardless le cobra además 24,20 €'])
    expect(loQueSeAprueba('2027-01', [recibo('a', 2420)], [], clientes, todo([cuota('S1', 'a', 2420, { pausada: true })], { cerrados, pausada: true, comparada: false })).problemas).toEqual([])
  })

  it('si su suscripción pasa a otra ficha después de cobrarla, se cuenta una sola vez', () => {
    const gc = [cuota('S1', 'b', 2420)]
    const a = loQueSeAprueba('2027-01', [recibo('b', 2420)], [], clientes, todo(gc, { cerrados: [cerrado] }))
    expect([a.problemas.length, a.n, a.totalCent]).toEqual([0, 1, 2420])
    const b = loQueSeAprueba('2027-01', [recibo('b', 2420)], [], clientes, todo(gc, { cerrados: [{ ...cerrado, por_nota: true }] }))
    expect(b.problemas).toHaveLength(1)
  })

  it('tras la pausa se sigue comparando a quien GoCardless aún cobra, y a quien cobra sin ficha', () => {
    const a = loQueSeAprueba('2027-01', [recibo('a', 2420), recibo('b', 1000)], [], clientes, todo([cuota('S1', 'a', 2400, { pausada: true }), cuota('S2', 'b', 900), cuota('S9', null, 500, { gc_cliente: 'CU9' })], { pausada: true, comparada: false }))
    expect(motivos(a.problemas)).toEqual(['Beto Inventado: Sumied cobraría 10,00 € y GoCardless 9,00 €', 'Cliente de GoCardless CU9: GoCardless le cobra 5,00 € y no está atado a ninguna ficha de Sumied'])
  })
})
