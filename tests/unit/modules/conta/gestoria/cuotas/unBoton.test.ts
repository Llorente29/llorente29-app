import { describe, expect, it } from 'vitest'
import type { CargoGc, TodoDelMes } from '../../../../../../supabase/functions/_shared/cobro/aprobacion.ts'
import { elMes, fraseDelSi, siCuadra, type Frenado, type ReciboConCambios, type Vista } from '../../../../../../supabase/functions/_shared/cobro/unBoton.ts'

const MES = '2027-02'
const recibo = (id: string, cent: number, x: Partial<ReciboConCambios> = {}): ReciboConCambios => ({ party_id: id, lineas: [{ asignacionId: `linea:${id}`, texto: 'Gestión', importeCent: cent }], parado: [], cobrar_cent: cent, cambios: [], pide_clic: null, ...x })
const cargo = (id: string | null, cent: number, x: Partial<CargoGc> = {}): CargoGc => ({ gc_id: `SB${id}`, tipo: 'cuota', gc_cliente: `CU${id}`, party_id: id, cliente: null, cent, fecha: '2027-02-04', concepto: 'Gestión', pausada: false, ...x })
const todo = (gc: CargoGc[], x: Partial<TodoDelMes> = {}): TodoDelMes => ({ gc, extras: [], extras_esperan: 0, fuera: [], pausada: false, comparada: true, cerrados: [], ...x })
const nombres = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, nombre: `Cliente ${id}` }))
const mes = (r: ReciboConCambios[], t: TodoDelMes, f: Frenado[] = [], v: Vista[] = []) => elMes(MES, r, [], nombres, t, f, v)
const baja = { cambios: [{ tipo: 'situacion', texto: 'En el CRM está de baja, pero GoCardless le cobra en febrero: se cobra, porque manda GoCardless.' }] }

describe('UB1 · el mes en una cifra', () => {
  it('una duda deja fuera a su cliente y a nadie más, y todo suma (norma 9)', () => {
    const m = mes([recibo('a', 6050), recibo('b', 3000, baja), recibo('c', 9000, { pide_clic: 'Paga un 50 % más.', cambios: [{ tipo: 'precio', texto: 'x' }] }), recibo('d', 5000), recibo('e', 1000, { cambios: [{ tipo: 'cliente_nuevo', texto: 'x' }] })],
      todo([cargo('a', 6050), cargo('b', 3000), cargo('c', 9000), cargo('d', 4999), cargo('e', 1000), cargo('a', 700, { gc_id: 'PM1', tipo: 'suelto', concepto: 'Trámite' }), cargo(null, 7700, { gc_id: 'PM9', tipo: 'suelto', cliente: 'Sin ficha' })]))
    expect(m.dudas.map((d) => [d.party_id, d.tipo, d.cent, d.se_puede_cobrar])).toEqual([['b', 'baja', 3000, true], ['c', 'cambio', 9000, true], ['d', 'frena', 4999, false]])
    expect(m.entran.map((c) => c.party_id)).toEqual(['a', 'e'])
    expect([m.n, m.total_cent, m.correos, m.cargos_cent]).toEqual([2, 7750, 2, 7050])
    const g = m.grupos
    expect([g.iguales.n + g.cambian.n + g.nuevos.n, g.iguales.cent + g.cambian.cent + g.nuevos.cent]).toEqual([m.n, m.total_cent])
    expect(m.sin_ficha).toMatchObject([{ gc_ids: ['PM9'], cent: 7700 }])
    expect(m.impiden).toEqual([])
    expect(m.dudas[0].motivo).toBe('En el CRM está de baja, pero GoCardless le cobra en febrero')
  })
  it('«sí, cobrar» vale por ese importe; si cambia, se vuelve a preguntar', () => {
    const t = todo([cargo('b', 3000)])
    expect(mes([recibo('b', 3000, baja)], t, [], [{ party_id: 'b', tipo: 'baja', cent: 3000 }]).dudas).toEqual([])
    expect(mes([recibo('b', 3000, baja)], t, [], [{ party_id: 'b', tipo: 'baja', cent: 2999 }]).dudas).toHaveLength(1)
    expect(mes([recibo('b', 3000, baja)], t, [], [{ party_id: 'b', tipo: 'cambio', cent: 3000 }]).dudas).toHaveLength(1)
  })
  it('lo que frena su ficha no se contesta con un «sí», aunque haya otra duda contestable', () => {
    const m = mes([recibo('b', 3000, baja)], todo([cargo('b', 3000)]), [{ party_id: 'b', motivo: 'No tiene correo.' }])
    expect(m.dudas).toHaveLength(1)
    expect(m.dudas[0]).toMatchObject({ tipo: 'frena', se_puede_cobrar: false })
    expect(m.dudas[0].motivo).toContain('No tiene correo.')
  })
  it('un cargo suelto que repite la cuota es una duda', () => {
    const m = mes([recibo('a', 6050)], todo([cargo('a', 6050), cargo('a', 6050, { gc_id: 'PM1', tipo: 'suelto', concepto: 'Gestión' })]))
    expect(m.dudas).toMatchObject([{ party_id: 'a', tipo: 'repetido', cent: 12100, se_puede_cobrar: false }])
    expect(m.n).toBe(0)
  })
  it('un trabajo extra aparte cuenta en el total, no en los cargos de la orden', () => {
    const m = mes([recibo('a', 6050)], todo([cargo('a', 6050)], { extras: [{ id: 'x1', party_id: 'a', cliente: null, concepto: 'Escrito', cent: 1000, forma: 'aparte' }, { id: 'x2', party_id: 'a', cliente: null, concepto: 'Otro', cent: 500, forma: 'con_la_cuota' }] }))
    expect([m.total_cent, m.cargos_cent, m.correos]).toEqual([7550, 6550, 1])
  })
  it('el «Sí» vale solo si las cuatro cifras son las de ahora', () => {
    const m = { n: 2, total_cent: 100, correos: 1, cargos_cent: 90 }
    expect(siCuadra(m, { n: 2, total_cent: 100, correos: 1, cargos_cent: 90 })).toBe(true)
    for (const x of [null, {}, { n: '2', total_cent: 100, correos: 1, cargos_cent: 90 }, { n: 2, total_cent: 101, correos: 1, cargos_cent: 90 }, { n: 2, total_cent: 100, correos: 1 }]) expect(siCuadra(m, x)).toBe(false)
  })
  it('la pregunta dice a cuántos, cuánto, qué sale y quién queda fuera', () => {
    expect(fraseDelSi({ n: 2, total_cent: 7750, correos: 2, cargos_cent: 7050, dudas: [{ party_id: 'b', cliente: 'B', tipo: 'baja', motivo: '', cent: 3000, se_puede_cobrar: true }] }))
      .toBe('¿Cobramos 77,50 € a 2 clientes? Al pulsar «Sí» autorizas 2 correos y 2 cargos por 70,50 €. Queda fuera 1 cliente (30,00 €), sin contestar.')
  })
})
