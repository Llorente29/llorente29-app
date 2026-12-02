// tests/unit/modules/conta/r21/a08CobrosDeAntes.test.ts
//
// A08 · Un cobro de GoCardless de antes del mes, pagado en una remesa del mes y sin factura (A05, mesFactura), es cobrado del
// mes en el cuadre del paso 3 igual que en la relación del mes y en lo listo para añadir: una sola regla, mesDelCobro. Sin
// esto, lo listo lo llevaba y lo cobrado no: diferencia negativa, «Añadir N cobros a las facturas» apagado. Y un botón
// apagado dice por qué. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { cuadreVias } from '../../../../../supabase/functions/_shared/cegidBanco'
import { cuadreDelMes, pasosDelMes, type EstadoDelMes } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { armarCasos, explicarDiferencia } from '../../../../../src/modules/conta/gestoria/r21/armar'
import type { PlanMandar } from '../../../../../supabase/functions/_shared/cegidMandar'

const NOV = '2026-11'
const base = { concepto: 'GESTORIA MENSUAL', suscripcionId: null, descripcion: null, elegido: null, partyId: 'p1', nombre: 'Cliente Inventado', codigoCegid: 900001 }
// Uno de noviembre (10,00 €) y uno de octubre pagado en la remesa de noviembre (5,30 €): se factura en noviembre.
const delMes = { ...base, gcId: 'PMA08-NOV', estado: 'paid_out', fecha: '2026-11-04', importe: 10 }
const deAntes = { ...base, gcId: 'PMA08-OCT', estado: 'paid_out', fecha: '2026-10-27', importe: 5.3, mesFactura: NOV }
const gc = [delMes, deAntes]

describe('A08 · los cobros de antes del mes cuentan en el cuadre del paso 3 (mesDelCobro)', () => {
  it('cuadreVias cuenta el cobro de antes como cobrado del mes', () => {
    const c = cuadreVias(NOV, gc, [], [])
    expect(c.total.cobradoCent).toBe(1530)
  })
  it('sin mesFactura, un cobro de octubre sigue siendo de octubre (nada cambia para el resto)', () => {
    const sinMes = { ...deAntes, mesFactura: null }
    expect(cuadreVias(NOV, [delMes, sinMes], [], []).total.cobradoCent).toBe(1000)
    expect(cuadreVias('2026-10', [sinMes], [], []).total.cobradoCent).toBe(530)
    // Y con mesFactura de noviembre no cuenta en octubre: un cobro, un mes.
    expect(cuadreVias('2026-10', [deAntes], [], []).total.cobradoCent).toBe(0)
  })
  it('con los dos listos para añadir, la diferencia es 0,00 € y «Añadir» se puede pulsar', () => {
    const cv = cuadreVias(NOV, gc, [], [])
    const ex = explicarDiferencia({ mes: NOV, gc, planes: [], mandadas: new Map(), porMandarGc: new Set(['PMA08-NOV', 'PMA08-OCT']), serie3: new Map(), pendientes: [], nombresCegid: new Map() })
    const cuadre = cuadreDelMes(NOV, { cobradoCent: cv.total.cobradoCent, noEsCobroCent: 0, mandadoCent: 1530, pagaFacturasCent: 0, despuesCent: ex.despuesCent, pendientesCent: ex.pendientesCent, sinExplicar: ex.sinExplicar }, [])
    expect([cuadre.cobradoCent, cuadre.diferenciaCent, cuadre.cuadra, ex.sinExplicar]).toEqual([1530, 0, true, []])
    const e: EstadoDelMes = { preparado: { cobradoCent: cuadre.cobradoCent, listos: 2, casos: 0 }, casos: [], cuadre, porMandar: 2, mandados: 0, paso4: null, vistoBueno: null, paso5: null,
      sumied: { emitido: false, emitidas: 0, sinPdf: 0 } }
    const p = pasosDelMes(e)
    expect([p.actual, p.puedeMandar, p.porQueNoMandar]).toEqual([3, true, null])
    expect(p.pasos[0].resultado).toContain('15,30 €')
  })
  it('un cobro de antes sin explicar sale en «sin explicar» (no se pierde)', () => {
    const ex = explicarDiferencia({ mes: NOV, gc, planes: [], mandadas: new Map(), porMandarGc: new Set(['PMA08-NOV']), serie3: new Map(), pendientes: [], nombresCegid: new Map() })
    expect(ex.sinExplicar.map((x) => [x.clave, x.cent])).toEqual([['PMA08-OCT', 530]])
  })
  it('armarCasos: un cobro de antes sin unir a Cegid sale como caso del mes', () => {
    const vacio: PlanMandar = { mes: NOV, vueltas: { '1': { serie: '1', listos: [], cent: 0, lineas: 0, frase: '' }, '3': { serie: '3', listos: [], cent: 0, lineas: 0, frase: '' } }, noSalen: [], yaMandados: 0 }
    const casos = armarCasos({ mes: NOV, plan: vacio, cobrosGc: [{ gcId: 'PMA08-OCT', partyId: 'p9', nombre: null, importe: 5.3, fecha: '2026-10-27', mesFactura: NOV, estado: 'paid_out' }],
      sinCodigo: [{ partyId: 'p9', nombre: 'Cliente Inventado Dos', nif: null, porque: 'Sin código.', propuestas: [] }], sinNif: [], clientesCegid: [], planesBanco: [], facturasCegid: [] })
    expect(casos.map((c) => [c.clave, c.importeCent])).toEqual([['ficha:p9', 530]])
  })
})

describe('A08 · ningún botón apagado sin decir por qué', () => {
  const cuadra = cuadreDelMes(NOV, { cobradoCent: 1530, noEsCobroCent: 0, mandadoCent: 1530, pagaFacturasCent: 0 }, [])
  const descuadre = cuadreDelMes(NOV, { cobradoCent: 1000, noEsCobroCent: 0, mandadoCent: 1530, pagaFacturasCent: 0 }, [])
  const estado = (x: Partial<EstadoDelMes>): EstadoDelMes => ({ preparado: { cobradoCent: 1530, listos: 2, casos: 0 }, casos: [], cuadre: cuadra, porMandar: 2, mandados: 0,
    paso4: null, vistoBueno: null, paso5: null, sumied: { emitido: false, emitidas: 0, sinPdf: 0 }, ...x })
  it('con diferencia, dice cuál', () => {
    const p = pasosDelMes(estado({ cuadre: descuadre }))
    expect(p.puedeMandar).toBe(false)
    expect(p.porQueNoMandar).toBe('Se activa cuando la diferencia del cuadre sea 0,00 €: ahora es −5,30 €.')
    // Igual sin «Facturar con Sumied».
    expect(pasosDelMes(estado({ cuadre: descuadre, sumied: null })).porQueNoMandar).toContain('−5,30 €')
  })
  it('sin el paso 1 hecho, lo dice', () => {
    expect(pasosDelMes(estado({ preparado: null })).porQueNoMandar).toBe('Se activa cuando esté preparado el mes (paso 1).')
  })
  it('sin nada que añadir, ni botón ni motivo', () => {
    expect(pasosDelMes(estado({ porMandar: 0, mandados: 2 })).porQueNoMandar).toBeNull()
  })
})
