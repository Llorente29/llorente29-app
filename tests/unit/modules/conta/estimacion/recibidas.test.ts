// tests/unit/modules/conta/estimacion/recibidas.test.ts
//
// REC1 · Lo que Sumied propone en «Facturas recibidas» de un autónomo (src/modules/conta/estimacion/recibidas.ts) y la forma
// corta de lo que se trae de ERP10 (supabase/functions/_shared/erp10EstimacionTraer.ts). Todo inventado (T11): los campos
// de ERP10 son los del Swagger de apiCON (13/12); la población real (las recibidas y los otros gastos de la autónoma) no se
// puede leer desde una prueba: la mide el ensayo de «Traer de ERP10», que dice cuántas entrarían antes de traer nada.

import { describe, expect, it } from 'vitest'
import { cargoQuePaga, datosDelCargo, gruposPorProveedor, medioDelCargo, nifClave, origenDe, pareceFactura, type CargoBanco } from '@/modules/conta/estimacion/recibidas'
import type { FacturaParaLibro, GrupoPuesto } from '@/modules/conta/estimacion/libro'
import { fechaIso, grupoSumied, otroCorto, paraLaBase, recibidaCorta, rutaDelEjercicio } from '../../../../../supabase/functions/_shared/erp10EstimacionTraer'

const fac = (x: Partial<FacturaParaLibro> & { id: string }): FacturaParaLibro => ({
  fecha: '2026-10-04', numero: 'F-1', serie: '', tercero: 'PROVEEDOR DE PRUEBA', nif: 'B00000901', base: 10000, iva: 2100, retencion: 0, total: 12100, concepto: '', ...x,
})
const cargo = (x: Partial<CargoBanco> & { id: string }): CargoBanco => ({ fecha: '2026-10-05', importe: -12100, concepto: 'PROVEEDOR DE PRUEBA', tarjeta: false, recibo: false, ...x })

describe('de dónde vino y si parece una factura', () => {
  it('el origen sale del source de supplier_invoice', () => {
    expect(origenDe('ocr')).toBe('pdf')
    expect(origenDe('traida')).toBe('erp10')
    expect(origenDe('manual')).toBe('compras')
    expect(origenDe(null)).toBe('compras')
  })
  it('un papel leído sin número o sin N.I.F. avisa; lo traído o de Compras, no', () => {
    expect(pareceFactura(fac({ id: '1', recibida: { origen: 'pdf' } as FacturaParaLibro['recibida'] })).si).toBe(true)
    expect(pareceFactura(fac({ id: '2', numero: '', recibida: { origen: 'pdf' } as FacturaParaLibro['recibida'] }))).toEqual({ si: false, porque: 'no trae número de factura' })
    expect(pareceFactura(fac({ id: '3', numero: ' ', nif: '', recibida: { origen: 'pdf' } as FacturaParaLibro['recibida'] })).porque).toBe('no trae número de factura ni N.I.F. de quien la emite')
    expect(pareceFactura(fac({ id: '4', nif: '', recibida: { origen: 'erp10' } as FacturaParaLibro['recibida'] })).si).toBe(true)
  })
  it('el NIF se compara como en la base (_conta_nif_clave)', () => {
    expect(nifClave('ES-B00000901')).toBe('B00000901')
    expect(nifClave('b 00000901')).toBe('B00000901')
    expect(nifClave('NIF 00000000T')).toBe('00000000T')
    expect(nifClave(null)).toBe('')
  })
})

describe('el grupo propuesto: el de las últimas guardadas del proveedor', () => {
  it('manda la guardada más reciente de ese NIF; sin guardadas, nada', () => {
    const fs = [fac({ id: 'a', fecha: '2026-03-01', nif: 'B00000901' }), fac({ id: 'b', fecha: '2026-09-01', nif: 'ES B00000901' }), fac({ id: 'c', fecha: '2026-10-01', nif: 'B00000901' }), fac({ id: 'd', nif: '00000000T' })]
    const puestos = new Map<string, GrupoPuesto>([['a', { grupo: '13', actividadId: null, quien: null }], ['b', { grupo: '18', actividadId: null, quien: null }]])
    const m = gruposPorProveedor(fs, puestos)
    expect(m.get('B00000901')).toBe('18')
    expect(m.has('00000000T')).toBe(false)
  })
})

describe('el cargo del banco que paga una recibida', () => {
  it('el mismo importe cerca de su fecha; uno ya usado no vale; fuera de la ventana tampoco', () => {
    const f = fac({ id: '1' })
    expect(cargoQuePaga(f, [cargo({ id: 'm1' })], new Set())?.id).toBe('m1')
    expect(cargoQuePaga(f, [cargo({ id: 'm1' })], new Set(['m1']))).toBeNull()
    expect(cargoQuePaga(f, [cargo({ id: 'm1', importe: -12000 })], new Set())).toBeNull()
    expect(cargoQuePaga(f, [cargo({ id: 'm1', fecha: '2026-09-26' })], new Set())).toBeNull()
    expect(cargoQuePaga(f, [cargo({ id: 'm1', fecha: '2026-12-03' })], new Set())?.id).toBe('m1')
    expect(cargoQuePaga(f, [cargo({ id: 'm1', fecha: '2026-12-04' })], new Set())).toBeNull()
  })
  it('con dos del mismo importe, el que nombra al proveedor; si no se sabe, ninguno (no se adivina)', () => {
    const f = fac({ id: '1', tercero: 'PAPELERIA DE PRUEBA SL' })
    const dos = [cargo({ id: 'm1', concepto: 'RECIBO LUZ' }), cargo({ id: 'm2', concepto: 'COMPRA PAPELERIA CENTRO' })]
    expect(cargoQuePaga(f, dos, new Set())?.id).toBe('m2')
    expect(cargoQuePaga(f, [cargo({ id: 'm1', concepto: 'A' }), cargo({ id: 'm2', concepto: 'B' })], new Set())).toBeNull()
  })
  it('el medio y los datos del pago, en llano y en 60 letras', () => {
    expect(medioDelCargo(cargo({ id: 'x', tarjeta: true }))).toBe('Tarjeta')
    expect(medioDelCargo(cargo({ id: 'x', recibo: true }))).toBe('Domiciliación')
    expect(medioDelCargo(cargo({ id: 'x' }))).toBe('Cargo en cuenta')
    const d = datosDelCargo(cargo({ id: 'x', concepto: 'UN CONCEPTO MUY LARGO DEL BANCO QUE NO CABE ENTERO EN LOS DATOS DEL PAGO' }))
    expect(d.startsWith('Cargo del banco del 05/10/2026: UN CONCEPTO')).toBe(true)
    expect(d.length).toBe(60)
  })
})

describe('la forma corta de lo que se trae de ERP10', () => {
  it('las fechas y los grupos de ERP10', () => {
    expect(fechaIso(20261004)).toBe('2026-10-04')
    expect(fechaIso(0)).toBeNull()
    expect(fechaIso(20260231)).toBeNull()
    expect(grupoSumied('015')).toBe('15')
    expect(grupoSumied(9)).toBe('09')
    expect(grupoSumied('0')).toBeNull()
    expect(grupoSumied('A1')).toBeNull()
  })
  it('una recibida: sus tramos de IVA, su retención, su pago y su clave', () => {
    const { fila, aviso } = recibidaCorta({
      Ejercicio: 2026, Empresa: 1, Actividad: 1, Numero: 7, Fecha: 20261004, NombreProveedor: 'PROVEEDOR DE PRUEBA', CifProveedor: 'B00000901', NumeroFactura: 'F-7',
      GrupoGastos: '018', Base1: 100, Iva1: 21, Cuota1: 21, Base2: 0, Iva2: 0, Cuota2: 0, BaseRetencion: 100, PorcentajeRetencion: 15, CuotaRetencion: 15,
      Total: 106, FechaPago: 20261005, FacturaPagada: true, ImporteCobrado: 106, ImporteGasto1: 100,
    })
    expect(aviso).toBeNull()
    expect(fila).toMatchObject({ ejercicio: 2026, actividad: 1, numero: 7, fecha: '2026-10-04', grupo: '18', factura: 'F-7', total: 106, pagada: '2026-10-05', importe_pagado: 106 })
    expect(fila?.tramos).toEqual([{ base: 100, pct: 21, cuota: 21 }])
    expect(fila?.retencion).toEqual({ base: 100, pct: 15, cuota: 15 })
  })
  it('repartida en varios grupos: entra con el de mayor importe y lo dice', () => {
    const { fila, aviso } = recibidaCorta({ Ejercicio: 2026, Actividad: 1, Numero: 8, Fecha: 20261004, GrupoGastos: '13', ImporteGasto1: 20, GrupoGastos2: '18', ImporteGasto2: 80, Total: 100 })
    expect(fila?.grupo).toBe('18')
    expect(aviso).toContain('repartida en 2 grupos; entra con el 18')
  })
  it('sin pagar, sin pago; sin clave, no entra', () => {
    expect(recibidaCorta({ Ejercicio: 2026, Actividad: 1, Numero: 9, Fecha: 20261004, Total: 1, FechaPago: 0, FacturaPagada: false }).fila?.pagada).toBeNull()
    expect(recibidaCorta({ Ejercicio: 2026, Actividad: 1, Numero: 0 }).fila).toBeNull()
  })
  it('un otro gasto, y solo el ejercicio pedido', () => {
    expect(otroCorto({ Ejercicio: 2026, Actividad: 1, Numero: 3, TipoGasto: '9', Concepto: 'CUOTA DE PRUEBA', Importe: 60.5, Fecha: 20261030, FechaPago: 20261030 }).fila)
      .toMatchObject({ grupo: '09', concepto: 'CUOTA DE PRUEBA', importe: 60.5, pagada: '2026-10-30', fecha: '2026-10-30' })
    const r = paraLaBase([{ Ejercicio: 2026, Actividad: 1, Numero: 1, Fecha: 20260101, Total: 1 }, { Ejercicio: 2025, Actividad: 1, Numero: 1 }], [{ Ejercicio: 2025, Actividad: 1, Numero: 2 }], 2026)
    expect(r.recibidas).toHaveLength(1)
    expect(r.otros).toHaveLength(0)
    expect(r.deOtroAnio).toBe(2)
  })
  it('la ruta del listado: filtrada por ejercicio y ordenada', () => {
    expect(rutaDelEjercicio('/api/otros/gastos', 2026, true)).toBe('/api/otros/gastos?$filter=Ejercicio%20eq%202026&$orderby=Numero')
    expect(rutaDelEjercicio('/api/otros/gastos', 2026, false)).toBe('/api/otros/gastos?$orderby=Numero')
  })
})
