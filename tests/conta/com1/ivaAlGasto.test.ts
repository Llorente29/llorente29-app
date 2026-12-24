// COM1 (24/12) · Las compras cuyo I.V.A. va al gasto en ERP10: el grupo de su gasto (la base) y el 19 «IVA soportado» (sus cuotas). El alta
// de autónomos las leía y no las metía, sin decirlo. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { recibidaCorta, sinIvaAlGasto } from '../../../supabase/functions/_shared/erp10EstimacionTraer'
import { comparar, deFilaErp10 } from '../../../supabase/functions/_shared/erp10Cuadre'
import { casillas303Libro } from '../../../supabase/functions/_shared/erp10Cuadre303'
import { libro130, type Datos130 } from '../../../supabase/functions/_shared/erp10Cuadre130'
import { armarLibro, type FacturaParaLibro, type Grupo } from '../../../supabase/functions/_shared/estimacion/libro'
import { cuentaResultados } from '../../../src/modules/conta/estimacion/listados'
import { anotacionesAeat } from '../../../src/modules/conta/estimacion/formatoAeat'
import { cuadreLibro303, type FilaLibroTrimestre } from '../../../src/modules/conta/impuestos/trimestre'

// 100,00 al 21 %, sin derecho a deducir: ERP10 lleva 100,00 al 18 y 21,00 al 19.
const fila = (o: Record<string, unknown> = {}) => ({
  Ejercicio: 2031, Actividad: 1, Numero: 7, Fecha: 20311115, NombreProveedor: 'PROVEEDOR INVENTADO', CifProveedor: 'B00000000', NumeroFactura: 'INV-1',
  GrupoGastos: '18', ImporteGasto1: 100, GrupoGastos2: '19', ImporteGasto2: 21, Base1: 100, Iva1: 21, Cuota1: 21, CuotaRecargo1: 0, Total: 121,
  TipoFactura: 1, RecargoEquivalencia: false, ...o,
})
const CASOS: Record<string, Record<string, unknown>> = {
  recargo: { RecargoEquivalencia: true, CuotaRecargo1: 5.2, ImporteGasto2: 26.2, Total: 126.2 },
  'sin derecho a deducir': {},
  abono: { Base1: -100, Cuota1: -21, ImporteGasto1: -100, ImporteGasto2: -21, Total: -121 },
}

describe('COM1 · lo que se manda a la base', () => {
  it('el 19 no es base: se quita del reparto y va aparte, con todo el gasto', () => {
    expect(recibidaCorta(fila()).fila).toMatchObject({ grupo: '18', gasto: 121, iva_gasto: 21 })
    expect(recibidaCorta(fila()).fila!.grupos).toBeUndefined()
    expect(recibidaCorta(fila(CASOS.recargo)).fila).toMatchObject({ grupo: '18', gasto: 126.2, iva_gasto: 26.2, recargo_eq: true })
    expect(recibidaCorta(fila(CASOS.abono)).fila).toMatchObject({ gasto: -121, iva_gasto: -21 })
  })
  it('una normal no cambia', () => {
    const f = recibidaCorta(fila({ GrupoGastos2: null, ImporteGasto2: 0 })).fila!
    expect(f).toMatchObject({ grupo: '18', gasto: null })
    expect(f.iva_gasto).toBeUndefined()
  })
  it('repartida en dos grupos además del 19: quedan los dos, que suman la base', () => {
    const f = recibidaCorta(fila({ ImporteGasto1: 60, GrupoGastos3: '27', ImporteGasto3: 40 })).fila!
    expect(f.grupos).toEqual([{ grupo: '18', importe: 60 }, { grupo: '27', importe: 40 }])
    expect(f).toMatchObject({ gasto: 121, iva_gasto: 21 })
  })
  it('mal sumada, tal cual: la base la para', () => {
    for (const mal of [{ ImporteGasto2: 20.99 }, { ImporteGasto1: 99, ImporteGasto2: 22 }]) {
      const f = recibidaCorta(fila(mal)).fila!
      expect(f.iva_gasto).toBeUndefined()
      expect(f.grupos).toHaveLength(2)
    }
    expect(sinIvaAlGasto([{ g: '19', imp: 21 }], 0, 2100).ivaGasto).toBeNull()
  })
})

describe('COM1 · el cuadre con ERP10', () => {
  const datos: Datos130 = {
    regimen: 'directa_simplificada', ingresos: new Map([['01', true]]), gastos: new Map([['18', true], ['19', true]]),
    rendimientoAnterior: null, amortizacionAnual: 0, bienes: [], anioEnCurso: 2031, personal: [], presentados: [],
  }
  it.each(Object.entries(CASOS))('%s: el 303 no la deduce y el 130 cuenta la base y el I.V.A.', (_, o) => {
    const d = deFilaErp10('recibida', fila(o))!, signo = o.Base1 === -100 ? -1 : 1
    expect(casillas303Libro([], [d], 2031, 4)).toEqual({})
    expect(libro130([d], datos, 2031, 4).gastosComputables).toBe(signo * (o.CuotaRecargo1 ? 12620 : 12100))
  })
  it('la de la UE se declara igual y deduce 0', () => {
    const c = casillas303Libro([], [deFilaErp10('recibida', fila({ TipoFactura: 3, Total: 100 }))!], 2031, 4)
    expect(c).toMatchObject({ '10': 10000, '11': 2100, '36': 10000 })
    expect(c['37'] ?? 0).toBe(0)
  })
  it('Sumied sin el I.V.A. al gasto, o con otro, sale como diferencia', () => {
    const e = deFilaErp10('recibida', fila())!
    expect(comparar([e], [e])).toEqual([])
    expect(comparar([{ ...e, ivaGasto: undefined }], [e]).map((x) => x.campo)).toContain('iva_gasto')
  })
})

describe('COM1 · el libro y la cuenta de resultados', () => {
  const grupos: Grupo[] = [
    { codigo: '18', descripcion: 'OTROS SERVICIOS', tipoOficial: 'g', casilla130: '02', noComputa: false },
    { codigo: '19', descripcion: 'IVA SOPORTADO', tipoOficial: 'g', casilla130: '02', noComputa: false },
    { codigo: '27', descripcion: 'OTROS GASTOS', tipoOficial: 'g', casilla130: '02', noComputa: false },
  ]
  const f: FacturaParaLibro = { id: 'r1', fecha: '2031-11-15', numero: 'INV-1', serie: '', tercero: 'PROVEEDOR INVENTADO', nif: 'B00000000', base: 10000, iva: 2100, retencion: 0, total: 12100, concepto: '', gastoErp10: 12100, ivaGasto: 2100 }
  const armar = (tipo: 'ingresos' | 'gastos', facturas: FacturaParaLibro[]) => armarLibro({
    tipo, facturas, otros: [], puestos: new Map(facturas.map((x) => [x.id, { grupo: '18', actividadId: 'a1', quien: 'ERP10' }])),
    actividades: [{ id: 'a1', numero: 1, descripcion: 'ACTIVIDAD', grupoIngresos: '01', grupoGastos: '18' }], reglas: { porSerie: {}, actividadPorDefecto: null }, grupos,
  })
  it('la base a su grupo y el I.V.A. al 19; una sola factura, y los grupos suman lo que computa', () => {
    const l = armar('gastos', [f])
    expect(l.computable).toBe(12100)
    expect(l.porGrupo.map((g) => [g.grupo, g.n, g.base, g.computa])).toEqual([['18', 1, 10000, 10000], ['19', 0, 0, 2100]])
    expect(l.porGrupo.reduce((n, g) => n + g.computa, 0)).toBe(l.computable)
  })
  it('la cuenta de resultados cuenta lo mismo que el 130', () => {
    const r = cuentaResultados(armar('ingresos', []), armar('gastos', [f]))
    expect(r.porTrimestre.find((x) => x.trimestre === 4)).toMatchObject({ gastos: 12100 })
  })
  it('el libro registro para Hacienda no declara deducible ese I.V.A.; el de una corriente, sí', () => {
    const corriente = { ...f, id: 'r2', gastoErp10: undefined, ivaGasto: undefined }
    const a = anotacionesAeat(armar('gastos', [f, corriente]), [f, corriente], [{ id: 'a1', code: null, tipo: null, iae: null }] as unknown as Parameters<typeof anotacionesAeat>[2])
    expect(a.map((x) => [x.taxAmount, x.deductibleAmount])).toEqual([[21, 0], [21, 21]])
  })
  it('«Lo comprobado» del 303: la que no se deduce no cuenta en la [29]; si es autoliquidada, sí en la [13]', () => {
    const fila = (o: Partial<FilaLibroTrimestre>): FilaLibroTrimestre => ({ book: 'received', tax_rate: 21, tax_amount: 21, reverse_charge: false, operation_key: '01', investment_good: false, ...o })
    const r = cuadreLibro303([fila({}), fila({ tax_amount: 10.5, no_deducible: true }), fila({ tax_amount: 8.4, reverse_charge: true, no_deducible: true })],
      [{ casilla: '29', valor: 21 }, { casilla: '13', valor: 8.4 }] as Parameters<typeof cuadreLibro303>[1])
    expect(r.map((x) => [x.casilla, x.libro, x.casa])).toEqual([['13', 8.4, true], ['29', 21, true]])
  })
})
