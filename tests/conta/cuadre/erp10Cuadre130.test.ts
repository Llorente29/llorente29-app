// CN3b · El 130 del cuadre: una sola calculadora, alimentada con los documentos de cada lado. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { casillas130De, compararCasillas, libro130, type Datos130 } from '../../../supabase/functions/_shared/erp10Cuadre130'
import type { DocCuadre } from '../../../supabase/functions/_shared/erp10Cuadre'

const datos = (o: Partial<Datos130> = {}): Datos130 => ({
  regimen: 'directa_simplificada', ingresos: new Map([['01', true], ['99', false]]), gastos: new Map([['15', true], ['99', false]]),
  rendimientoAnterior: null, amortizacionAnual: 0, bienes: [], anioEnCurso: 2026, personal: [], presentados: [], ...o,
})
const emit = (o: Partial<DocCuadre> = {}): DocCuadre => ({
  libro: 'emitida', ejercicio: 2026, actividad: 1, numero: 1, fecha: '2026-02-10', nif: 'A', factura: 'x', tramos: [{ base: 100000, pct: 2100, cuota: 21000, recargo: 0 }],
  retencion: { base: 100000, pct: 1500, cuota: 15000 }, total: 106000, grupo: '01', tipoFactura: 0, clave340: 0, ...o,
})
const gas = (o: Partial<DocCuadre> = {}): DocCuadre => ({
  libro: 'recibida', ejercicio: 2026, actividad: 1, numero: 1, fecha: '2026-02-12', nif: 'B', factura: 'y', tramos: [{ base: 20000, pct: 2100, cuota: 4200, recargo: 0 }],
  retencion: null, total: 24200, grupo: '15', tipoFactura: 1, clave340: null, ...o,
})

describe('130 del cuadre', () => {
  it('ingresos computables con retención y gastos del trimestre acumulado', () => {
    const l = libro130([emit(), gas(), emit({ numero: 2, fecha: '2026-05-01' }), gas({ numero: 2, grupo: '99' })], datos(), 2026, 1)
    expect(l).toEqual({ ingresosComputables: 100000, retenciones: 15000, gastosComputables: 20000 })
    expect(libro130([emit(), emit({ numero: 2, fecha: '2026-05-01' })], datos(), 2026, 2).ingresosComputables).toBe(200000)
  })
  it('el suplido de una emitida cuenta en el 01 (CUA1)', () => {
    const l = libro130([emit({ total: 106000 + 13426 })], datos(), 2026, 1)
    expect(l.ingresosComputables).toBe(100000 + 13426)
  })
  it('el suplido guardado de Sumied manda sobre el calculado', () => {
    expect(libro130([emit({ suplido: 5000 })], datos(), 2026, 1).ingresosComputables).toBe(105000)
    expect(libro130([emit({ suplido: 0, total: 106000 + 777 })], datos(), 2026, 1).ingresosComputables).toBe(100000)
  })
  it('A1 · el suplido que ERP10 apunta en el grupo 07 no cuenta dos veces; la de Sumied con el suplido guardado da lo mismo', () => {
    const d = datos({ ingresos: new Map([['01', true], ['07', true], ['99', false]]) })
    // ERP10: base 100.000 en el 01 y el suplido 13.426 como grupo 07 (ImporteIngreso2), sin retención: total = base + IVA + suplido.
    const erp = emit({ retencion: null, total: 121000 + 13426, grupos: [{ grupo: '01', importe: 100000 }, { grupo: '07', importe: 13426 }] })
    const sum = emit({ retencion: null, total: 121000 + 13426, suplido: 13426 })
    expect(libro130([erp], d, 2026, 1).ingresosComputables).toBe(113426)
    expect(libro130([sum], d, 2026, 1).ingresosComputables).toBe(113426)
    expect(casillas130De([erp], d, 2026, 1)).toEqual(casillas130De([sum], d, 2026, 1))
  })
  it('A1 · reparto de Sumied (GRP1) con suplido guardado: el suplido sigue contando una vez', () => {
    const d = datos({ ingresos: new Map([['01', true], ['02', true]]) })
    const x = emit({ retencion: null, total: 121000 + 500, suplido: 500, grupos: [{ grupo: '01', importe: 60000 }, { grupo: '02', importe: 40000 }] })
    expect(libro130([x], d, 2026, 1).ingresosComputables).toBe(100500)
  })
  it('una recibida usa su fecha del 130 si la lleva', () => {
    expect(libro130([gas({ fecha: '2026-03-30', fecha130: '2026-04-01' })], datos(), 2026, 1).gastosComputables).toBe(0)
    expect(libro130([gas({ fecha: '2026-03-30', fecha130: '2026-04-01' })], datos(), 2026, 2).gastosComputables).toBe(20000)
  })
  it('un documento repartido en dos grupos cuenta solo lo que computa', () => {
    const l = libro130([gas({ grupo: '15', grupos: [{ grupo: '15', importe: 5000 }, { grupo: '99', importe: 15000 }] })], datos(), 2026, 1)
    expect(l.gastosComputables).toBe(5000)
  })
  it('casillas: mismo dato en los dos lados, mismas casillas; con una diferencia, sale la casilla', () => {
    const a = casillas130De([emit(), gas()], datos(), 2026, 1) as unknown as Record<string, number>
    const b = casillas130De([emit(), gas({ tramos: [{ base: 20001, pct: 2100, cuota: 4200, recargo: 0 }] })], datos(), 2026, 1) as unknown as Record<string, number>
    expect(compararCasillas('modelo130', 2026, 1, a, a)).toEqual([])
    const d = compararCasillas('modelo130', 2026, 1, a, b)
    expect(d.map((x) => x.campo)).toContain('02')
    expect(d.every((x) => x.nivel === 2 && x.libro === 'modelo130' && x.clave.startsWith('modelo130|2026|T1|'))).toBe(true)
    expect(d.find((x) => x.campo === '02')!.valor_sumied).not.toBe(d.find((x) => x.campo === '02')!.valor_erp10)
  })
  it('P27 · el cuadre usa el mismo porcentaje de la 04 que la pantalla: 19 % con la llave de 2027 y la Renta de 2025 baja', () => {
    // Ingresos 2027 de 10.000 € sin gastos ni difícil justificación (directa normal): 03 = 10.000.
    const doc = emit({ ejercicio: 2027, fecha: '2027-02-10', retencion: null, total: 121000 })
    const d = (o: Partial<Datos130>) => datos({ regimen: 'directa_normal', anioEnCurso: 2027, ...o })
    const baja = { cifraNegocios: 6000000 }
    expect(casillas130De([doc], d({ renta: baja, llave2027: true }), 2027, 1)['04']).toBe(19000)
    expect(casillas130De([doc], d({ renta: baja, llave2027: false }), 2027, 1)['04']).toBe(20000)
    expect(casillas130De([doc], d({ renta: null, llave2027: true }), 2027, 1)['04']).toBe(20000)
    expect(casillas130De([doc], d({ renta: { cifraNegocios: 30000000 }, llave2027: true }), 2027, 1)['04']).toBe(20000)
  })
  it('P27 · sin decir nada, 2027 va al 19 %; con la llave apagada, al 20 %', () => {
    const doc = emit({ ejercicio: 2027, fecha: '2027-02-10', retencion: null, total: 121000 })
    expect(casillas130De([doc], datos({ regimen: 'directa_normal', anioEnCurso: 2027, renta: { cifraNegocios: 6000000 } }), 2027, 1)['04']).toBe(19000)
    expect(casillas130De([doc], datos({ regimen: 'directa_normal', anioEnCurso: 2027, renta: { cifraNegocios: 6000000 }, llave2027: false }), 2027, 1)['04']).toBe(20000)
  })
})
