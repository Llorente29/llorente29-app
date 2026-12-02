// tests/unit/modules/conta/a09/planCobro.test.ts
//
// A09 · Un cobro del banco de la empresa que retiene (la autónoma) lleva la retención de su concepto, igual que GoCardless (A03),
// con una línea o partido como Cegid; QBO, como siempre. Clientes y cobros INVENTADOS (T11), con las cifras de los casos reales:
// un Bizum de 63,60 € de asesoría (sus facturas de 2026: 60,00 + 12,60 − 9,00) y la transferencia de 69,10 € partida en tres.
import { describe, expect, it } from 'vitest'
import { planCobro, type CobroBanco, type DecisionBanco } from '../../../../../supabase/functions/_shared/cegidBanco'
import { TABLA_AUTONOMA, TABLA_QBO, cuerpoIncidencia, lineaDeFila } from '../../../../../supabase/functions/_shared/cegidMandar'

const cobro = (importe: number, decision: DecisionBanco): CobroBanco => ({ clave: 'mov:00000000-0000-4000-8000-000000000009', tipo: 'banco', movementId: '00000000-0000-4000-8000-000000000009',
  fecha: '2026-11-09', importe, via: 'bizum', estado: 'sin_cliente', texto: 'BIZUM DE PRUEBA', codigo: null, recibos: [], decision })
const facturar = (concepto: string, lineas?: DecisionBanco['lineas']): DecisionBanco => ({ decision: 'facturar', concepto, cliente: 9485, texto: null, quien: 'Prueba', at: null, lineas })
const nada = () => false

describe('A09 · el banco de la autónoma, con la retención de su concepto', () => {
  it('63,60 € de asesoría (00026): base 60,00, IVA 12,60, retención 9,00', () => {
    const p = planCobro('2026-11', cobro(63.6, facturar('00026')), nada, new Set(), TABLA_AUTONOMA)
    expect(p.estado).toBe('listo')
    expect(p.lineas.map((l) => [l.concepto.codigo, l.baseCent, l.retencionCent ?? 0, l.totalCent])).toEqual([['00026', 6000, 900, 6360]])
    expect(cuerpoIncidencia(9485, p.lineas[0], '2026-11')).toMatchObject({ concepto: '00026', importe: 60, unidades: 1, total: 60, llevaRetencion: true })
  })
  it('en QBO, lo mismo sale como siempre: sin retención (base 52,56)', () => {
    const p = planCobro('2026-11', cobro(63.6, facturar('00001')), nada, new Set(), TABLA_QBO)
    expect(p.lineas.map((l) => [l.baseCent, l.retencionCent ?? 0, l.totalCent])).toEqual([[5256, 0, 6360]])
  })
  it('un concepto que nunca retiene (vigilancia, 0023): sin retención', () => {
    const p = planCobro('2026-11', cobro(12.1, facturar('0023')), nada, new Set(), TABLA_AUTONOMA)
    expect(p.lineas.map((l) => [l.baseCent, l.retencionCent ?? 0])).toEqual([[1000, 0]])
  })
  it('69,10 € partido como Cegid: 50,00 con retención + 10,00 + 2 × 1,6529', () => {
    const p = planCobro('2026-11', cobro(69.1, facturar('00026', [
      { n: 1, concepto: '00026', texto: 'Asesoria Emprendimiento', cent: 5300, cantidad: 1, precio: 50, retencion: true },
      { n: 2, concepto: '0023', texto: null, cent: 1210, cantidad: 1, precio: 10, retencion: false },
      { n: 3, concepto: '0013', texto: null, cent: 400, cantidad: 2, precio: 1.6529, retencion: false },
    ])), nada, new Set(), TABLA_AUTONOMA)
    expect(p.estado).toBe('listo')
    expect(p.lineas.map((l) => [l.concepto.codigo, l.baseCent, l.ivaCent, l.retencionCent ?? 0, l.totalCent, l.cantidad, l.precio])).toEqual([
      ['00026', 5000, 1050, 750, 5300, 1, 50], ['0023', 1000, 210, 0, 1210, 1, 10], ['0013', 331, 69, 0, 400, 2, 1.6529]])
    expect(p.lineas.reduce((t, l) => t + l.totalCent, 0)).toBe(6910)
    // Lo que manda a Cegid: cantidad 2 y precio 1,6529; y al volver a mandarla (retirar/volver), lo mismo.
    expect(cuerpoIncidencia(9589, p.lineas[2], '2026-11')).toMatchObject({ importe: 1.6529, unidades: 2, total: 3.31, llevaRetencion: false })
    const fila = lineaDeFila({ gc_cobro_id: 'x', concepto: '0013', texto: 'Recargo', base: 3.31, total: 4, cantidad: 2, precio: 1.6529, retencion_cent: 0 }, TABLA_AUTONOMA)
    expect(fila).toMatchObject({ baseCent: 331, totalCent: 400, cantidad: 2, precio: 1.6529 })
    expect(fila?.retencionCent).toBeUndefined()
  })
  it('partido con 3,31 (2 decimales) no cuadra: para y dice por qué', () => {
    const p = planCobro('2026-11', cobro(69.1, facturar('00026', [
      { n: 1, concepto: '00026', texto: null, cent: 5300, cantidad: 1, precio: 50, retencion: true },
      { n: 2, concepto: '0023', texto: null, cent: 1210, cantidad: 1, precio: 10, retencion: false },
      { n: 3, concepto: '0013', texto: null, cent: 400, cantidad: 1, precio: 3.31, retencion: false },
    ])), nada, new Set(), TABLA_AUTONOMA)
    expect(p.estado).toBe('parar')
    expect(p.porque).toContain('69,11 €')
  })
  it('una línea con retención en un concepto que nunca la lleva: para', () => {
    const p = planCobro('2026-11', cobro(10.6, facturar('0023', [{ n: 1, concepto: '0023', texto: null, cent: 1060, cantidad: 1, precio: 10, retencion: true }])), nada, new Set(), TABLA_AUTONOMA)
    expect(p.estado).toBe('parar')
    expect(p.porque).toContain('nunca lleva retención')
  })
})

describe('A09 · «No es un cobro» también en «Resolver lo pendiente»', async () => {
  const { armarCasos } = await import('@/modules/conta/gestoria/r21/armar')
  it('el caso «No se sabe quién paga» lleva «No es un cobro»', () => {
    const c = cobro(63.6, null as unknown as DecisionBanco)
    const p = planCobro('2026-11', { ...c, decision: null }, nada, new Set(), TABLA_AUTONOMA)
    const casos = armarCasos({ mes: '2026-11', plan: { mes: '2026-11', vueltas: { '1': { serie: '1', listos: [], cent: 0, lineas: 0, frase: '' }, '3': { serie: '3', listos: [], cent: 0, lineas: 0, frase: '' } }, noSalen: [], yaMandados: 0 },
      cobrosGc: [], sinCodigo: [], sinNif: [], clientesCegid: [], planesBanco: [p], facturasCegid: [], tabla: TABLA_AUTONOMA })
    const x = casos.find((k) => k.tipo === 'no_se_sabe_quien')!
    expect(x.acciones.map((a) => a.texto)).toContain('No es un cobro')
    expect(x.acciones.find((a) => a.texto === 'No es un cobro')?.efecto).toEqual({ que: 'no_es_cobro', clave: c.clave })
  })
})
