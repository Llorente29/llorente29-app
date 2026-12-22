// CN2a · El lado Sumied del cuadre (emitidas), contra el libro. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { docsEmitidasSumied, retencionDeFactura, tramosDeFactura, type EntradaEmitidas } from '../../../supabase/functions/_shared/erp10CuadreSumied'
import { comparar, deFilaErp10 } from '../../../supabase/functions/_shared/erp10Cuadre'
import type { FacturaLibro } from '../../../supabase/functions/_shared/erp10LibroIngresos'
import type { ActividadLibro, GrupoPuesto } from '../../../supabase/functions/_shared/estimacion/libro'

const act: ActividadLibro = { id: 'a1', numero: 1, descripcion: 'Actividad inventada', grupoIngresos: '01', grupoGastos: null, inicio: '2020-01-01', fin: null }
const fac = (o: Partial<FacturaLibro> = {}): FacturaLibro => ({
  id: 'f1', entryId: null, estado: 'emitida', tipo: 'factura', rectifica: false, ejercicio: 2026, serie: '1', numero: 10, numeroTexto: '2026/1/10', fecha: '2026-10-15',
  nif: 'A0000000X', nombre: 'Cliente inventado', base: 100, iva: 21, recargo: 0, retencion: 15, suplidos: 0, total: 106, pdf: 'x.pdf',
  lineas: [{ concepto: 'Servicio', base: 100, ivaPct: 21, cuota: 21, retencionPct: 15 }], ...o,
})
const entrada = (o: Partial<EntradaEmitidas> = {}): EntradaEmitidas => ({ ejercicio: 2026,
  facturas: [fac()], traidas: [], puestos: new Map(), vinculos: new Map([['f1', { ejercicio: 2026, actividad: 1, numero: 10, origen: 'sumied' as const }]]),
  actividades: [act], reglas: { porSerie: { '1': '01' }, actividadPorDefecto: act }, grupos: [], actividadPorDefecto: 1, ...o,
})
const filaErp10 = (o: Record<string, unknown> = {}) => ({
  Ejercicio: 2026, Actividad: 1, Numero: 10, Fecha: 20261015, CifCliente: 'A0000000X', NumeroFactura: '2026/1/10', Base1: 100, Iva1: 21, Cuota1: 21,
  BaseRetencion: 100, PorcentajeRetencion: 15, CuotaRetencion: 15, Total: 106, GrupoIngresos: '01', ImporteIngreso1: 100, TipoFactura: 1, Clave340: 1, ...o,
})

describe('tramos y retención de una factura de Sumied', () => {
  it('agrupa por tipo de I.V.A. y ordena como ERP10', () => {
    const f = fac({ base: 150, iva: 26, lineas: [
      { concepto: 'a', base: 100, ivaPct: 21, cuota: 21, retencionPct: null }, { concepto: 'b', base: 50, ivaPct: 10, cuota: 5, retencionPct: null }] })
    expect(tramosDeFactura(f)).toEqual([{ base: 10000, pct: 2100, cuota: 2100, recargo: 0 }, { base: 5000, pct: 1000, cuota: 500, recargo: 0 }])
  })
  it('el recargo es el de la factura; el céntimo de redondeo va al primer tramo que lo lleva', () => {
    const f = fac({ recargo: 5.21, lineas: [{ concepto: 'a', base: 100, ivaPct: 21, cuota: 21, retencionPct: null, recargoPct: 5.2 }] })
    expect(tramosDeFactura(f)[0].recargo).toBe(521)
  })
  it('la retención lleva la base de las líneas que la llevan, su % y la cuota de la factura', () => {
    expect(retencionDeFactura(fac())).toEqual({ base: 10000, pct: 1500, cuota: 1500 })
    expect(retencionDeFactura(fac({ retencion: 0, lineas: [{ concepto: 'a', base: 100, ivaPct: 21, cuota: 21, retencionPct: null }] }))).toBeNull()
  })
})

describe('docsEmitidasSumied', () => {
  it('una factura de Sumied vinculada cuadra con la fila de ERP10 que se le parece (0 diferencias)', () => {
    const s = docsEmitidasSumied(entrada())
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ numero: 10, ejercicio: 2026, actividad: 1, grupo: '01', tipoFactura: 1, clave340: 1, docId: 'f1', origen: 'sumied' })
    expect(comparar(s, [deFilaErp10('emitida', filaErp10())!])).toEqual([])
  })
  it('las 57 con TipoFactura 0 y Clave340 0 salen en rojo', () => {
    const r = comparar(docsEmitidasSumied(entrada()), [deFilaErp10('emitida', filaErp10({ TipoFactura: 0, Clave340: 0 }))!])
    expect(r.map((d) => d.campo)).toEqual(['clave340', 'tipo_factura'])
  })
  it('el grupo es el del LIBRO (puesto a mano), no el de la serie: si ERP10 tiene otro, es diferencia', () => {
    const puestos = new Map<string, GrupoPuesto>([['f1', { grupo: '03', actividadId: 'a1', quien: 'alguien' }]])
    const r = comparar(docsEmitidasSumied(entrada({ puestos })), [deFilaErp10('emitida', filaErp10())!])
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ campo: 'grupo', valor_sumied: '03', valor_erp10: '01' })
  })
  it('sin grupo en el libro (ni serie ni actividad) sale «sin grupo» en rojo', () => {
    const e = entrada({ reglas: { porSerie: {}, actividadPorDefecto: null }, actividades: [{ ...act, grupoIngresos: null }] })
    const r = comparar(docsEmitidasSumied(e), [deFilaErp10('emitida', filaErp10())!])
    expect(r.map((d) => d.campo)).toEqual(['grupo'])
  })
  it('una repartida en dos grupos lleva sus grupos con el importe de cada uno', () => {
    const puestos = new Map<string, GrupoPuesto>([['f1', { grupo: '01', actividadId: 'a1', quien: null, lineas: [
      { grupo: '01', concepto: null, base: 6000, iva: 1260, recargo: 0, retencion: 900 }, { grupo: '02', concepto: null, base: 4000, iva: 840, recargo: 0, retencion: 600 }] }]])
    const s = docsEmitidasSumied(entrada({ puestos }))
    expect(s[0].grupo).toBe('01')
    expect(s[0].grupos).toEqual([{ grupo: '01', importe: 6000 }, { grupo: '02', importe: 4000 }])
  })
  it('A1 · el TipoFactura/Clave340 que tiene ERP10 guardado en el vínculo manda; sin él, 1', () => {
    expect(docsEmitidasSumied(entrada())[0]).toMatchObject({ tipoFactura: 1, clave340: 1 })
    const s = docsEmitidasSumied(entrada({ vinculos: new Map([['f1', { ejercicio: 2026, actividad: 1, numero: 10, origen: 'sumied' as const, tipoFactura: 0, clave340: 0 }]]) }))
    expect(s[0]).toMatchObject({ tipoFactura: 0, clave340: 0 })
  })
  it('sin vínculo no hay número: sale como sin_numero (con su documento)', () => {
    const r = comparar(docsEmitidasSumied(entrada({ vinculos: new Map() })), [])
    expect(r.map((d) => d.campo)).toEqual(['sin_numero'])
    expect(r[0].doc_id).toBe('f1')
  })
  it('una traída de ERP10 no lleva TipoFactura ni Clave340 en Sumied: no se comparan, lo demás sí', () => {
    const t = { id: 't1', ejercicio: 2026, numero: 11, factura: '2026/1/11', fecha: '2026-10-16', actividad_id: 'a1', actividad_erp10: 1, cliente_nombre: 'X', cliente_nif: 'B0000000Y', grupo: '01',
      concepto: 'c', tramos: [{ base: 50, pct: 21, cuota: 10.5 }], base: 50, iva: 10.5, retencion_pct: 0, retencion: 0, total: 60.5, suplido: 0 }
    const puestos = new Map<string, GrupoPuesto>([['t1', { grupo: '01', actividadId: 'a1', quien: null }]])
    const s = docsEmitidasSumied(entrada({ facturas: [], vinculos: new Map(), traidas: [t], puestos }))
    expect(s[0]).toMatchObject({ numero: 11, origen: 'erp10', sinMarcas: true, sinBaseRetencion: true })
    const e = deFilaErp10('emitida', filaErp10({ Numero: 11, Fecha: 20261016, CifCliente: 'B0000000Y', NumeroFactura: '2026/1/11', Base1: 50, ImporteIngreso1: 50, Cuota1: 10.5, BaseRetencion: 0, PorcentajeRetencion: 0, CuotaRetencion: 0, Total: 60.5, TipoFactura: 1, Clave340: 1 }))!
    expect(comparar(s, [e])).toEqual([])
    expect(comparar(s, [{ ...e, total: 6051 }]).map((d) => d.campo)).toEqual(['total'])
  })
})

import { ejerciciosACuadrar, filasParaGuardar } from '../../../supabase/functions/_shared/erp10CuadreNoche'
describe('la pasada nocturna', () => {
  it('cuadra el año en curso y, hasta el 30 de junio, también el anterior', () => {
    expect(ejerciciosACuadrar('2026-12-19')).toEqual([2026, 2025])
    expect(ejerciciosACuadrar('2027-01-05')).toEqual([2027, 2026])
    expect(ejerciciosACuadrar('2027-06-30')).toEqual([2027, 2026])
    expect(ejerciciosACuadrar('2027-07-01')).toEqual([2027, 2026])
  })
  it('marca presentada la diferencia de un trimestre presentado y no repite claves', () => {
    const d = (clave: string, trimestre: number | null) => ({ clave, nivel: 1 as const, libro: 'emitida' as const, ejercicio: 2026, actividad: 1, numero: 1, campo: 'total', valor_sumied: '1', valor_erp10: '2', diferencia: -1, trimestre, origen: null, doc_id: null })
    const r = filasParaGuardar([d('a', 4), d('b', 3), d('a', 4), d('c', null)], new Set(['2026-4']))
    expect(r.map((x) => [x.clave, x.presentado])).toEqual([['a', true], ['b', false], ['c', false]])
  })
})
