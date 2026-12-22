// tests/unit/modules/conta/estimacion/listados.test.ts · LIB1: libro de I.V.A., suplidos, resultados y meses (datos inventados, T11).
import { describe, expect, it } from 'vitest'
import { armarLibro, type ActividadLibro, type FacturaParaLibro, type Grupo } from '@/modules/conta/estimacion/libro'
import { cuentaResultados, cuentaResultadosMensual, libroIva, libroSuplidos, mesesDeActividad, textoMeses } from '@/modules/conta/estimacion/listados'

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
  it('libro de IVA como ERP10: total = base + cuota, anuladas fuera y autofacturas también en expedidas', () => {
    const i2 = armar('ingresos', [fac('A1', '2026-02-10', 10000, 2100), fac('Z0', '2026-02-12', 0, 0)], GI, '01')
    const auto = { ...fac('U1', '2026-03-01', 1000, 210), nif: 'IE6388047V', total: 1000 }
    const g2 = armar('gastos', [fac('R1', '2026-02-11', 3000, 630), auto], GG, '10')
    const l = libroIva(i2, g2)
    expect(l.filas.filter((f) => f.clase === 'expedida').map((f) => f.numero)).toEqual(['A1', 'U1'])
    expect(l.repercutido).toBe(2100 + 210); expect(l.soportado).toBe(630 + 210)
    expect(l.filas.every((f) => f.total === f.base + f.iva)).toBe(true)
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
  it('resultados mensual: los suplidos van a «Otros ingresos» (07) como ERP10, sin cambiar el total', () => {
    const g07: Grupo[] = [...GI, { codigo: '07', descripcion: 'OTROS INGRESOS', tipoOficial: 'Ingresos', casilla130: '01', noComputa: false }]
    const i2 = armar('ingresos', [fac('A1', '2026-02-10', 10000, 2100, 500)], g07, '01')
    const r = cuentaResultadosMensual(i2, armar('gastos', [], GG, '10'), g07, GG)
    const lin = (c: string) => r.ingresos.find((l) => l.codigo === c)!
    expect(lin('01').meses[1]).toBe(10000); expect(lin('07').meses[1]).toBe(500)
    expect(r.totalIngresos.total).toBe(i2.computable)
  })
  it('meses de actividad por inicio y fin', () => {
    expect(mesesDeActividad({ inicio: '2025-03-15', fin: null }, 2025)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(mesesDeActividad({ inicio: '2020-01-01', fin: '2026-02-10' }, 2026)).toEqual([1, 2])
    expect(mesesDeActividad({ inicio: '2027-01-01', fin: null }, 2026)).toEqual([])
    expect(textoMeses([1, 2, 3, 6])).toBe('ene–mar, jun'); expect(textoMeses([])).toBe('sin actividad')
  })

  it('resultados con detalle: un concepto por línea, doce meses, amortización en sus tres meses y existencias el 31/12 (como ERP10)', () => {
    const gI: Grupo[] = [...GI, { codigo: '09', descripcion: 'VAR', tipoOficial: 'Variación de existencias', casilla130: '01', noComputa: false }]
    const gG: Grupo[] = [...GG, { codigo: '22', descripcion: 'AM', tipoOficial: 'Dotación amortización inmovilizado material', casilla130: '02', noComputa: false },
      { codigo: '02', descripcion: 'VE', tipoOficial: 'Variación de existencias', casilla130: '02', noComputa: false }, { codigo: '19', descripcion: 'IVA', tipoOficial: 'IVA soportado', casilla130: null, noComputa: true },
      { codigo: '29', descripcion: 'BIEN', tipoOficial: 'Compras de bienes de inversión', casilla130: null, noComputa: false }]
    const ex = (grupo: string, fecha: string, base: number, origen: string) => ({ origen, id: `${grupo}${fecha}`, fecha, numero: '—', tercero: '', nif: '', actividadId: 'a1', grupo, grupoDe: 'x', concepto: 'x', base, iva: 0, retencion: 0, total: base }) as never
    const i2 = armarLibro({ tipo: 'ingresos', facturas: [fac('A1', '2026-02-10', 10000, 2100, 500)], otros: [], puestos: new Map([['A1', { grupo: '01', actividadId: 'a1', quien: null }]]), actividades: [ACT], reglas, grupos: gI, extras: [ex('09', '2026-12-31', 700, 'existencias')] })
    const g2 = armarLibro({ tipo: 'gastos', facturas: [fac('R1', '2026-02-11', 3000, 630)], otros: [], puestos: new Map([['R1', { grupo: '10', actividadId: 'a1', quien: null }]]), actividades: [ACT], reglas, grupos: gG,
      extras: [ex('22', '2026-12-31', 1365, 'amortizacion'), ex('22', '2026-03-31', 1000, 'amortizacion'), ex('02', '2026-12-31', 200, 'existencias')] })
    const r = cuentaResultadosMensual(i2, g2, gI, gG)
    const lin = (ls: typeof r.gastos, c: string) => ls.find((l) => l.codigo === c)!
    expect(r.ingresos.map((l) => l.codigo)).toEqual(['01', '06', '09'])
    expect(lin(r.ingresos, '01').meses[1]).toBe(10500); expect(lin(r.ingresos, '09').meses[11]).toBe(700)
    expect(lin(r.gastos, '22').meses).toEqual([333, 333, 334, 0, 0, 0, 0, 0, 0, 455, 455, 455])
    expect(lin(r.gastos, '02').meses[11]).toBe(200)
    expect(r.gastos.some((l) => l.codigo === '29')).toBe(false)
    expect(lin(r.gastos, '19').total).toBe(0)
    expect(r.totalIngresos.total).toBe(11200); expect(r.totalGastos.total).toBe(3000 + 1365 + 1000 + 200)
    expect(r.rendimiento.total).toBe(11200 - 5565); expect(r.sinClasificar).toEqual([])
    // Sin pérdida frente al cálculo por trimestres (regla 31).
    expect(r.totalGastos.total).toBe(g2.computable); expect(r.totalIngresos.total).toBe(i2.computable)
  })
})
