// tests/unit/modules/conta/estimacion/listados.test.ts · LIB1: libro de I.V.A., suplidos, resultados y meses (datos inventados, T11).
import { describe, expect, it } from 'vitest'
import { armarLibro, type ActividadLibro, type FacturaParaLibro, type Grupo } from '@/modules/conta/estimacion/libro'
import { cuentaResultados, libroIva, libroSuplidos, mesesDeActividad, textoMeses } from '@/modules/conta/estimacion/listados'

const GI: Grupo[] = [{ codigo: '01', descripcion: 'INGRESOS', tipoOficial: 'Ingresos', casilla130: '01', noComputa: false }, { codigo: '06', descripcion: 'IVA', tipoOficial: 'IVA', casilla130: null, noComputa: true }]
const GG: Grupo[] = [{ codigo: '10', descripcion: 'COMPRAS', tipoOficial: 'Compras', casilla130: '02', noComputa: false }]
const ACT: ActividadLibro = { id: 'a1', numero: 1, descripcion: 'ACTIVIDAD DE EJEMPLO', grupoIngresos: null, grupoGastos: null }
const fac = (id: string, fecha: string, base: number, iva: number, suplido = 0): FacturaParaLibro => ({ id, fecha, numero: id, serie: '1', tercero: 'CLIENTE X', nif: '00000000T', base, iva, retencion: 0, total: base + iva, concepto: 'x', suplido })
const reglas = { porSerie: { '*': '01' } } as never
const armar = (tipo: 'ingresos' | 'gastos', fs: FacturaParaLibro[], grupos: Grupo[], g: string) => armarLibro({
  tipo, facturas: fs, otros: [], puestos: new Map(fs.map((f) => [f.id, { grupo: g, actividadId: 'a1', quien: null }])), actividades: [ACT], reglas, grupos })

describe('LIB1 listados', () => {
  const ing = armar('ingresos', [fac('A1', '2026-02-10', 10000, 2100, 500), fac('A2', '2026-05-10', 20000, 4200)], GI, '01')
  const gas = armar('gastos', [fac('R1', '2026-02-11', 3000, 630)], GG, '10')
  it('libro de IVA: repercutido, soportado y por trimestre', () => {
    const l = libroIva(ing, gas)
    expect(l.repercutido).toBe(6300); expect(l.soportado).toBe(630); expect(l.diferencia).toBe(5670)
    expect(l.filas.map((f) => f.clase)).toEqual(['expedida', 'expedida', 'recibida'])
    expect(l.porTrimestre).toEqual([{ trimestre: 1, repercutido: 2100, soportado: 630 }, { trimestre: 2, repercutido: 4200, soportado: 0 }])
  })
  it('suplidos: solo las emitidas que los llevan', () => {
    const s = libroSuplidos(ing)
    expect(s.filas).toHaveLength(1); expect(s.total).toBe(500)
  })
  it('resultados cuadran con el computable de los libros (casillas 01 y 02 del 130)', () => {
    const r = cuentaResultados(ing, gas)
    expect(r.total).toEqual({ ingresos: ing.computable, gastos: gas.computable, rendimiento: ing.computable - gas.computable })
    expect(r.porTrimestre.reduce((s, q) => s + q.ingresos, 0)).toBe(ing.computable)
    expect(r.porTrimestre.reduce((s, q) => s + q.gastos, 0)).toBe(gas.computable)
  })
  it('resultados: la amortización de las fichas cuenta como gasto, por su trimestre (cuadre ERP10)', () => {
    const grupos: Grupo[] = [...GG, { codigo: '22', descripcion: 'AMORTIZACION', tipoOficial: 'Amortizacion', casilla130: '02', noComputa: false }]
    const amort = { origen: 'amortizacion', id: 'am1', fecha: '2026-12-31', numero: '', tercero: '', nif: '', actividadId: 'a1', grupo: '22', grupoDe: 'ficha', concepto: 'Amortización', base: 128700, iva: 0, retencion: 0, total: 128700 } as never
    const g2 = armarLibro({ tipo: 'gastos', facturas: [fac('R1', '2026-02-11', 3000, 630)], otros: [], puestos: new Map([['R1', { grupo: '10', actividadId: 'a1', quien: null }]]), actividades: [ACT], reglas, grupos, extras: [amort] })
    const r = cuentaResultados(ing, g2)
    expect(r.total.gastos).toBe(3000 + 128700)
    expect(r.porTrimestre.find((q) => q.trimestre === 4)?.gastos).toBe(128700)
    // La amortización no es un documento: no entra en el libro de I.V.A.
    expect(libroIva(ing, g2).filas.filter((f) => f.clase === 'recibida')).toHaveLength(1)
  })
  it('meses de actividad por inicio y fin', () => {
    expect(mesesDeActividad({ inicio: '2025-03-15', fin: null }, 2025)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(mesesDeActividad({ inicio: '2020-01-01', fin: '2026-02-10' }, 2026)).toEqual([1, 2])
    expect(mesesDeActividad({ inicio: '2027-01-01', fin: null }, 2026)).toEqual([])
    expect(textoMeses([1, 2, 3, 6])).toBe('ene–mar, jun'); expect(textoMeses([])).toBe('sin actividad')
  })
})
