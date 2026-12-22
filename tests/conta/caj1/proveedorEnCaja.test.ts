// CAJ1 (22/12) · Las facturas de un proveedor en criterio de caja: la marca de ERP10, las casillas del 303 «según ERP10» (las mismas
// cifras que supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql), las marcas de los ficheros y el semáforo. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { recibidaCorta } from '../../../supabase/functions/_shared/erp10EstimacionTraer'
import { comparar, deFilaErp10, type DocCuadre } from '../../../supabase/functions/_shared/erp10Cuadre'
import { casillas303SegunErp10, type Casillas303 } from '../../../supabase/functions/_shared/erp10Cuadre303'
import { generar303, type Datos303 } from '../../../supabase/functions/_shared/impuestos/dr303'
import { generar390, type Datos390 } from '../../../supabase/functions/_shared/impuestos/dr390'
import { evidenciasDeUnaEmpresa } from '../../../supabase/functions/_shared/erp10Semaforo'
import { estadoDeSituacion, type Evidencia, type FilaAutonomo } from '../../../src/modules/conta/despacho/semaforo'

const fila = (o: Record<string, unknown> = {}) => ({
  Ejercicio: 2031, Actividad: 1, Numero: 1, Fecha: 20310201, NombreProveedor: 'PROVEEDOR INVENTADO', CifProveedor: 'B00000431', NumeroFactura: 'CAJ1-A',
  GrupoGastos: '01', ImporteGasto1: 100, Base1: 100, Iva1: 21, Cuota1: 21, Total: 121, TipoFactura: 1, CriterioCaja: true, ...o,
})
const doc = (o: Record<string, unknown> = {}): DocCuadre => deFilaErp10('recibida', fila(o))!
const A = doc()
const B = doc({ Numero: 2, NumeroFactura: 'CAJ1-B', Base1: 200, Cuota1: 42, Base2: 50, Iva2: 10, Cuota2: 5, Total: 297, ImporteGasto1: 250 })
const C = doc({ Numero: 3, NumeroFactura: 'CAJ1-C', Base1: 300, Cuota1: 63, Total: 363, ImporteGasto1: 300, CriterioCaja: false })
const D = doc({ Numero: 4, NumeroFactura: 'CAJ1-D', Fecha: 20311103 })
/** Lo que Sumied deduce: la A en el 2T, al pagarla. */
const deducido = new Map<number, Casillas303>([[1, { '74': 35000, '75': 6800 }], [2, { '28': 10000, '29': 2100 }]])
const cajas = (q: number, docs = [A, B, C, D], presentados = new Map<number, Casillas303>(), ej = 2031) => casillas303SegunErp10([], docs, ej, q, presentados, [], null, deducido)

describe('CAJ1 · la marca de ERP10', () => {
  it('se trae y se compara', () => {
    expect(recibidaCorta(fila()).fila).toMatchObject({ criterio_caja: true })
    expect(recibidaCorta(fila({ CriterioCaja: 0 })).fila).toMatchObject({ criterio_caja: false })
    expect(A.criterioCaja).toBe(true)
    expect(C.criterioCaja).toBeUndefined()
    expect(comparar([{ ...A, criterioCaja: undefined }], [A]).map((x) => x.campo)).toEqual(['criterio_caja'])
    expect(comparar([A], [A])).toEqual([])
  })
})

describe('CAJ1 · el 303 según ERP10, como la base', () => {
  it('en su trimestre informa la [74] y la [75]; se deduce donde dice Sumied', () => {
    expect(cajas(1)).toMatchObject({ '28': 30000, '29': 6300, '74': 35000, '75': 6800, '45': 6300 })
    expect(cajas(2)).toMatchObject({ '28': 10000, '29': 2100, '45': 2100 })
    expect(cajas(2)).not.toHaveProperty('74')
    expect(cajas(4)).toMatchObject({ '74': 10000, '75': 2100, '45': 0 })
    expect(cajas(4)).not.toHaveProperty('28')
  })
  it('la autoliquidada, el abono y la de recargo, como siempre', () => {
    expect(cajas(1, [doc({ TipoFactura: 7, Total: 100 })])).toMatchObject({ '12': 10000, '29': 2100 })
    expect(cajas(1, [doc({ Base1: -100, Cuota1: -21, Total: -121 })])).toMatchObject({ '28': -10000, '29': -2100 })
    expect(cajas(1, [doc({ RecargoEquivalencia: true })])).not.toHaveProperty('74')
  })
  it('un trimestre presentado sin la [74] se queda por la fecha de la factura, y no se regulariza', () => {
    const p = new Map<number, Casillas303>([[1, { '28': 65000, '29': 13100 }]])
    expect(cajas(1, [A, B, C, D], p)).toMatchObject({ '28': 65000, '29': 13100 })
    expect(cajas(4, [A, B, C, D], p)).toMatchObject({ '74': 10000, '45': 0 })
  })
  it('presentado con la [74], tampoco hay nada que regularizar', () => {
    const p = new Map<number, Casillas303>([[1, { '28': 30000, '29': 6300, '74': 35000, '75': 6800 }]])
    expect(cajas(2, [A, B, C, D], p)).toMatchObject({ '28': 10000, '29': 2100 })
  })
  it('2025 no se toca: por la fecha de la factura', () => {
    const v = casillas303SegunErp10([], [doc({ Ejercicio: 2025, Fecha: 20250201 })], 2025, 1, new Map())
    expect(v).toMatchObject({ '28': 10000, '29': 2100 })
    expect(v).not.toHaveProperty('74')
  })
})

describe('CAJ1 · los ficheros dicen que es destinatario', () => {
  const programa = { version: '0001', nifDesarrollo: 'B11111111' }
  it('303: el campo 16 de la página 01, solo con la [74] o la [75]', () => {
    const d = (casillas: Record<string, number>): Datos303 => ({ ejercicio: 2026, periodo: '3T', nif: 'B00000000', nombre: 'Empresa de Prueba, S.L.', tipo: 'N', redeme: false, sii: false, iban: null, programa, casillas: { '65': 100, ...casillas } })
    const marcas = (f: string) => { const p = f.slice(f.indexOf('<T30301000>')); return p }
    const con = marcas(generar303(d({ '74': 350, '75': 68 }))), sin = marcas(generar303(d({})))
    const cambian = [...sin].flatMap((x, i) => (i < 200 && con[i] !== x ? [`${x}→${con[i]}`] : []))
    expect(cambian).toEqual(['2→1'])
  })
  it('390: el campo 21 de la página 01 (posición 132), solo con la [656] o la [657]', () => {
    const d = (casillas: Record<string, number>): Datos390 => ({
      ejercicio: 2026, nif: 'B00000000', nombre: 'Empresa de Prueba, S.L.', redeme: false, criterioCaja: false, concurso: false,
      actividades: [{ descripcion: 'Servicios de prueba', codigo: '692', epigrafe: '722' }], presenta347: false, programa, casillas })
    const en = (f: string) => { const p = f.slice(f.indexOf('<T39001000>')); return p.slice(130, 132) }
    expect(en(generar390(d({ '656': 450, '657': 89 })))).toBe('21')
    expect(en(generar390(d({})))).toBe('22')
  })
})

describe('CAJ1 · el semáforo', () => {
  const vacio = { parametros: { TipoContabilidad: 1 }, actividades: [], emitidas: [], recibidas: [], otrosIngresos: [], otrosGastos: [] }
  const f = (o: Record<string, unknown>) => ({ Ejercicio: 2026, ...o })
  const a = (caja: Evidencia): FilaAutonomo => ({
    codigo: '1', nombre: null, nif: null, origen: 'pegado', tipo_contabilidad: 1, lectura: { ejercicios: [2026, 2025], evidencias: { caja }, actividades: [] },
    leido_en: '2026-12-22T10:00:00Z', error: null, quitado_en: null, quitado_motivo: null,
  })
  const hoy = new Date('2026-12-22T12:00:00Z')
  it('solo recibidas: es un proveedor suyo, y Sumied lo hace', () => {
    const e = evidenciasDeUnaEmpresa({ ...vacio, recibidas: [f({ CriterioCaja: 1 }), f({ CriterioCaja: 1 }), f({})] }).evidencias.caja!
    expect(e).toMatchObject({ n: 2, solo_proveedor: true, detalle: '2 recibidas de un proveedor en criterio de caja' })
    expect(estadoDeSituacion('caja', a(e), null, hoy)).toMatchObject({ color: 'verde', texto: 'Solo un proveedor suyo · Sumied lo hace' })
  })
  it('con una emitida, o si la empresa está acogida en Sumied, o si alguien dice que sí: rojo', () => {
    const conEmitida = evidenciasDeUnaEmpresa({ ...vacio, recibidas: [f({ CriterioCaja: 1 })], emitidas: [f({ CriterioCaja: 1 })] }).evidencias.caja!
    const conPerfil = evidenciasDeUnaEmpresa({ ...vacio, recibidas: [f({ CriterioCaja: 1 })], perfilSumied: { vat_cash_basis: true } }).evidencias.caja!
    for (const e of [conEmitida, conPerfil]) {
      expect(e.solo_proveedor).toBeUndefined()
      expect(estadoDeSituacion('caja', a(e), null, hoy).color).toBe('rojo')
    }
    const marca = { codigo: '1', situacion: 'caja' as const, valor: 'si' as const, nota: null, marcado_por: null, marcado_en: '2026-12-20T10:00:00Z' }
    expect(estadoDeSituacion('caja', a({ n: 1, solo_proveedor: true }), marca, hoy).color).toBe('rojo')
  })
})
