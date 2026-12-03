// tests/unit/modules/conta/a20d/cobro874.test.ts
//
// A20d · El traspaso de 86,80 € del 29/11 se factura al 874 con el 00010 (decisión de Julio, 03/12). 86,80 € no sale con
// ninguna base de céntimos al 21 % (71,73 → 86,79; 71,74 → 86,81): sin línea, el plan del banco (el mismo que usan «Facturar el
// mes» y conta-cegid-mandar) PARA y el cobro queda «Sin cliente» con 86,80 € de diferencia. Con la línea que deja la tanda
// 20261209T0400, partida como Cegid (A09), 1 × 71,7355: UNA línea para el 874, base 71,74 + IVA 15,06 = 86,80 €, lista para
// «Añadir los cobros a las facturas». Cobro INVENTADO (T11) con las cifras del caso.
import { describe, expect, it } from 'vitest'
import { planCobro, type CobroBanco, type DecisionBanco } from '../../../../../supabase/functions/_shared/cegidBanco'
import { TABLA_QBO, cuerpoIncidencia } from '../../../../../supabase/functions/_shared/cegidMandar'

const TEXTO = 'Servicios contables mes de octubre 2026'
const decision: DecisionBanco = { decision: 'facturar', concepto: '00010', cliente: 874, texto: TEXTO, quien: 'Persona de prueba', at: '2026-12-03T10:39:00Z',
  lineas: [{ n: 1, concepto: '00010', texto: TEXTO, cent: 8680, cantidad: 1, precio: 71.7355, retencion: false }] }
const cobro = (codigo: number | null, d: DecisionBanco = decision): CobroBanco => ({ clave: 'mov:00000000-0000-4000-8000-000000000874', tipo: 'banco',
  movementId: '00000000-0000-4000-8000-000000000874', fecha: '2026-11-29', importe: 86.8, via: 'traspaso', estado: 'casado', texto: 'TRASPASO DE PRUEBA', codigo,
  recibos: [], decision: d })
const nada = () => false

describe('A20d · el traspaso de 86,80 € del 29/11, al 874', () => {
  it('una línea del 874: 00010, su texto, base 71,74 €, IVA 15,06 € y 86,80 €', () => {
    const p = planCobro('2026-11', cobro(874), nada, new Set(), TABLA_QBO)
    expect(p.estado).toBe('listo')
    expect(p.cliente).toBe(874)
    expect(p.lineas.map((l) => [l.concepto.codigo, l.texto, l.baseCent, l.ivaCent, l.totalCent, l.cantidad, l.precio, l.parte]))
      .toEqual([['00010', TEXTO, 7174, 1506, 8680, 1, 71.7355, 'decision']])
    expect(cuerpoIncidencia(874, p.lineas[0], '2026-11')).toMatchObject({ concepto: '00010', importe: 71.7355, unidades: 1 })
  })
  it('sin la línea (como estaba), 86,80 € no sale con ninguna base al 21 %: para', () => {
    expect(planCobro('2026-11', cobro(null, { ...decision, texto: null, lineas: null }), nada, new Set(), TABLA_QBO).estado).toBe('parar')
  })
  it('el cliente es el de la decisión aunque el cobro no tenga ficha', () => {
    expect(planCobro('2026-11', cobro(null), nada, new Set(), TABLA_QBO).cliente).toBe(874)
  })
  it('ya mandado, no se vuelve a mandar', () => {
    expect(planCobro('2026-11', cobro(874), nada, new Set(['mov:00000000-0000-4000-8000-000000000874']), TABLA_QBO).estado).toBe('ya_mandado')
  })
})
