// CN1 · El cuadre nocturno, nivel 1: forma corta, pareja y comparación al céntimo. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import {
  cent, claveDe, comparar, deFilaErp10, docsDeErp10, emparejar, facturaDe, ordenarTramos, recuentos, trimestreDeFecha,
  type DocCuadre,
} from '../../../supabase/functions/_shared/erp10Cuadre'

const filaEmitida = (o: Record<string, unknown> = {}) => ({
  Ejercicio: 2026, Empresa: 1, Actividad: 1, Numero: 10, Fecha: 20261015, CifCliente: 'A0000000X', NumeroFactura: '2026/1/10',
  Base1: 100, Iva1: 21, Cuota1: 21, Base2: 0, Iva2: 0, Cuota2: 0, CuotaRecargo1: 0, BaseRetencion: 100, PorcentajeRetencion: 15, CuotaRetencion: 15,
  Total: 106, GrupoIngresos: '01', ImporteIngreso1: 100, TipoFactura: 0, Clave340: 0, ...o,
})
const doc = (o: Partial<DocCuadre> = {}): DocCuadre => ({
  libro: 'emitida', ejercicio: 2026, actividad: 1, numero: 10, fecha: '2026-10-15', nif: 'A0000000X', factura: '2026/1/10',
  tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }], retencion: { base: 10000, pct: 1500, cuota: 1500 }, total: 10600,
  grupo: '01', tipoFactura: 0, clave340: 0, ...o,
})

describe('forma corta de ERP10', () => {
  it('pasa a céntimos enteros sin el ruido del double', () => {
    expect(cent(0.1 + 0.2)).toBe(30)
    expect(cent('12,34')).toBe(1234)
    expect(cent(null)).toBe(0)
  })
  it('una emitida de ERP10 queda en céntimos, con su retención, grupo y marcas', () => {
    const d = deFilaErp10('emitida', filaEmitida())!
    expect(d.numero).toBe(10)
    expect(d.fecha).toBe('2026-10-15')
    expect(d.tramos).toEqual([{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }])
    expect(d.retencion).toEqual({ base: 10000, pct: 1500, cuota: 1500 })
    expect(d.total).toBe(10600)
    expect(d.grupo).toBe('01')
    expect(d.tipoFactura).toBe(0)
    expect(d.clave340).toBe(0)
  })
  it('sin ejercicio, actividad o número no se puede comparar', () => {
    expect(deFilaErp10('emitida', filaEmitida({ Numero: 0 }))).toBeNull()
    expect(deFilaErp10('recibida', filaEmitida({ Actividad: 'x' }))).toBeNull()
  })
  it('el recargo se guarda por tramo, no sumado', () => {
    const d = deFilaErp10('emitida', filaEmitida({ Base2: 50, Iva2: 10, Cuota2: 5, CuotaRecargo2: 0.25, CuotaRecargo1: 0.5 }))!
    expect(d.tramos.map((t) => t.recargo)).toEqual([50, 25])
  })
  it('un otro gasto lleva grupo, NIF, fecha e importe; ni tramos ni factura', () => {
    const d = deFilaErp10('otro_gasto', { Ejercicio: 2026, Actividad: 1, Numero: 3, Fecha: 20260301, TipoGasto: '015', NifProveedor: ' b0000000y ', Importe: 12.5 })!
    expect(d).toMatchObject({ libro: 'otro_gasto', numero: 3, nif: 'B0000000Y', total: 1250, grupo: '15', factura: '', tramos: [], tipoFactura: null })
  })
  it('un otro ingreso no compara NIF (no medido)', () => {
    expect(deFilaErp10('otro_ingreso', { Ejercicio: 2026, Actividad: 1, Numero: 1, Fecha: 20260301, TipoIngreso: '01', Importe: 5 })!.nif).toBe('')
  })
  it('recorta el n.º de factura a los 20 caracteres de ERP10', () => {
    expect(facturaDe('A'.repeat(25))).toHaveLength(20)
    expect(deFilaErp10('recibida', filaEmitida({ NumeroFactura: 'X'.repeat(30) }))!.factura).toHaveLength(20)
  })
  it('los tramos van ordenados por %, sin los vacíos, sea cual sea el hueco', () => {
    const a = ordenarTramos([{ base: 0, pct: 0, cuota: 0, recargo: 0 }, { base: 5, pct: 1000, cuota: 1, recargo: 0 }, { base: 9, pct: 2100, cuota: 2, recargo: 0 }])
    expect(a.map((t) => t.pct)).toEqual([2100, 1000])
  })
  it('una factura repartida en varios grupos trae sus importes ordenados', () => {
    const d = deFilaErp10('emitida', filaEmitida({ GrupoIngresos: '01', ImporteIngreso1: 60, GrupoIngresos2: '02', ImporteIngreso2: 40 }))!
    expect(d.grupos).toEqual([{ grupo: '01', importe: 6000 }, { grupo: '02', importe: 4000 }])
  })
})

describe('emparejar', () => {
  it('por clave, nunca por importe ni nombre', () => {
    const e = emparejar([doc({ numero: 10 }), doc({ numero: 11 })], [doc({ numero: 10 }), doc({ numero: 12 })])
    expect(e.parejas.map((p) => [p.numero, !!p.sumied, !!p.erp10])).toEqual([[10, true, true], [11, true, false], [12, false, true]])
  })
  it('lo de Sumied sin número de ERP10 no se empareja con nada, ni aunque cuadre el importe', () => {
    const e = emparejar([doc({ numero: null })], [doc({ numero: 10 })])
    expect(e.sinNumero).toHaveLength(1)
    expect(e.parejas).toHaveLength(1)
    expect(e.parejas[0].sumied).toBeUndefined()
  })
  it('el mismo número en otro libro, otra actividad u otro ejercicio no es la misma clave', () => {
    expect(claveDe(doc())).not.toBe(claveDe(doc({ libro: 'recibida' })))
    expect(claveDe(doc())).not.toBe(claveDe(doc({ actividad: 2 })))
    expect(claveDe(doc())).not.toBe(claveDe(doc({ ejercicio: 2025 })))
  })
  it('una clave repetida en un lado se detecta', () => {
    const e = emparejar([doc(), doc()], [doc()])
    expect(e.repetidas).toMatchObject([{ lado: 'sumied', veces: 2, numero: 10 }])
  })
})

describe('comparar', () => {
  it('una traída sin base de retención no compara esa base, pero sí la cuota y el %', () => {
    const e = doc({ retencion: { base: 5000, pct: 1500, cuota: 750 } })
    const s = doc({ retencion: { base: 5165, pct: 1500, cuota: 750 }, sinBaseRetencion: true })
    expect(comparar([s], [e])).toEqual([])
    const s2 = doc({ retencion: { base: 5165, pct: 1500, cuota: 800 }, sinBaseRetencion: true })
    expect(comparar([s2], [e]).map((d) => d.campo)).toEqual(['retencion.cuota'])
  })
  it('dos lados idénticos: cero diferencias', () => {
    expect(comparar([doc()], [deFilaErp10('emitida', filaEmitida())!])).toEqual([])
  })
  it('un céntimo de diferencia en la cuota sale, con su signo y su trimestre', () => {
    const r = comparar([doc({ tramos: [{ base: 10000, pct: 2100, cuota: 2101, recargo: 0 }] })], [doc()])
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ campo: 'tramo.1.cuota', valor_sumied: '2101', valor_erp10: '2100', diferencia: 1, trimestre: 4, numero: 10 })
  })
  it('sin tolerancia: ni siquiera el redondeo de un céntimo en el total', () => {
    expect(comparar([doc({ total: 10599 })], [doc()]).map((d) => d.campo)).toEqual(['total'])
  })
  it('los tramos en otro hueco no son diferencia; en otro % sí', () => {
    const a = doc({ tramos: [{ base: 500, pct: 1000, cuota: 50, recargo: 0 }, { base: 10000, pct: 2100, cuota: 2100, recargo: 0 }] })
    const b = doc({ tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }, { base: 500, pct: 1000, cuota: 50, recargo: 0 }] })
    expect(comparar([a], [b])).toEqual([])
    const c = doc({ tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }, { base: 500, pct: 400, cuota: 50, recargo: 0 }] })
    expect(comparar([c], [b]).map((d) => d.campo)).toEqual(['tramo.2.pct'])
  })
  it('un tramo que solo está en un lado cuenta contra cero', () => {
    const r = comparar([doc()], [doc({ tramos: [{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }, { base: 300, pct: 1000, cuota: 30, recargo: 0 }] })])
    expect(r.map((d) => [d.campo, d.diferencia])).toEqual([['tramo.2.base', -300], ['tramo.2.cuota', -30], ['tramo.2.pct', -1000]])
  })
  it('la retención ausente equivale a cero, pero 0,01 no', () => {
    expect(comparar([doc({ retencion: null })], [doc({ retencion: { base: 0, pct: 0, cuota: 0 } })])).toEqual([])
    expect(comparar([doc({ retencion: null })], [doc({ retencion: { base: 0, pct: 0, cuota: 1 } })]).map((d) => d.campo)).toEqual(['retencion.cuota'])
  })
  it('las 57 con TipoFactura 0 y Clave340 0 salen en rojo frente a lo que Sumied manda (1/1)', () => {
    const r = comparar([doc({ tipoFactura: 1, clave340: 1 })], [doc({ tipoFactura: 0, clave340: 0 })])
    expect(r.map((d) => d.campo)).toEqual(['clave340', 'tipo_factura'])
  })
  it('fecha distinta (otro trimestre), NIF y n.º de factura salen', () => {
    const r = comparar([doc({ fecha: '2026-09-30', nif: 'B1', factura: 'X' })], [doc()])
    expect(r.map((d) => d.campo)).toEqual(['factura', 'fecha', 'nif'])
    expect(r.every((d) => d.trimestre === 4)).toBe(true)
  })
  it('lo desparejado sale como solo_sumied y solo_erp10, con su origen y enlace', () => {
    const r = comparar([doc({ numero: 11, origen: 'sumied', docId: 'abc' })], [doc({ numero: 12 })])
    expect(r.map((d) => d.campo)).toEqual(['solo_sumied', 'solo_erp10'])
    expect(r[0]).toMatchObject({ origen: 'sumied', doc_id: 'abc', numero: 11 })
  })
  it('un documento de Sumied sin número y sin docId es un error (la clave es por documento)', () => {
    expect(() => comparar([doc({ numero: null })], [])).toThrow(/docId/)
  })
  it('un tramo o retención con un solo lado no inventa céntimos: diferencia null si falta un lado numérico', () => {
    const r = comparar([doc({ tipoFactura: null })], [doc({ tipoFactura: 0 })])
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ campo: 'tipo_factura', valor_sumied: null, valor_erp10: '0', diferencia: null })
  })
  it('el % de retención solo, sin importes, no se pierde', () => {
    const d = deFilaErp10('emitida', filaEmitida({ BaseRetencion: 0, CuotaRetencion: 0, PorcentajeRetencion: 15 }))!
    expect(d.retencion).toEqual({ base: 0, pct: 1500, cuota: 0 })
  })
  it('una fila de ERP10 sin clave válida sale como diferencia, no desaparece', () => {
    const x = docsDeErp10('recibida', [filaEmitida(), filaEmitida({ Numero: 0, NumeroFactura: 'S/N' }), filaEmitida({ Ejercicio: 1999 })])
    expect(x.docs).toHaveLength(1)
    expect(x.descartadas).toBe(2)
    expect(x.sinClave.every((d) => d.campo === 'sin_clave_erp10' && d.libro === 'recibida')).toBe(true)
    expect(new Set(x.sinClave.map((d) => d.clave)).size).toBe(2)
  })
  it('un documento de Sumied sin número sale como sin_numero con una clave por documento', () => {
    const r = comparar([doc({ numero: null, docId: 'a' }), doc({ numero: null, docId: 'b' })], [])
    expect(r.map((d) => d.campo)).toEqual(['sin_numero', 'sin_numero'])
    expect(new Set(r.map((d) => d.clave)).size).toBe(2)
  })
  it('la clave de una diferencia es estable entre noches', () => {
    const a = comparar([doc({ total: 1 })], [doc()])[0].clave
    const b = comparar([doc({ total: 2 })], [doc()])[0].clave
    expect(a).toBe(b)
  })
  it('repartida en grupos: otro reparto sale', () => {
    const a = doc({ grupos: [{ grupo: '01', importe: 6000 }, { grupo: '02', importe: 4000 }] })
    const b = doc({ grupos: [{ grupo: '01', importe: 7000 }, { grupo: '02', importe: 3000 }] })
    expect(comparar([a], [b]).map((d) => d.campo)).toEqual(['grupos'])
  })
  it('A1 · el suplido en el 07 de ERP10 y el suplido guardado de Sumied son la misma factura', () => {
    // Como la de Anny: base 436,56 + IVA + suplido 134,26 = 662,50; ERP10 apunta el suplido en ImporteIngreso2 del 07.
    const erp = deFilaErp10('emitida', filaEmitida({ Base1: 436.56, Cuota1: 91.68, BaseRetencion: 0, PorcentajeRetencion: 0, CuotaRetencion: 0,
      Total: 662.5, ImporteIngreso1: 436.56, GrupoIngresos2: '07', ImporteIngreso2: 134.26 }))!
    const base = { tramos: [{ base: 43656, pct: 2100, cuota: 9168, recargo: 0 }], retencion: null, total: 66250 }
    expect(comparar([doc({ ...base, suplido: 13426 })], [erp])).toEqual([])
    // Si el suplido no es el mismo, sale por el total, no dos veces.
    expect(comparar([doc({ ...base, total: 66251, suplido: 13427 })], [erp]).map((d) => d.campo)).toEqual(['total'])
    // Un reparto de verdad de la base sigue saliendo.
    const erp2 = deFilaErp10('emitida', filaEmitida({ Base1: 436.56, Cuota1: 91.68, BaseRetencion: 0, PorcentajeRetencion: 0, CuotaRetencion: 0,
      Total: 662.5, ImporteIngreso1: 400, GrupoIngresos2: '07', ImporteIngreso2: 170.82 }))!
    expect(comparar([doc({ ...base, suplido: 13426 })], [erp2]).map((d) => d.campo)).toEqual(['grupos'])
    // Una factura sin suplido sigue sin reparto.
    expect(comparar([doc()], [doc()])).toEqual([])
  })
  it('los recuentos dicen cuántos hay por libro y lado', () => {
    const s = [doc(), doc({ numero: 11 })], e = [doc()]
    const r = recuentos(s, e, comparar(s, e))
    expect(r).toMatchObject({ 'emitida.sumied': 2, 'emitida.erp10': 1, 'emitida.diferencias': 1, diferencias: 1, 'recibida.sumied': 0 })
  })
  it('trimestre por la fecha', () => {
    expect(trimestreDeFecha('2026-03-31')).toBe(1)
    expect(trimestreDeFecha('2026-04-01')).toBe(2)
    expect(trimestreDeFecha(null)).toBeNull()
  })
})
