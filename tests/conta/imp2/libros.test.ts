// tests/conta/imp2/libros.test.ts
//
// IMP2 · Los libros de estimación del .zip de ERP10 en la forma del REC1, la comprobación fichero contra Sumied y el
// inventario de tablas. Tablas INVENTADAS con la forma medida en la muestra SDMEST del 05/12 (columnas de ERP10); la muestra
// de verdad no va al repositorio (T11). Nombres y N.I.F. a la vista inventados.

import { describe, expect, it } from 'vitest'
import { comprobar, epigrafeCifras, euros, fraseComprobacion, librosDelFichero, type DocSumied } from '../../../supabase/functions/_shared/erp10Libros'
import { clasificarPorColumnas, explicarTablas, INVENTARIO_CONTABILIDAD, INVENTARIO_ESTIMACION } from '../../../supabase/functions/_shared/erp10Inventario'

const TABLAS: Record<string, Record<string, unknown>[]> = {
  '002': [
    { EMP: 1, COD: 1, NOM: '', EPI: '887', TIP: 1, FECINI: 0, FECFIN: 0, GRUING: '01', GRUGAS: '01' },
    { EMP: 1, COD: 2, NOM: 'SERVICIOS DE EJEMPLO', EPI: '849.5', TIP: 1, FECINI: 20230101, FECFIN: 0 },
  ],
  '112': [{ EMP: 1, COD: 1, NOM: 'GESTORIA DE EJEMPLO SL', NIF: 'B00000001' }, { EMP: 1, COD: 2, NOM: 'MUTUA DE EJEMPLO', NIF: 'G00000002' }],
  '111': [{ EMP: 1, COD: 1, NOM: 'CLIENTE DE EJEMPLO SA', NIF: 'A00000003' }],
  '010': [
    // Como la muestra: NOM y CIF vacíos (el proveedor sale de PRO → 112), un solo tipo, con y sin retención.
    { ANO: 2023, EMP: 1, ACT: 1, NUM: 1, FEC: 20230322, PRO: 1, NOM: '', CIF: '', NUMFAC: 'F-1', BAS1: 40, IVA1: 21, CUO1: 8.4, TOT: 48.4, GAS: '14', IMPG1: 40 },
    { ANO: 2023, EMP: 1, ACT: 1, NUM: 4, FEC: 20230524, PRO: 1, NUMFAC: 'F-2', BAS1: 50, IVA1: 21, CUO1: 10.5, BASRET: 50, PORRET: 15, CUORET: 7.5, TOT: 53, GAS: '14', IMPG1: 50 },
    // Repartida en dos grupos (GRP1): entra con sus dos grupos.
    { ANO: 2024, EMP: 1, ACT: 2, NUM: 1, FEC: 20240112, PRO: 1, NUMFAC: 'F-3', BAS1: 100, IVA1: 21, CUO1: 21, TOT: 121, GAS: '14', IMPG1: 60, GAS2: '15', IMPG2: 40 },
    // Un quinto tipo de I.V.A. (el fichero llega a 8; la API, a 4).
    { ANO: 2024, EMP: 1, ACT: 2, NUM: 2, FEC: 20240401, PRO: 1, NUMFAC: 'F-4', BAS1: 10, IVA1: 21, CUO1: 2.1, BAS5: 10, IVA5: 10, CUO5: 1, TOT: 23.1, GAS: '14', IMPG1: 20 },
  ],
  '019': [
    { ANO: 2023, EMP: 1, ACT: 1, NUM: 2, TIPGAS: '08', IMP: 85.71, FEC: 20230428, PRO: 2, FECPAG: 20230428, IMP1: 50, TIPGA2: '17', IMP2: 35.71 },
    { ANO: 2024, EMP: 1, ACT: 1, NUM: 1, TIPGAS: '08', IMP: 34.66, FEC: 20240112, PRO: 2, IMP1: 34.66 },
  ],
  '009': [{ ANO: 2024, EMP: 1, ACT: 2, NUM: 1, FEC: 20240215, CLI: 1, NUMFAC: 'A-1', BAS1: 200, IVA1: 21, CUO1: 42, BASRET: 200, PORRET: 15, CUORET: 30, TOT: 212, ING: '01', IMPI1: 150, ING2: '07', IMPI2: 50, CON1: 'SERVICIOS' }],
  '024': [{ ANO: 2024, EMP: 1, ACT: 2, NUM: 1, TIPING: '03', IMP: 300, FEC: 20240301, CON: 'SUBVENCIÓN', IMP1: 300 }],
  // Como la muestra: un pago de tipo 4 que es del otro gasto 2024/1/1 (sin fecha de pago en la 019).
  '040': [{ TIP: 4, ANO: 2024, EMP: 1, ACT: 1, NUM: 1, PAG: 1, FECPAG: 20240131, IMPPAG: 34.66 }, { TIP: 2, ANO: 2024, EMP: 1, ACT: 2, NUM: 1, FECPAG: 20240201, IMPPAG: 10 }],
}
const t = (n: string) => TABLAS[n] ?? []

describe('IMP2 · los libros del fichero', () => {
  const l = librosDelFichero(t)

  it('las actividades: número, sección por el tipo y epígrafe en cifras, como Sumied', () => {
    expect(l.actividades.map((a) => [a.numero, a.seccion, a.epigrafe, a.inicio])).toEqual([[1, '1', '887', null], [2, '1', '8495', '2023-01-01']])
    expect(epigrafeCifras('722.0')).toBe('722')
  })

  it('las recibidas por recibidaCorta del REC1: proveedor de la 112, retención, el quinto tipo añadido y la repartida con sus grupos', () => {
    expect(l.recibidas.map((r) => [r.ejercicio, r.actividad, r.numero, r.proveedor, r.nif, r.grupo, r.total])).toEqual([
      [2023, 1, 1, 'GESTORIA DE EJEMPLO SL', 'B00000001', '14', 48.4], [2023, 1, 4, 'GESTORIA DE EJEMPLO SL', 'B00000001', '14', 53],
      [2024, 2, 1, 'GESTORIA DE EJEMPLO SL', 'B00000001', '14', 121], [2024, 2, 2, 'GESTORIA DE EJEMPLO SL', 'B00000001', '14', 23.1]])
    expect(l.recibidas[1].retencion).toEqual({ base: 50, pct: 15, cuota: 7.5 })
    expect(l.recibidas[3].tramos).toEqual([{ base: 10, pct: 21, cuota: 2.1 }, { base: 10, pct: 10, cuota: 1 }])
    // GRP1 · Repartida: entra con sus dos grupos, y nada queda fuera esperando.
    expect(l.recibidas[2].grupos).toEqual([{ grupo: '14', importe: 60 }, { grupo: '15', importe: 40 }])
    expect(l.recibidas[0].grupos).toBeUndefined()
    expect(l.fuera).toEqual([])
  })

  it('los otros gastos (el repartido, con sus líneas), con el pago de tipo 4 de la 040; el de otro tipo no se aplica y se cuenta', () => {
    expect(l.otrosGastos.map((o) => [o.numero, o.grupo, o.importe, o.pagada, o.proveedor])).toEqual([[2, '08', 85.71, '2023-04-28', 'MUTUA DE EJEMPLO'], [1, '08', 34.66, '2024-01-31', 'MUTUA DE EJEMPLO']])
    expect(l.otrosGastos[0].lineas).toEqual([{ grupo: '08', importe: 50 }, { grupo: '17', importe: 35.71 }])
    expect(l.otrosGastos[1].lineas).toBeUndefined()
    expect(l.pagos).toEqual({ aplicados: 1, sinAplicar: { '2': 1 } })
  })

  it('las emitidas y los otros ingresos', () => {
    expect(l.emitidas).toHaveLength(1)
    expect(l.emitidas[0]).toMatchObject({ cliente: 'CLIENTE DE EJEMPLO SA', nif: 'A00000003', factura: 'A-1', grupo: '01', total: 212, retencion: { pct: 15, cuota: 30 },
      grupos: [{ grupo: '01', importe: 150 }, { grupo: '07', importe: 50 }] })
    expect(l.otrosIngresos.map((o) => [o.grupo, o.importe, o.concepto])).toEqual([['03', 300, 'SUBVENCIÓN']])
    expect(l.documentos).toHaveLength(4 + 2 + 1 + 1)
  })
})

describe('IMP2 · la comprobación, documento a documento', () => {
  const l = librosDelFichero(t)
  const enSumied: DocSumied[] = [
    ...l.recibidas.map((r) => ({ tipo: 'recibida' as const, ejercicio: r.ejercicio, actividad: r.actividad, numero: r.numero, fecha: r.fecha, total: r.total ?? 0 })),
    ...l.otrosGastos.map((o) => ({ tipo: 'otro_gasto' as const, ejercicio: o.ejercicio, actividad: o.actividad, numero: o.numero, fecha: o.fecha, total: o.importe ?? 0 })),
    ...l.emitidas.map((e) => ({ tipo: 'emitida' as const, ejercicio: e.ejercicio, actividad: e.actividad, numero: e.numero, fecha: e.fecha, total: e.total ?? 0 })),
  ]

  it('lo que falta sale con su porqué (por el aviso de la base) y no cuadra; la repartida ya no falta (GRP1)', () => {
    const c = comprobar(l.documentos, enSumied, l.fuera, ['Otro ingreso n.º 1 del 2024 (actividad 2): el grupo de ingresos «03» no existe; no entra.'])
    expect(c.cuadra).toBe(false)
    const r24 = c.lineas.find((x) => x.libro === 'recibida' && x.ejercicio === 2024 && x.trimestre === 1)!
    expect(r24.faltan).toEqual([])
    expect(c.lineas.find((x) => x.libro === 'otro_ingreso')!.faltan[0].porque).toBe('el grupo de ingresos «03» no existe; no entra')
    expect(fraseComprobacion(c)).toBe('Importada con diferencias: 1 emitida · 212,00 €, igual que en ERP10 · 0 otros ingresos de 1 · 0,00 € de 300,00 € · 4 recibidas · 245,50 €, igual que en ERP10 · 2 otros gastos · 120,37 €, igual que en ERP10.')
  })

  it('con todo en Sumied y el mismo total, cuadra; un total distinto se dice', () => {
    const todo: DocSumied[] = l.documentos.map((d) => ({ tipo: d.libro, ejercicio: d.ejercicio, actividad: d.actividad, numero: d.numero, fecha: d.fecha, total: d.total }))
    expect(comprobar(l.documentos, todo, [], []).cuadra).toBe(true)
    todo[0] = { ...todo[0], total: 48.39 }
    const c = comprobar(l.documentos, todo, [], [])
    expect(c.cuadra).toBe(false)
    expect(c.lineas.find((x) => x.libro === 'recibida' && x.ejercicio === 2023 && x.trimestre === 1)!.distintos[0]).toEqual({ numero: 'n.º 1 del 2023, actividad 1', fichero: 48.4, sumied: 48.39 })
  })

  it('lo que no está y nadie explica, nunca se calla', () => {
    const c = comprobar(l.documentos, [], [], [])
    expect(c.lineas.every((x) => x.faltan.every((f) => f.porque))).toBe(true)
    expect(c.lineas.find((x) => x.libro === 'emitida')!.faltan[0].porque).toBe('no está en Sumied y no se sabe por qué')
    expect(euros(1234.5)).toBe('1.234,50')
  })
})

describe('IMP2 · el inventario de tablas', () => {
  it('cada tabla con filas de la muestra SDMEST está clasificada (ninguna sin explicar)', () => {
    for (const n of ['001', '002', '004', '005', '006', '010', '019', '027', '040', '112', '699']) expect(INVENTARIO_ESTIMACION[n], n).toBeDefined()
  })
  it('cada tabla con filas de la muestra SDMCON está clasificada', () => {
    for (const n of ['004', '009', '012', '019', '020', '033', '049', '067', '401', '411', '412', '413', '415', '449', '527', '699']) expect(INVENTARIO_CONTABILIDAD[n], n).toBeDefined()
  })
  it('un modelo se reconoce por sus columnas; lo desconocido sale «sin clasificar», en rojo', () => {
    expect(clasificarPorColumnas(['ANO', 'PER', 'CAS1', 'CAS2'])?.estado).toBe('declaracion')
    const x = explicarTablas('E00001', 'estimacion', [
      { nombre: 'E00001010', filas: 3, columnas: [] }, { nombre: 'E00001023', filas: 1, columnas: [] }, { nombre: 'E00001777', filas: 2, columnas: ['A'] }, { nombre: 'E00001009', filas: 0, columnas: [] },
    ])
    expect(x.map((y) => [y.tabla, y.estado, y.rojo])).toEqual([['010', 'trae_imp2', false], ['023', 'no', true], ['777', 'sin_clasificar', true]])
  })
})
