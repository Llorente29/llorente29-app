// tests/conta/alt4/ingresosTraer.test.ts
// ALT4 · Las emitidas y los otros ingresos de la API de ERP10 en la forma corta de la base. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { contarRetenciones, emitidaDeApi, ingresosParaLaBase, otroIngresoDeApi } from '../../../supabase/functions/_shared/erp10IngresosTraer'
import { clavesRepetidas } from '../../../supabase/functions/_shared/erp10EstimacionTraer'

const base = { Ejercicio: 2026, Actividad: 1, Numero: 7, Fecha: 20260315, NombreCliente: 'CLIENTE INVENTADO SL', CifCliente: 'B00000000', NumeroFactura: 'F-7', GrupoIngresos: '01', ConceptoIngreso: 'Servicios' }

describe('ALT4 · emitidaDeApi', () => {
  it('una emitida con IVA y retención al 15 %', () => {
    const { fila, aviso } = emitidaDeApi({ ...base, Base1: 100, Iva1: 21, Cuota1: 21, BaseRetencion: 100, PorcentajeRetencion: 15, CuotaRetencion: 15, TipoRetencion: 1, Total: 106 })
    expect(aviso).toBeNull()
    expect(fila).toMatchObject({
      ejercicio: 2026, actividad: 1, numero: 7, fecha: '2026-03-15', cliente: 'CLIENTE INVENTADO SL', nif: 'B00000000', factura: 'F-7', grupo: '01',
      tramos: [{ base: 100, pct: 21, cuota: 21 }], retencion: { base: 100, pct: 15, cuota: 15 }, total: 106, recargo: 0, suplido: 0, cobrada: null, importe_cobrado: null,
    })
  })
  it('con recargo, dos tramos y cobrada', () => {
    const { fila } = emitidaDeApi({ ...base, Base1: 100, Iva1: 21, Cuota1: 21, CuotaRecargo1: 5.2, Base2: 50, Iva2: 10, Cuota2: 5, Total: 181.2, FechaPago: 20260401, ImporteCobrado: 181.2 })
    expect(fila?.tramos).toHaveLength(2)
    expect(fila?.recargo).toBe(5.2)
    // REQ1: el recargo va en su tramo (el 303 lo pone en la casilla de su tipo); el tramo sin recargo no lleva la clave.
    expect(fila?.tramos).toEqual([{ base: 100, pct: 21, cuota: 21, recargo: 5.2 }, { base: 50, pct: 10, cuota: 5 }])
    expect(fila).toMatchObject({ cobrada: '2026-04-01', importe_cobrado: 181.2, retencion: null })
  })
  it('UEV1 · guarda el TipoFactura de ERP10 (5 = venta a la UE); sin él, nulo', () => {
    expect(emitidaDeApi({ ...base, CifCliente: 'DE000000000', TipoFactura: 5, Base1: 500, Iva1: 0, Cuota1: 0, Total: 500 }).fila?.tipo_factura).toBe(5)
    expect(emitidaDeApi({ ...base, Base1: 100, Iva1: 21, Cuota1: 21, Total: 121 }).fila?.tipo_factura).toBeNull()
  })
  it('repartida en dos grupos', () => {
    const { fila } = emitidaDeApi({ ...base, ImporteIngreso1: 60, GrupoIngresos2: '02', ImporteIngreso2: 40, Base1: 100, Iva1: 21, Cuota1: 21, Total: 121 })
    expect(fila?.grupos).toEqual([{ grupo: '01', importe: 60 }, { grupo: '02', importe: 40 }])
  })
  it('una rectificativa en negativo se queda en negativo', () => {
    const { fila } = emitidaDeApi({ ...base, Base1: -100, Iva1: 21, Cuota1: -21, Total: -121 })
    expect(fila).toMatchObject({ total: -121, tramos: [{ base: -100, pct: 21, cuota: -21 }] })
  })
  it('sin número o sin actividad no entra y dice por qué', () => {
    expect(emitidaDeApi({ ...base, Numero: 0 })).toEqual({ fila: null, aviso: 'Una emitida de ERP10 sin número: no entra.' })
    expect(emitidaDeApi({ ...base, Actividad: null }).aviso).toContain('sin actividad')
  })
  it('el suplido, si ERP10 lo da', () => {
    expect(emitidaDeApi({ ...base, Base1: 100, Total: 130, Suplidos: 30 }).fila?.suplido).toBe(30)
  })
})

describe('ALT4 · otroIngresoDeApi', () => {
  it('un otro ingreso', () => {
    const { fila } = otroIngresoDeApi({ Ejercicio: 2026, Actividad: 1, Numero: 3, Fecha: 20260610, TipoIngreso: '4', Concepto: 'Subvención', Importe: 250.5 })
    expect(fila).toEqual({ ejercicio: 2026, actividad: 1, numero: 3, fecha: '2026-06-10', cliente: '', nif: '', grupo: '04', concepto: 'Subvención', importe: 250.5, cobrada: null })
  })
  it('sin clave, fuera', () => {
    expect(otroIngresoDeApi({ Ejercicio: 2026, Actividad: 1, Numero: 0 }).fila).toBeNull()
  })
})

describe('ALT4 · ingresosParaLaBase', () => {
  const e = (Ejercicio: number, Numero: number) => ({ ...base, Ejercicio, Numero, Base1: 10, Iva1: 21, Cuota1: 2.1, Total: 12.1 })
  it('todos los ejercicios, o solo el pedido (contando los de otro año)', () => {
    const emitidas = [e(2026, 1), e(2025, 1), { ...e(2026, 0) }]
    const otros = [{ Ejercicio: 2025, Actividad: 1, Numero: 1, TipoIngreso: '04', Importe: 5 }]
    const todo = ingresosParaLaBase(emitidas, otros)
    expect(todo.emitidas).toHaveLength(2)
    expect(todo.otrosIngresos).toHaveLength(1)
    expect(todo.avisos).toEqual(['Una emitida de ERP10 sin número: no entra.'])
    const uno = ingresosParaLaBase(emitidas, otros, 2026)
    expect(uno.emitidas).toHaveLength(1)
    expect(uno.deOtroAnio).toBe(2)
  })
})

describe('ALT4 · clavesRepetidas (paginación de ERP10)', () => {
  const f = (Ejercicio: number, Actividad: number, Numero: number) => ({ Ejercicio, Actividad, Numero })
  it('sin repetidas: 0; con una repetida: cuenta (así falta otra)', () => {
    expect(clavesRepetidas([f(2026, 1, 1), f(2026, 2, 1), f(2025, 1, 1)])).toBe(0)
    expect(clavesRepetidas([f(2026, 1, 1), f(2026, 1, 2), f(2026, 1, 1)])).toBe(1)
  })
  it('las filas sin clave no cuentan como repetidas', () => {
    expect(clavesRepetidas([{ Ejercicio: 2026 }, { Ejercicio: 2026 }])).toBe(0)
  })
})

describe('RET2b · TipoRetencion de ERP10', () => {
  const b = { Ejercicio: 2026, Actividad: 1, Numero: 5, Fecha: 20260610, GrupoIngresos: '01', ImporteIngreso1: 100, Base1: 100, Iva1: 21, Cuota1: 21, Total: 121 }
  it('la emitida guarda su TipoRetencion y su base', () => {
    const { fila } = emitidaDeApi({ ...b, BaseRetencion: 100, PorcentajeRetencion: 1, CuotaRetencion: 1, TipoRetencion: 5 })
    expect(fila?.retencion).toEqual({ base: 100, pct: 1, cuota: 1, tipo: 5 })
  })
  it('sin TipoRetencion, tipo null; sin retención, null', () => {
    expect(emitidaDeApi({ ...b, BaseRetencion: 100, PorcentajeRetencion: 15, CuotaRetencion: 15 }).fila?.retencion?.tipo).toBeNull()
    expect(emitidaDeApi(b).fila?.retencion).toBeNull()
  })
  it('la sonda cuenta por tipo y %', () => {
    const r = contarRetenciones([{ CuotaRetencion: 1, TipoRetencion: 5, PorcentajeRetencion: 1 }, { CuotaRetencion: 2, TipoRetencion: 5, PorcentajeRetencion: 1 },
      { CuotaRetencion: 15, TipoRetencion: 1, PorcentajeRetencion: 15 }, { CuotaRetencion: 0, TipoRetencion: 1 }])
    expect(r).toEqual([{ tipo: 1, pct: 15, cuantas: 1 }, { tipo: 5, pct: 1, cuantas: 2 }])
  })
})
