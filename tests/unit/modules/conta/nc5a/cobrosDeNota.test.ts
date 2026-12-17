// NC5a · Los cargos de una nota de cargo en «Facturar el mes»: fuera del lote, en «Los factura la nota», y el cuadre igual.
// Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { cobrosDeNotaDelMes, partirPorNota, type NotaDelCobro } from '../../../../../supabase/functions/_shared/factura/cobrosDeNota'
import { cuadreDelMes } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { CobroParaMandar } from '../../../../../supabase/functions/_shared/cegidMandar'

const ENE = '2027-01'
const cobro = (gcId: string, x: Partial<CobroParaMandar> = {}): CobroParaMandar => ({
  gcId, estado: 'confirmed', fecha: '2027-01-04', importe: 60.5, concepto: 'ASESORIA', suscripcionId: null, descripcion: null, elegido: null,
  partyId: null, nombre: 'Cliente de prueba', codigoCegid: null, ...x,
})
const notas = new Map<string, NotaDelCobro>([['PM_NOTA1', { numero: 'NC-2027-00001', facturada: false }], ['PM_NOTA2', { numero: 'NC-2027-00002', facturada: true }]])

describe('NC5a · partirPorNota', () => {
  it('separa los cargos de nota y deja los demás como estaban, en su orden', () => {
    const cs = [cobro('PM_A'), cobro('PM_NOTA1'), cobro('PM_B'), cobro('PM_NOTA2')]
    const r = partirPorNota(cs, notas)
    expect(r.sinNota.map((c) => c.gcId)).toEqual(['PM_A', 'PM_B'])
    expect(r.deNota.map((c) => c.gcId)).toEqual(['PM_NOTA1', 'PM_NOTA2'])
  })
  it('sin notas, no cambia nada', () => {
    const cs = [cobro('PM_A'), cobro('PM_B')]
    expect(partirPorNota(cs, new Map()).sinNota).toEqual(cs)
  })
})

describe('NC5a · cobrosDeNotaDelMes', () => {
  it('solo lo cobrado del mes, con su nota y si ya tiene factura', () => {
    const r = cobrosDeNotaDelMes(ENE, [cobro('PM_NOTA2', { fecha: '2027-01-08' }), cobro('PM_NOTA1'), cobro('PM_A'),
      cobro('PM_NOTA3', { estado: 'failed' })], new Map([...notas, ['PM_NOTA3', { numero: 'NC-2027-00003', facturada: false }]]))
    expect(r).toEqual([
      { gcId: 'PM_NOTA1', fecha: '2027-01-04', cent: 6050, quien: 'Cliente de prueba', nota: 'NC-2027-00001', facturada: false },
      { gcId: 'PM_NOTA2', fecha: '2027-01-08', cent: 6050, quien: 'Cliente de prueba', nota: 'NC-2027-00002', facturada: true },
    ])
  })
})

describe('NC5a · el cuadre de Facturar el mes', () => {
  it('lo de las notas suma en lo cobrado y sale en su fila: la diferencia no cambia', () => {
    const sin = cuadreDelMes(ENE, { cobradoCent: 100000, noEsCobroCent: 0, mandadoCent: 100000, pagaFacturasCent: 0 }, [])
    const con = cuadreDelMes(ENE, { cobradoCent: 100000, noEsCobroCent: 0, mandadoCent: 100000, pagaFacturasCent: 0, notaCent: 12100 }, [])
    expect(sin).toMatchObject({ cobradoCent: 100000, notaCent: 0, diferenciaCent: 0, cuadra: true })
    expect(con).toMatchObject({ cobradoCent: 112100, notaCent: 12100, diferenciaCent: 0, cuadra: true })
  })
})
