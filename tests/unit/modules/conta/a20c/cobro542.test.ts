// tests/unit/modules/conta/a20c/cobro542.test.ts
//
// A20c · La transferencia de 300,00 € del 26/11 se factura al 542 con el 00001 y el texto «Servicios contables junio-septiembre
// 2026 · pago a cuenta» (decisión de QBO y Julio del 03/12; tanda 20261209T0300): no paga la 1/2500, pagada el 29/09. Con la
// decisión que deja la tanda, el plan del banco (el mismo que usan «Facturar el mes» y conta-cegid-mandar) saca UNA línea para
// el 542, con ese concepto y ese texto, base 247,93 € y 300,00 € IVA incluido. 300,00 € sale con una base en céntimos al 21 %
// (247,93 × 1,21 = 299,9953 → 300,00), así que la decisión va sin línea partida. Cobro INVENTADO (T11) con las cifras del caso.
import { describe, expect, it } from 'vitest'
import { planCobro, type CobroBanco, type DecisionBanco } from '../../../../../supabase/functions/_shared/cegidBanco'
import { TABLA_QBO, baseDelCobro } from '../../../../../supabase/functions/_shared/cegidMandar'

const TEXTO = 'Servicios contables junio-septiembre 2026 · pago a cuenta'
const decision: DecisionBanco = { decision: 'facturar', concepto: '00001', cliente: 542, texto: TEXTO, quien: 'QBO vía Julio (03/12, A20c)', at: '2026-12-03T12:00:00Z' }
const cobro = (codigo: number | null, d: DecisionBanco = decision): CobroBanco => ({ clave: 'mov:00000000-0000-4000-8000-000000000542', tipo: 'banco', movementId: '00000000-0000-4000-8000-000000000542',
  fecha: '2026-11-26', importe: 300, via: 'transferencia', estado: 'casado', texto: 'TRANSFERENCIA DE PRUEBA', codigo, recibos: [], decision: d })
const nada = () => false

describe('A20c · el cobro de 300,00 € del 26/11, al 542', () => {
  it('300,00 € sale con una base en céntimos al 21 %: 247,93', () => {
    expect(baseDelCobro(30000)).toBe(24793)
  })
  it('una línea del 542: 00001, su texto, base 247,93 € y 300,00 € con IVA', () => {
    const p = planCobro('2026-11', cobro(542), nada, new Set(), TABLA_QBO)
    expect(p.estado).toBe('listo')
    expect(p.cliente).toBe(542)
    expect(p.pagaFacturaCent).toBe(0)
    expect(p.lineas.map((l) => [l.concepto.codigo, l.texto, l.baseCent, l.totalCent, l.parte])).toEqual([['00001', TEXTO, 24793, 30000, 'decision']])
  })
  it('manda la decisión aunque el motor no supiera de quién era', () => {
    expect(planCobro('2026-11', cobro(null), nada, new Set(), TABLA_QBO).cliente).toBe(542)
  })
  it('ya mandado, no se vuelve a mandar', () => {
    expect(planCobro('2026-11', cobro(542), nada, new Set(['mov:00000000-0000-4000-8000-000000000542']), TABLA_QBO).estado).toBe('ya_mandado')
  })
})
