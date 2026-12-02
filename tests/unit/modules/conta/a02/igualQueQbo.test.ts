// tests/unit/modules/conta/a02/igualQueQbo.test.ts
//
// A02 · Julio (01/12, 21:42): la factura de la autónoma es IGUAL que la de QBO (las mismas líneas y el mismo diseño): el mes
// en cada línea con la regla de QBO («Gestoría mensual · octubre 2026»), la laboral con su fila de grupo «Gestión laboral ·
// octubre 2026» y un trabajador por línea, Contasimple como QBO. Lo único distinto: sus conceptos (en las líneas mandadas) y
// la retención del 15 % por línea. Ninguna línea a 0 € «PAGO …». Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { armarRevision, type EntradaRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { TABLA_AUTONOMA, TABLA_QBO } from '../../../../../supabase/functions/_shared/cegidMandar'

let n = 0
const l = (concepto: string, texto: string, base: number, total: number, o: Partial<LineaMandada> = {}): LineaMandada => ({
  gcCobroId: `IQ${++n}`, cliente: 101, serie: '1', estado: 'mandada', concepto, texto, base, total, origen: null, ...o })
const comoQbo = { conceptos: TABLA_AUTONOMA.comoQbo!, nombres: TABLA_AUTONOMA.cegid }
const entrada = (mandado: LineaMandada[], o: Partial<EntradaRevision> = {}): EntradaRevision => ({
  mes: '2026-11', serie: '1', mandado,
  clientes: [{ codigo: 101, nombre: 'Cliente de Prueba, S.L.', nif: 'B00000000' }],
  conceptos: [
    { codigo: '00026', descripcion: 'Asesoria Emprendimiento', porIva: 21, conRetencion: true },
    { codigo: '0032', descripcion: 'Asesoria de empresa', porIva: 21, conRetencion: true },
    { codigo: '0002', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: true },
    { codigo: '0023', descripcion: 'VIGILANCIA DE NOTIFICACIONES', porIva: 21, conRetencion: false },
    { codigo: '0017', descripcion: 'RENTA ANUAL', porIva: 21, conRetencion: true },
  ],
  anteriores: [], ...o,
})
const filas = (r: ReturnType<typeof armarRevision>) => r.facturas[0].filas.map((a) => a.fila)

describe('A02 · la factura de la autónoma, igual que la de QBO', () => {
  it('cada servicio con el nombre de QBO y su mes (el de antes: QBO cobra a mes vencido); la laboral, en su grupo', () => {
    const r = armarRevision(entrada([
      l('0002', 'GESTION LABORAL ANA PRUEBA EJEMPLO', 20, 21.2),
      l('00026', 'Servicios Mensuales', 50, 53),
      l('0023', 'Vigilancia de Notificaciones', 10, 12.1),
      l('0002', 'GESTION LABORAL LUIS INVENTADO DEMO', 20, 21.2),
    ], { retiene: true, comoQbo }))
    expect(r.noCuadran).toEqual([])
    expect(filas(r)).toEqual([
      { tipo: 'linea', nombre: 'Gestoría mensual', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 5000, importeCent: 5000 },
      { tipo: 'grupo', nombre: 'Gestión laboral', mes: 'octubre 2026', explicacion: null, trabajadores: [
        { nombre: 'Ana Prueba Ejemplo', cantidad: 1, precioCent: 2000, importeCent: 2000 },
        { nombre: 'Luis Inventado Demo', cantidad: 1, precioCent: 2000, importeCent: 2000 }] },
      { tipo: 'linea', nombre: 'Vigilancia de notificaciones', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 1000, importeCent: 1000 },
    ])
    // La retención, línea a línea: 7,50 + 3,00 + 3,00; la vigilancia, sin ella. Total = lo cobrado.
    expect(r.facturas[0]).toMatchObject({ baseCent: 10000, ivaCent: 2100, retencion: { pct: 15, cent: 1350 }, totalCent: 10750 })
  })

  it('las mismas filas que QBO con los conceptos de QBO para los mismos cobros', () => {
    const anny = armarRevision(entrada([l('00026', 'GESTORIA MENSUAL', 50, 60.5), l('0002', 'GESTION LABORAL ANA PRUEBA EJEMPLO', 20, 24.2)], { retiene: true, comoQbo }))
    const qbo = armarRevision(entrada([l('00001', 'GESTORIA MENSUAL', 50, 60.5), l('0008', 'GESTION LABORAL ANA PRUEBA EJEMPLO', 20, 24.2)]))
    expect(filas(anny)).toEqual(filas(qbo))
  })

  it('la asesoría de empresa (0032) también es «Gestoría mensual · mes»; el mes del texto manda, como en QBO', () => {
    const r = armarRevision(entrada([l('0032', 'GESTORIA MENSUAL EMPRESA DEMO SL · Cuota septiembre 2026', 100, 106)], { retiene: true, comoQbo }))
    expect(filas(r)).toEqual([{ tipo: 'linea', nombre: 'Gestoría mensual', mes: 'septiembre 2026', explicacion: null, cantidad: 1, precioCent: 10000, importeCent: 10000 }])
  })

  it('un concepto suyo sin pareja en QBO (la renta), con su título y sin mes, como QBO hace con lo que no es de su tabla', () => {
    const r = armarRevision(entrada([l('0017', 'RENTA 2025', 100, 106)], { retiene: true, comoQbo }))
    expect(filas(r)).toEqual([{ tipo: 'linea', nombre: 'Renta anual', mes: null, explicacion: null, cantidad: 1, precioCent: 10000, importeCent: 10000 }])
  })

  it('ninguna línea a 0 € «PAGO dd.mm.aa»', () => {
    const r = armarRevision(entrada([l('00026', 'GESTORIA MENSUAL', 50, 53)], { retiene: true, comoQbo }))
    expect(filas(r).some((f) => f.tipo === 'linea' && (f.importeCent === 0 || /^PAGO/i.test(f.nombre)))).toBe(false)
  })

  it('QBO no tiene comoQbo: su tabla no cambia', () => {
    expect(TABLA_QBO.comoQbo).toBeUndefined()
  })
})
