// tests/unit/modules/conta/a20b/cobro645.test.ts
//
// A20b · La transferencia de 100,00 € del 01/11 se factura al 645 con el 00016 y el texto «Trámite de aplazamiento» (decisión de
// QBO del 01/12; Julio, 03/12; tanda 20261209T0200). Con la decisión que deja la tanda, el plan del banco (el mismo que usan
// «Facturar el mes» y conta-cegid-mandar) saca UNA línea para el 645, con ese concepto y ese texto, base 82,64 € y 100,00 € IVA
// incluido, aunque la ficha que propuso el motor fuera la del 122. Como 100,00 € no sale con ninguna base de céntimos al 21 %,
// la línea va partida como Cegid (A09): 1 × 82,6446. Cobro INVENTADO (T11) con las cifras del caso.
import { describe, expect, it } from 'vitest'
import { planCobro, type CobroBanco, type DecisionBanco } from '../../../../../supabase/functions/_shared/cegidBanco'
import { TABLA_QBO, cuerpoIncidencia } from '../../../../../supabase/functions/_shared/cegidMandar'

const decision: DecisionBanco = { decision: 'facturar', concepto: '00016', cliente: 645, texto: 'Trámite de aplazamiento', quien: 'QBO vía Julio (01/12 y 03/12, A20b)', at: '2026-12-03T10:00:00Z',
  lineas: [{ n: 1, concepto: '00016', texto: 'Trámite de aplazamiento', cent: 10000, cantidad: 1, precio: 82.6446, retencion: false }] }
const cobro = (codigo: number | null, d: DecisionBanco = decision): CobroBanco => ({ clave: 'mov:00000000-0000-4000-8000-000000000645', tipo: 'banco', movementId: '00000000-0000-4000-8000-000000000645',
  fecha: '2026-11-01', importe: 100, via: 'transferencia', estado: 'casado', texto: 'TRANSFERENCIA DE PRUEBA', codigo, recibos: [], decision: d })
const nada = () => false

describe('A20b · el cobro de 100,00 € del 01/11, al 645', () => {
  it('una línea del 645: 00016, «Trámite de aplazamiento», base 82,64 € y 100,00 € con IVA', () => {
    const p = planCobro('2026-11', cobro(645), nada, new Set(), TABLA_QBO)
    expect(p.estado).toBe('listo')
    expect(p.cliente).toBe(645)
    expect(p.lineas.map((l) => [l.concepto.codigo, l.texto, l.baseCent, l.ivaCent, l.totalCent, l.cantidad, l.precio, l.parte]))
      .toEqual([['00016', 'Trámite de aplazamiento', 8264, 1736, 10000, 1, 82.6446, 'decision']])
    expect(cuerpoIncidencia(645, p.lineas[0], '2026-11')).toMatchObject({ concepto: '00016', importe: 82.6446, unidades: 1 })
  })
  it('sin partir, 100,00 € no sale con ninguna base al 21 %: por eso va como Cegid', () => {
    expect(planCobro('2026-11', cobro(645, { ...decision, lineas: null }), nada, new Set(), TABLA_QBO).estado).toBe('parar')
  })
  it('manda la decisión aunque la ficha propuesta fuera la del 122', () => {
    expect(planCobro('2026-11', cobro(122), nada, new Set(), TABLA_QBO).cliente).toBe(645)
  })
  it('ya mandado, no se vuelve a mandar', () => {
    expect(planCobro('2026-11', cobro(645), nada, new Set(['mov:00000000-0000-4000-8000-000000000645']), TABLA_QBO).estado).toBe('ya_mandado')
  })
})
