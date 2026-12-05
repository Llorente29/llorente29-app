// A27 · La inversión del sujeto pasivo en la ficha de la recibida. En producción la STRIPE-1261 de QBO
// (HUB DESPACHOS Y PYMES, Canarias; 40 € sin IVA, tipo de operación «Inversión del sujeto pasivo») enseñaba en
// «Visualización del asiento» solo 62900003 al Debe y 40000017 al Haber: la vista previa se rehace con el IVA
// por tipo del borrador (0 %) y no sabía de la autoliquidación que sí trae la propuesta (472 y 477 al 21 %).
// En ERP10 QBO la apunta con 47200021 al Debe y 47700021 al Haber por 8,40.
import { describe, expect, it } from 'vitest'
import { comoAbono, facturaProveedor, plantillaDevolucion } from '@/modules/conta/lib/asientosPropuestos'
import { aplicarAsientoAMano } from '@/modules/conta/lib/recibidaGuardada'
import { asientoAManoParaGuardar, asientoVistaPrevia, borradorDe, cuentasDeLaPropuesta } from '@/modules/conta/documentos/fichaRecibida'

const PLAN: Record<string, string> = {
  '40000017': 'HUB DESPACHOS Y PYMES S.L.',
  '47200021': 'Hacienda Pública, I.V.A. Soportado Facturado IVA 21% Recargo',
  '47700021': 'Hacienda Pública, I.V.A. Repercutido Facturado IVA 21% Recar',
  '62900003': 'OTROS SERVICIOS - Software',
  '62900008': 'OTROS SERVICIOS - Tecnológicos',
}
const nombre = (c: string) => PLAN[c] ?? 'Cuenta'

// La propuesta como la arma propuestasLibroService con vat_operation = 'isp_interior' (clase isp_nacional → 'isp').
const entrada = (total = 40, ivaDeduciblePct: number | null = null) => ({
  id: 'ad5cadb6', numero: 'STRIPE-1261', fecha: '2026-11-07', proveedor: 'HUB DESPACHOS Y PYMES S.L.', terceroId: 't', esSocio: false, tieneNif: true,
  localId: null, comunPorFicha: true, total, retencion: null, ivaDeduciblePct,
  lineas: [{ base: total, tipo: { id: 'iva0', porcentaje: 0 }, cuentaGasto: '62900003' }],
  autoliquidacion: { tipo: 'isp' as const, porque: 'HUB DESPACHOS Y PYMES S.L. va con inversión del sujeto pasivo.' },
})
const cuentas = {
  proveedor: '40000017', retencion: '47510000', ivaSoportado: () => null,
  autoliquidada: (t: 'ue_compra' | 'isp') => (t === 'isp' ? { tipoId: 'isp', porcentaje: 21, soportado: '47200021', repercutido: '47700021' } : null),
}
const propuesta = facturaProveedor(entrada(), cuentas).propuesta!

const borrador = (base: number) => borradorDe({
  proveedorId: 'p1', numero: 'STRIPE-1261', fecha: '2026-11-07', vence: null, retencion: null, recargo: null,
  gasto: '62900003', local: '', formaPago: null, pagada: false,
  tipos: [{ tipo: 0, base, cuota: 0, recargo: 0 }], lineas: [], base, cuota: 0,
})

describe('A27 · la autoliquidación en la vista previa de la ficha', () => {
  it('la propuesta del servidor ya la trae: 629 40 · 472 8,40 · 477 8,40 · 400 40', () => {
    expect(propuesta.lineas.map((l) => [l.cuenta, l.debe, l.haber])).toEqual([
      ['62900003', 40, 0], ['47200021', 8.4, 0], ['47700021', 0, 8.4], ['40000017', 0, 40],
    ])
  })

  it('las cuentas de la propuesta: la 477 no se toma por el proveedor y la 472 es la de la autoliquidación', () => {
    const c = cuentasDeLaPropuesta(propuesta.lineas, nombre)
    expect(c.proveedor?.codigo).toBe('40000017')
    expect(c.iva.size).toBe(0)
    expect(c.autoliquidacion).toEqual({ porcentaje: 21, soportado: { codigo: '47200021', nombre: PLAN['47200021'] }, repercutido: { codigo: '47700021', nombre: PLAN['47700021'] } })
  })

  it('lo que se ve es lo que se apunta: las cuatro líneas de ERP10, en el orden de la propuesta', () => {
    const v = asientoVistaPrevia(borrador(40), cuentasDeLaPropuesta(propuesta.lineas, nombre), nombre, () => null)
    expect(v.lineas.map((l) => [l.codigo, l.debe, l.haber])).toEqual([
      ['62900003', 40, null], ['47200021', 8.4, null], ['47700021', null, 8.4], ['40000017', null, 40],
    ])
    expect(v.lineas.map((l) => [l.codigo, l.debe ?? 0, l.haber ?? 0])).toEqual(propuesta.lineas.map((l) => [l.cuenta, l.debe, l.haber]))
    expect(v.faltan).toEqual([])
    expect(v.cuadra).toBe(true)
    expect([v.debe, v.haber]).toEqual([48.4, 48.4])
  })

  it('al cambiar la base en pantalla, la cuota se rehace al 21 % (el total sigue siendo la base)', () => {
    const v = asientoVistaPrevia(borrador(100), cuentasDeLaPropuesta(propuesta.lineas, nombre), nombre, () => null)
    expect(v.lineas.map((l) => [l.codigo, l.debe, l.haber])).toEqual([
      ['62900003', 100, null], ['47200021', 21, null], ['47700021', null, 21], ['40000017', null, 100],
    ])
  })

  it('el asiento a mano guardado conserva la 472 y la 477 (antes se guardaban solo dos líneas y se validaba sin ellas)', () => {
    const b = { ...borrador(40), aMano: { '62900003': '62900008' } }
    const previa = asientoVistaPrevia(b, cuentasDeLaPropuesta(propuesta.lineas, nombre), nombre, () => null).lineas
    const guardado = asientoAManoParaGuardar(b, previa)!
    expect(guardado.map((l) => [l.cuenta, l.debe, l.haber])).toEqual([
      ['62900008', 40, 0], ['47200021', 8.4, 0], ['47700021', 0, 8.4], ['40000017', 0, 40],
    ])
    const final = aplicarAsientoAMano(propuesta, guardado)
    expect(final.lineas.map((l) => [l.cuenta, l.debe, l.haber])).toEqual([
      ['62900008', 40, 0], ['47200021', 8.4, 0], ['47700021', 0, 8.4], ['40000017', 0, 40],
    ])
    // La 472 sigue con su tipo y su base al libro de recibidas (la validación la casa con la 477).
    expect(final.lineas[1].iva).toMatchObject({ tipoId: 'isp', tipo: 21, base: 40, libro: 'received' })
  })

  it('el abono de una compra autoliquidada: la 477 no es el proveedor y sale al Debe, la 472 al Haber', () => {
    const ab = comoAbono(propuesta, (c) => (plantillaDevolucion(c) ? '62900003' : null), null)
    const c = cuentasDeLaPropuesta(ab.lineas, nombre)
    expect(c.abono).toBe(true)
    expect(c.proveedor?.codigo).toBe('40000017')
    expect(c.autoliquidacion?.soportado.codigo).toBe('47200021')
    expect(c.autoliquidacion?.repercutido.codigo).toBe('47700021')
    const v = asientoVistaPrevia(borrador(40), c, nombre, () => null)
    expect(v.cuadra).toBe(true)
    expect(v.lineas.find((l) => l.codigo === '47700021')).toMatchObject({ debe: 8.4, haber: null })
    expect(v.lineas.find((l) => l.codigo === '47200021')).toMatchObject({ debe: null, haber: 8.4 })
    expect(v.lineas.find((l) => l.codigo === '40000017')).toMatchObject({ debe: 40, haber: null })
  })

  it('una compra con su IVA de siempre no cambia: sin 477, sin autoliquidación', () => {
    const normal = facturaProveedor({ ...entrada(48.4), autoliquidacion: null, lineas: [{ base: 40, tipo: { id: 'iva21', porcentaje: 21 }, cuentaGasto: '62900003' }] },
      { ...cuentas, ivaSoportado: () => ({ cuenta: '47200021', tipoId: 'iva21' }) }).propuesta!
    const c = cuentasDeLaPropuesta(normal.lineas, nombre)
    expect(c.autoliquidacion).toBeUndefined()
    expect(c.iva.get(21)?.codigo).toBe('47200021')
    expect(c.proveedor?.codigo).toBe('40000017')
  })
})
