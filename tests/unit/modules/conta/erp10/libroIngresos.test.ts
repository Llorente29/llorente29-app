// tests/unit/modules/conta/erp10/libroIngresos.test.ts
//
// X39 (02/12) · La salida a ERP10 de una autónoma con el libro de ingresos: un solo Excel de emitidas, una fila por
// factura, con la actividad y el grupo de ingresos de su serie, el IVA en líneas, la retención de profesionales y el
// total = base + IVA − retención; las sumas por serie al céntimo; lo que no puede ir, con su porqué; la configuración
// con los campos medidos en su columna. Datos inventados (T11): NIF B00000000, «Cliente Inventado».

import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import {
  aModoSalida, CAMPO_A_COLUMNA, COLUMNAS_LIBRO, descripcion, filaLibro, fraseSerie, grupoDeLaSerie, hojaComprobacion, importeTxt, leerFacturaLibro,
  letra, libroDelMes, nombrePdfLibro, numeroLibro, porQueNoSale, RETENCION_PROFESIONALES, XML_LIBRO_INGRESOS, type FacturaLibro, type LeidaLibro,
} from '@/modules/conta/erp10/libroIngresos'
import { libroErp10 } from '@/modules/conta/erp10/ficheros'
import { columnas } from '../../../../../supabase/functions/_shared/diezExcel.ts'

const MODO = aModoSalida({ modo: 'libro_ingresos', actividad: '2', grupos: { '*': '01', '3': '02' } })

let k = 0
function factura(o: Partial<FacturaLibro> & { lineas?: FacturaLibro['lineas'] } = {}): FacturaLibro {
  k++
  const lineas = o.lineas ?? [
    { concepto: 'Asesoría inventada', base: 100, ivaPct: 21, cuota: 21, retencionPct: 15 },
    { concepto: 'Recargo inventado', base: 10, ivaPct: 21, cuota: 2.1, retencionPct: null },
  ]
  const base = lineas.reduce((t, l) => t + l.base, 0)
  const iva = Math.round(lineas.reduce((t, l) => t + l.cuota, 0) * 100) / 100
  const ret = Math.round(lineas.filter((l) => l.retencionPct).reduce((t, l) => t + (l.base * (l.retencionPct ?? 0)) / 100, 0) * 100) / 100
  return {
    id: `f${k}`, entryId: `e${k}`, estado: 'emitida', tipo: 'factura', rectifica: false, ejercicio: 2026, serie: '1', numero: 500 + k,
    numeroTexto: `2026/1/${500 + k}`, fecha: '2026-11-30', nif: 'B00000000', nombre: 'Cliente Inventado, S.L.',
    base, iva, recargo: 0, retencion: ret, suplidos: 0, total: Math.round((base + iva - ret) * 100) / 100, pdf: `pdf/f${k}.pdf`, lineas, ...o,
  }
}
const leida = (f: FacturaLibro) => leerFacturaLibro(f, MODO) as LeidaLibro

describe('X39 · el modo de la empresa', () => {
  it('sin fila, el plan general; con fila, lo que dice', () => {
    expect(aModoSalida(null).modo).toBe('plan_general')
    expect(MODO).toMatchObject({ modo: 'libro_ingresos', actividad: '2', grupos: { '*': '01', '3': '02' } })
    expect(aModoSalida({ modo: 'raro' }).modo).toBe('plan_general')
  })
  it('el grupo de una serie: el suyo o el de todas', () => {
    expect(grupoDeLaSerie(MODO, '1')).toBe('01')
    expect(grupoDeLaSerie(MODO, '3')).toBe('02')
    expect(grupoDeLaSerie({ grupos: {} }, '1')).toBeNull()
  })
})

describe('X39 · cada factura', () => {
  it('con retención: IVA en su línea, retención PRO con base, % y cuota, total = base + IVA − retención', () => {
    const x = leida(factura())
    expect(x.iva).toEqual([{ pct: 21, base: 11000, cuota: 2310 }])
    expect(x.retencion).toEqual({ base: 10000, pct: 15, cuota: 1500 })
    expect(x.total).toBe(11000 + 2310 - 1500)
    expect(x.descripcion).toBe('Asesoría inventada · Recargo inventado')
    const f = filaLibro(x, { actividad: '2' })
    // A Fecha introducción, B Fecha factura, C Nº, D Actividad, E NIF, F Nombre, G Grupo, H-J IVA 1, K-N retención, O Total, P Descripción.
    expect(f).toEqual([
      '2026-11-30T12:00:00.000Z', '2026-11-30T12:00:00.000Z', x.numero, 2, 'B00000000', 'Cliente Inventado, S.L.', '01',
      110, 21, 23.1, 'Profesiona', 100, 15, 15, 118.1, 'Asesoría inventada · Recargo inventado',
    ])
    expect(COLUMNAS_LIBRO).toHaveLength(16)
  })
  it('sin retención: las columnas de la retención vacías', () => {
    const x = leida(factura({ serie: '3', numeroTexto: '2026/3/17', lineas: [{ concepto: 'Contasimple', base: 30, ivaPct: 21, cuota: 6.3, retencionPct: null }] }))
    expect(x.retencion).toBeNull()
    expect(x.grupo).toBe('02')
    const f = filaLibro(x, { actividad: '2' })
    expect(f.slice(10, 15)).toEqual(['', '', '', '', 36.3])
    expect(f[6]).toBe('02')
  })
  it('el PDF, aparte, con el número de la factura', () => {
    expect(nombrePdfLibro('2026/1/574')).toBe('2026_1_574.pdf')
    expect(leida(factura()).pdf).toMatch(/^pdf\//)
  })
  it('el número, «AAAA/serie/número»', () => {
    expect(numeroLibro({ ejercicio: 2026, serie: '1', numero: 574, numeroTexto: '2026/1/574' })).toBe('2026/1/574')
    expect(numeroLibro({ ejercicio: 2026, serie: '3', numero: 17, numeroTexto: 'C-17' })).toBe('2026/3/17')
  })
  it('la descripción no pasa de su largo', () => {
    expect(descripcion([{ concepto: 'x'.repeat(400) }]).length).toBe(250)
  })
  it('lo que no puede ir, con su porqué', () => {
    const porque = (f: FacturaLibro) => (leerFacturaLibro(f, MODO) as { porque?: string }).porque
    expect(porque(factura({ rectifica: true }))).toMatch(/rectificativa/)
    expect(porque(factura({ recargo: 1 }))).toMatch(/recargo de equivalencia/)
    expect(porque(factura({ suplidos: 5 }))).toMatch(/suplidos/)
    expect(porque(factura({ nif: null }))).toMatch(/NIF/)
    expect(porque(factura({ total: 1 }))).toMatch(/base más IVA menos la retención/)
    expect(porque(factura({ base: 1 }))).toMatch(/de base/)
    expect(porque(factura({ retencion: 9 }))).toMatch(/no es el 15 %/)
    expect(porque(factura({ lineas: [{ concepto: 'x', base: 10, ivaPct: 0, cuota: 0, retencionPct: null }] }))).toMatch(/sin IVA/)
    expect(porque(factura({ lineas: [10, 21].map((p) => ({ concepto: 'x', base: 10, ivaPct: p, cuota: p / 10, retencionPct: null })) }))).toMatch(/2 tipos de IVA y el Excel lleva uno/)
    expect(porque(factura({ pdf: null }))).toMatch(/No tiene su PDF/)
  })
})

describe('X39 · el mes', () => {
  const s1 = [factura(), factura(), factura({ lineas: [{ concepto: 'sin ret', base: 50, ivaPct: 21, cuota: 10.5, retencionPct: null }] })]
  const s3 = factura({ serie: '3', numeroTexto: '2026/3/17', numero: 17, lineas: [{ concepto: 'Contasimple', base: 30, ivaPct: 21, cuota: 6.3, retencionPct: null }] })
  const l = libroDelMes([s3, ...s1], MODO)

  it('las sumas por serie, al céntimo, en orden', () => {
    expect(l.noSalen).toEqual([])
    expect(l.series.map((s) => [s.serie, s.n, s.base, s.iva, s.retencion, s.total])).toEqual([
      ['1', 3, 27000, 5670, 3000, 29670],
      ['3', 1, 3000, 630, 0, 3630],
    ])
    expect(fraseSerie(l.series[1])).toBe('Serie 3: 1 factura, la 2026/3/17, base 30,00 €, IVA 6,30 €, total 36,30 €')
    expect(porQueNoSale(l, MODO)).toBeNull()
  })
  it('la hoja de comprobación, con la suma', () => {
    const h = hojaComprobacion(l)
    expect(h[0][0]).toBe('Serie')
    expect(h[h.length - 1]).toEqual(['Todas', 4, '', '', 300, 63, 30, 333])
  })
  it('va entero o no va: una que no puede, ninguna sale; y sin grupo o sin actividad, se dice', () => {
    const mal = libroDelMes([...s1, factura({ recargo: 1 })], MODO)
    expect(porQueNoSale(mal, MODO)).toMatch(/^No sale nada: la factura 2026\/1\/\d+: Lleva recargo/)
    expect(porQueNoSale(libroDelMes([s3], { grupos: { '1': '01' } }), { actividad: '2' })).toMatch(/grupo de ingresos de la serie 3/)
    expect(porQueNoSale(l, { actividad: null })).toMatch(/actividad/)
    expect(porQueNoSale(libroDelMes([], MODO), MODO)).toMatch(/no hay facturas/)
  })
  it('el Excel: una hoja, una fila por factura, sin títulos, las fechas como día', async () => {
    const bytes = await libroErp10(l.leidas.map((x) => filaLibro(x, { actividad: '2' })))
    const wb = XLSX.read(bytes, { type: 'array', cellNF: true })
    expect(wb.SheetNames).toEqual(['Hoja1'])
    const ws = wb.Sheets.Hoja1
    expect(XLSX.utils.sheet_to_json(ws, { header: 1 })).toHaveLength(4)
    expect(ws.A1.t).toBe('n')
    expect(ws.A1.z).toBe('dd/mm/yyyy')
    expect(ws.C1.v).toBe('2026/1/' + (l.leidas[0].numero.split('/')[2]))
  })
  it('importes en palabras', () => {
    expect(importeTxt(562120)).toBe('5.621,20')
  })
})

describe('X39 · campo → columna y la configuración de ERP10', () => {
  it('el orden medido por Julio, A a P', () => {
    expect(CAMPO_A_COLUMNA.map((c) => `${c.letra} ${c.campo}`)).toEqual([
      'A Fecha introducción', 'B Fecha factura', 'C Nº factura', 'D Actividad', 'E N.I.F.', 'F Nombre', 'G Grupo ingresos/gastos',
      'H Base (I.V.A. 1)', 'I % (I.V.A. 1)', 'J Cuota (I.V.A. 1)', 'K Tipo retención', 'L Base (retención)', 'M % (retención)',
      'N Cuota (retención)', 'O Total factura', 'P Descripción factura',
    ])
    expect(letra(28)).toBe('AB')
  })
  it('la configuración de Julio pone cada campo en la columna de la tabla', () => {
    expect(columnas(XML_LIBRO_INGRESOS)).toEqual({
      '001': 1, '002': 2, '006': 3, '033': 4, '003': 5, '005': 6, '007': 7, '009': 8, '010': 9, '011': 10,
      '029': 11, '030': 12, '031': 13, '032': 14, '034': 15, '048': 16,
    })
    expect(XML_LIBRO_INGRESOS).toMatch(/^<\?xml version="1.0" encoding="UTF-8" standalone="yes"\?>\n<Configuracion_Excel_EST xmlns="Configuracion_Excel_EST">/)
    expect(XML_LIBRO_INGRESOS).toContain('<Valor01>Profesiona</Valor01>')
    expect(RETENCION_PROFESIONALES).toBe('Profesiona')
  })
})
