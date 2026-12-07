// tests/unit/modules/conta/e4/opciones.test.ts
//
// E4 (06/12) · Las opciones de ERP10 en cada listado y las comparativas que pidió Julio, sin pantalla. Regla 31: con las
// opciones de siempre, cada árbol es EL MISMO que el de antes (se compara con la función de antes, no con un número a
// mano); lo nuevo, contra lo que calcula la función de hoy por su lado. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { arbolIva, arbolMayor, arbolSumas, abrirHasta, lineasDeLaHoja, visibles } from '@/modules/conta/nucleo/listado/arbol'
import {
  arbolDetallado, arbolDiarioCon, arbolEstado, arbolIvaCon, arbolMayorCon, arbolSumasComparado, arbolSumasCon, nivelesDe, ocultar, sumasDeSiempre,
} from '@/modules/conta/nucleo/listado/arbolOpciones'
import {
  AUN, OPCIONES, borrarConfiguracion, columnasDeComparar, diferenciaDe, guardarConfiguracion, leerConfiguraciones, periodoAnterior, unAnoMenos, valoresPorDefecto,
} from '@/modules/conta/nucleo/listado/opciones'
import { hojaDe, textoPagina, LINEAS_POR_PAGINA } from '@/modules/conta/nucleo/listado/hoja'
import { cifraDeTexto, tablaDeLaPantalla } from '@/modules/conta/nucleo/listado/salidasNucleo'
import { OPCIONES_POR_DEFECTO, sumasYSaldos, type SaldoPartido } from '@/modules/conta/lib/sumasSaldos'
import { resumir, extracto } from '@/modules/conta/lib/extractos'
import { calcularEstado, type FilaMapeo, type LineaModelo } from '@/modules/conta/lib/cuentasAnuales'
import { cifrasLibro, type AnotacionLibro } from '@/modules/conta/lib/libroRegistro'

const HOY = '2026-12-06'
const saldo = (code: string, name: string, debe: number, haber: number, extra: Partial<SaldoPartido> = {}): SaldoPartido => ({
  code, name, templateCode: null, inicialDebe: 0, inicialHaber: 0, aperturaDebe: 0, aperturaHaber: 0, periodoDebe: debe, periodoHaber: haber,
  regularizacionDebe: 0, regularizacionHaber: 0, cierreDebe: 0, cierreHaber: 0, ...extra,
})
const SALDOS: SaldoPartido[] = [
  saldo('40000007', 'Distribuciones Ejemplo, S.L.', 610.71, 2213.25),
  saldo('43000012', 'Restaurante Cliente Ejemplo, S.L.', 1602.54, 504.27, { inicialDebe: 100 }),
  saldo('43000031', 'Cafetería Cliente Ejemplo, S.L.', 44, 88),
  saldo('47200000', 'Hacienda Pública, IVA soportado', 2310.55, 0),
  saldo('47700000', 'Hacienda Pública, IVA repercutido', 0, 4120),
  saldo('57000000', 'Caja', 3240, 3180),
  saldo('57200001', 'Banco principal', 48615.4, 36235.25),
  saldo('60000000', 'Compras de mercaderías', 18420.1, 0),
  saldo('70000000', 'Ventas de mercaderías', 0, 28602.53),
]
const NOMBRES = new Map([['4', 'Acreedores y deudores'], ['40', 'Proveedores'], ['43', 'Clientes'], ['430', 'Clientes'], ['5', 'Cuentas financieras']])
const TODAS = { desde: '', hasta: '' }

describe('E4 · las opciones de cada listado, con los nombres de su ventana de ERP10', () => {
  const grupos = (q: keyof typeof OPCIONES) => OPCIONES[q].map((g) => g.titulo)
  const nombres = (q: keyof typeof OPCIONES) => OPCIONES[q].flatMap((g) => g.opciones.map((o) => o.etiqueta))
  it('Mayor (captura libro_mayor)', () => {
    expect(grupos('mayor')).toEqual(['Datos del informe', 'Filtrado de datos', 'Configuración del informe', 'Otros datos'])
    expect(nombres('mayor')).toEqual(['Ordenación', 'Tipo de listado', 'Contrapartida', 'Serie', 'Opción de punteo', 'Título', 'Fecha listado', '1ª página', 'Tamaño letra',
      'Página por subcuenta', 'Agrupar contrapartidas', 'Indicar nº asiento', 'Incluir saldos a 0', 'Actividad'])
  })
  it('Sumas y saldos (captura sumas_y_saldos), con «Comparar» de más', () => {
    expect(grupos('sumas')).toEqual(['Datos del informe', 'Configuración del informe', 'Niveles de agrupación', 'Opciones del listado', 'Otros datos'])
    expect(nombres('sumas')).toEqual(expect.arrayContaining(['Nivel del listado', 'Repetir cabecera', 'Grupo', 'Subgrupo', 'Cuenta', 'Cuenta auxiliar', 'Incluir saldos a 0',
      'Datos periodo', 'Acumulado ejercicio', 'Ver saldo inicial', 'Incluir apertura', 'Incluir P. y G.', 'Incluir cierre', 'Comparar']))
  })
  it('Diario detallado, Diario resumido y Libro de I.V.A. (sus capturas)', () => {
    expect(nombres('detallado')).toEqual(expect.arrayContaining(['Acotación', 'Ordenación', 'Serie', 'Formato matricial', 'Nueva página cada mes', 'Imprimir nº documento', 'Totalizar apuntes']))
    expect(nombres('diario')).toEqual(expect.arrayContaining(['Nivel de agrupación', 'Serie', 'Página por periodo', 'Repetir cabecera']))
    expect(grupos('iva')).toEqual(['Datos del informe', 'Filtrado de datos', 'Configuración del informe', 'Otros datos', 'Descarga de documentos'])
    expect(nombres('iva')).toEqual(expect.arrayContaining(['Tipo de facturas', 'Tipo de libro de I.V.A.', 'Modificación de bases y cuotas', 'N.I.F.', 'Imprimir sólo resumen',
      'No imprimir resumen', 'Renumerar documentos', 'Totales por trimestre', 'Ruta de descarga de documentos']))
  })
  it('lo que Sumied aún no hace sale, apagado (nunca quitado)', () => {
    const aun = Object.values(OPCIONES).flat().flatMap((g) => g.opciones).filter((o) => o.aun).map((o) => o.etiqueta)
    expect(new Set(aun)).toEqual(new Set(['Actividad', 'Opción de punteo', 'Agrupar contrapartidas', 'Cuenta auxiliar', 'Formato matricial', 'Tipo de libro de I.V.A.', 'Ruta de descarga de documentos',
      // E4c · De Retenciones; la Subcuenta del libro de I.V.A. ya funciona (los asientos que tocan esa cuenta).
      'Mostrar datos territoriales']))
    expect(AUN).toBe('Aún no está en Sumied')
  })
})

describe('E4 · Sumas y saldos con sus opciones: con las de siempre, el árbol de antes', () => {
  const v = valoresPorDefecto('sumas', HOY)
  it('por defecto: grupos, subgrupos y subcuentas, acumulado con apertura (las cifras de hoy)', () => {
    expect(sumasDeSiempre(v)).toBe(true)
    expect(arbolSumasCon(SALDOS, NOMBRES, v, TODAS)).toEqual(arbolSumas(sumasYSaldos(SALDOS, ['grupo', 'subgrupo', 'subcuenta'], OPCIONES_POR_DEFECTO), NOMBRES))
  })
  it('Nivel del listado y Niveles de agrupación: los niveles pedidos', () => {
    expect(nivelesDe({ ...v, nivel: 'cuenta', subgrupo: false })).toEqual(['grupo', 'cuenta'])
    const a = arbolSumasCon(SALDOS, NOMBRES, { ...v, nivel: 'cuenta', subgrupo: false }, TODAS)
    expect(a.raiz[0]).toBe('g:4')
    expect(a.filas.get('g:4')!.hijos).toContain('t:430')
    expect(a.filas.get('t:430')!.celdas[1]).toBe('Clientes')
  })
  it('Datos periodo + Acumulado + Ver saldo inicial: sus columnas, cada una con la cifra de sumasYSaldos', () => {
    const a = arbolSumasCon(SALDOS, NOMBRES, { ...v, datosPeriodo: true, saldoInicial: true }, TODAS)
    expect(a.columnas.map((c) => c.titulo)).toEqual(['Cuenta', 'Nombre', 'Saldo inicial', 'Debe periodo', 'Haber periodo', 'Debe', 'Haber', 'Saldo deudor', 'Saldo acreedor'])
    const c = a.filas.get('c:43000012')!.celdas
    expect(c.slice(2)).toEqual([100, 1602.54, 504.27, 1702.54, 504.27, 1198.27, null])
    expect(a.cuadra).toBe(true)
  })
  it('Incluir saldos a 0: también las cuentas a 0', () => {
    const conCero = [...SALDOS, saldo('62600000', 'Servicios bancarios', 0, 0)]
    expect(arbolSumasCon(conCero, NOMBRES, v, TODAS).filas.has('c:62600000')).toBe(false)
    expect(arbolSumasCon(conCero, NOMBRES, { ...v, saldosACero: true }, TODAS).filas.has('c:62600000')).toBe(true)
  })
})

describe('E4 · las comparativas (Julio, 06/12): por meses, trimestres, año y periodo anterior', () => {
  it('las columnas de cada modo', () => {
    expect(columnasDeComparar('meses', '2026-01-01', '2026-12-31').map((c) => c.titulo)).toEqual(['Ene 26', 'Feb 26', 'Mar 26', 'Abr 26', 'May 26', 'Jun 26', 'Jul 26', 'Ago 26', 'Sep 26', 'Oct 26', 'Nov 26', 'Dic 26'])
    expect(columnasDeComparar('meses', '2026-01-15', '2026-03-10').map((c) => [c.desde, c.hasta])).toEqual([['2026-01-15', '2026-01-31'], ['2026-02-01', '2026-02-28'], ['2026-03-01', '2026-03-10']])
    expect(columnasDeComparar('trimestres', '2026-01-01', '2026-12-06').map((c) => `${c.titulo} ${c.desde} ${c.hasta}`)).toEqual(['1T 2026 2026-01-01 2026-03-31', '2T 2026 2026-04-01 2026-06-30', '3T 2026 2026-07-01 2026-09-30', '4T 2026 2026-10-01 2026-12-06'])
    expect(columnasDeComparar('anio', '2026-01-01', '2026-06-30').map((c) => [c.desde, c.hasta])).toEqual([['2026-01-01', '2026-06-30'], ['2025-01-01', '2025-06-30']])
  })
  it('el periodo anterior: el mes, el trimestre o los mismos días justo antes; un año menos sin 29 de febrero', () => {
    expect(periodoAnterior('2026-04-01', '2026-06-30')).toEqual({ desde: '2026-01-01', hasta: '2026-03-31' })
    expect(periodoAnterior('2026-03-01', '2026-03-31')).toEqual({ desde: '2026-02-01', hasta: '2026-02-28' })
    expect(periodoAnterior('2026-01-01', '2026-12-31')).toEqual({ desde: '2025-01-01', hasta: '2025-12-31' })
    expect(periodoAnterior('2026-03-11', '2026-03-20')).toEqual({ desde: '2026-03-01', hasta: '2026-03-10' })
    expect(unAnoMenos('2028-02-29')).toBe('2027-02-28')
  })
  it('la diferencia en € y en %, sin dividir por cero', () => {
    expect(diferenciaDe(1500, 1200)).toEqual({ euros: 300, pct: 25 })
    expect(diferenciaDe(-50, -100)).toEqual({ euros: 50, pct: 50 })
    expect(diferenciaDe(80, 0)).toEqual({ euros: 80, pct: null })
  })
  const v = { ...valoresPorDefecto('sumas', HOY), datosPeriodo: true, acumulado: false }
  const ENERO = [saldo('43000012', 'Cliente', 100, 0), saldo('70000000', 'Ventas', 0, 100)]
  const FEBRERO = [saldo('43000012', 'Cliente', 50, 20), saldo('70000000', 'Ventas', 0, 30), saldo('57000000', 'Caja', 20, 0)]
  it('Sumas y saldos por meses: el saldo de cada mes (el de sumasYSaldos de ese mes) y la columna de total', () => {
    const a = arbolSumasComparado([{ col: { titulo: 'Ene 26', desde: '2026-01-01', hasta: '2026-01-31' }, saldos: ENERO }, { col: { titulo: 'Feb 26', desde: '2026-02-01', hasta: '2026-02-28' }, saldos: FEBRERO }], NOMBRES, { ...v, comparar: 'meses' }, TODAS)
    expect(a.columnas.map((c) => c.titulo)).toEqual(['Cuenta', 'Nombre', 'Ene 26', 'Feb 26', 'Total'])
    expect(a.filas.get('c:43000012')!.celdas.slice(2)).toEqual([100, 30, 130])
    expect(a.filas.get('c:57000000')!.celdas.slice(2)).toEqual([0, 20, 20])
    expect(a.filas.get('g:7')!.celdas.slice(2)).toEqual([-100, -30, -130])
  })
  it('contra el año anterior: las dos columnas y la diferencia; sin ejercicio anterior, la columna lo dice y no inventa ceros', () => {
    const vv = { ...v, comparar: 'anio' }
    const a = arbolSumasComparado([{ col: { titulo: '2026', desde: '2026-02-01', hasta: '2026-02-28' }, saldos: FEBRERO }, { col: { titulo: '2025', desde: '2025-02-01', hasta: '2025-02-28' }, saldos: ENERO }], NOMBRES, vv, TODAS)
    expect(a.columnas.map((c) => c.titulo)).toEqual(['Cuenta', 'Nombre', '2026', '2025', 'Diferencia €', '%'])
    expect(a.filas.get('c:43000012')!.celdas.slice(2)).toEqual([30, 100, -70, -70])
    const sin = arbolSumasComparado([{ col: { titulo: '2026', desde: '2026-02-01', hasta: '2026-02-28' }, saldos: FEBRERO }, { col: { titulo: '2025', desde: '2025-02-01', hasta: '2025-02-28' }, saldos: null }], NOMBRES, vv, TODAS)
    expect(sin.columnas[3].titulo).toBe('2025 (sin ejercicio)')
    expect(sin.filas.get('c:43000012')!.celdas.slice(2)).toEqual([30, null, null, null])
  })
})

// Un modelo de PyG pequeño, con su mapeo: el resultado de calcularEstado manda.
const LINEAS: LineaModelo[] = [
  { code: '1', parentCode: null, text: '1. Importe neto de la cifra de negocios', level: 1, sortOrder: 1, side: null, isTotal: false, toCreate: false, legalRef: '' },
  { code: '4', parentCode: null, text: '4. Aprovisionamientos', level: 1, sortOrder: 2, side: null, isTotal: false, toCreate: false, legalRef: '' },
  { code: 'A', parentCode: null, text: 'A) Resultado del ejercicio', level: 1, sortOrder: 3, side: null, isTotal: true, toCreate: false, legalRef: '' },
]
const MAPEO: FilaMapeo[] = [
  { lineCode: '1', prefix: '70', sign: 'suma', byBalance: null, origin: 'boe' },
  { lineCode: '4', prefix: '60', sign: 'suma', byBalance: null, origin: 'boe' },
]
const sc = (code: string, debe: number, haber: number) => ({ code, name: `Cuenta ${code}`, templateCode: code.slice(0, 4), debe, haber })

describe('E4 · Balance y P. y G. en el molde: las cifras de Estados (calcularEstado), con comparativas', () => {
  const ene = calcularEstado('pyg', LINEAS, MAPEO, [sc('70000000', 0, 1000), sc('60000000', 400, 0)])
  const feb = calcularEstado('pyg', LINEAS, MAPEO, [sc('70000000', 0, 1500), sc('60000000', 700, 0)])
  const v = valoresPorDefecto('pyg', HOY)
  it('sin comparar: una columna, la de Estados, partida a partida, con sus cuentas', () => {
    const a = arbolEstado('pyg', [{ col: { titulo: 'Importe', desde: '2026-01-01', hasta: '2026-01-31' }, r: ene }], v)
    for (const l of ene.lineas) if (a.filas.has(`l:${l.code}`)) expect(a.filas.get(`l:${l.code}`)!.celdas[2]).toBe(l.importe)
    expect(a.filas.get('l:1')!.hijos).toEqual(['c:1:70000000'])
    expect(a.total[2]).toBe(ene.lineas.find((l) => l.code === 'A')!.importe)
    expect(a.totalNombre).toBe('A) Resultado del ejercicio')
  })
  it('«Partidas»: sin las cuentas', () => {
    expect(arbolEstado('pyg', [{ col: { titulo: 'Importe', desde: '', hasta: '' }, r: ene }], { ...v, vista: 'partidas' }).filas.get('l:1')!.hijos).toEqual([])
  })
  it('por meses con total, y contra el periodo anterior con la diferencia en € y %', () => {
    const m = arbolEstado('pyg', [{ col: { titulo: 'Ene 26', desde: '', hasta: '' }, r: ene }, { col: { titulo: 'Feb 26', desde: '', hasta: '' }, r: feb }], { ...v, comparar: 'meses' })
    expect(m.columnas.map((c) => c.titulo).slice(2)).toEqual(['Ene 26', 'Feb 26', 'Total'])
    const ra = ene.lineas.find((l) => l.code === 'A')!.importe, rb = feb.lineas.find((l) => l.code === 'A')!.importe
    expect(m.filas.get('l:A')!.celdas.slice(2)).toEqual([ra, rb, ra + rb])
    const p = arbolEstado('pyg', [{ col: { titulo: 'Feb', desde: '', hasta: '' }, r: feb }, { col: { titulo: 'Ene', desde: '', hasta: '' }, r: ene }], { ...v, comparar: 'periodo' })
    expect(p.filas.get('l:A')!.celdas.slice(2)).toEqual([rb, ra, diferenciaDe(rb, ra).euros, diferenciaDe(rb, ra).pct])
  })
  it('el balance por meses no suma columnas (es un saldo a cada fecha)', () => {
    const m = arbolEstado('balance', [{ col: { titulo: 'Ene', desde: '', hasta: '' }, r: ene }, { col: { titulo: 'Feb', desde: '', hasta: '' }, r: feb }], { ...valoresPorDefecto('balance', HOY), comparar: 'meses' })
    expect(m.columnas.map((c) => c.titulo)).not.toContain('Total')
  })
})

const ap = (entryId: string, fecha: string, cuenta: string, debe: number, haber: number, concepto = 'Movimiento de ejemplo', numero = 1, serie = 4, documento: string | null = null) => ({
  entryId, fecha, cuenta, nombreCuenta: `Cuenta ${cuenta}`, debe, haber, localId: null, marcaId: null, comun: false, concepto, serie, numero, documento,
})
const APUNTES = [
  ap('a1', '2026-01-01', '43000012', 100, 0, 'Apertura', 1, 1),
  ap('a1', '2026-01-01', '57200001', 0, 100, 'Apertura', 1, 1),
  ap('a2', '2026-06-03', '43000012', 504.27, 0, 'Factura A-2026/0131', 131, 4, 'A-131'),
  ap('a2', '2026-06-03', '70000000', 0, 504.27, 'Factura A-2026/0131', 131, 4, 'A-131'),
  ap('a3', '2026-06-10', '43000012', 0, 504.27, 'Cobro por banco', 7, 2),
  ap('a3', '2026-06-10', '57200001', 504.27, 0, 'Cobro por banco', 7, 2),
]

describe('E4 · el mayor con sus opciones', () => {
  const v = valoresPorDefecto('mayor', HOY)
  it('con las de siempre, el mayor de antes', () => {
    expect(arbolMayorCon(APUNTES, '2026-06-01', '2026-07-31', TODAS, v, null)).toEqual(arbolMayor(APUNTES, '2026-06-01', '2026-07-31', TODAS))
  })
  it('Serie: solo esos movimientos (el saldo inicial, el de siempre)', () => {
    const a = arbolMayorCon(APUNTES, '2026-06-01', '2026-07-31', { desde: '43000012', hasta: '43000012' }, { ...v, serie: '4' }, null)
    const hijas = a.filas.get('c:43000012')!.hijos.map((id) => a.filas.get(id)!)
    expect(hijas.map((h) => h.entryId ?? h.clase)).toEqual(['inicial', 'a2'])
    expect(hijas[0].celdas[5]).toBe(100)
  })
  it('Contrapartida: solo los asientos que tocan esa cuenta', () => {
    const a = arbolMayorCon(APUNTES, '2026-06-01', '2026-07-31', { desde: '43000012', hasta: '43000012' }, v, new Set(['a3']))
    expect(a.filas.get('c:43000012')!.hijos.map((id) => a.filas.get(id)!.entryId).filter(Boolean)).toEqual(['a3'])
  })
  it('Indicar nº asiento sin marcar: la columna no se ve (en pantalla ni en la hoja)', () => {
    const a = arbolMayorCon(APUNTES, '2026-06-01', '2026-07-31', TODAS, { ...v, numeroAsiento: false }, null)
    expect(ocultar(a).columnas.map((c) => c.titulo)).toEqual(['Cuenta', 'Nombre', 'Debe', 'Haber', 'Saldo deudor', 'Saldo acreedor'])
    expect(hojaDe(a, 'mayor', { empresa: 'E', nif: null, subtitulo: '', hoy: HOY }).columnas.map((c) => c.titulo)).not.toContain('Asiento')
  })
  it('Incluir saldos a 0 sin marcar: fuera las cuentas que acaban a 0', () => {
    const a = arbolMayorCon(APUNTES, '2026-01-01', '2026-12-31', TODAS, { ...v, saldosACero: false }, null)
    expect(a.raiz.every((id) => { const f = a.filas.get(id)!; return f.celdas[5] !== 0 || f.celdas[6] !== null })).toBe(true)
  })
})

describe('E4 · los diarios', () => {
  it('resumido: con las de siempre, el de antes; Nivel de agrupación «Cuenta mayor» suma por 3 cifras', () => {
    const v = valoresPorDefecto('diario', HOY)
    const a = arbolDiarioCon(APUNTES, v, resumir)
    expect(a.total).toEqual(arbolDiarioCon(APUNTES, { ...v, agrupacion: '3' }, resumir).total)
    const b = arbolDiarioCon(APUNTES, { ...v, agrupacion: '3' }, resumir)
    expect(b.filas.get('mes:2026-06')!.hijos).toEqual(['mes:2026-06:430', 'mes:2026-06:572', 'mes:2026-06:700'])
  })
  it('detallado: asiento › apuntes, cada asiento con su total; Debe = Haber', () => {
    const v = valoresPorDefecto('detallado', HOY)
    const a = arbolDetallado(APUNTES, v)
    expect(a.raiz).toEqual(['a:a1', 'a:a2', 'a:a3'])
    expect(a.filas.get('a:a2')!.celdas).toEqual(['03/06', '4/131', '2 apuntes', 'Factura A-2026/0131', 'A-131', 504.27, 504.27])
    expect(a.cuadra).toBe(true)
    expect(a.cuantas).toBe(3)
  })
  it('detallado: Ordenación por asiento, Serie y Acotación por asiento', () => {
    const v = valoresPorDefecto('detallado', HOY)
    expect(arbolDetallado(APUNTES, { ...v, ordenacion: 'asiento' }).raiz).toEqual(['a:a1', 'a:a3', 'a:a2'])
    expect(arbolDetallado(APUNTES, { ...v, serie: '2' }).raiz).toEqual(['a:a3'])
    expect(arbolDetallado(APUNTES, { ...v, acotacion: 'asiento', asientoDesde: '5', asientoHasta: '200' }).raiz).toEqual(['a:a2', 'a:a3'])
  })
  it('detallado: Totalizar apuntes pone el total de cada asiento en la hoja; Nueva página cada mes corta', () => {
    const v = valoresPorDefecto('detallado', HOY)
    const l = lineasDeLaHoja(arbolDetallado(APUNTES, { ...v, totalizar: true }), 'detallado', { porMes: true })
    expect(l.filter((x) => x.clase === 'suma')).toHaveLength(3)
    expect(l.findIndex((x) => x.nueva)).toBe(3)
  })
})

const anot = (id: string, fecha: string, base: number, cuota: number, extra: Partial<AnotacionLibro> = {}): AnotacionLibro => ({
  id, entryId: `e-${id}`, book: 'issued', invoiceType: 'F1', series: 'A', number: id, numberTo: null, documentsCount: 1, issueDate: fecha, operationDate: null,
  receivedDate: null, receivedNumber: null, partyId: null, counterpartTaxId: 'B00000002', counterpartIdType: null, counterpartCountry: null,
  counterpartName: 'Restaurante Cliente Ejemplo, S.L.', operationKey: '01', qualification: 'S1', exemptCause: null, taxBase: base, taxRate: 10, taxAmount: cuota,
  surchargeRate: null, surchargeAmount: null, total: base + cuota, deductibleAmount: null, deductibleLater: false, reverseCharge: false, investmentGood: false,
  withholdingRate: null, withholdingAmount: null, activityCode: null, activityType: null, activityIae: null, correctsRef: null, sourceType: 'manual', sourceId: null,
  voidedAt: null, deducidaEn: null, deducidaPorque: null, ...extra,
} as AnotacionLibro)

describe('E4 · el libro de I.V.A. con sus opciones', () => {
  const lista = [anot('0131', '2026-06-03', 458.43, 45.84), anot('0140', '2026-06-17', 673.48, 67.35, { taxRate: 21, counterpartTaxId: 'B00000009' }),
    anot('0158', '2026-07-01', 333, 33.3), anot('R1', '2026-07-05', -50, -5, { invoiceType: 'R1', series: 'R' })]
  const v = valoresPorDefecto('iva', HOY)
  const cuota = cifrasLibro(lista).cuota
  it('con las de siempre, el libro de antes (y el resumen por tipo detrás)', () => {
    const a = arbolIvaCon(lista, 'issued', cuota, undefined, v)
    const antes = arbolIva(lista, 'issued', cuota)
    expect(a.raiz.slice(0, -1)).toEqual(antes.raiz)
    expect(a.total).toEqual(antes.total)
    expect(a.raiz.at(-1)).toBe('r:resumen')
    expect(a.filas.get('r:resumen')!.hijos.map((id) => a.filas.get(id)!.celdas[0])).toEqual(['Al 10 % · 3 facturas', 'Al 21 % · 1 factura'])
    expect(a.filas.get('r:10')!.celdas.slice(4)).toEqual([741.43, 10, 74.14, 815.57])
  })
  it('No imprimir resumen / Imprimir sólo resumen', () => {
    expect(arbolIvaCon(lista, 'issued', cuota, undefined, { ...v, sinResumen: true }).raiz).toEqual(arbolIva(lista, 'issued', cuota).raiz)
    expect(arbolIvaCon(lista, 'issued', cuota, undefined, { ...v, soloResumen: true }).raiz).toEqual(['r:resumen'])
  })
  it('Modificación de bases y cuotas, Serie y N.I.F.: filtran (y entonces no se compara con el diario)', () => {
    expect(arbolIvaCon(lista, 'issued', cuota, undefined, { ...v, modificacion: true, sinResumen: true }).cuantas).toBe(1)
    expect(arbolIvaCon(lista, 'issued', cuota, undefined, { ...v, serieFactura: 'r' }).cuantas).toBe(1)
    const n = arbolIvaCon(lista, 'issued', cuota, undefined, { ...v, nif: 'b-00000009' })
    expect(n.cuantas).toBe(1)
    expect(n.avisos.some((x) => /filtros/.test(x))).toBe(true)
  })
  it('Totales por trimestre, Renumerar documentos y Ordenación por número', () => {
    const t = arbolIvaCon(lista, 'issued', cuota, undefined, { ...v, porTrimestre: true, sinResumen: true })
    expect(t.raiz).toEqual(['g:2T 2026', 'g:3T 2026'])
    const r = arbolIvaCon(lista, 'issued', cuota, undefined, { ...v, renumerar: true, sinResumen: true })
    expect(r.columnas[0].titulo).toBe('Nº')
    expect(visibles(r, abrirHasta(r, 3)).filter((x) => x.fila.clase === 'factura').map((x) => x.fila.celdas[0])).toEqual(['1', '2', '3', '4'])
    const o = arbolIvaCon(lista, 'issued', cuota, undefined, { ...v, ordenacion: 'numero', sinResumen: true })
    expect(o.filas.get('g:Julio 2026')!.hijos).toEqual(['f:0158', 'f:R1'])
  })
})

describe('E4 · la configuración del informe en la hoja (PDF e impresora)', () => {
  const a = arbolMayor(APUNTES, '2026-01-01', '2026-12-31', TODAS)
  const cab = { empresa: 'Empresa de ejemplo', nif: null, subtitulo: '', hoy: '2026-12-01' }
  it('Título, Fecha listado y 1ª página', () => {
    const h = hojaDe(a, 'mayor', cab, { titulo: 'Mayor de clientes', primeraPagina: 5 })
    expect(h.titulo).toBe('Mayor de clientes')
    expect(textoPagina(h, h.paginas[0])).toBe('Listado del 01/12/2026 · Página 5 de 5')
  })
  it('Tamaño letra: con más pequeña caben más líneas; Repetir cabecera', () => {
    expect(LINEAS_POR_PAGINA('sumas', false, 7)).toBeGreaterThan(LINEAS_POR_PAGINA('sumas', false, 8))
    expect(LINEAS_POR_PAGINA('sumas', false, 8)).toBe(40)
    expect(hojaDe(a, 'mayor', cab, { repetirCabecera: false }).repetirCabecera).toBe(false)
  })
  it('Página por subcuenta: cada cuenta en su página', () => {
    const h = hojaDe(a, 'mayor', cab, { porCuenta: true })
    expect(h.paginas.length).toBe(a.raiz.length)
    expect(h.paginas.every((p) => p.lineas[0].clase === 'cabecera')).toBe(true)
  })
  it('el saldo de la hoja sigue siendo el del extracto', () => {
    const x = extracto(APUNTES.filter((m) => m.cuenta === '43000012'), { desde: '2026-01-01', hasta: '2026-12-31' })
    expect(a.filas.get('c:43000012')!.celdas[5] ?? 0).toBe(x.final)
  })
})

describe('E4 · las cinco salidas en las pantallas de Libros: lo que se ve, como hoja', () => {
  it('las cifras en texto pasan a número', () => {
    expect(cifraDeTexto('1.234,56 €')).toBe(1234.56)
    expect(cifraDeTexto('-45,00')).toBe(-45)
    expect(cifraDeTexto('—')).toBe(null)
    expect(cifraDeTexto('43000012')).toBe(43000012)
    expect(cifraDeTexto('Clientes')).toBe(null)
  })
  it('las tablas juntas, con su nombre y las columnas de cifras', () => {
    const t = tablaDeLaPantalla([
      { nombre: 'Activo', cabecera: ['Partida', '31/12/2026'], filas: [['Inmovilizado', '1.000,00 €'], ['Total activo', '1.000,00 €']], total: [false, true] },
      { nombre: 'Patrimonio neto y pasivo', cabecera: ['Partida', '31/12/2026'], filas: [['Capital', '1.000,00 €']], total: [false] },
    ])
    expect(t.columnas).toEqual([{ titulo: 'Partida', cifra: false }, { titulo: '31/12/2026', cifra: true }])
    expect(t.lineas.map((l) => [l.clase, ...l.celdas])).toEqual([['cabecera', 'Activo', null], ['linea', 'Inmovilizado', 1000], ['suma', 'Total activo', 1000], ['cabecera', 'Patrimonio neto y pasivo', null], ['linea', 'Capital', 1000]])
  })
})

describe('E4 · las configuraciones guardadas (la lista de ERP10)', () => {
  const almacen = (() => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } })()
  it('se guardan por listado, se cambian por nombre y se borran', () => {
    expect(leerConfiguraciones('pyg', almacen)).toEqual([])
    guardarConfiguracion('pyg', 'Mensual', { comparar: 'meses' }, almacen)
    guardarConfiguracion('pyg', 'Contra 2025', { comparar: 'anio' }, almacen)
    guardarConfiguracion('pyg', 'Mensual', { comparar: 'meses', conTotal: false }, almacen)
    expect(leerConfiguraciones('pyg', almacen)).toEqual([{ nombre: 'Contra 2025', valores: { comparar: 'anio' } }, { nombre: 'Mensual', valores: { comparar: 'meses', conTotal: false } }])
    expect(leerConfiguraciones('sumas', almacen)).toEqual([])
    expect(borrarConfiguracion('pyg', 'Mensual', almacen).map((c) => c.nombre)).toEqual(['Contra 2025'])
  })
})
