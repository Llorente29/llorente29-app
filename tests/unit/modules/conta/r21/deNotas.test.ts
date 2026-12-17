import { describe, expect, it } from 'vitest'
import { fraseDeNotas, separarDeNotas } from '@/modules/conta/gestoria/r21/deNotas'
import { notasDelCobro, suscripcionesConNotas, cifrasDeCuotas, type SuscripcionDelCobro } from '../../../../../supabase/functions/_shared/tarifa/cifras'

const euros = (c: number) => `${(c / 100).toFixed(2)} €`
describe('C5b (a) · los cobros de una nota salen del lote', () => {
  it('separa los de nota y suma lo suyo', () => {
    const cobros = [{ gcId: 'PM1', fecha: '2027-01-04', importe: 53 }, { gcId: 'PM2', fecha: '2027-01-04', importe: 10.5 }, { gcId: 'PM3', fecha: '2027-01-05', importe: 20 }]
    const r = separarDeNotas(cobros, new Map([['PM1', 'NC-2027-00001'], ['PM3', 'NC-2027-00001']]))
    expect(r.propios.map((c) => c.gcId)).toEqual(['PM2'])
    expect(r.deNotas.map((c) => c.gcId)).toEqual(['PM1', 'PM3'])
    expect(fraseDeNotas(r.deNotas, euros)).toContain('Los factura la nota: 2 cobros (73.00 €) de una nota de cargo')
  })
  it('sin notas, no hay frase', () => { expect(fraseDeNotas([], euros)).toBeNull() })
})

const sub = (gcId: string, fichaId: string | null, importeCent: number): SuscripcionDelCobro =>
  ({ empresaId: 'E', gcId, gcClienteId: 'C', clienteGc: 'Cli', fichaId, nombre: 'Cuota', fecha: '2027-01-04', importeCent })
const fila = (o: Record<string, unknown>) => ({ company_id: 'E', party_id: 'F1', mes: '2027-01', numero: 'NC-2027-00001', gc_cobro_id: 'PM1', cobrar_cent: 5300, total_cent: 6000, cargo_el: '2027-01-04', estado: 'enviado', anulada_motivo: null, ...o })
describe('C5b (b) · la comprobación cuenta las notas', () => {
  it('con las suscripciones pausadas, la nota es lo que GoCardless cobra', () => {
    const r = suscripcionesConNotas([], notasDelCobro([fila({})], '2027-01'))
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ gcId: 'PM1', fichaId: 'F1', importeCent: 5300, nombre: 'Nota NC-2027-00001' })
    expect(cifrasDeCuotas('2027-01', r, [], [], () => null).gocardless.lista.totalCent).toBe(5300)
  })
  it('con la suscripción sin pausar, se cuentan las dos (es un doble cobro real)', () => {
    const r = suscripcionesConNotas([sub('S1', 'F1', 5300), sub('S2', 'F2', 1000)], notasDelCobro([fila({})], '2027-01'))
    expect(r.map((s) => s.gcId).sort()).toEqual(['PM1', 'S1', 'S2'])
  })
  it('una nota del mes con cargo en otro mes cuenta en el mes de la nota', () => {
    const r = suscripcionesConNotas([], notasDelCobro([fila({ cargo_el: '2027-02-02' })], '2027-01'))
    expect(cifrasDeCuotas('2027-01', r, [], [], () => null).gocardless.lista.totalCent).toBe(5300)
  })
  it('no cuenta notas canceladas, anuladas, sin número, sin cargo o de otro mes', () => {
    const n = notasDelCobro([fila({ estado: 'cancelado' }), fila({ anulada_motivo: 'x' }), fila({ numero: null }), fila({ gc_cobro_id: null }), fila({ mes: '2027-02' })], '2027-01')
    expect(n).toEqual([])
  })
  it('sin cobrar_cent usa el total', () => { expect(notasDelCobro([fila({ cobrar_cent: null })], '2027-01')[0].importeCent).toBe(6000) })
})
