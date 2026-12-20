// C3 · Los frenos antes de crear un cargo en GoCardless
// (supabase/functions/_shared/cobro/frenos.ts). Respuestas con la forma de la
// documentación de GoCardless; identificadores inventados.
import { describe, expect, it } from 'vitest'
import {
  confirmacionCuadra, empresaEnLista, frenoDeLaNota, leerCargos, leerSuscripciones, limitesDelMes, resumenDeFrenos,
  type CargoEnVivo, type NotaParaCargar, type SuscripcionEnVivo,
} from '../../../../../supabase/functions/_shared/cobro/frenos'

const nota = (o: Partial<NotaParaCargar> = {}): NotaParaCargar => ({
  clave: 'recibo:empresa-1:cliente-1:2027-01', numero: 'NC-2027-00001', mes: '2027-01', importeCent: 5300, cargoEl: '2027-01-04', ...o,
})
const sub = (o: Partial<SuscripcionEnVivo> = {}): SuscripcionEnVivo => ({ id: 'SB000INVENTADA', estado: 'active', importeCent: 5300, proximos: ['2027-01-04'], ...o })
const cargo = (o: Partial<CargoEnVivo> = {}): CargoEnVivo => ({ id: 'PM000INVENTADO', estado: 'pending_submission', importeCent: 5300, fecha: '2027-01-04', recibo: null, suscripcion: null, ...o })
const HOY = '2026-12-29'

describe('C3 · frenos del cargo', () => {
  it('sin nada en GoCardless en el mes, sale', () => {
    expect(frenoDeLaNota(nota(), [], [], HOY)).toEqual({ tipo: 'sale' })
  })
  it('una suscripción activa que cobraría en el mes, para', () => {
    const v = frenoDeLaNota(nota(), [sub()], [], HOY)
    expect(v.tipo).toBe('parado')
    expect(v.tipo === 'parado' && v.porque).toMatch(/sigue activa.*pausarla/)
  })
  it('una suscripción pausada, o activa que cobra otro mes (la anual), no para', () => {
    expect(frenoDeLaNota(nota(), [sub({ estado: 'paused', proximos: [] }), sub({ proximos: ['2027-12-06'] })], [], HOY)).toEqual({ tipo: 'sale' })
  })
  it('el cargo de esta misma nota ya está: se apunta, no se crea otro', () => {
    const c = cargo({ recibo: nota().clave })
    expect(frenoDeLaNota(nota(), [], [c], HOY)).toEqual({ tipo: 'ya_esta', cargo: c })
  })
  it('un cargo de la suscripción del mismo importe en el mes (creado antes de pausarla): se une a la nota', () => {
    const c = cargo({ suscripcion: 'SB000INVENTADA' })
    expect(frenoDeLaNota(nota(), [], [c], HOY)).toEqual({ tipo: 'se_une', cargo: c })
  })
  it('un cargo de la suscripción de otro importe, para con los dos importes', () => {
    const v = frenoDeLaNota(nota({ importeCent: 6000 }), [], [cargo({ suscripcion: 'SB000INVENTADA' })], HOY)
    expect(v.tipo === 'parado' && v.porque).toMatch(/53,00.*60,00/)
  })
  it('dos cargos vivos en el mes (de suscripción o de otra nota), para', () => {
    expect(frenoDeLaNota(nota(), [], [cargo({ suscripcion: 'SB1' }), cargo({ id: 'PM2', fecha: '2027-01-11', recibo: 'recibo:otra' })], HOY).tipo).toBe('parado')
  })
  describe('GC1 · un cargo suelto ya creado en GoCardless se cobra aparte: ni se une, ni para, ni se repite', () => {
    it('suelto del mismo importe (53 € del 4/01): la nota sale y el suelto va aparte', () => {
      const s = cargo({ id: 'PM000SUELTO' })
      expect(frenoDeLaNota(nota(), [], [s], HOY)).toEqual({ tipo: 'sale', aparte: [s] })
    })
    it('suelto de otro importe (48,40 €): la nota de 84,80 € sale, no se para', () => {
      const s = cargo({ id: 'PM000SUELTO', importeCent: 4840 })
      expect(frenoDeLaNota(nota({ importeCent: 8480 }), [], [s], HOY)).toEqual({ tipo: 'sale', aparte: [s] })
    })
    it('suelto más el cargo de esta nota: ya está, y el suelto aparte', () => {
      const s = cargo({ id: 'PM000SUELTO', importeCent: 4840 }); const suyo = cargo({ id: 'PM000NOTA', recibo: nota().clave })
      expect(frenoDeLaNota(nota(), [], [s, suyo], HOY)).toEqual({ tipo: 'ya_esta', cargo: suyo, aparte: [s] })
    })
    it('un cargo con la clave de otra nota de Sumied no es suelto: sigue parando', () => {
      expect(frenoDeLaNota(nota({ importeCent: 6000 }), [], [cargo({ recibo: 'recibo:empresa-1:cliente-1:2026-12' })], HOY).tipo).toBe('parado')
    })
    it('una suscripción activa en el mes sigue parando aunque haya sueltos', () => {
      expect(frenoDeLaNota(nota(), [sub()], [cargo({ id: 'PM000SUELTO' })], HOY).tipo).toBe('parado')
    })
    it('el resumen cuenta cada suelto una vez y no lo suma a los cargos nuevos', () => {
      const s = cargo({ id: 'PM000SUELTO', importeCent: 4840 })
      const r = resumenDeFrenos([
        { veredicto: { tipo: 'sale', aparte: [s] }, importeCent: 8480 }, { veredicto: { tipo: 'sale', aparte: [s] }, importeCent: 100 },
      ])
      expect(r).toMatchObject({ salen: 2, cargosCent: 8580, sueltos: 1, sueltosCent: 4840 })
      expect(r.frase).toBe('2 cargos nuevos por 85,80 €; además, GoCardless cobra aparte 1 cargo suelto ya creado por 48,40 € (no se repite).')
      expect(confirmacionCuadra(r, { salen: 2, cargos_cent: 8580 })).toBe(true)
    })
  })
  it('los cargos fallidos, cancelados o de otro mes no cuentan', () => {
    const otros = [cargo({ estado: 'failed' }), cargo({ estado: 'cancelled' }), cargo({ fecha: '2026-12-04', estado: 'paid_out' })]
    expect(frenoDeLaNota(nota(), [], otros, HOY)).toEqual({ tipo: 'sale' })
  })
  it('sin día, con día de otro mes o ya pasado, para en real; en pruebas no mira el día', () => {
    expect(frenoDeLaNota(nota({ cargoEl: null }), [], [], HOY).tipo).toBe('parado')
    expect(frenoDeLaNota(nota({ cargoEl: '2027-02-04' }), [], [], HOY).tipo).toBe('parado')
    expect(frenoDeLaNota(nota(), [], [], '2027-01-05').tipo).toBe('parado')
    expect(frenoDeLaNota(nota({ cargoEl: null }), [], [], HOY, true)).toEqual({ tipo: 'sale' })
  })
  it('lee las listas de GoCardless y falla si no vienen', () => {
    expect(leerSuscripciones({ subscriptions: [{ id: 'SB1', status: 'paused', amount: 100, upcoming_payments: [] }] })).toEqual([{ id: 'SB1', estado: 'paused', importeCent: 100, proximos: [] }])
    expect(leerCargos({ payments: [{ id: 'PM1', status: 'submitted', amount: 200, charge_date: '2027-01-04', metadata: { recibo: 'r' }, links: { subscription: 'SB1' } }] }))
      .toEqual([{ id: 'PM1', estado: 'submitted', importeCent: 200, fecha: '2027-01-04', recibo: 'r', suscripcion: 'SB1' }])
    expect(() => leerCargos({ error: {} })).toThrow()
    expect(() => leerSuscripciones(null)).toThrow()
  })
  it('límites del mes', () => {
    expect(limitesDelMes('2027-02')).toEqual({ desde: '2027-02-01', hasta: '2027-02-28' })
    expect(limitesDelMes('2028-02')).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' })
  })
  it('el resumen y la confirmación: lo confirmado tiene que ser lo que sale', () => {
    const r = resumenDeFrenos([
      { veredicto: { tipo: 'sale' }, importeCent: 5300 }, { veredicto: { tipo: 'sale' }, importeCent: 2120 },
      { veredicto: { tipo: 'se_une', cargo: cargo() }, importeCent: 5300 }, { veredicto: { tipo: 'parado', porque: 'x' }, importeCent: 100 },
    ])
    expect(r).toMatchObject({ salen: 2, seUnen: 1, parados: 1, cargosCent: 7420 })
    expect(r.frase).toBe('2 cargos nuevos por 74,20 €; 1 nota se une a un cargo que ya estaba en GoCardless; 1 parada, con su porqué.')
    expect(confirmacionCuadra(r, { salen: 2, cargos_cent: 7420 })).toBe(true)
    expect(confirmacionCuadra(r, { salen: 2, cargos_cent: 7421 })).toBe(false)
    expect(confirmacionCuadra(r, null)).toBe(false)
  })
  it('la lista del secreto COBRO_GC_REAL', () => {
    expect(empresaEnLista('aaa, BBB ccc', 'bbb')).toBe(true)
    expect(empresaEnLista('', 'bbb')).toBe(false)
    expect(empresaEnLista(undefined, 'bbb')).toBe(false)
  })
})
