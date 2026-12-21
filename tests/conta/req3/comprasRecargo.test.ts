// REQ3 (21/12) · Las compras de un minorista en recargo, como ERP10: la marca RecargoEquivalencia y lo que ERP10 lleva al gasto
// (ImporteGasto) se traen; la marcada no se deduce en el 303 y el 130 cuenta lo que ERP10 lleva al gasto. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { gastoErp10, recibidaCorta } from '../../../supabase/functions/_shared/erp10EstimacionTraer'
import { deFilaErp10, comparar, type DocCuadre } from '../../../supabase/functions/_shared/erp10Cuadre'
import { casillas303Libro } from '../../../supabase/functions/_shared/erp10Cuadre303'
import { libro130, type Datos130 } from '../../../supabase/functions/_shared/erp10Cuadre130'
import { armarLibro, type FacturaParaLibro, type Grupo } from '../../../supabase/functions/_shared/estimacion/libro'

// Una compra de 100,00 al 21 % con recargo del 5,2 % (21,00 + 5,20): ERP10 lleva al gasto 126,20.
const fila = (o: Record<string, unknown> = {}) => ({
  Ejercicio: 2031, Actividad: 1, Numero: 7, Fecha: 20310215, NombreProveedor: 'MAYORISTA INVENTADO', CifProveedor: 'B00000000', NumeroFactura: 'INV-1',
  GrupoGastos: '01', ImporteGasto1: 126.2, Base1: 100, Iva1: 21, Cuota1: 21, CuotaRecargo1: 5.2, Total: 126.2, TipoFactura: 1, RecargoEquivalencia: true, ...o,
})

describe('REQ3 · traer de ERP10', () => {
  it('lo que va al gasto: solo si no es la base', () => {
    expect(gastoErp10([{ base: 100 }], [{ imp: 126.2 }])).toBe(126.2)
    expect(gastoErp10([{ base: 100 }], [{ imp: 100 }])).toBeNull()
    expect(gastoErp10([{ base: 100 }], [{ imp: 0 }])).toBeNull()
    expect(gastoErp10([{ base: 60 }, { base: 40 }], [{ imp: 0.1 + 0.2 + 99.7 }])).toBeNull()
  })
  it('la recibida trae su marca y su gasto; una corriente, sin marca y sin gasto', () => {
    expect(recibidaCorta(fila()).fila).toMatchObject({ recargo_eq: true, gasto: 126.2, recargo: 5.2 })
    // La marca sola, sin cuota de recargo (como la mayoría de las de ERP10).
    expect(recibidaCorta(fila({ CuotaRecargo1: 0, ImporteGasto1: 121, Total: 121 })).fila).toMatchObject({ recargo_eq: true, gasto: 121, recargo: 0 })
    expect(recibidaCorta(fila({ RecargoEquivalencia: false, CuotaRecargo1: 0, ImporteGasto1: 100, Total: 121 })).fila).toMatchObject({ recargo_eq: false, gasto: null })
  })
})

describe('REQ3 · cuadre con ERP10', () => {
  it('la fila de ERP10 lleva la marca y el gasto (en céntimos)', () => {
    const d = deFilaErp10('recibida', fila({ CuotaRecargo1: 0, ImporteGasto1: 121, Total: 121 }))!
    expect(d).toMatchObject({ recargoEq: true, gasto: 12100 })
    expect(deFilaErp10('recibida', fila({ RecargoEquivalencia: false, ImporteGasto1: 100 }))!.gasto).toBeUndefined()
  })
  it('303: la marcada no se deduce aunque no lleve recargo; la corriente, sí', () => {
    const marcada = deFilaErp10('recibida', fila({ CuotaRecargo1: 0, ImporteGasto1: 121, Total: 121, Fecha: 20311115 }))!
    const corriente = deFilaErp10('recibida', fila({ Numero: 8, RecargoEquivalencia: false, CuotaRecargo1: 0, ImporteGasto1: 100, Total: 121, Fecha: 20311115 }))!
    expect(casillas303Libro([], [marcada, corriente], 2031, 4)).toEqual({ '28': 10000, '29': 2100 })
  })
  it('130: cuenta lo que ERP10 lleva al gasto', () => {
    const datos: Datos130 = {
      regimen: 'directa_simplificada', ingresos: new Map([['01', true]]), gastos: new Map([['01', true]]),
      rendimientoAnterior: null, amortizacionAnual: 0, bienes: [], anioEnCurso: 2031, personal: [], presentados: [],
    }
    const d = deFilaErp10('recibida', fila())!
    expect(libro130([d], datos, 2031, 1).gastosComputables).toBe(12620)
    expect(libro130([{ ...d, gasto: undefined }], datos, 2031, 1).gastosComputables).toBe(10000)
  })
  it('una marca o un gasto distintos en Sumied salen como diferencia', () => {
    const e = deFilaErp10('recibida', fila())!
    const s: DocCuadre = { ...e, recargoEq: undefined, gasto: undefined }
    const difs = comparar([s], [e]).map((x) => x.campo).sort()
    expect(difs).toEqual(['gasto', 'recargo_eq'])
    expect(comparar([e], [e])).toEqual([])
  })
})

describe('REQ3 · el libro de gastos y el 130 de la pantalla', () => {
  const grupos: Grupo[] = [{ codigo: '01', descripcion: 'CONSUMOS', tipoOficial: 'g', casilla130: '02', noComputa: false }]
  const f = (o: Partial<FacturaParaLibro> = {}): FacturaParaLibro => ({
    id: 'r1', fecha: '2031-02-15', numero: 'INV-1', serie: '', tercero: 'MAYORISTA INVENTADO', nif: 'B00000000', base: 10000, iva: 2100, retencion: 0, total: 12620, concepto: '', ...o,
  })
  const libro = (fs: FacturaParaLibro[]) => armarLibro({
    tipo: 'gastos', facturas: fs, otros: [], puestos: new Map(fs.map((x) => [x.id, { grupo: '01', actividadId: 'a1', quien: 'ERP10' }])),
    actividades: [{ id: 'a1', numero: 1, descripcion: 'COMERCIO', grupoIngresos: '01', grupoGastos: '01' }], reglas: { porSerie: {}, actividadPorDefecto: null }, grupos,
  })
  it('una traída con gasto de ERP10 computa ese gasto; sin él, la base', () => {
    const l = libro([f({ gastoErp10: 12620 })])
    expect(l.computable).toBe(12620)
    // La base imponible no cambia (el libro de IVA la usa); el gasto va aparte.
    expect(l.anotaciones[0]).toMatchObject({ base: 10000, gasto: 12620 })
    expect(l.porGrupo[0]).toMatchObject({ base: 10000, computa: 12620 })
    expect(libro([f()]).computable).toBe(10000)
    expect(libro([f({ gastoErp10: -12620, base: -10000, id: 'r2' })]).computable).toBe(-12620)
  })
})
