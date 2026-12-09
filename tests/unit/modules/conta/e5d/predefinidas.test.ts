// tests/unit/modules/conta/e5d/predefinidas.test.ts
//
// E5d · Facturas predefinidas (lib/predefinidas.ts). Lo que se prueba:
//   1. Lo sembrado es lo que hace hoy Sumied: la de siempre del código es la misma que siembra la base (se lee la
//      migración), y en producción (medido el 09/12, solo lectura) los 500 asientos de recibidas están en la serie 2 y los
//      308 de expedidas en la 1 (más 31 cobros en efectivo en la 4, que no son de la predefinida).
//   2. LAS RECIBIDAS DE HOY GENERAN EL MISMO ASIENTO: cada clase de recibida que hay en producción (normal con dos tipos,
//      con retención, sin descontar el IVA, la de un lote con sus cuotas, la autoliquidada y la que dice su % deducible)
//      se propone igual sin predefinida que con la de siempre, línea a línea. Y el proveedor sin subcuenta de gasto sigue
//      sin propuesta (la de siempre no tiene subcuenta).
//   3. Las expedidas de hoy: conta_venta_emitir apunta en la serie 1, la misma que la de siempre.
//   4. La regla de Julio (08/12): la ficha manda campo a campo; vacío, la predefinida; y se dice de dónde sale.
//   5. La ventana: la que vale, lo que no se guarda, lo que se manda, y «Así queda el asiento».

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { facturaProveedor, type CuentasFactura, type EntradaFactura } from '@/modules/conta/lib/asientosPropuestos'
import {
  TEXTO_DE, asientoDeEjemplo, borradorDe, campo, datosAGuardar, deSiempre, laQueVale, leerPct, nuevaDe, pctDeducibleConPredefinida,
  porQueNoSeGuarda, predefinidasDe, serieDelAsiento, type Predefinida,
} from '@/modules/conta/lib/predefinidas'

const MIGRACION = readFileSync('supabase/migrations/20261216T1700_e5d_facturas_predefinidas.sql', 'utf8')

describe('E5d · 1 · lo sembrado es lo que hace hoy Sumied', () => {
  it('la de siempre del código es la que siembra la base (_conta_predefinidas_de_siempre)', () => {
    expect(MIGRACION).toContain("('recibidas'::text, 2::smallint, 'Facturas recibidas'::text, 'pago'::text)")
    expect(MIGRACION).toContain("('expedidas', 1::smallint, 'Facturas expedidas', 'cobro')")
    const r = deSiempre('recibidas'), e = deSiempre('expedidas', 4)
    expect([r.serie, r.nombre, r.porDefecto, r.subcuenta, r.ivaDeducible, r.operacion, r.tipoIva, r.fechaContable, r.fechaFiscal, r.directo, r.directoSerie, r.directoConcepto])
      .toEqual([2, 'Facturas recibidas', true, null, false, null, null, 'factura', 'factura', false, 3, 'pago'])
    expect([e.serie, e.nombre, e.directoSerie, e.directoConcepto]).toEqual([1, 'Facturas expedidas', 4, 'cobro'])
    // La siembra: sin subcuenta, sin % deducible, sin tipo de operación ni de IVA, con la fecha de la factura (los «default» de la tabla).
    expect(MIGRACION).toMatch(/fecha_contable\s+text not null default 'factura'/)
    expect(MIGRACION).toMatch(/fecha_fiscal\s+text not null default 'factura'/)
    expect(MIGRACION).toMatch(/iva_deducible\s+boolean not null default false/)
  })
  it('sin la tabla (o sin poderla leer), la que vale es la de siempre: lo de hoy', () => {
    expect(laQueVale(null, 'recibidas')).toEqual(deSiempre('recibidas'))
    expect(laQueVale([], 'expedidas', null, 4)).toEqual(deSiempre('expedidas', 4))
  })
})

// Las cuentas de una empresa de ejemplo (las de siempre de la 472 por tipo y la 4751), como las da cargarContexto.
const C: CuentasFactura = {
  proveedor: '40000012', retencion: '47510000',
  ivaSoportado: (p) => ({ 4: { cuenta: '47200004', tipoId: 't4' }, 10: { cuenta: '47200010', tipoId: 't10' }, 21: { cuenta: '47200021', tipoId: 't21' } } as Record<number, { cuenta: string; tipoId: string }>)[p] ?? null,
  autoliquidada: (t) => ({ tipoId: t, porcentaje: 21, soportado: '47200121', repercutido: '47700121' }),
}
const BASE: EntradaFactura = {
  id: 'f1', numero: 'A-1234', fecha: '2026-11-03', proveedor: 'Proveedor de ejemplo', terceroId: 'p1', esSocio: false, tieneNif: true, localId: 'l1',
  lineas: [{ base: 100, tipo: { id: 't21', porcentaje: 21 }, cuentaGasto: '60000000' }, { base: 50, tipo: { id: 't10', porcentaje: 10 }, cuentaGasto: '60000000' }],
  total: 176, retencion: null,
}
/** Las clases de recibida que hay en producción (09/12: normales, con retención, sin descontar el IVA, de lote, liquidaciones, abonos). */
const CLASES: [string, EntradaFactura][] = [
  ['normal, dos tipos', BASE],
  ['con retención (111)', { ...BASE, lineas: [{ base: 180, tipo: { id: 't21', porcentaje: 21 }, cuentaGasto: '62300000' }], total: 217.8, retencion: { tipoId: 'r15', porcentaje: 15, base: 180, importe: 27, modelo: '111' } }],
  ['sin descontar el IVA (no va a nombre de la empresa)', { ...BASE, ivaNoDeducible: true, motivoNoDeducible: 'el ticket no lleva NIF' }],
  ['de un lote, con las cuotas de la factura y sin local', { ...BASE, localId: null, cuotas: [{ porcentaje: 21, base: 100, cuota: 21 }, { porcentaje: 10, base: 50, cuota: 5 }], reparto: [{ localId: 'l1', nombre: 'Uno' }, { localId: 'l2', nombre: 'Dos' }] }],
  ['autoliquidada (intracomunitaria)', { ...BASE, lineas: [{ base: 100, tipo: null, cuentaGasto: '60000000' }], total: 100, autoliquidacion: { tipo: 'ue_compra', porque: 'es de otro país de la UE con NIF-IVA.' } }],
  ['con su % deducible (el coche al 50 %)', { ...BASE, ivaDeduciblePct: 50 }],
]

describe('E5d · 2 · las recibidas de hoy generan el mismo asiento con la predefinida de siempre', () => {
  const pred = deSiempre('recibidas')
  for (const [nombre, f] of CLASES) {
    it(nombre, () => {
      const hoy = facturaProveedor(f, C)
      // Como la propone ahora propuestasLibroService: la serie y el % deducible pasan por la predefinida.
      const ded = pctDeducibleConPredefinida(f.ivaDeduciblePct ?? null, pred)
      const con = facturaProveedor({ ...f, serie: serieDelAsiento(pred), ivaDeduciblePct: ded.pct }, C)
      expect(con).toEqual(hoy)
      expect(con.propuesta!.serie).toBe(2)
    })
  }
  it('el proveedor sin subcuenta de gasto sigue sin propuesta: la de siempre no tiene subcuenta', () => {
    const sinGasto = { ...BASE, lineas: BASE.lineas.map((l) => ({ ...l, cuentaGasto: null })) }
    const g = campo<string>(null, pred.subcuenta)
    expect(g).toEqual({ valor: null, de: null })
    expect(facturaProveedor(sinGasto, C).sinPropuesta).toContain('le falta el tipo de gasto')
  })
  it('con una predefinida cambiada sí cambia, y solo lo suyo: la serie, el gasto que falta y el % que la factura no dice', () => {
    const p: Predefinida = { ...pred, serie: 4, subcuenta: '62100000', ivaDeducible: true, ivaDeduciblePct: 50 }
    const sinGasto = { ...BASE, lineas: BASE.lineas.map((l) => ({ ...l, cuentaGasto: campo<string>(l.cuentaGasto === '60000000' ? null : l.cuentaGasto, p.subcuenta).valor })) }
    const r = facturaProveedor({ ...sinGasto, serie: serieDelAsiento(p), ivaDeduciblePct: pctDeducibleConPredefinida(null, p).pct }, C).propuesta!
    expect(r.serie).toBe(4)
    expect(r.lineas.map((l) => [l.cuenta, l.debe, l.haber])).toEqual([
      ['62100000', 150, 0], ['47200021', 10.5, 0], ['62100000', 10.5, 0], ['47200010', 2.5, 0], ['62100000', 2.5, 0], ['40000012', 0, 176],
    ])
    // Lo que dice la factura manda sobre la predefinida.
    expect(pctDeducibleConPredefinida(80, p)).toEqual({ pct: 80, de: 'factura' })
  })
})

describe('E5d · 3 · las expedidas de hoy', () => {
  it('conta_venta_emitir apunta en la serie 1: la de la predefinida de siempre de expedidas', () => {
    const emitir = readFileSync('supabase/migrations/20261109T1007_g05_numero_con_formato.sql', 'utf8')
    expect(emitir).toContain("jsonb_build_object('series', 1, 'fecha', v_f.issue_date, 'source_type', 'customer_invoice'")
    expect(serieDelAsiento(deSiempre('expedidas'))).toBe(1)
    expect(deSiempre('expedidas').subcuenta).toBeNull()
  })
})

describe('E5d · 4 · la regla de Julio: la ficha manda, campo a campo', () => {
  it('con valor en la ficha, el de la ficha; vacío, el de la predefinida; ninguno, nada', () => {
    expect(campo('62300000', '60000000')).toEqual({ valor: '62300000', de: 'proveedor' })
    expect(campo('', '60000000')).toEqual({ valor: '60000000', de: 'predefinida' })
    expect(campo(null, '70500000', 'cliente')).toEqual({ valor: '70500000', de: 'predefinida' })
    expect(campo('70000000', null, 'cliente')).toEqual({ valor: '70000000', de: 'cliente' })
    expect(campo(null, null)).toEqual({ valor: null, de: null })
  })
  it('lo que se dice al lado', () => {
    expect([TEXTO_DE.proveedor, TEXTO_DE.cliente, TEXTO_DE.predefinida]).toEqual(['· del proveedor', '· del cliente', '· de la predefinida'])
  })
  it('el % deducible: el de la factura; si no, el de la predefinida con la casilla; el 100 % no cambia nada', () => {
    const p = deSiempre('recibidas')
    expect(pctDeducibleConPredefinida(null, p)).toEqual({ pct: null, de: null })
    expect(pctDeducibleConPredefinida(null, { ivaDeducible: true, ivaDeduciblePct: 100 })).toEqual({ pct: null, de: null })
    expect(pctDeducibleConPredefinida(null, { ivaDeducible: true, ivaDeduciblePct: 50 })).toEqual({ pct: 50, de: 'predefinida' })
  })
})

describe('E5d · 5 · la ventana', () => {
  const lista = predefinidasDe({ predefinidas: [
    { id: 'r2', tipo: 'recibidas', serie: 2, nombre: 'Facturas recibidas', por_defecto: true, directo_serie: 3, directo_concepto: 'pago', fecha_contable: 'factura', fecha_fiscal: 'factura', origen: 'empresa' },
    { id: 'r4', tipo: 'recibidas', serie: 4, nombre: 'Alquileres', por_defecto: false, subcuenta: '62100000', subcuenta_nombre: 'Arrendamientos', iva_deducible: true, iva_deducible_pct: '50.00', origen: 'empresa' },
    { id: 'e1', tipo: 'expedidas', serie: 1, nombre: 'Facturas expedidas', por_defecto: true, origen: 'empresa' },
    { id: 'x', tipo: 'otra', serie: 1, nombre: 'No vale' },
  ] })
  it('la lista: las expedidas primero, y lo que no es una predefinida, fuera', () => {
    expect(lista.map((p) => p.id)).toEqual(['e1', 'r2', 'r4'])
    expect(lista[2]).toMatchObject({ ivaDeducible: true, ivaDeduciblePct: 50, subcuentaNombre: 'Arrendamientos' })
  })
  it('la que vale: la elegida de su tipo; si no, la por defecto', () => {
    expect(laQueVale(lista, 'recibidas', 'r4').id).toBe('r4')
    expect(laQueVale(lista, 'recibidas', 'e1').id).toBe('r2')
    expect(laQueVale(lista, 'recibidas').id).toBe('r2')
  })
  const alq = lista[2], rec = lista[1]
  it('lo que no se guarda, dicho antes que la base', () => {
    const b = borradorDe(alq)
    const codigos = new Set(['62100000', '60000000'])
    expect(porQueNoSeGuarda(b, lista, alq, codigos)).toBeNull()
    expect(porQueNoSeGuarda({ ...b, nombre: '  ' }, lista, alq)).toBe('Falta el nombre de la predefinida.')
    expect(porQueNoSeGuarda({ ...b, nombre: 'alquileres', id: null }, lista, null)).toBe('Ya hay otra predefinida de recibidas que se llama «alquileres».')
    expect(porQueNoSeGuarda({ ...b, serie: '5' }, lista, alq)).toContain('1, 2, 3, 4 o 9')
    expect(porQueNoSeGuarda({ ...b, ivaDeduciblePct: '' }, lista, alq)).toBe('Pon el % deducible (de 0 a 100) o quita la casilla.')
    expect(porQueNoSeGuarda({ ...b, subcuenta: '62999999' }, lista, alq, codigos)).toBe('La subcuenta 62999999 no está en el plan de la empresa.')
    expect(porQueNoSeGuarda({ ...borradorDe(rec), porDefecto: false }, lista, rec)).toContain('Tiene que haber una por defecto de recibidas')
    expect(leerPct('33,5')).toEqual({ pct: 33.5 })
    expect(leerPct('120')).toEqual({ fallo: 'El % deducible es de 100 como mucho.' })
  })
  it('lo que se manda a la base', () => {
    expect(datosAGuardar({ ...borradorDe(alq), nombre: ' Alquileres ', ivaDeduciblePct: '50,5' })).toMatchObject({
      tipo: 'recibidas', nombre: 'Alquileres', serie: 4, iva_deducible: true, iva_deducible_pct: 50.5, subcuenta: '62100000', operacion: null, tipo_iva: null,
    })
    expect(nuevaDe('expedidas', 4)).toMatchObject({ id: null, tipo: 'expedidas', serie: '1', nombre: '', porDefecto: false, directoSerie: '4' })
  })

  const cuentas = {
    tipos: [{ codigo: 'iva_general', nombre: 'IVA general', pct: 21 }, { codigo: 'iva_reducido', nombre: 'IVA reducido', pct: 10 }],
    nombre: (c: string) => ({ 62100000: 'Arrendamientos y cánones', 57200001: 'Banco' } as Record<string, string>)[c] ?? null,
    iva: (pct: number, rol: 'soportado' | 'repercutido') => (pct === 21 ? (rol === 'soportado' ? '47200021' : '47700021') : null),
  }
  const filas = (x: ReturnType<typeof asientoDeEjemplo>['lineas']) => x.map((l) => [l.cuenta, l.debe, l.haber])
  it('«Así queda el asiento» con la de siempre de recibidas: el gasto del proveedor, la 472 y el proveedor', () => {
    const a = asientoDeEjemplo(borradorDe(deSiempre('recibidas')), cuentas)
    expect(filas(a.lineas)).toEqual([['6·······', 100, null], ['47200021', 21, null], ['400·····', null, 121]])
    expect([a.serie, a.debe, a.haber, a.concepto, a.directo]).toEqual([2, 121, 121, 'Factura El proveedor · 1234', null])
    expect(a.notas[0]).toBe('Fecha contable: la de la factura. Fiscal: la de la factura.')
  })
  it('cambia al tocar: su subcuenta, el 50 % deducible y el pago directo', () => {
    const b = { ...borradorDe(lista[2]), directo: true, directoSerie: '3', directoSubcuenta: '57200001' }
    const a = asientoDeEjemplo(b, cuentas)
    expect(filas(a.lineas)).toEqual([['62100000', 110.5, null], ['47200021', 10.5, null], ['400·····', null, 121]])
    expect(a.lineas[0].de).toBe('de la predefinida')
    expect(a.serie).toBe(4)
    expect(a.directo).toMatchObject({ serie: 3, concepto: 'Pago a El proveedor · 1234' })
    expect(filas(a.directo!.lineas)).toEqual([['400·····', 121, null], ['57200001', null, 121]])
  })
  it('expedidas: el cliente, la venta y la 477; con el reducido, al 10 %', () => {
    const a = asientoDeEjemplo(borradorDe(deSiempre('expedidas')), cuentas)
    expect(filas(a.lineas)).toEqual([['430·····', 121, null], ['70······', null, 100], ['47700021', null, 21]])
    const r = asientoDeEjemplo({ ...borradorDe(deSiempre('expedidas')), tipoIva: 'iva_reducido' }, cuentas)
    expect(filas(r.lineas)).toEqual([['430·····', 110, null], ['70······', null, 100], ['477·····', null, 10]])
  })
  it('recibida intracomunitaria: 472 y 477 por la misma cuota, y el proveedor por la base', () => {
    const a = asientoDeEjemplo({ ...borradorDe(deSiempre('recibidas')), operacion: 'intra_bienes' }, cuentas)
    expect(filas(a.lineas)).toEqual([['6·······', 100, null], ['47200021', 21, null], ['47700021', null, 21], ['400·····', null, 100]])
    expect(a.debe).toBe(a.haber)
  })
})
