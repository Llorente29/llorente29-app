// tests/unit/modules/conta/erp10/libroIngresos.test.ts
//
// X39 (02/12) · La salida a ERP10 de una autónoma con el libro de ingresos: un solo Excel de emitidas, una fila por
// factura, con la actividad y el grupo de ingresos de su serie, el IVA en líneas, la retención de profesionales y el
// total = base + IVA − retención; las sumas por serie al céntimo; lo que no puede ir, con su porqué; la configuración
// con los campos medidos en su columna. Datos inventados (T11): NIF B00000000, «Cliente Inventado».

import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { columnas } from '../../../../../supabase/functions/_shared/diezExcel.ts'
import {
  A_MANO, aModoSalida, COLUMNAS_LIBRO, descripcion, filaLibro, fraseSerie, grupoDeLaSerie, hojaComprobacion, importeTxt, leerFacturaLibro,
  letra, libroDelMes, numeroLibro, porQueNoSale, XML_LIBRO_INGRESOS, type FacturaLibro, type LeidaLibro,
} from '@/modules/conta/erp10/libroIngresos'
import { libroErp10 } from '@/modules/conta/erp10/ficheros'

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
    base, iva, recargo: 0, retencion: ret, suplidos: 0, total: Math.round((base + iva - ret) * 100) / 100, lineas, ...o,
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
    const f = filaLibro(x, { actividad: '2', url: 'https://x.example/functions/v1/conta-pdf/abc' })
    expect(f).toHaveLength(COLUMNAS_LIBRO.length)
    expect(f[0]).toBe('2026-11-30T12:00:00.000Z')
    expect(f[1]).toBe('2026-11-30T12:00:00.000Z')
    expect(f[2]).toBe(x.numero)
    expect(f[3]).toBe(2)
    expect(f[4]).toBe('01')
    expect(f.slice(5, 7)).toEqual(['B00000000', 'Cliente Inventado, S.L.'])
    expect(f[7]).toBe('')
    expect(f.slice(8, 11)).toEqual([110, 21, 23.1])
    expect(f.slice(11, 20)).toEqual(Array(9).fill(''))
    expect(f.slice(20, 25)).toEqual(['PRO', 100, 15, 15, 118.1])
    expect(f[26]).toBe('https://x.example/functions/v1/conta-pdf/abc')
    expect(f[27]).toBe('1')
  })
  it('sin retención: las columnas de la retención vacías', () => {
    const x = leida(factura({ serie: '3', numeroTexto: '2026/3/17', lineas: [{ concepto: 'Contasimple', base: 30, ivaPct: 21, cuota: 6.3, retencionPct: null }] }))
    expect(x.retencion).toBeNull()
    expect(x.grupo).toBe('02')
    const f = filaLibro(x, { actividad: '2' })
    expect(f.slice(20, 25)).toEqual(['', '', '', '', 36.3])
  })
  it('dos tipos de IVA, del mayor al menor', () => {
    const x = leida(factura({ lineas: [
      { concepto: 'a', base: 10, ivaPct: 10, cuota: 1, retencionPct: null },
      { concepto: 'b', base: 20, ivaPct: 21, cuota: 4.2, retencionPct: null },
    ] }))
    expect(x.iva.map((i) => i.pct)).toEqual([21, 10])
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
    expect(porque(factura({ lineas: [5, 10, 21, 4, 2].map((p) => ({ concepto: 'x', base: 10, ivaPct: p, cuota: p / 10, retencionPct: null })) }))).toMatch(/5 tipos de IVA/)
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

describe('X39 · la configuración para ERP10', () => {
  const col = columnas(XML_LIBRO_INGRESOS)
  it('cada campo medido en su columna; sin subcuentas', () => {
    expect(col).toEqual({
      '001': 1, '002': 2, '006': 3, '003': 6, '005': 7,
      '010': 9, '011': 10, '012': 11, '013': 12, '014': 13, '015': 14, '016': 15, '017': 16, '018': 17, '019': 18, '020': 19, '021': 20,
      '034': 21, '035': 22, '036': 23, '037': 24, '045': 25,
    })
    for (const sub of ['004', '038', '041', '043', '057']) expect(col[sub]).toBeUndefined()
  })
  it('la retención PRO en Configuracion2, como la del X36c', () => {
    expect(XML_LIBRO_INGRESOS).toMatch(/^<\?xml version="1.0" encoding="UTF-8" standalone="yes"\?>\n<Configuracion_Excel_Expedidas xmlns="Configuracion_Excel_Expedidas">/)
    expect(XML_LIBRO_INGRESOS).toContain('<Valor01>PRO</Valor01>')
    expect(XML_LIBRO_INGRESOS).toContain('<Situacion03>PRO</Situacion03>')
    expect(XML_LIBRO_INGRESOS.trim().endsWith('</Configuracion_Excel_Expedidas>')).toBe(true)
  })
  it('las que se ponen a mano, con su letra', () => {
    expect(A_MANO).toEqual([
      { que: 'Actividad', letra: 'D' }, { que: 'Grupo ingresos', letra: 'E' }, { que: 'Cliente/proveedor', letra: 'H' },
      { que: 'Descripción factura', letra: 'Z' }, { que: 'Url documento', letra: 'AA' },
    ])
    expect(letra(28)).toBe('AB')
  })
})
