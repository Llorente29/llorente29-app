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
  huellaLibro, letra, libroDelMes, nombrePdfLibro, numeroLibro, porQueNoSale, porQueNoVaEnExcel, RETENCION_PROFESIONALES, XML_LIBRO_INGRESOS,
  type FacturaLibro, type LeidaLibro,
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
    expect(porque(factura({ recargo: 1 }))).toMatch(/de recargo y la factura dice 1,00/)
    expect(porque(factura({ suplidos: 5 }))).toMatch(/suplidos/)
    expect(porque(factura({ nif: null }))).toMatch(/NIF/)
    expect(porque(factura({ total: 1 }))).toMatch(/base más IVA menos la retención/)
    expect(porque(factura({ base: 1 }))).toMatch(/de base/)
    expect(porque(factura({ retencion: 9 }))).toMatch(/no es el 15 %/)
    expect(porque(factura({ lineas: [0, 4, 10, 21, 5].map((p) => ({ concepto: 'x', base: 10, ivaPct: p, cuota: p / 10, retencionPct: null })) }))).toMatch(/5 tipos de I.V.A., y ERP10 admite 4/)
    expect(porque(factura({ total: -5 }))).toMatch(/total/)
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
    const mal = libroDelMes([...s1, factura({ suplidos: 5 })], MODO)
    expect(porQueNoSale(mal, MODO)).toMatch(/^No sale nada: la factura 2026\/1\/\d+: Lleva suplidos/)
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

// RECT1 (18/12) · Las rectificativas, varios tipos de IVA y el recargo: van por la API (FacturaEmitida lleva 4 tramos, su recargo, y
// ERP10 guarda sus rectificativas de la serie 2 en negativo), y el Excel lleva solo lo que cabe en sus columnas.
describe('RECT1 · rectificativas, varios tipos y recargo', () => {
  const rect = (o: Partial<FacturaLibro> = {}) => factura({
    tipo: 'rectificativa', rectifica: true, serie: '2', numeroTexto: '2026/2/20', numero: 20,
    lineas: [{ concepto: 'Se cobró de más', base: -40, ivaPct: 21, cuota: -8.4, retencionPct: 15 }], ...o,
  })
  it('una rectificativa sale con su signo, y con el grupo de la serie de la factura que corrige', () => {
    const x = leida(rect({ corrige: { serie: '3', numero: '2026/3/17' } }))
    expect(x.rectificativa).toBe(true)
    expect(x.iva).toEqual([{ pct: 21, base: -4000, cuota: -840 }])
    expect(x.retencion).toEqual({ base: -4000, pct: 15, cuota: -600 })
    expect(x.total).toBe(-4000 - 840 + 600)
    expect(x.grupo).toBe('02')
    expect(leida(rect()).grupo).toBe('01')
    // En el Excel, en negativo en las mismas columnas (como las de la serie 2 que ya tiene ERP10).
    expect(porQueNoVaEnExcel(x)).toBeNull()
    expect(filaLibro(x, { actividad: '2' }).slice(7, 15)).toEqual([-40, 21, -8.4, RETENCION_PROFESIONALES, -40, 15, -6, -42.4])
  })
  it('una factura normal en negativo no sale; una rectificativa sin importes (solo datos), tampoco', () => {
    const porque = (f: FacturaLibro) => (leerFacturaLibro(f, MODO) as { porque?: string }).porque
    expect(porque(factura({ lineas: [{ concepto: 'x', base: -10, ivaPct: 21, cuota: -2.1, retencionPct: null }] }))).toMatch(/no es positivo/)
    expect(porque(rect({ lineas: [{ concepto: 'Corrige el domicilio', base: 0, ivaPct: 21, cuota: 0, retencionPct: null }] }))).toMatch(/sin importes/)
  })
  it('varios tipos (también el 0 %): por la API sí, por el Excel no', () => {
    const f = factura({ lineas: [
      { concepto: 'a', base: 100, ivaPct: 21, cuota: 21, retencionPct: null },
      { concepto: 'b', base: 50, ivaPct: 10, cuota: 5, retencionPct: null },
      { concepto: 'c', base: 30, ivaPct: 0, cuota: 0, retencionPct: null },
    ] })
    const x = leida(f)
    expect(x.iva).toEqual([{ pct: 21, base: 10000, cuota: 2100 }, { pct: 10, base: 5000, cuota: 500 }, { pct: 0, base: 3000, cuota: 0 }])
    expect(porQueNoVaEnExcel(x)).toMatch(/3 tipos de IVA y el Excel lleva uno: mándala con «Mandar a ERP10»/)
    expect(libroDelMes([f], MODO, 'api').leidas).toHaveLength(1)
    expect(libroDelMes([f], MODO).noSalen[0].porque).toMatch(/3 tipos de IVA/)
    const solo0 = leida(factura({ lineas: [{ concepto: 'exenta', base: 10, ivaPct: 0, cuota: 0, retencionPct: null }] }))
    expect(porQueNoVaEnExcel(solo0)).toMatch(/sin IVA/)
  })
  it('el recargo de equivalencia va en su tramo: por la API sí, por el Excel no', () => {
    const f = factura({ recargo: 5.2, lineas: [{ concepto: 'a', base: 100, ivaPct: 21, cuota: 21, retencionPct: null, recargoPct: 5.2 }] })
    f.total = 126.2
    const x = leida(f)
    expect(x.iva).toEqual([{ pct: 21, base: 10000, cuota: 2100, recargoPct: 5.2, recargo: 520 }])
    expect(x.recargo).toBe(520)
    expect(porQueNoVaEnExcel(x)).toMatch(/recargo/)
    // El céntimo de redondeo del recargo de la factura va a su tramo.
    const g = factura({ recargo: 0.53, lineas: [{ concepto: 'a', base: 10.1, ivaPct: 21, cuota: 2.12, retencionPct: null, recargoPct: 5.2 }] })
    g.total = Math.round((10.1 + 2.12 + 0.53) * 100) / 100
    expect(leida(g).iva[0].recargo).toBe(53)
  })
  it('el % de recargo de las líneas no cuenta si la factura no lleva recargo (cliente fuera del recargo de equivalencia)', async () => {
    // 18/12: las 58 de diciembre de la autónoma tienen surcharge_pct 5,20 en sus líneas y 0 de recargo en la factura.
    const f = factura({ recargo: 0, lineas: [{ concepto: 'a', base: 50, ivaPct: 21, cuota: 10.5, retencionPct: 15, recargoPct: 5.2 }] })
    f.total = 53
    const x = leida(f)
    expect(x.iva).toEqual([{ pct: 21, base: 5000, cuota: 1050 }])
    expect(x.recargo).toBeUndefined()
    const sinPct = leida({ ...f, lineas: f.lineas.map((l) => ({ ...l, recargoPct: null })) })
    expect(await huellaLibro(x, MODO)).toBe(await huellaLibro(sinPct, MODO))
  })
  it('la huella: la de un solo tipo, la de siempre; la de varios tipos ve el segundo tramo', async () => {
    const una = leida(factura())
    expect(await huellaLibro(una, MODO)).toBe(await huellaLibro({ ...una, rectificativa: undefined }, MODO))
    const a = leida(factura({ lineas: [{ concepto: 'a', base: 100, ivaPct: 21, cuota: 21, retencionPct: null }, { concepto: 'b', base: 50, ivaPct: 10, cuota: 5, retencionPct: null }] }))
    const b: LeidaLibro = { ...a, iva: [a.iva[0], { ...a.iva[1], base: 6000, cuota: 600 }] }
    expect(filaLibro(b, MODO)).toEqual(filaLibro(a, MODO))
    expect(await huellaLibro(b, MODO)).not.toBe(await huellaLibro(a, MODO))
  })
})
