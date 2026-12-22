// PRO1 (22/12) · La prorrata del I.V.A. de un autónomo en estimación: la marca de ERP10, las casillas del 303 «según ERP10» (las mismas
// cifras que supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql) y el apartado 12 del 390. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { recibidaCorta } from '../../../supabase/functions/_shared/erp10EstimacionTraer'
import { comparar, deFilaErp10, type DocCuadre } from '../../../supabase/functions/_shared/erp10Cuadre'
import { casillas303SegunErp10, parteDe, type Prorrata303 } from '../../../supabase/functions/_shared/erp10Cuadre303'
import { prorrataDe } from '../../../supabase/functions/_shared/erp10CuadreCasillas'
import { cuerpoRecibida, type RecibidaLibro } from '../../../supabase/functions/_shared/erp10RecibidaApi'
import { generar390, type Datos390 } from '../../../supabase/functions/_shared/impuestos/dr390'
import { aProrrataDelAnio, leerPorcentaje } from '../../../src/modules/conta/services/prorrataService'

const fila = (o: Record<string, unknown> = {}) => ({
  Ejercicio: 2031, Actividad: 1, Numero: 1, Fecha: 20310201, NombreProveedor: 'PROVEEDOR INVENTADO', CifProveedor: 'B00000431', NumeroFactura: 'PRO1-A',
  GrupoGastos: '01', ImporteGasto1: 100, Base1: 100, Iva1: 21, Cuota1: 21, Total: 121, TipoFactura: 1, ProrrataIva: true, ...o,
})
const doc = (o: Record<string, unknown> = {}): DocCuadre => deFilaErp10('recibida', fila(o))!
const A = doc()
const B = doc({ Numero: 2, NumeroFactura: 'PRO1-B', Base1: 200, Cuota1: 42, Total: 242, ImporteGasto1: 200, ProrrataIva: false })
const C = doc({ Numero: 3, NumeroFactura: 'PRO1-C', Fecha: 20311103, Base2: 33.33, Iva2: 10, Cuota2: 3.33, Total: 157.66, ImporteGasto1: 133.33 })
const cajas = (q: number, p: Prorrata303 | null, docs = [A, B, C]) => casillas303SegunErp10([], docs, 2031, q, new Map(), [], p)
const G: Prorrata303 = { tipo: 'G', provisional: 60, definitiva: 66 }

describe('PRO1 · la marca de ERP10', () => {
  it('se trae y se compara', () => {
    expect(recibidaCorta(fila()).fila).toMatchObject({ prorrata: true, gasto: null })
    expect(recibidaCorta(fila({ ProrrataIva: 0 })).fila).toMatchObject({ prorrata: false })
    expect(A.prorrata).toBe(true)
    expect(B.prorrata).toBeUndefined()
    expect(comparar([{ ...A, prorrata: undefined }], [A]).map((x) => x.campo)).toEqual(['prorrata'])
    expect(comparar([A], [A])).toEqual([])
  })
  it('la marcada en Sumied sale a ERP10 con su marca; la corriente, sin ella', () => {
    const r: RecibidaLibro = { id: 'x', numeroLibro: 1, fecha: '2031-02-01', proveedor: { nombre: 'PROVEEDOR INVENTADO', nif: 'B00000431' }, numeroFactura: 'A', grupo: '01', concepto: 'Prueba', tramos: [{ pct: 21, base: 10000, cuota: 2100 }], retencion: null, tipo: 1 }
    expect(cuerpoRecibida({ ...r, prorrata: true }, { empresa: 1, actividad: 1, numero: 1 }).ProrrataIva).toBe(true)
    expect(cuerpoRecibida(r, { empresa: 1, actividad: 1, numero: 1 })).not.toHaveProperty('ProrrataIva')
  })
})

describe('PRO1 · el 303 según ERP10, como la base', () => {
  it('sin prorrata, todo se deduce aunque haya marcas', () => {
    expect(cajas(1, null)).toMatchObject({ '28': 30000, '29': 6300 })
    expect(cajas(4, null)).not.toHaveProperty('44')
  })
  it('general: la base entera y la cuota al provisional; en el 4T, la [44]', () => {
    expect(cajas(1, G)).toMatchObject({ '28': 30000, '29': 3780 })
    expect(cajas(1, G)).not.toHaveProperty('44')
    expect(cajas(4, G)).toMatchObject({ '28': 13333, '29': 1460, '44': 524, '45': 1984 })
    expect(cajas(4, { ...G, definitiva: null })).not.toHaveProperty('44')
    // El año entero: cada cuota al 66 %.
    expect(3780 + 1460 + 524).toBe(parteDe(2100, 66) + parteDe(4200, 66) + parteDe(2433, 66))
  })
  it('provisional del 0 %: la base sigue en la [28] y el 4T regulariza todo el año (8,73, como la prueba de la base)', () => {
    const p: Prorrata303 = { tipo: 'G', provisional: 0, definitiva: 10 }
    expect(cajas(1, p)['28']).toBe(30000)
    expect(cajas(1, p)['29'] ?? 0).toBe(0)
    expect(cajas(4, p)).toMatchObject({ '28': 13333, '44': 873, '45': 873 })
  })
  it('especial: solo las marcadas', () => {
    expect(cajas(1, { ...G, tipo: 'E' })).toMatchObject({ '28': 30000, '29': 5460 })
    expect(cajas(4, { ...G, tipo: 'E' })).toMatchObject({ '29': 1460, '44': 272 })
  })
  it('una autoliquidada se devenga entera y se deduce al %', () => {
    const isp = doc({ TipoFactura: 7, Total: 100 })
    expect(cajas(1, G, [isp])).toMatchObject({ '12': 10000, '13': 2100, '28': 10000, '29': 1260 })
  })
  it('un abono resta, con el mismo redondeo', () => {
    expect(parteDe(-333, 50)).toBe(-167)
    expect(parteDe(333, 50)).toBe(167)
    expect(parteDe(2433, 62.5)).toBe(1521)
  })
  it('lo que dice la base, en limpio', () => {
    expect(prorrataDe({ aplica: false })).toBeNull()
    expect(prorrataDe({ aplica: true, tipo: 'E', provisional: '60.00', definitiva: null })).toEqual({ tipo: 'E', provisional: 60, definitiva: null })
  })
})

describe('PRO1 · el apartado 12 del 390', () => {
  const d = (o: Partial<Datos390> = {}): Datos390 => ({
    ejercicio: 2031, nif: 'B00000000', nombre: 'Empresa de Prueba, S.L.', redeme: false, criterioCaja: false, concurso: false,
    actividades: [{ descripcion: 'Servicios de prueba', codigo: '692', epigrafe: '722' }], presenta347: false, programa: { version: '0001', nifDesarrollo: 'B11111111' },
    casillas: { '47': 315, '605': 400, '606': 50.4, '49': 50.4, '522': 5.24, '64': 55.64, '65': 259.36 }, ...o,
  })
  // Del Excel oficial (página 07), a mano: actividad en la 200 (40), CNAE en la 240 (4), [115] en la 244 (17), [116] en la 261 (17), [117] en la 278 y [118] en la 279 (5).
  const p7 = (f: string) => f.slice(f.indexOf('<T39007000>'))
  it('la primera línea lleva la actividad, las operaciones, G o E y el %; las otras, vacías', () => {
    const f = p7(generar390(d({ prorrata: { tipo: 'G', definitiva: 66, operaciones: 2300, conDerecho: 1500, cnae: '6920' } })))
    expect(f.slice(199, 239)).toBe('SERVICIOS DE PRUEBA'.padEnd(40))
    expect(f.slice(239, 283)).toBe('6920' + '00000000000230000' + '00000000000150000' + 'G' + '06600')
    expect(f.slice(283, 323)).toBe(' '.repeat(40))
  })
  it('sin prorrata, en blanco y a cero', () => {
    expect(p7(generar390(d())).slice(199, 283)).toBe(' '.repeat(44) + '0'.repeat(34) + ' ' + '00000')
  })
})

describe('PRO1 · la pantalla', () => {
  it('lee un % como se escribe', () => {
    expect(leerPorcentaje('62,5 %')).toBe(62.5)
    expect(leerPorcentaje('')).toBeNull()
    expect(leerPorcentaje('101')).toBeUndefined()
    expect(leerPorcentaje('65,5', true)).toBeUndefined()
    expect(leerPorcentaje('66', true)).toBe(66)
  })
  it('sin prorrata, nada que enseñar', () => {
    expect(aProrrataDelAnio({ aplica: false })).toBeNull()
    expect(aProrrataDelAnio({ aplica: true, tipo: 'G', provisional: 60, de: 'la de Parámetros', definitiva: null, con_derecho: 1500, sin_derecho: 800, al_cero: 800, propuesta: 66, recibidas: 3, iva: 87.33, deducido: 52.4, cerrado: false }))
      .toMatchObject({ tipo: 'G', provisional: 60, definitiva: null, propuesta: 66, iva: 87.33, deducido: 52.4 })
  })
})
