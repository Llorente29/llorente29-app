// tests/unit/modules/conta/e4/libros.test.ts
//
// E4c (06/12) · Acumulados, Retenciones, Suplidos y E-/R-Facturas con las opciones de su ventana de ERP10 (capturas de
// Julio del 06/12), sin pantalla. Regla 31: con las opciones al abrir, las cifras son LAS DE SIEMPRE (se calculan aquí
// como las calculaban las pantallas de Libros de antes, no con un número a mano). Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { lineasDeLaHoja } from '@/modules/conta/nucleo/listado/arbol'
import { arbolAcumulados, arbolRetenciones, arbolSuplidos, mesesDe, mesesHasta, movimientoPorMes, terceroDe, type ApRetencion, type ApSuplido } from '@/modules/conta/nucleo/listado/arbolLibros'
import { arbolIvaCon, filtrarIva } from '@/modules/conta/nucleo/listado/arbolOpciones'
import { OPCIONES, valoresPorDefecto } from '@/modules/conta/nucleo/listado/opciones'
import { queDeLaAccion } from '@/modules/conta/nucleo/listado/rutas'
import { hojaDe } from '@/modules/conta/nucleo/listado/hoja'
import { indiceDelZip, nombresEnElZip } from '@/modules/conta/nucleo/listado/documentos'
import { extracto } from '@/modules/conta/lib/extractos'
import { trimestre, type AnotacionLibro } from '@/modules/conta/lib/libroRegistro'

const HOY = '2026-12-06'
const grupos = (q: keyof typeof OPCIONES) => OPCIONES[q].map((g) => g.titulo)
const nombres = (q: keyof typeof OPCIONES) => OPCIONES[q].flatMap((g) => g.opciones.map((o) => o.etiqueta))
const apagadas = (q: keyof typeof OPCIONES) => OPCIONES[q].flatMap((g) => g.opciones).filter((o) => o.aun).map((o) => o.etiqueta)
const c = (n: number) => Math.round(n * 100)

describe('E4c · las opciones, con los nombres y grupos de su ventana de ERP10', () => {
  it('Listado de acumulados mensuales: Nivel del listado, Tipo de listado, Mes (las fechas: el periodo contable y las subcuentas, arriba)', () => {
    expect(grupos('acumulados')).toEqual(['Datos del informe', 'Configuración del informe'])
    expect(nombres('acumulados')).toEqual(['Nivel del listado', 'Tipo de listado', 'Mes', 'Comparar', 'Columna de total', 'Ocultar cuentas en blanco', 'Título', 'Fecha listado'])
    const tipo = OPCIONES.acumulados[0].opciones.find((o) => o.id === 'tipoListado')!
    expect(tipo.elecciones![0].texto).toBe('Saldos acumulados')
    expect(valoresPorDefecto('acumulados', HOY)).toMatchObject({ mes: '12', tipoListado: 'acumulados', nivel: 'subcuenta', titulo: 'Listado de acumulados mensuales' })
  })
  it('Listado de retenciones: Datos del informe, Filtrado de datos y Configuración del informe; datos territoriales apagado', () => {
    expect(grupos('retenciones')).toEqual(['Datos del informe', 'Filtrado de datos', 'Configuración del informe'])
    expect(nombres('retenciones')).toEqual(['Tipo de movimientos', 'Ordenación', 'Tipo de retención', 'Subcuenta', 'Serie', 'Agrupar por subcuenta', 'Mostrar datos territoriales',
      'Título', 'Fecha listado', 'Totales por modelo y trimestre', 'Totales por clave del 190'])
    expect(apagadas('retenciones')).toEqual(['Mostrar datos territoriales'])
    const orden = OPCIONES.retenciones[0].opciones.find((o) => o.id === 'ordenacion')!
    expect(orden.elecciones!.map((e) => e.texto)).toContain('Serie.Documento')
  })
  it('Libro registro de suplidos: Tipo de movimientos (Expedidas), Ordenación, Subcuenta, Serie, Agrupar por subcuenta', () => {
    expect(grupos('suplidos')).toEqual(['Datos del informe', 'Filtrado de datos', 'Configuración del informe'])
    expect(nombres('suplidos')).toEqual(['Tipo de movimientos', 'Ordenación', 'Subcuenta', 'Serie', 'Agrupar por subcuenta', 'Título', 'Fecha listado'])
    expect(apagadas('suplidos')).toEqual([])
  })
  it('E-/R-Facturas: el libro de requerimientos (Tipo de libro registro fijo, Subcuenta, N.I.F., Gestión documental, Descarga de documentos)', () => {
    for (const q of ['emitidas', 'recibidas'] as const) {
      expect(grupos(q)).toEqual(['Datos del informe', 'Descarga de documentos', 'Configuración del informe'])
      expect(OPCIONES[q][0].opciones.map((o) => o.etiqueta)).toEqual(['Tipo de libro registro', 'Subcuenta', 'N.I.F.', 'Gestión documental'])
      expect(OPCIONES[q][0].opciones[0].fijo).toBe(true)
      expect(apagadas(q)).toEqual(['Ruta de descarga de documentos'])
      // Lo que ya hacían (del libro de I.V.A.) sigue, dicho como «Más de Sumied».
      expect(OPCIONES[q][2].opciones.filter((o) => o.id !== 'titulo' && o.id !== 'fechaListado').every((o) => o.mejora)).toBe(true)
    }
    expect(OPCIONES.emitidas[0].opciones[0].elecciones![0].texto).toBe('E. Facturas expedidas - IVA -')
    expect(OPCIONES.recibidas[0].opciones[0].elecciones![0].texto).toBe('R. Facturas recibidas - IVA -')
  })
  it('los botones de Libros abren el listado del molde', () => {
    expect(queDeLaAccion('acumulados')).toBe('acumulados')
    expect(queDeLaAccion('retenciones')).toBe('retenciones')
    expect(queDeLaAccion('suplidos')).toBe('suplidos')
  })
})

// ── Acumulados ────────────────────────────────────────────────────────────

const ap = (cuenta: string, fecha: string, debe: number, haber: number) => ({ cuenta, nombreCuenta: `Cuenta ${cuenta}`, fecha, debe, haber })
const MOVS = [
  ap('57200001', '2026-01-01', 1000, 0), ap('10000000', '2026-01-01', 0, 1000),
  ap('43000001', '2026-01-05', 605.5, 0), ap('70500000', '2026-01-05', 0, 605.5),
  ap('57200001', '2026-02-15', 605.5, 0), ap('43000001', '2026-02-15', 0, 605.5),
  ap('62800000', '2026-03-20', 120.1, 0), ap('57200001', '2026-03-20', 0, 120.1),
  ap('43000002', '2026-04-03', 50, 0), ap('43000002', '2026-04-04', 0, 50),
]
const MESES = mesesDe('2026-01-01', '2026-12-31')
const TODAS = { desde: '', hasta: '' }

/** Lo que calculaba la pantalla de Acumulados de siempre (SumasSaldos.tsx): Debe − Haber de cada mes, arrastrado. */
function acumuladosDeSiempre(ms: typeof MOVS, meses: string[]) {
  const m = new Map<string, Map<string, number>>()
  for (const x of ms) { const f = m.get(x.cuenta) ?? new Map(); const mes = x.fecha.slice(0, 7); f.set(mes, (f.get(mes) ?? 0) + Math.round(x.debe * 100) - Math.round(x.haber * 100)); m.set(x.cuenta, f) }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([code, f]) => { let acc = 0; return { code, saldos: meses.map((mes) => { acc += f.get(mes) ?? 0; return acc / 100 }) } })
}

describe('E4c · Acumulados: las cifras de siempre', () => {
  it('al abrir (Saldos acumulados, Mes 12): cada cuenta con el saldo al final de cada mes, el de la pantalla de antes', () => {
    const a = arbolAcumulados(MOVS, MESES, valoresPorDefecto('acumulados', HOY), TODAS, new Map(), null)
    const antes = acumuladosDeSiempre(MOVS, MESES)
    expect(a.raiz.map((id) => a.filas.get(id)!.celdas[0])).toEqual(antes.map((x) => x.code))
    for (const x of antes) {
      const f = a.filas.get(`a:${x.code}`)!
      expect(f.celdas.slice(2)).toEqual(x.saldos.map((s) => (s === 0 ? null : s)))
      expect(f.cuenta).toBe(x.code)
    }
    expect(a.columnas.map((k) => k.titulo).slice(0, 4)).toEqual(['Cuenta', 'Nombre', 'Ene 26', 'Feb 26'])
    // La 43000002 acaba a 0 pero tuvo movimientos: sale, como antes.
    expect(a.filas.has('a:43000002')).toBe(true)
    // Todas las cuentas: el total de cada mes es 0 (lo deudor y lo acreedor se compensan).
    expect(a.total.slice(2).every((x) => x === 0)).toBe(true)
  })
  it('«Ocultar cuentas en blanco» quita las que no tienen importe en ninguna columna y no cambia los totales', () => {
    const base = valoresPorDefecto('acumulados', HOY)
    expect(base.sinBlancas).toBe(false)
    const todas = arbolAcumulados(MOVS, MESES, base, TODAS, new Map(), null)
    const a = arbolAcumulados(MOVS, MESES, { ...base, sinBlancas: true }, TODAS, new Map(), null)
    // La 43000002 tiene apuntes que se compensan en el mes: toda su fila está en blanco. La 43000001, no (enero).
    expect(a.filas.has('a:43000002')).toBe(false)
    expect(a.filas.has('a:43000001')).toBe(true)
    expect(a.raiz.length).toBe(todas.raiz.length - 1)
    expect(a.total).toEqual(todas.total)
    // Con el año anterior, si ese año sí tuvo saldo, se queda.
    const ant = [ap('43000002', '2025-03-01', 10, 0)]
    const c2 = arbolAcumulados(MOVS, MESES, { ...base, sinBlancas: true, comparar: 'anio' }, TODAS, new Map(), { ms: ant, meses: mesesDe('2025-01-01', '2025-12-31') })
    expect(c2.filas.has('a:43000002')).toBe(true)
  })
  it('Mes 3: las columnas hasta marzo; Movimiento de cada mes, con su total', () => {
    const v = { ...valoresPorDefecto('acumulados', HOY), mes: '3', tipoListado: 'mes', conTotal: true }
    const a = arbolAcumulados(MOVS, MESES, v, TODAS, new Map(), null)
    expect(a.columnas.map((k) => k.titulo)).toEqual(['Cuenta', 'Nombre', 'Ene 26', 'Feb 26', 'Mar 26', 'Total'])
    expect(a.filas.get('a:57200001')!.celdas.slice(2)).toEqual([1000, 605.5, -120.1, 1485.4])
    // La 43000002 no se movió hasta abril: no sale hasta marzo.
    expect(a.filas.has('a:43000002')).toBe(false)
    expect(mesesHasta(MESES, 3)).toEqual(['2026-01', '2026-02', '2026-03'])
  })
  it('Nivel del listado «Grupo» y Subcuenta inicial/final', () => {
    const g = arbolAcumulados(MOVS, MESES, { ...valoresPorDefecto('acumulados', HOY), nivel: '1' }, TODAS, new Map([['4', 'Acreedores y deudores']]), null)
    expect(g.raiz.map((id) => g.filas.get(id)!.celdas[0])).toEqual(['1', '4', '5', '6', '7'])
    expect(g.filas.get('a:4')!.celdas[1]).toBe('Acreedores y deudores')
    expect(g.filas.get('a:4')!.cuenta).toBeUndefined()
    const r = arbolAcumulados(MOVS, MESES, valoresPorDefecto('acumulados', HOY), { desde: '43000001', hasta: '43000002' }, new Map(), null)
    expect(r.raiz).toEqual(['a:43000001', 'a:43000002'])
    expect(movimientoPorMes(MOVS, '3', TODAS).get('430')!.mov.get('2026-02')).toBe(-60550)
  })
  it('Con el año anterior: lo del mismo mes del año anterior y la diferencia; sin ejercicio anterior, lo dice', () => {
    const ant = MOVS.map((m) => ({ ...m, fecha: `2025${m.fecha.slice(4)}`, debe: m.debe / 2, haber: m.haber / 2 }))
    const v = { ...valoresPorDefecto('acumulados', HOY), comparar: 'anio', mes: '6' }
    const a = arbolAcumulados(MOVS, MESES, v, TODAS, new Map(), { ms: ant, meses: mesesDe('2025-01-01', '2025-12-31') })
    expect(a.columnas.map((k) => k.titulo).slice(-4)).toEqual(['Saldo junio 2026', 'Saldo junio 2025', 'Diferencia €', '%'])
    expect(a.filas.get('a:57200001')!.celdas.slice(-4)).toEqual([1485.4, 742.7, 742.7, 100])
    const sin = arbolAcumulados(MOVS, MESES, v, TODAS, new Map(), null)
    expect(sin.columnas.map((k) => k.titulo)).toContain('(sin ejercicio)')
    expect(sin.filas.get('a:57200001')!.celdas.slice(-3)).toEqual([null, null, null])
    expect(sin.avisos[0]).toMatch(/no hay con qué comparar/)
  })
})

// ── Retenciones ───────────────────────────────────────────────────────────

const RET: ApRetencion[] = [
  { entryId: 'e1', fecha: '2026-01-10', modelo: '115', base: 800, importe: 152, cuenta: '47510000', concepto: 'Alquiler enero', serie: 1, numero: 12, documento: 'A-1', tipoId: 't115' },
  { entryId: 'e2', fecha: '2026-02-10', modelo: '115', base: 800, importe: 152, cuenta: '47510000', concepto: 'Alquiler febrero', serie: 1, numero: 30, documento: 'A-2', tipoId: 't115' },
  { entryId: 'e3', fecha: '2026-02-20', modelo: '111', base: 300, importe: 45, cuenta: '47510000', concepto: 'Asesoría', serie: 2, numero: 4, documento: 'F-77', tipoId: 'tpro' },
  { entryId: 'e4', fecha: '2026-04-28', modelo: '111', base: 1500, importe: 210.33, cuenta: '47510000', concepto: 'Nómina abril', serie: 1, numero: 90, documento: null, tipoId: null },
  { entryId: 'e5', fecha: '2026-05-02', modelo: '111', base: 1000, importe: 150, cuenta: '47300000', concepto: 'Nos retiene un cliente', serie: 4, numero: 2, documento: 'V-9', tipoId: 'tpro' },
]
const TERCEROS = new Map([['e1', { cuenta: '41000001', nombre: 'Casero Ejemplo' }], ['e2', { cuenta: '41000001', nombre: 'Casero Ejemplo' }], ['e3', { cuenta: '41000002', nombre: 'Asesoría Ejemplo' }],
  ['e4', { cuenta: '46500001', nombre: 'Trabajador Ejemplo' }], ['e5', { cuenta: '43000001', nombre: 'Cliente Ejemplo' }]])
const TIPOS = new Map([['t115', { nombre: 'Arrendamiento de inmuebles urbanos', clave: 'A', subclave: null }], ['tpro', { nombre: 'Profesionales', clave: 'G', subclave: '01' }]])

describe('E4c · Retenciones: las cifras de siempre', () => {
  it('al abrir: todos los apuntes, su base y lo retenido; los totales por modelo y trimestre, los de la pantalla de antes', () => {
    const a = arbolRetenciones(RET, TERCEROS, TIPOS, valoresPorDefecto('retenciones', HOY))
    expect(a.cuantas).toBe(5)
    expect(a.total.slice(-2)).toEqual([RET.reduce((x, r) => x + c(r.base), 0) / 100, RET.reduce((x, r) => x + c(r.importe), 0) / 100])
    // Lo que agrupaba la pantalla de Retenciones de siempre (OtrosLibros.tsx), modelo · trimestre.
    const deSiempre = new Map<string, { base: number; importe: number; apuntes: number }>()
    for (const r of RET) { const k = `${r.modelo}·${trimestre(r.fecha)}`; const g = deSiempre.get(k) ?? { base: 0, importe: 0, apuntes: 0 }; g.base = (c(g.base) + c(r.base)) / 100; g.importe = (c(g.importe) + c(r.importe)) / 100; g.apuntes++; deSiempre.set(k, g) }
    const res = a.filas.get('res:modelo')!
    expect(res.hijos.length).toBe(deSiempre.size)
    for (const h of res.hijos) {
      const f = a.filas.get(h)!
      const [, modelo, t] = h.split(':').slice(1)
      const g = deSiempre.get(`${modelo}·${t}`)!
      expect(f.celdas.slice(-2)).toEqual([g.base, g.importe])
    }
    const fila = a.filas.get('r:0')!
    expect(fila.celdas).toEqual(['10/01/2026', '1/12', 'A-1', '41000001', 'Casero Ejemplo', '115 · alquileres', 800, 152])
    expect(fila.entryId).toBe('e1')
  })
  it('Tipo de movimientos: recibidas (lo que retienes) o expedidas (lo que te retienen)', () => {
    const v = valoresPorDefecto('retenciones', HOY)
    expect(arbolRetenciones(RET, TERCEROS, TIPOS, { ...v, tipoMovimientos: 'recibidas' }).cuantas).toBe(4)
    const exp = arbolRetenciones(RET, TERCEROS, TIPOS, { ...v, tipoMovimientos: 'expedidas' })
    expect(exp.cuantas).toBe(1)
    expect(exp.avisos[0]).toMatch(/1 de 5/)
  })
  it('Tipo de retención, Subcuenta, Serie y Ordenación Serie.Documento', () => {
    const v = valoresPorDefecto('retenciones', HOY)
    expect(arbolRetenciones(RET, TERCEROS, TIPOS, { ...v, tipoRetencion: '115' }).cuantas).toBe(2)
    expect(arbolRetenciones(RET, TERCEROS, TIPOS, { ...v, subcuenta: '410' }).cuantas).toBe(3)
    expect(arbolRetenciones(RET, TERCEROS, TIPOS, { ...v, serie: '2' }).cuantas).toBe(1)
    const o = arbolRetenciones(RET, TERCEROS, TIPOS, { ...v, ordenacion: 'documento', porModelo: false })
    expect(o.raiz.map((id) => o.filas.get(id)!.entryId)).toEqual(['e4', 'e1', 'e2', 'e3', 'e5'])
  })
  it('Agrupar por subcuenta: cada tercero con su suma (y la suma de todos, la misma)', () => {
    const a = arbolRetenciones(RET, TERCEROS, TIPOS, { ...valoresPorDefecto('retenciones', HOY), agrupar: true, porModelo: false })
    expect(a.raiz).toEqual(['g:41000001', 'g:41000002', 'g:43000001', 'g:46500001'])
    expect(a.filas.get('g:41000001')!.celdas.slice(-2)).toEqual([1600, 304])
    expect(a.filas.get('g:41000001')!.hijos.length).toBe(2)
    expect(a.total).toEqual(arbolRetenciones(RET, TERCEROS, TIPOS, valoresPorDefecto('retenciones', HOY)).total)
  })
  it('Totales por clave del 190 (y del 180), con lo apuntado sin tipo aparte', () => {
    const a = arbolRetenciones(RET, TERCEROS, TIPOS, { ...valoresPorDefecto('retenciones', HOY), porClave: true })
    const textos = a.filas.get('res:clave')!.hijos.map((h) => String(a.filas.get(h)!.celdas[0]))
    expect(textos).toEqual([
      '190 · Clave G.01 · Profesionales · 2 apuntes',
      '190 · Sin clave (apuntada sin tipo de retención) · 1 apunte',
      '180 · Clave A · Arrendamiento de inmuebles urbanos · 2 apuntes',
    ])
    const g = a.filas.get(a.filas.get('res:clave')!.hijos[0])!
    expect(g.celdas.slice(-2)).toEqual([1300, 195])
  })
  it('el tercero de un asiento: su línea de proveedor, acreedor, trabajador o cliente (no los anticipos)', () => {
    expect(terceroDe([{ cuenta: '62100000', nombre: 'Arrendamientos' }, { cuenta: '47510000', nombre: 'HP retenciones' }, { cuenta: '41000001', nombre: 'Casero' }])).toEqual({ cuenta: '41000001', nombre: 'Casero' })
    expect(terceroDe([{ cuenta: '40700001', nombre: 'Anticipo' }, { cuenta: '57200001', nombre: 'Banco' }])).toBeNull()
  })
  it('la hoja: los apuntes, los totales en negrita al final', () => {
    const a = arbolRetenciones(RET, TERCEROS, TIPOS, valoresPorDefecto('retenciones', HOY))
    const lineas = lineasDeLaHoja(a, 'retenciones')
    expect(lineas.filter((l) => l.clase === 'linea').length).toBe(5)
    // El texto del grupo, en la columna de texto más ancha de la hoja (Nombre), no en la estrecha de la fecha.
    expect(lineas.find((l) => l.clase === 'cabecera')!.celdas[4]).toBe('Totales por modelo y trimestre')
    expect(lineas.filter((l) => l.clase === 'suma').every((l) => typeof l.celdas[7] === 'number')).toBe(true)
    const h = hojaDe(a, 'retenciones', { empresa: 'Empresa', nif: null, subtitulo: '', hoy: HOY }, { titulo: 'Listado de retenciones' })
    expect(h.titulo).toBe('Listado de retenciones')
    expect(h.columnas.length).toBe(8)
  })
})

// ── Suplidos ──────────────────────────────────────────────────────────────

const sup = (entryId: string, cuenta: string, fecha: string, debe: number, haber: number, serie = 1, numero = 1, documento: string | null = null): ApSuplido =>
  ({ entryId, cuenta, nombreCuenta: `Suplidos ${cuenta}`, fecha, debe, haber, localId: null, marcaId: null, comun: true, concepto: `Suplido ${entryId}`, serie, numero, documento })
const SUP: ApSuplido[] = [
  sup('s0', '55500001', '2026-01-02', 40, 0), sup('s1', '55500001', '2026-03-03', 120, 0, 1, 5, 'T-3'), sup('s2', '55500001', '2026-03-10', 0, 120, 4, 2, 'V-1'),
  sup('s3', '55500002', '2026-04-01', 33.33, 0, 1, 8, 'T-9'),
]
const CUENTAS_SUP = [{ code: '55500001', name: 'Suplidos clientes' }, { code: '55500002', name: 'Suplidos tasas' }]

describe('E4c · Suplidos: las cifras de siempre', () => {
  it('al abrir (agrupado por subcuenta): el extracto de cada cuenta de suplidos, el de la pantalla de antes', () => {
    const a = arbolSuplidos(CUENTAS_SUP, SUP, new Map(), '2026-03-01', '2026-12-31', valoresPorDefecto('suplidos', HOY))
    for (const cu of CUENTAS_SUP) {
      const x = extracto(SUP.filter((m) => m.cuenta === cu.code), { desde: '2026-03-01', hasta: '2026-12-31' })
      const f = a.filas.get(`c:${cu.code}`)!
      expect(f.celdas.slice(-3)).toEqual([x.debe, x.haber, x.final])
      const movs = f.hijos.map((h) => a.filas.get(h)!).filter((h) => h.clase === 'movimiento')
      expect(movs.map((m) => m.celdas[6])).toEqual(x.filas.map((m) => m.saldo))
    }
    // La 55500001 trae 40 de antes del 01/03: su saldo inicial.
    expect(a.filas.get('c:55500001:ini')!.celdas[6]).toBe(40)
    expect(a.cuantas).toBe(3)
  })
  it('Tipo de movimientos (por el libro de IVA del asiento), Subcuenta y sin agrupar', () => {
    const libroDe = new Map<string, 'expedidas' | 'recibidas'>([['s2', 'expedidas'], ['s1', 'recibidas']])
    const v = valoresPorDefecto('suplidos', HOY)
    const exp = arbolSuplidos(CUENTAS_SUP, SUP, libroDe, '2026-01-01', '2026-12-31', { ...v, tipoMovimientos: 'expedidas' })
    expect(exp.cuantas).toBe(1)
    expect(arbolSuplidos(CUENTAS_SUP, SUP, libroDe, '2026-01-01', '2026-12-31', { ...v, subcuenta: '55500002' }).raiz).toEqual(['c:55500002'])
    const plano = arbolSuplidos(CUENTAS_SUP, SUP, libroDe, '2026-01-01', '2026-12-31', { ...v, agrupar: false })
    expect(plano.raiz.length).toBe(4)
    expect(plano.filas.get('m:0')!.celdas[3]).toBe('55500001 · Suplido s0')
    expect(plano.total.slice(4, 6)).toEqual([193.33, 120])
  })
  it('sin cuentas de suplidos, lo dice', () => {
    expect(arbolSuplidos([], [], new Map(), '2026-01-01', '2026-12-31', valoresPorDefecto('suplidos', HOY)).avisos[0]).toMatch(/No hay cuentas de suplidos/)
  })
})

// ── E-/R-Facturas: Subcuenta, Gestión documental y la Descarga de documentos ──

const anot = (id: string, fecha: string, numero: string, nif: string, nombre: string, base: number): AnotacionLibro => ({
  id, entryId: `as-${id}`, book: 'received', invoiceType: 'F1', series: null, number: numero, numberTo: null, documentsCount: 1, issueDate: fecha, operationDate: null, receivedDate: null,
  receivedNumber: null, partyId: null, counterpartTaxId: nif, counterpartIdType: null, counterpartCountry: null, counterpartName: nombre, operationKey: '01', qualification: 'S1',
  exemptCause: null, taxBase: base, taxRate: 21, taxAmount: Math.round(base * 21) / 100, surchargeRate: null, surchargeAmount: null, total: Math.round(base * 121) / 100,
  deductibleAmount: null, deductibleLater: false, reverseCharge: false, investmentGood: false, withholdingRate: null, withholdingAmount: null, activityCode: null, activityType: null,
  activityIae: null, correctsRef: null, sourceType: 'supplier_invoice', sourceId: `si-${id}`, voidedAt: null,
} as AnotacionLibro)
const FACTS = [anot('1', '2026-10-02', 'F-10', 'B11111111', 'Proveedor Uno', 100), anot('2', '2026-10-15', 'F-11', 'B22222222', 'Proveedor Dos', 200), anot('3', '2026-11-03', 'F-12', 'B11111111', 'Proveedor Uno', 50)]

describe('E4c · E-/R-Facturas como el libro de requerimientos', () => {
  const v = valoresPorDefecto('recibidas', HOY)
  it('Subcuenta: solo las de los asientos que tocan esa cuenta; sin ella, el libro de siempre', () => {
    expect(filtrarIva(FACTS, v, new Set(['as-1', 'as-3'])).map((a) => a.id)).toEqual(['1', '3'])
    expect(arbolIvaCon(FACTS, 'received', null, undefined, v)).toEqual(arbolIvaCon(FACTS, 'received', null, undefined, v, null, null))
    const a = arbolIvaCon(FACTS, 'received', null, undefined, v, new Set(['as-2']))
    expect([...a.filas.values()].filter((f) => f.clase === 'factura').length).toBe(1)
  })
  it('Gestión documental: una columna «Documento» (Sí / No) al final', () => {
    const a = arbolIvaCon(FACTS, 'received', null, undefined, { ...v, gestionDocumental: true }, null, new Set(['as-1']))
    expect(a.columnas.at(-1)!.titulo).toBe('Documento')
    const facturas = [...a.filas.values()].filter((f) => f.clase === 'factura')
    expect(facturas.map((f) => f.celdas.at(-1))).toEqual(['Sí', 'No', 'No'])
    expect(a.anchos!.length).toBe(a.columnas.length)
    const h = hojaDe(a, 'recibidas', { empresa: 'E', nif: null, subtitulo: '', hoy: HOY })
    expect(h.columnas.at(-1)!.titulo).toBe('Documento')
  })
  it('la Descarga de documentos: nombres únicos y un índice con las que no tienen documento', () => {
    const docs = new Map([['as-1', { ruta: 'x/f10.pdf', cubo: 'proveedor' as const, nombre: 'F-10' }], ['as-3', { ruta: 'x/f12.jpg', cubo: 'proveedor' as const, nombre: 'F-12' }]])
    const con = FACTS.filter((a) => docs.has(a.entryId))
    expect(nombresEnElZip(con, docs)).toEqual(['2026-10-02 F-10 Proveedor Uno.pdf', '2026-11-03 F-12 Proveedor Uno.jpg'])
    const i = indiceDelZip('R-Facturas recibidas', '2026-10-01', '2026-12-31', FACTS, 2, 2, [FACTS[1]], [])
    expect(i).toMatch(/Facturas en el listado: 3\. Con documento guardado en Sumied: 2\. Dentro del ZIP: 2\./)
    expect(i).toMatch(/15\/10\/2026\tF-11\tB22222222\tProveedor Dos/)
  })
})
