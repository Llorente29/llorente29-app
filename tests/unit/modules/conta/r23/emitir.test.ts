// tests/unit/modules/conta/r23/emitir.test.ts
//
// R23 · PR 3 · De la revisión de QBO a lo que se emite (r23/emitir.ts): las líneas como las filas del PDF (la laboral, un
// trabajador por línea), el IVA repartido para dar exactamente lo cobrado al céntimo, y fuera lo que aún no se emite
// (suplidos, retención), con su porqué. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { loteAEmitir, repartirIva } from '@/modules/conta/gestoria/r23/emitir'
import type { Borrador } from '@/modules/conta/gestoria/r22/borradores'
import { filasDeFactura } from '@/modules/conta/gestoria/r22/lineas'

const linea = (gc: string, baseCent: number, totalCent: number) => ({ gcCobroId: gc, texto: 'X', concepto: { codigo: '00001', nombre: null }, baseCent, ivaPct: 21, totalCent, origen: null })
function borrador(codigo: number, filas: Borrador['filas'], lineas: ReturnType<typeof linea>[], extra: Partial<Borrador> = {}): Borrador {
  const baseCent = lineas.reduce((s, l) => s + l.baseCent, 0), totalCent = lineas.reduce((s, l) => s + l.totalCent, 0)
  return { clave: `1:${codigo}`, serie: '1', cliente: { codigo, nombre: `Cliente ${codigo}`, nif: 'B00000000', conNombre: true }, lineas, porTipo: [], baseCent, ivaCent: totalCent - baseCent,
    retencion: null, totalCent, forma: 'Domiciliación bancaria SEPA', filas, pagadoEl: null, cuenta: null, anteriores: [], avisos: [], suplidos: [], suplidosAt: null,
    mandadoCent: totalCent, fuera: [], correccionesAt: null, ...extra } as Borrador
}
const fl = (nombre: string, mes: string | null, importeCent: number) => ({ fila: { tipo: 'linea' as const, nombre, mes, explicacion: null, cantidad: 1, precioCent: importeCent, importeCent }, claves: [], avisos: [] })
const grupo = (nombre: string, mes: string, ts: [string, number][]) => ({ fila: { tipo: 'grupo' as const, nombre, mes, explicacion: null,
  trabajadores: ts.map(([n, c]) => ({ nombre: n, cantidad: 1, precioCent: c, importeCent: c })) }, claves: [], avisos: [] })

describe('R23 · el IVA de cada línea', () => {
  it('reparte los céntimos para dar exactamente el IVA cobrado', () => {
    // Tres cobros de 33,06 € de base (40,00 € cobrados cada uno): IVA cobrado 6,94 × 3 = 20,82; el 21 % de cada base, 6,94.
    expect(repartirIva([3306, 3306, 3306], 2082)).toEqual([694, 694, 694])
    expect(repartirIva([3306, 3306, 3306], 2083)).toEqual([695, 694, 694])
    // Si una línea tuviera que moverse más de un céntimo, no.
    expect(repartirIva([100], 30)).toBeNull()
  })
})

describe('R23 · lo que se emite de una serie', () => {
  it('R22g: el texto añadido en «Corregir» llega a la línea emitida, detrás del servicio y su mes', () => {
    const filas = filasDeFactura([
      { clave: 'T1', concepto: '0021', texto: 'Vigilancia de Notificaciones', baseCent: 1500 },
      { clave: 'T2', concepto: '0021', texto: 'Vigilancia de Notificaciones ABC EJEMPLO SL', baseCent: 1500, correccion: { texto: 'ABC Ejemplo, S.L.' } },
    ], '2026-11', new Map(), null)
    const l = loteAEmitir([borrador(7, filas, [linea('T1', 1500, 1815), linea('T2', 1500, 1815)])])
    expect(l.facturas[0].lineas.map((x) => x.concepto)).toEqual(['Vigilancia de notificaciones · octubre 2026', 'Vigilancia de notificaciones · octubre 2026 · ABC Ejemplo, S.L.'])
  })
  it('cada factura con sus cobros y sus líneas como las filas del PDF; la laboral, un trabajador por línea', () => {
    const f = borrador(901, [fl('Gestoría mensual', 'octubre 2026', 10000), grupo('Gestión laboral', 'octubre 2026', [['TRABAJADOR UNO', 2500], ['TRABAJADOR DOS', 2500]])],
      [linea('PM1', 10000, 12100), linea('PM2', 5000, 6050)])
    const l = loteAEmitir([f])
    expect(l.fuera).toEqual([])
    expect(l.facturas[0]).toEqual({ cliente: 901, nombre: 'Cliente 901', cobros: ['PM1', 'PM2'], total_cent: 18150, lineas: [
      { concepto: 'Gestoría mensual · octubre 2026', base_cent: 10000, iva_cent: 2100 },
      { concepto: 'Gestión laboral · octubre 2026 · TRABAJADOR UNO', base_cent: 2500, iva_cent: 525 },
      { concepto: 'Gestión laboral · octubre 2026 · TRABAJADOR DOS', base_cent: 2500, iva_cent: 525 }] })
    // La factura cuadra con sus cobros al céntimo.
    const x = l.facturas[0]
    expect(x.lineas.reduce((s, y) => s + y.base_cent + y.iva_cent, 0)).toBe(18150)
    expect(l.totalCent).toBe(18150)
  })
  it('fuera, con su porqué: los suplidos, la retención y lo que no cuadra; las que no tienen líneas no cuentan', () => {
    const ok = borrador(1, [fl('Gestoría mensual', 'octubre 2026', 10000)], [linea('A', 10000, 12100)])
    const sup = borrador(2, [fl('Otros trámites', null, 10000)], [linea('B', 10000, 12100)], { suplidos: [{ clave: 'B', cent: 2000, frase: 'Notaría' }] })
    const ret = borrador(3, [fl('Gestoría mensual', 'octubre 2026', 10000)], [linea('C', 10000, 12100)], { retencion: { pct: 15, cent: 1500 } as unknown as null })
    const mal = borrador(4, [fl('Gestoría mensual', 'octubre 2026', 9000)], [linea('D', 10000, 12100)])
    const vacia = borrador(5, [], [])
    const l = loteAEmitir([ok, sup, ret, mal, vacia])
    expect(l.facturas.map((f) => f.cliente)).toEqual([1])
    expect(l.fuera.map((f) => f.cliente)).toEqual([2, 3, 4])
    expect(l.fuera[0].porque).toMatch(/^Lleva suplidos/)
    expect(l.fuera[1].porque).toMatch(/^Lleva retención/)
    expect(l.fuera[2].porque).toMatch(/^Sus líneas suman 90,00 € de base y la factura 100,00 €/)
  })
})
