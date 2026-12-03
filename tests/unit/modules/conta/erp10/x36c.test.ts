// tests/unit/modules/conta/erp10/x36c.test.ts
//
// X36c (02/12) · Las facturas de la autónoma a ERP10: cada una en su serie (un libro por serie, y la serie en la AN), con
// la retención de IRPF en sus columnas (tipo, base, %, cuota y subcuenta: AQ a AU), el NIF y el nombre de la ficha (AO y
// AP) y total = base + IVA − retención. Las facturas tienen la forma que deja conta_venta_emitir (la 430 por el total, la
// 473 por la retención, la 705 por la base, la 477 por el IVA con su base). Datos inventados (T11): NIF B00000000.

import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { columnas } from '../../../../../supabase/functions/_shared/diezExcel.ts'
import {
  conColumnasDelLibro, cuadreEmitida, huellaFila, leerEmitida, prepararExpedidas,
  type EmitidaParaErp10, type LineaEmitida,
} from '@/modules/conta/erp10/ficheros'
import { COLUMNA_SERIE_EXPEDIDAS, XML_EXPEDIDAS, XML_EXPEDIDAS_ERP10 } from '@/modules/conta/erp10/configuracion'
import { librosDeExpedidas, type Salida } from '@/modules/conta/erp10/salida'
import { emitidasQueParanElMes } from '@/modules/conta/erp10/x36'

const PLAN = new Map(Object.entries({ '70500000': '705', '47700021': '477', '43000901': '430', '43000902': '430', '47300000': '473' }))
const OPC = { plan: PLAN, largo: 8, carpetaPdf: 'C:\\Sumied\\0007\\' }
const L = (cuenta: string, debe: number, haber: number, iva?: [number, number]): LineaEmitida =>
  ({ cuenta, debe, haber, tipoIva: iva ? iva[0] : null, baseIva: iva ? iva[1] : null })
let n = 0
function emitida(lineas: LineaEmitida[], o: Partial<Omit<EmitidaParaErp10, 'lineas'>> & { numero?: string } = {}): EmitidaParaErp10 {
  n++
  return {
    entryId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, fecha: '2026-12-02',
    factura: { numero: o.numero ?? `2026/1/${n}`, fecha: '2026-12-02' }, cliente: { nombre: 'Cliente Inventado X36c', nif: 'B00000000' },
    rectificativa: false, tipoFactura: 'F1', operacion: 'interior', recargo: 0, retencion: 0, tienePdf: true, serie: '1', ...o, lineas,
  }
}
const COL = columnas(XML_EXPEDIDAS_ERP10)
const letra = (campo: string) => XLSX.utils.encode_col(COL[campo] - 1)
const celda = (fila: (string | number)[], campo: string) => fila[COL[campo] - 1]

// Una factura como la del ejemplo de Julio (cliente inventado): 2 × 1,6529 (recargo, sin retención) + 50,00 con retención + 10,00 sin ella.
// Como Cegid: base 63,31, IVA 13,29 (el 21 % de 63,3058), retención 7,50, total 69,10.
const RECARGO = () => emitida([
  L('43000901', 69.1, 0), L('47300000', 7.5, 0), L('70500000', 0, 63.31), L('47700021', 0, 13.29, [21, 63.31]),
], { numero: '2026/1/574', retencion: 7.5, retencionBase: 50, retencionPct: 15 })

describe('X36c · La configuración que se carga en ERP10', () => {
  it('lo de antes no se mueve; la retención en AQ a AU, el NIF en AO, el nombre en AP, «Url documento» en AM y la serie en la AN', () => {
    const antes = columnas(XML_EXPEDIDAS)
    for (const [k, v] of Object.entries(antes)) expect(COL[k]).toBe(v)
    expect(['056', '003', '005', '034', '035', '036', '037', '038'].map(letra)).toEqual(['AM', 'AO', 'AP', 'AQ', 'AR', 'AS', 'AT', 'AU'])
    expect(XLSX.utils.encode_col(COLUMNA_SERIE_EXPEDIDAS - 1)).toBe('AN')
    expect(Object.values(COL)).not.toContain(COLUMNA_SERIE_EXPEDIDAS)   // la serie no tiene campo: ERP10 no la lee
    expect(new Set(Object.values(COL)).size).toBe(new Set(Object.keys(COL)).size - 2)   // solo las fechas comparten la E
    expect(XML_EXPEDIDAS_ERP10).toContain('<Valor01>PRO</Valor01>')
  })
})

describe('X36c · Una factura con retención (la autónoma)', () => {
  it('el ejemplo del recargo: base 63,31, IVA 13,29, retención 7,50 (15 % de 50,00) y total 69,10, cada uno en su columna', () => {
    const s = prepararExpedidas([RECARGO()], OPC)
    expect(s.noSalen).toEqual([])
    const f = s.filas[0].fila
    expect([celda(f, '006'), celda(f, '004'), celda(f, '010'), celda(f, '011'), celda(f, '012'), celda(f, '043'), celda(f, '045')])
      .toEqual(['2026/1/574', '43000901', 63.31, 21, 13.29, 63.31, 69.1])
    expect([celda(f, '034'), celda(f, '035'), celda(f, '036'), celda(f, '037'), celda(f, '038')]).toEqual(['PRO', 50, 15, 7.5, '47300000'])
    expect(s.filas[0].usa).toContain('47300000')   // la 473 va al fichero de subcuentas
    expect(s.filas[0].api.serie).toBe('1')
  })
  it('la retención no se cuenta dos veces (la de la cabecera y la de la 473 son la misma)', () => {
    const x = leerEmitida(RECARGO(), XML_EXPEDIDAS_ERP10)
    expect('porque' in x ? x.porque : x.retencion).toEqual({ cuenta: '47300000', base: 5000, pct: 15, cuota: 750 })
  })
  it('el cuadre: total = bases + cuotas − retención', () => {
    const base = { ingresos: [{ cuenta: '70500000', importe: 6331 }], iva: [{ pct: 21, base: 6331, cuota: 1329 }] }
    expect(cuadreEmitida({ ...base, total: 6910, retencion: { cuenta: '47300000', base: 5000, pct: 15, cuota: 750 } })).toBeNull()
    expect(cuadreEmitida({ ...base, total: 7660, retencion: { cuenta: '47300000', base: 5000, pct: 15, cuota: 750 } })).toBe('El total no es bases más cuotas menos la retención.')
    expect(cuadreEmitida({ ...base, total: 7660 })).toBeNull()
  })
  it('no sale (y dice por qué) si la retención de la cabecera no es la del asiento, o le faltan su base o su %', () => {
    const otra = emitida([L('43000901', 69.1, 0), L('47300000', 7.5, 0), L('70500000', 0, 63.31), L('47700021', 0, 13.29, [21, 63.31])], { retencion: 9, retencionBase: 50, retencionPct: 15 })
    expect(prepararExpedidas([otra], OPC).noSalen[0].porque).toBe('La retención de la factura no es la de su asiento. No sale.')
    const sinBase = emitida([L('43000901', 69.1, 0), L('47300000', 7.5, 0), L('70500000', 0, 63.31), L('47700021', 0, 13.29, [21, 63.31])], { retencion: 7.5 })
    expect(prepararExpedidas([sinBase], OPC).noSalen[0].porque).toBe('Lleva retención sin su base o su %. No sale.')
    const malPct = emitida([L('43000901', 69.1, 0), L('47300000', 7.5, 0), L('70500000', 0, 63.31), L('47700021', 0, 13.29, [21, 63.31])], { retencion: 7.5, retencionBase: 63.31, retencionPct: 15 })
    expect(prepararExpedidas([malPct], OPC).noSalen[0].porque).toBe('La retención no es el 15 % de su base. No sale.')
  })
  it('una sin retención sale con la configuración de siempre: su fila y su huella no cambian', async () => {
    const sin = emitida([L('43000902', 36.3, 0), L('70500000', 0, 30), L('47700021', 0, 6.3, [21, 30])], { numero: '2026/3/17', serie: '3' })
    const s = prepararExpedidas([sin], OPC)
    const deSiempre = prepararExpedidas([sin], { ...OPC, xml: XML_EXPEDIDAS })
    expect(s.filas[0].fila).toEqual(deSiempre.filas[0].fila)
    expect(await huellaFila(s.filas[0].fila)).toBe(await huellaFila(deSiempre.filas[0].fila))
    expect(s.filas[0].fila.length).toBe(Math.max(...Object.values(columnas(XML_EXPEDIDAS))))
  })
})

describe('X36c · Cada factura en su serie', () => {
  const salida = (es: EmitidaParaErp10[]) => prepararExpedidas(es, OPC).filas.map((f) => ({ entryId: f.entryId, fila: f.fila, api: f.api })) as Salida['ficheros']['expedidas']
  it('un libro por serie, en su orden (expedidas-serie-1.xlsx, expedidas-serie-3.xlsx…), con la serie en la AN y el NIF y el nombre de la ficha', () => {
    const a = RECARGO(); const b = emitida([L('43000902', 36.3, 0), L('70500000', 0, 30), L('47700021', 0, 6.3, [21, 30])], { numero: '2026/3/17', serie: '3' })
    const libros = librosDeExpedidas(salida([b, a]), new Map([[a.entryId, 'https://x.supabase.co/functions/v1/conta-pdf/0123456789abcdef0123456789abcdef']]))
    expect(libros.map((l) => [l.nombre, l.serie, l.filas.length])).toEqual([['expedidas-serie-1.xlsx', '1', 1], ['expedidas-serie-3.xlsx', '3', 1]])
    const f1 = libros[0].filas[0]
    expect([f1[COLUMNA_SERIE_EXPEDIDAS - 1], celda(f1, '003'), celda(f1, '005'), celda(f1, '056')])
      .toEqual(['1', 'B00000000', 'Cliente Inventado X36c', 'https://x.supabase.co/functions/v1/conta-pdf/0123456789abcdef0123456789abcdef'])
    expect(celda(libros[1].filas[0], '056')).toBe('')   // sin enlace, vacía
  })
  it('todas de la misma serie: un solo expedidas.xlsx, como siempre', () => {
    const libros = librosDeExpedidas(salida([RECARGO(), RECARGO()]))
    expect(libros.map((l) => [l.nombre, l.filas.length])).toEqual([['expedidas.xlsx', 2]])
  })
  it('la fila con la que se apunta lo que sale no cambia al ponerle lo del libro', () => {
    const fila = prepararExpedidas([RECARGO()], OPC).filas[0].fila
    const antes = [...fila]
    conColumnasDelLibro(fila, { url: 'https://x', serie: '1', nif: 'B00000000', nombre: 'X' })
    expect(fila).toEqual(antes)
  })
})

describe('X36c · Un mes de Sumied sale entero o no sale', () => {
  it('si una emitida no puede ir, no sale nada y se dice cuál', () => {
    const no = [{ clase: 'emitida', numero: '2026/1/580', porque: 'La retención no es el 15 % de su base. No sale.' }]
    expect(emitidasQueParanElMes({ facturaSumied: true }, no)).toBe('No sale nada: la factura 2026/1/580: La retención no es el 15 % de su base. No sale.')
    expect(emitidasQueParanElMes({ facturaSumied: false }, no)).toBeNull()
    expect(emitidasQueParanElMes({ facturaSumied: true }, [{ clase: 'recibida', numero: 'A-1', porque: 'x' }])).toBeNull()
  })
})
