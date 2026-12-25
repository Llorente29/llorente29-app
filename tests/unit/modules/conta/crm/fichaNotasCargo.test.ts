import { describe, expect, it } from 'vitest'
import { deudaCent, estadoNota, facturaDebiaSalir, facturaPendiente, facturaTarde, importeNota, type NotaFila } from '@/modules/conta/crm/clientes/ficha/modeloNotas'

const base: NotaFila = { id: 'a', numero: 'NC-2027-00001', mes: '2027-01', estado: 'cobrado', totalCent: 5300, cobrarCent: null, cargoEl: '2027-01-04', motivo: null, cobradoVistoAt: '2027-01-07T10:00:00Z', invoiceId: null, anuladaMotivo: null }

describe('notas de cargo de la ficha', () => {
  it('factura pendiente solo si cobrada y sin factura', () => {
    expect(facturaPendiente(base)).toBe(true)
    expect(facturaPendiente({ ...base, invoiceId: 'f' })).toBe(false)
    expect(facturaPendiente({ ...base, estado: 'devuelto' })).toBe(false)
  })
  it('tarde = pasó el día hábil en que debía salir', () => {
    // visto jueves 7/01 → debía salir viernes 8/01
    expect(facturaTarde(base, '2027-01-08')).toBe(false)
    expect(facturaTarde(base, '2027-01-11')).toBe(true)
    expect(facturaTarde({ ...base, invoiceId: 'f' }, '2027-02-01')).toBe(false)
  })
  it('con días de espera, no es tarde hasta que pasan', () => {
    // cargo lunes 4/01, visto el 6/01, cinco días hábiles completos → sale el martes 12/01
    const n = { ...base, cobradoVistoAt: '2027-01-06T03:19:00Z', esperaDias: 5 }
    expect(facturaDebiaSalir(n)).toBe('2027-01-12')
    expect(facturaTarde(n, '2027-01-12')).toBe(false)
    expect(facturaTarde(n, '2027-01-13')).toBe(true)
    expect(facturaDebiaSalir({ ...n, cobradoVistoAt: '2027-01-15T03:19:00Z' })).toBe('2027-01-18')
    // GoCardless lo reintenta el 14/01: la espera cuenta desde ese día, como en la base.
    expect(facturaDebiaSalir({ ...n, cargoGc: '2027-01-14', cobradoVistoAt: '2027-01-18T03:19:00Z' })).toBe('2027-01-22')
  })
  it('importe y deuda', () => {
    expect(importeNota({ ...base, cobrarCent: 5500 })).toBe(5500)
    expect(deudaCent([{ ...base, estado: 'devuelto', cobrarCent: 5500 }, base])).toBe(5500)
  })
  it('estado devuelto con motivo', () => {
    expect(estadoNota({ ...base, estado: 'devuelto', motivo: 'MD06' })).toEqual({ texto: 'Devuelto · MD06', tono: 'rojo' })
  })
})
