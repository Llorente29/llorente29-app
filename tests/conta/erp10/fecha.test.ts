// tests/conta/erp10/fecha.test.ts — FEC1 · Cambiar la fecha de un asiento en ERP10 y después en Sumied
// (supabase/functions/_shared/erp10Fecha.ts), contra el ERP10 simulado. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { conOtraFecha, netosDe, pasarFecha, pasarFechas, type FechaPendiente, type PuertoFecha } from '../../../supabase/functions/_shared/erp10Fecha'
import { ClienteErp10, type AlmacenToken } from '../../../supabase/functions/_shared/erp10Cliente'
import { erp10Simulado, type EmpresaSimulada } from './simulado'

const sinToken: AlmacenToken = { leer: async () => null, guardar: async () => {} }
const asiento = (doc: number, fecha = 20261101) => ({ Serie: '3', Documento: doc, TipoAsiento: 0, Fecha: fecha, Descripcion: 'Inventado',
  Detalles: [{ Cuenta: '57200000', Debe: 0.55, Haber: 0 }, { Cuenta: '62900015', Debe: 0, Haber: 0.55 }] })
const pendiente = (doc: number, o: Partial<FechaPendiente> = {}): FechaPendiente => ({ entry_id: `a-${doc}`, company_id: 'sociedad-a', account_id: 'c', ejercicio: '2026', serie: '3',
  documento: doc, antes: '2026-11-01', fecha: '2026-10-30', netos: { 57200000: 55, 62900015: -55 }, ...o })

function mundo(e: Partial<EmpresaSimulada> = {}) {
  const empresa: EmpresaSimulada = { cif: 'B00000000', apuntes: [asiento(10), asiento(11)], ...e }
  const sim = erp10Simulado({ empresas: { 101: empresa } })
  const cliente = new ClienteErp10({
    base: 'https://erp10.invalid', nombreBd: 'D', claves: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' },
    lista: [{ companyId: 'sociedad-a', codEmpresa: '101', nif: 'B00000000' }], codEmpresa: '101', almacen: sinToken, fetch: sim.fetch, escribir: true,
  })
  const hechas: string[] = [], fallos: { id: string; motivo: string; parar: boolean }[] = []
  let correcciones = 0
  const p: PuertoFecha = {
    leer: (ej, s, d) => cliente.asientoSuelto(ej, s, d),
    corregir: async (ap) => { correcciones++; await cliente.corregirAsiento(ap) },
    hecha: async (id) => { hechas.push(id) },
    fallo: async (id, motivo, parar) => { fallos.push({ id, motivo, parar }) },
  }
  return { empresa, p, hechas, fallos, veces: () => correcciones }
}

describe('FEC1 · la fecha, primero en ERP10 y después en Sumied', () => {
  it('cambia la fecha y nada más, con su mismo número', async () => {
    const m = mundo()
    expect(await pasarFecha(pendiente(10), m.p)).toBe('hecha')
    expect(m.empresa.apuntes[0]).toMatchObject({ Documento: 10, Fecha: 20261030, Detalles: [{ Cuenta: '57200000', Debe: 0.55, Haber: 0 }, { Cuenta: '62900015', Debe: 0, Haber: 0.55 }] })
    expect(m.empresa.apuntes[1].Fecha).toBe(20261101)
    expect(m.hechas).toEqual(['a-10'])
  })
  it('si ERP10 ya la tenía cambiada, no se vuelve a mandar: solo falta Sumied', async () => {
    const m = mundo({ apuntes: [asiento(10, 20261030)] })
    expect(await pasarFecha(pendiente(10), m.p)).toBe('hecha')
    expect(m.veces()).toBe(0)
  })
  it.each([
    ['otra cuenta', { netos: { 57200000: 55, 62900000: -55 } }, {}, 'no lleva las mismas cuentas'],
    ['otro importe', { netos: { 57200000: 56, 62900015: -56 } }, {}, 'no lleva las mismas cuentas'],
    ['otra fecha', {}, { apuntes: [asiento(10, 20261105)] }, 'tiene allí fecha 05/11/2026'],
  ])('si allí tiene %s, no se toca y se para', async (_, x, e, dice) => {
    const m = mundo(e)
    expect(await pasarFecha(pendiente(10, x), m.p)).toBe('parada')
    expect(m.veces()).toBe(0)
    expect(m.fallos[0]).toMatchObject({ parar: true, motivo: expect.stringContaining(dice) })
    expect(m.hechas).toEqual([])
  })
  it('si ERP10 dice que sí y no la cambia, o no lo deja, Sumied no se toca y se para', async () => {
    for (const e of [{ noCambiaLaFecha: true }, { noCorrige: true }]) {
      const m = mundo(e)
      expect(await pasarFecha(pendiente(10), m.p)).toBe('parada')
      expect(m.fallos[0].motivo).toContain('sigue con fecha 01/11/2026')
      expect(m.hechas).toEqual([])
    }
  })
  it('un corte después de guardar: manda lo que diga ERP10 al volver a leer', async () => {
    const m = mundo()
    const corregir = m.p.corregir
    m.p.corregir = async (ap) => { await corregir(ap); throw new Error('corte') }
    expect(await pasarFecha(pendiente(10), m.p)).toBe('hecha')
  })
  it('si no contesta, o si Sumied no puede ahora, se vuelve a intentar', async () => {
    const m = mundo({ sinAsientoPorNumero: true })
    expect(await pasarFecha(pendiente(10), m.p)).toBe('otra_vez')
    expect(m.fallos[0].parar).toBe(false)
    const n = mundo()
    n.p.hecha = async () => { throw new Error('ocupado') }
    expect(await pasarFecha(pendiente(10), n.p)).toBe('otra_vez')
    expect(n.fallos[0]).toMatchObject({ parar: false, motivo: expect.stringContaining('Sumied todavía no: ocupado') })
  })
  it('a la primera que no se pueda, los demás esperan', async () => {
    const m = mundo({ noCambiaLaFecha: true })
    expect(await pasarFechas([pendiente(10), pendiente(11)], async () => m.p)).toEqual({ hechas: 0, paradas: 1, otra_vez: 0 })
    expect(m.veces()).toBe(1)
    const n = mundo()
    expect(await pasarFechas([pendiente(10), pendiente(11)], async () => n.p)).toEqual({ hechas: 2, paradas: 0, otra_vez: 0 })
  })
  it('las líneas que se mandan son las de ERP10, y una fecha de antes del 01/10/2026 no sale', async () => {
    expect(netosDe(asiento(10))).toEqual({ 57200000: 55, 62900015: -55 })
    expect(conOtraFecha(pendiente(10), asiento(10)).Detalles.map((l) => [l.Linea, l.Cuenta, l.Debe, l.Haber])).toEqual([[1, '57200000', 0.55, 0], [2, '62900015', 0, 0.55]])
    const m = mundo()
    expect(await pasarFecha(pendiente(10, { fecha: '2026-09-30' }), m.p)).toBe('parada')
    expect(m.empresa.apuntes[0].Fecha).toBe(20261101)
  })
})
