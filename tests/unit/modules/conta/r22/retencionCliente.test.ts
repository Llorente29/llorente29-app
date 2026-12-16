// tests/unit/modules/conta/r22/retencionCliente.test.ts
//
// RET1 (Julio, 16/12) · En la empresa que retiene, la retención del 15 % la decide la ficha del cliente: la factura sigue
// saliendo de lo cobrado; una línea de un cliente marcado cobrada sin su retención va a «Suscripciones a bajar en GoCardless»
// con su neto (base + 21 % − 15 %), y al revés (cobrada con retención sin estar marcado, o en un concepto que no la lleva),
// un aviso. Sin la ficha leída, ni lista ni avisos. Datos inventados (T11).
// Contra la población real (16/12, solo lectura): de los 96 cobros de enero de la autónoma, los de 12,10 (10 + 21 %), 21,20
// (20 + 6 %) y 24,20 (20 + 21 %) son los casos de aquí; 15 cambian, 75 no.

import { describe, expect, it } from 'vitest'
import { armarRevision, retencionDebida, type EntradaRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'

let n = 0
const l = (cliente: number, base: number, total: number, o: Partial<LineaMandada> = {}): LineaMandada => ({
  gcCobroId: `RT${++n}`, cliente, serie: '1', estado: 'mandada', concepto: '0002', texto: 'GESTION LABORAL ANA EJEMPLO', base, total, origen: null, ...o })
const entrada = (mandado: LineaMandada[], marcados: number[] | null, o: Partial<EntradaRevision> = {}): EntradaRevision => ({
  mes: '2026-12', serie: '1', mandado, retiene: true,
  clientes: [{ codigo: 901, nombre: 'Sociedad Inventada, S.L.', nif: 'B00000000' }, { codigo: 902, nombre: 'Persona Inventada', nif: '00000000T' }],
  conceptos: [{ codigo: '0002', descripcion: 'Gestión laboral', porIva: 21, conRetencion: true }, { codigo: '0023', descripcion: 'Vigilancia de notificaciones', porIva: 21, conRetencion: false }],
  anteriores: [],
  retencionCliente: marcados ? { clientes: new Set(marcados), conceptosSin: new Set(['0023']) } : null,
  ...o,
})

describe('RET1 · la retención de la ficha del cliente frente a lo cobrado', () => {
  it('retencionDebida: el 15 % de la base redondeado, solo marcado y en un concepto que la lleva', () => {
    expect(retencionDebida(true, false, 2000)).toBe(300)
    expect(retencionDebida(true, false, 3333)).toBe(500)
    expect(retencionDebida(true, true, 2000)).toBe(0)
    expect(retencionDebida(false, false, 2000)).toBe(0)
  })

  it('marcado y cobrado sin retención: la factura sale como se cobró y la línea va a la lista con su neto', () => {
    const r = armarRevision(entrada([l(901, 20, 24.2), l(901, 20, 21.2), l(901, 10, 12.1, { origen: 'mov:1' })], [901]))
    expect(r.noCuadran).toEqual([])
    const f = r.facturas[0]
    expect(f.totalCent).toBe(5750)
    expect(f.retencion).toEqual({ pct: 15, cent: 300 })
    expect(r.aBajar.map((x) => [x.cobradoCent, x.netoCent, x.origen])).toEqual([[2420, 2120, null], [1210, 1060, 'mov:1']])
    expect(r.aBajar[0]).toMatchObject({ factura: '1|901', cliente: { codigo: 901, nombre: 'Sociedad Inventada, S.L.' }, texto: 'GESTION LABORAL ANA EJEMPLO' })
    expect(f.avisos.filter((a) => /ficha|suscripción/.test(a.texto))).toEqual([])
  })

  it('marcado, en un concepto sin retención (vigilancia): ni lista ni aviso si se cobró sin ella; aviso si se cobró con ella', () => {
    const r = armarRevision(entrada([l(901, 10, 12.1, { concepto: '0023' }), l(901, 20, 21.2, { concepto: '0023' })], [901]))
    expect(r.aBajar).toEqual([])
    expect(r.facturas[0].avisos.filter((a) => a.tipo === 'iva').map((a) => [a.linea, a.texto])).toEqual([[1, expect.stringMatching(/Vigilancia de notificaciones no la lleva/)]])
  })

  it('sin marcar y cobrado con retención: aviso para marcarlo en su ficha; sin retención, nada', () => {
    const r = armarRevision(entrada([l(902, 20, 21.2), l(902, 20, 24.2)], [901]))
    expect(r.aBajar).toEqual([])
    expect(r.facturas[0].avisos.filter((a) => a.tipo === 'iva').map((a) => [a.linea, a.texto])).toEqual([[0, expect.stringMatching(/no está marcado/)]])
  })

  it('sin la ficha leída, o en una empresa que no retiene, no se mira', () => {
    expect(armarRevision(entrada([l(901, 20, 24.2)], null)).aBajar).toEqual([])
    const qbo = armarRevision(entrada([l(901, 20, 24.2)], [901], { retiene: false }))
    expect(qbo.aBajar).toEqual([])
    expect(qbo.facturas[0].retencion).toBeNull()
  })
})
