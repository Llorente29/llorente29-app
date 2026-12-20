// TE3b · El aviso y el cargo de la nota extra: la petición a GoCardless (sin la clave «recibo»), que frenos.ts la trate como cargo suelto
// («aparte»), el aviso «trabajo extra» y que el del mes no cambie. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { NOTA_DE_CARGO, peticionDeCobroExtra } from '../../../../../supabase/functions/_shared/cobro/gocardless'
import { frenoDeLaNota, leerCargos, esSuelto } from '../../../../../supabase/functions/_shared/cobro/frenos'
import { asuntoAviso, componerAvisoDeCargo, errorDeCuadre, type DatosAviso } from '../../../../../supabase/functions/_shared/cobro/avisoDeCargo'

const NOTA = '3f1c2b7e-1111-4222-8333-444455556666'

describe('TE3b · petición del cargo extra', () => {
  it('lleva metadata.extra y nota, NUNCA recibo; clave de idempotencia por nota; descripción con el número', () => {
    const p = peticionDeCobroExtra(NOTA, 58300, 'MD000INVENTADO', '2026-12-23', 'NC-2026-00231')
    expect(p.cuerpo.payments.metadata).toEqual({ extra: `extra:${NOTA}`, nota: 'NC-2026-00231' })
    expect(p.cuerpo.payments.metadata).not.toHaveProperty('recibo')
    expect(p.cabeceras['Idempotency-Key']).toBe(`extra:${NOTA}`)
    expect(p.cuerpo.payments).toMatchObject({ amount: 58300, currency: 'EUR', charge_date: '2026-12-23', description: 'Trabajo extra NC-2026-00231', links: { mandate: 'MD000INVENTADO' } })
  })
  it('sin día de cargo (el sandbox) no manda charge_date', () => {
    expect(peticionDeCobroExtra(NOTA, 100, 'MD000INVENTADO', null, 'NC-2026-00001').cuerpo.payments).not.toHaveProperty('charge_date')
  })
  it('lanza si algo no cuadra: número, importe, mandato, fecha, id', () => {
    expect(() => peticionDeCobroExtra(NOTA, 100, 'MD000INVENTADO', null, 'NC-26-1')).toThrow(/nota de cargo/)
    expect(() => peticionDeCobroExtra(NOTA, 0, 'MD000INVENTADO', null, 'NC-2026-00001')).toThrow(/mayor que cero/)
    expect(() => peticionDeCobroExtra(NOTA, 10.5, 'MD000INVENTADO', null, 'NC-2026-00001')).toThrow(/céntimos/)
    expect(() => peticionDeCobroExtra(NOTA, 100, 'xx', null, 'NC-2026-00001')).toThrow(/mandato/)
    expect(() => peticionDeCobroExtra(NOTA, 100, 'MD000INVENTADO', '23/12', 'NC-2026-00001')).toThrow(/AAAA-MM-DD/)
    expect(() => peticionDeCobroExtra('no-es-un-id', 100, 'MD000INVENTADO', null, 'NC-2026-00001')).toThrow(/identificador/)
    expect(NOTA_DE_CARGO.test('NC-2026-00231')).toBe(true)
  })
})

describe('TE3b · el cargo extra en el cobro del mes', () => {
  // Lo que GoCardless devuelve al leer los cargos del cliente: el extra lleva metadata.extra y ningún recibo ni suscripción.
  const leido = leerCargos({ payments: [{ id: 'PM000EXTRA', status: 'pending_submission', amount: 58300, charge_date: '2027-01-04', metadata: { extra: `extra:${NOTA}`, nota: 'NC-2027-00001' } }] })
  it('frenos.ts lo ve como un cargo suelto (aparte): no se une a la nota del mes ni la para', () => {
    expect(esSuelto(leido[0])).toBe(true)
    const v = frenoDeLaNota({ clave: 'recibo:empresa-1:cliente-1:2027-01', numero: 'NC-2027-00002', mes: '2027-01', importeCent: 5300, cargoEl: '2027-01-04' }, [], leido, '2026-12-29')
    expect(v.tipo).toBe('sale')
    expect(v.aparte?.map((c) => c.id)).toEqual(['PM000EXTRA'])
  })
})

describe('TE3b · aviso «trabajo extra»', () => {
  const d: DatosAviso = {
    empresa: 'Despacho Demo', firma: 'Ana Demo', actividad: null, telefonos: null, correoContacto: null, direccion: null, color: '#17324A', logo: null, lugar: 'Madrid',
    hoy: '2026-12-20', numero: 'NC-2026-00231', mes: '2026-12', cliente: { nombre: 'Ana Prueba Ruiz', nif: '00000000T', atencion: null, primerNombre: null }, trato: 'tu',
    lineas: [{ texto: 'Alta de nueva actividad', cantidad: 1, precioCent: 48182, importeCent: 48182 }],
    fiscal: { baseCent: 48182, ivaCent: 10118, retencionCent: 0, retencionPct: 0, ivaPct: 21 }, totalCent: 58300, cargoEl: '2026-12-23', cuentaFinal: '34',
    pendientes: [], recargo: null,
    pago: { domiciliacion: true, transferencia: false, iban: null, titular: 'Despacho Demo', tarjeta: false, bizum: false, enlace: null },
    extra: { concepto: 'Alta de nueva actividad' },
  }
  it('asunto, entrada y tabla dicen «trabajo extra», con el total y la fecha de cargo; cuadra', () => {
    expect(asuntoAviso(d)).toBe('Aviso de cargo · NC-2026-00231 · trabajo extra · 583,00 €')
    expect(errorDeCuadre(d)).toBeNull()
    const c = componerAvisoDeCargo(d)
    expect(c.texto).toContain('trabajo extra (Alta de nueva actividad)')
    expect(c.texto).toContain('23 de diciembre de 2026')
    expect(c.texto).toContain('terminada en 34')
    expect(c.html).toContain('Trabajo extra · NC-2026-00231')
    expect(c.html).not.toContain('Aviso de cargo de')
  })
  it('sin «extra», el aviso del mes es el de siempre', () => {
    expect(asuntoAviso({ ...d, extra: undefined, mes: '2027-01' })).toBe('Aviso de cargo de enero 2027 · NC-2026-00231 · 583,00 €')
  })
})
