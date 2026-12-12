// tests/unit/modules/conta/r23n/excelQbo.test.ts
//
// R23v · El Excel de «Lo que se factura en <mes>» para QBO (excelQbo.ts): las hojas, sus columnas y sus filas, las mismas
// cifras que el resumen y la revisión (no calcula nada nuevo), y el libro de verdad, abierto con exceljs hoja a hoja: cabecera
// con color y congelada, filtros, formato de euros y de fecha, total al pie y ni un «undefined». Si EXCEL_QBO_SALIDA está
// puesta, deja el .xlsx ahí (para abrirlo con openpyxl). Datos inventados (T11).

import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { armarRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { relacionDe } from '@/modules/conta/gestoria/r23/relacion'
import { simplificadasDeLaBase } from '@/modules/conta/gestoria/r23n/simplificadas'
import { resumenDelMes } from '@/modules/conta/gestoria/r23n/resumen'
import { ALTO_LOGO_EXCEL, excelQbo, ficheroExcelQbo, hojasExcelQbo, SE_PONE_AL_EMITIR, type DatosExcelQbo } from '@/modules/conta/gestoria/r23n/excelQbo'
import { pngDePrueba } from './logoDePrueba'

const MES = '2026-11'
const TPV = 'tpv:2026-11-05T08:37:18Z|72.60'
const l = (gc: string, cliente: number, base: number, total: number, o: Partial<LineaMandada> = {}): LineaMandada =>
  ({ gcCobroId: gc, cliente, serie: '1', estado: 'mandada', concepto: '00001', texto: 'GESTORIA MENSUAL EMPRESA DE PRUEBA SL', base, total, origen: null, ...o })
const revision = armarRevision({
  mes: MES, serie: '1',
  mandado: [l('PM1', 101, 120, 145.2), l('PM2', 101, 40, 48.4, { concepto: '0008', texto: 'GESTION LABORAL ANA PRUEBA' }), l(TPV, 102, 60, 72.6, { concepto: '0017', texto: 'RENTA 2025 PRUEBA', origen: TPV })],
  clientes: [{ codigo: 101, nombre: 'EMPRESA DE PRUEBA SL', nif: 'B00000001' }, { codigo: 102, nombre: 'OTRA DE PRUEBA SL', nif: null }],
  conceptos: [{ codigo: '00001', descripcion: 'SERVICIOS CONTABLES MES', porIva: 21, conRetencion: false }, { codigo: '0008', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: false },
    { codigo: '0017', descripcion: 'DECLARACION RENTA ANUAL', porIva: 21, conRetencion: false }],
  anteriores: [],
})
const rel = relacionDe({
  mes: MES, total_cobros: 0, total_facturas: 0, cobrado_cent: 19360 + 7260 + 3630 + 8120 + 100000 + 10000 + 5330,
  con_factura_nueva_cent: 19360 + 7260 + 8120, con_factura_existente_cent: 10000, pendiente_cent: 5330 + 3630, suplido_recibido_cent: 100000, diferencia_cent: 0, cuadra: true, frase: '',
  cobros: [
    { clave: 'PM1', fecha: '2026-11-04', via: 'GoCardless', cliente: 101, nombre: 'EMPRESA DE PRUEBA SL', importe_cent: 19360, nueva_cent: 19360, partes: [{ que: 'nueva', cent: 19360, factura: null, porque: '' }] },
    { clave: TPV, fecha: '2026-11-05', via: 'Tarjeta', cliente: 102, nombre: 'OTRA DE PRUEBA SL', importe_cent: 7260, nueva_cent: 7260, partes: [{ que: 'nueva', cent: 7260, factura: null, porque: '' }] },
    { clave: 'mov:S2', fecha: '2026-11-10', via: 'Banco', cliente: null, nombre: null, importe_cent: 8120, nueva_cent: 8120,
      partes: [{ que: 'nueva', cent: 8120, factura: null, simplificada: true, serie: 'S', porque: '' }] },
    { clave: 'tpv:SUP', fecha: '2026-11-05', via: 'Tarjeta', cliente: 900266, nombre: 'Cliente Tres', importe_cent: 100000,
      partes: [{ que: 'suplido_recibido', cent: 100000, cuenta: '55500024', titular: 'Sociedad Inventada SL', asiento: { id: 'a1', estado: 'propuesto', numero: null, fecha: '2026-11-06', cent: 100000 }, porque: '' }] },
    { clave: 'mov:P2', fecha: '2026-11-01', via: 'Banco', cliente: 900645, nombre: 'Cliente Cinco', importe_cent: 10000, partes: [{ que: 'existente', cent: 10000, factura: '2026/1/2275', porque: '' }] },
    { clave: 'mov:Q', fecha: '2026-11-20', via: 'Banco', cliente: null, nombre: null, importe_cent: 5330, partes: [{ que: 'pendiente', cent: 5330, factura: null, porque: 'Falta saber de quién es.' }] },
    { clave: 'GCS', fecha: '2026-11-04', via: 'GoCardless', cliente: 902001, nombre: 'Cliente Seis', importe_cent: 3630, partes: [{ que: 'pendiente', cent: 3630, factura: null, porque: '' }] },
  ],
  facturas: [{ numero: '2026/1/2750', fecha: '2026-11-30', cliente: 101, nombre: 'EMPRESA DE PRUEBA SL', total_cent: 19360, origen: 'sumied', estado: 'emitida', serie: '1' },
    { numero: null, fecha: null, cliente: 102, nombre: 'OTRA DE PRUEBA SL', total_cent: 7260, origen: 'sumied', estado: 'por_emitir', serie: '1' }],
  pagos_a_cuenta: [{ factura: '2026/1/2275', cliente: 900645, total_cent: 12100, pagado_mes_cent: 10000, pagado_antes_cent: 0, queda_cent: 2100, antes_conocido: true, antes_nota: 'Sin pago anterior localizado.' }],
})
const simpl = simplificadasDeLaBase({ mes: MES, serie_lista: true, ejercicio: 2026, siguiente: 1, simplificadas: [
  { clave: 'mov:S2', fecha: '2026-11-10', via: 'Banco', cent: 8120, abonado: true, texto: 'Gestoría mensual', nota: 'Transferencia sin nombre.' }] })
const cs = { facturas: [{ cliente: 902001, nombre: 'Cliente Seis', cobros: ['GCS'], total_cent: 3630 }] }
const resumen = resumenDelMes(rel, simpl, cs)
const revisiones = new Map([[101, { cliente: 101, serie: '1', totalCent: 19360, estado: 'bien' as const, frase: null, quien: 'Persona', at: '2026-12-01T08:00:00Z' }]])
const datos = (o: Partial<DatosExcelQbo> = {}): DatosExcelQbo => ({
  empresa: 'GESTORÍA DE PRUEBA S.L.', mes: MES, hecho: new Date('2026-12-01T07:30:00Z'), resumen, relacion: rel,
  noPendientes: { contasimple: ['GCS'], porAnadir: [] }, facturas: revision.facturas, revisiones,
  fechas: new Map([['PM1', '2026-11-04'], ['PM2', '2026-11-04'], [TPV, '2026-11-05']]), ...o })

describe('R23v · el Excel para QBO, sus hojas', () => {
  const { hojas, series } = hojasExcelQbo(datos())
  const hoja = (n: string) => hojas.find((h) => h.nombre === n)!
  it('las hojas, con nombres cortos y en castellano llano', () => {
    expect(hojas.map((h) => h.nombre)).toEqual(['Facturas', 'Conceptos', 'Por concepto', 'Simplificadas', 'Suplidos sin factura', 'Pagos de facturas anteriores', 'Pendientes'])
    for (const h of hojas) expect(h.nombre.length).toBeLessThanOrEqual(31)
  })
  it('Facturas: una fila por factura, con su nº (o «se pone al emitir»), NIF, base, IVA, total, líneas y revisión', () => {
    expect(hoja('Facturas').filas).toEqual([
      ['2026/1/2750', '1', 101, 'EMPRESA DE PRUEBA SL', 'B00000001', 160, 33.6, 193.6, 2, 'Revisada'],
      [SE_PONE_AL_EMITIR, '1', 102, 'OTRA DE PRUEBA SL', '', 60, 12.6, 72.6, 1, 'Sin revisar'],
      [SE_PONE_AL_EMITIR, '3 · Contasimple', 902001, 'Cliente Seis', null, null, null, 36.3, null, 'Contasimple: no se revisa aquí'],
    ])
  })
  it('Conceptos: una fila por línea, con el texto de la factura, el trabajador y el cobro', () => {
    const f = hoja('Conceptos').filas
    expect(f).toHaveLength(3)
    expect(f.map((x) => [x[0], x[4], x[8], x[9], x[10], x[12], x[13]])).toEqual([
      ['2026/1/2750', '00001', 120, 21, 25.2, 145.2, 'GoCardless'], ['2026/1/2750', '0008', 40, 21, 8.4, 48.4, 'GoCardless'], [SE_PONE_AL_EMITIR, '0017', 60, 21, 12.6, 72.6, 'Tarjeta']])
    expect(f[1][7]).toBe('Ana Prueba')
    expect(String(f[1][6])).toMatch(/· octubre 2026$/)
    expect((f[2][14] as Date).toISOString().slice(0, 10)).toBe('2026-11-05')
  })
  it('Por concepto: cuánto se factura de cada uno, y Contasimple', () => {
    expect(hoja('Por concepto').filas.map((x) => [x[0], x[2], x[6]])).toEqual([['00001', 1, 145.2], ['0017', 1, 72.6], ['0008', 1, 48.4], ['Serie 3', 1, 36.3]])
  })
  it('las demás hojas y los totales por serie: las cifras del resumen', () => {
    expect(hoja('Simplificadas').filas).toEqual([['2026/S/1 (previsto)', expect.any(String), 'Gestoría mensual', 81.2, 'Transferencia sin nombre.']])
    expect(hoja('Pagos de facturas anteriores').filas.map((x) => [x[0], x[2]])).toEqual([['2026/1/2275', 100]])
    expect(hoja('Pendientes').filas.map((x) => [x[1], x[3], x[4]])).toEqual([['Banco', 53.3, 'Falta saber de quién es.']])
    expect(series).toEqual([['1', { n: 2, base: 22000, iva: 4620, sup: 0, total: 26620 }], ['3', { n: 1, base: null, iva: null, sup: null, total: 3630 }],
      ['S', { n: 1, base: null, iva: null, sup: null, total: 8120 }]])
  })
  it('sin la revisión (aún sin leer), las facturas del resumen y lo dice; sin pendientes, sin su hoja', () => {
    const sin = hojasExcelQbo(datos({ facturas: null, resumen: { ...resumen, cuadre: { ...resumen.cuadre, pendientesCent: 0 } } })).hojas
    expect(sin.map((h) => h.nombre)).not.toContain('Pendientes')
    expect(sin.find((h) => h.nombre === 'Facturas')!.filas.map((x) => x[0])).toEqual(['2026/1/2750', SE_PONE_AL_EMITIR, SE_PONE_AL_EMITIR])
    expect(sin.find((h) => h.nombre === 'Conceptos')!.nota).toMatch(/Revisar las facturas/)
  })
  it('el nombre del fichero, sin tildes ni signos', () => {
    expect(ficheroExcelQbo('GESTORÍA DE PRUEBA S.L.', '2026-10')).toBe('Facturas-de-octubre-2026-GESTORIA-DE-PRUEBA-S-L.xlsx')
  })
})

describe('R23v · el libro, abierto hoja a hoja', () => {
  it('se lee bien: título, cabecera con color y congelada, filtros, formatos, total al pie y ni un undefined', async () => {
    const bytes = await excelQbo(datos())
    if (process.env.EXCEL_QBO_SALIDA) writeFileSync(process.env.EXCEL_QBO_SALIDA, bytes)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Resumen', 'Facturas', 'Conceptos', 'Por concepto', 'Simplificadas', 'Suplidos sin factura', 'Pagos de facturas anteriores', 'Pendientes'])
    const res = wb.getWorksheet('Resumen')!
    expect(res.getCell('A1').value).toBe('GESTORÍA DE PRUEBA S.L. · Facturas de noviembre de 2026')
    expect(String(res.getCell('A2').value)).toMatch(/^Hecho el 01\/12\/2026/)
    const cuadre: unknown[] = []
    res.eachRow((r) => cuadre.push(r.getCell(1).value))
    expect(cuadre).toContain('Diferencia')
    expect(cuadre).toContain('Cuadra al céntimo.')
    const c = wb.getWorksheet('Conceptos')!
    expect(c.getRow(4).getCell(1).value).toBe('Nº de factura')
    expect(c.getRow(4).getCell(1).font?.bold).toBe(true)
    expect((c.getRow(4).getCell(1).fill as { fgColor?: { argb?: string } }).fgColor?.argb).toBe('FF0E2240')
    expect(c.views[0]).toMatchObject({ state: 'frozen', ySplit: 4 })
    expect(c.autoFilter).toBeTruthy()
    expect(c.getRow(5).getCell(9).numFmt).toContain('€')
    expect(c.getRow(5).getCell(15).numFmt).toBe('dd/mm/yyyy')
    const pie = c.getRow(8)
    expect(pie.getCell(1).value).toBe('Total (3 filas)')
    expect(pie.getCell(13).value).toMatchObject({ formula: 'SUBTOTAL(9,M5:M7)', result: 266.2 })
    for (const w of wb.worksheets) w.eachRow((r) => r.eachCell((x) => {
      expect(String(x.value)).not.toMatch(/undefined|NaN|#(VALUE|REF|DIV)/)
    }))
  })
})

// A11 (02/12) · El logo de la empresa en la hoja «Resumen», arriba a la izquierda, en la fila del título y sin deformar; las
// demás hojas y las tablas, igual. Sin logo, el libro de antes.
describe('A11 · el logo en el Excel', () => {
  const abrir = async (bytes: Uint8Array) => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
    return wb
  }
  it('con logo: una imagen en «Resumen», en A1, con su proporción; el título a su derecha y las tablas donde estaban', async () => {
    const sin = await abrir(await excelQbo(datos()))
    const bytes = await excelQbo(datos({ logo: { base64: pngDePrueba(300, 200), formato: 'PNG' } }))
    if (process.env.EXCEL_QBO_LOGO_SALIDA) writeFileSync(process.env.EXCEL_QBO_LOGO_SALIDA, bytes)
    const wb = await abrir(bytes)
    const res = wb.getWorksheet('Resumen')!
    const imgs = res.getImages()
    expect(imgs).toHaveLength(1)
    expect(Math.floor(Number(imgs[0].range.tl.nativeCol ?? imgs[0].range.tl.col))).toBe(0)
    expect(Math.floor(Number(imgs[0].range.tl.nativeRow ?? imgs[0].range.tl.row))).toBe(0)
    const ext = (imgs[0].range as unknown as { ext: { width: number; height: number } }).ext
    expect(ext.height).toBe(ALTO_LOGO_EXCEL)
    expect(ext.width / ext.height).toBeCloseTo(1.5)
    expect(wb.model.media).toHaveLength(1)
    // La fila del título crece lo justo para el logo; el título sigue en A1, con sangría para no pisarlo.
    expect(res.getRow(1).height! * 4 / 3).toBeGreaterThanOrEqual(ALTO_LOGO_EXCEL)
    expect(res.getCell('A1').value).toBe('GESTORÍA DE PRUEBA S.L. · Facturas de noviembre de 2026')
    expect(res.getCell('A1').alignment?.indent ?? 0).toBeGreaterThanOrEqual(Math.ceil((ext.width + 9) / 9))
    // Lo demás, igual que sin logo: las mismas hojas, las mismas columnas y el mismo contenido fila a fila.
    expect(wb.worksheets.map((w) => w.name)).toEqual(sin.worksheets.map((w) => w.name))
    for (const w of wb.worksheets) {
      const s = sin.getWorksheet(w.name)!
      expect(w.columns.map((c) => c.width)).toEqual(s.columns.map((c) => c.width))
      for (let i = 1; i <= Math.max(w.rowCount, s.rowCount); i++) expect(w.getRow(i).values).toEqual(s.getRow(i).values)
      if (w.name !== 'Resumen') expect(w.getImages()).toHaveLength(0)
    }
  })
  it('sin logo, o con uno que no se puede leer: ninguna imagen y el título sin sangría, como antes', async () => {
    for (const logo of [null, { base64: btoa('no es una imagen'), formato: 'PNG' as const }]) {
      const wb = await abrir(await excelQbo(datos({ logo })))
      expect(wb.worksheets.flatMap((w) => w.getImages())).toHaveLength(0)
      expect(wb.getWorksheet('Resumen')!.getCell('A1').alignment?.indent).toBeUndefined()
    }
  })
})

// R23u (01/12) · Las hojas «Facturas» y «Conceptos» llevan las de todas las series de la revisión: Contasimple (serie 3) y
// las simplificadas (serie S), con su base y su IVA, en el orden de la revisión. Y el PDF de las facturas, las mismas.
import { borradoresContasimple, borradoresSimplificadas, datosDeLaVista } from '@/modules/conta/gestoria/r23u/otrasSeries'
describe('R23u · el Excel y el PDF con las 3 series', () => {
  const c3 = borradoresContasimple([{ cliente: 902001, nombre: 'Cliente Seis', cobros: ['GCS'], total_cent: 3630, lineas: [{ concepto: 'Contasimple · octubre 2026', base_cent: 3000, iva_cent: 630 }],
    pdf: { filas: [{ tipo: 'linea', nombre: 'Contasimple', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 3000, importeCent: 3000 }], pago: { forma: 'Domiciliación bancaria SEPA', detalle: null }, pagado: { fecha: '2026-11-04', cent: 3630 } } }])
  const sS = borradoresSimplificadas(simpl)
  const todas = [...revision.facturas, ...c3, ...sS]
  const { hojas, series } = hojasExcelQbo(datos({ facturas: todas, emitidas: new Map([['1|101', { numero: '2026/1/2750', fecha: '2026-11-30' }]]) }))
  const hoja = (n: string) => hojas.find((h) => h.nombre === n)!
  it('«Facturas»: las de la serie 1, la de Contasimple y la simplificada, con base e IVA, una vez cada una', () => {
    const f = hoja('Facturas').filas
    expect(f.map((x) => [x[0], x[1], x[2], x[5], x[6], x[7]])).toEqual([
      ['2026/1/2750', '1', 101, 160, 33.6, 193.6], [SE_PONE_AL_EMITIR, '1', 102, 60, 12.6, 72.6],
      [SE_PONE_AL_EMITIR, '3 · Contasimple', 902001, 30, 6.3, 36.3], [SE_PONE_AL_EMITIR, 'S · Simplificada', null, 67.11, 14.09, 81.2]])
    expect(series.map(([s, t]) => [s, t.n, t.base, t.iva, t.total])).toEqual([['1', 2, 22000, 4620, 26620], ['3', 1, 3000, 630, 3630], ['S', 1, 6711, 1409, 8120]])
  })
  it('«Conceptos»: una fila por línea, también de Contasimple y de la simplificada', () => {
    const c = hoja('Conceptos').filas
    expect(c.length).toBe(5)
    expect(c.slice(3).map((x) => [x[1], x[4], x[8], x[10], x[12]])).toEqual([[902001, '0016', 30, 6.3, 36.3], [null, 'S', 67.11, 14.09, 81.2]])
  })
  it('el PDF: la simplificada sin destinatario; Contasimple con su cliente', () => {
    const emisor = { nombre: 'Gestoría', nif: 'B00000000', direccion: [], contacto: null, logo: null }
    expect(datosDeLaVista(sS[0], emisor)).toMatchObject({ simplificada: true, periodo: null, cliente: { nombre: 'Sin destinatario', codigo: null }, totalCent: 8120 })
    expect(datosDeLaVista(c3[0], emisor)).toMatchObject({ cliente: { nombre: 'Cliente Seis', codigo: 902001 }, totalCent: 3630, baseCent: 3000, ivaCent: 630 })
  })
})
