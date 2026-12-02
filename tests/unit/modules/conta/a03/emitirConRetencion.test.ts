// tests/unit/modules/conta/a03/emitirConRetencion.test.ts
//
// A03 · Emitir las facturas de la autónoma con su retención (r23/emitir.ts): cada línea con la suya (el 15 % de su base,
// redondeado en la línea, como lo comprueba conta_qbo_emitir), el total igual a lo cobrado y el asiento con la 473. Las líneas,
// iguales que las de QBO (Julio, 01/12, 21:42): el nombre y el mes de QBO, la laboral en su grupo con un trabajador por línea,
// cada uno con su retención. QBO, sin retención, como siempre. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { armarRevision, type EntradaRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { asientoDe, loteAEmitir } from '@/modules/conta/gestoria/r23/emitir'
import { TABLA_AUTONOMA } from '../../../../../supabase/functions/_shared/cegidMandar'

let n = 0
const l = (cliente: number, concepto: string, texto: string, base: number, total: number): LineaMandada => ({ gcCobroId: `E3${++n}`, cliente, serie: '1', estado: 'mandada', concepto, texto, base, total, origen: null })
const entrada = (mandado: LineaMandada[], o: Partial<EntradaRevision> = {}): EntradaRevision => ({
  mes: '2026-11', serie: '1', mandado, clientes: [{ codigo: 901, nombre: 'Cliente de Prueba', nif: '00000001R' }, { codigo: 902, nombre: 'Otro de Prueba', nif: '00000002W' }],
  conceptos: [{ codigo: '00026', descripcion: 'Asesoria Emprendimiento', porIva: 21, conRetencion: true }, { codigo: '0023', descripcion: 'VIGILANCIA DE NOTIFICACIONES', porIva: 21, conRetencion: false },
    { codigo: '0002', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: false }],
  anteriores: [], retiene: true, comoQbo: { conceptos: TABLA_AUTONOMA.comoQbo!, nombres: TABLA_AUTONOMA.cegid }, ...o })

describe('A03 · emitir con retención', () => {
  const r = armarRevision(entrada([l(901, '00026', 'GESTORIA MENSUAL', 50, 53), l(901, '0023', 'Vigilancia de Notificaciones', 10, 12.1),
    l(902, '00026', 'GESTORIA MENSUAL', 70, 74.2), l(902, '0002', 'GESTION LABORAL ANA PRUEBA', 20, 21.2), l(902, '0002', 'GESTION LABORAL LUIS DEMO', 20, 24.2),
    l(902, '0002', 'GESTION LABORAL EVA PRUEBA Y RAUL EJEMPLO', 40, 42.4)]))
  const lote = loteAEmitir(r.facturas)
  it('cada línea con su retención y el total igual a lo cobrado: nada queda fuera', () => {
    expect(lote.fuera).toEqual([])
    expect(lote.facturas.map((f) => [f.cliente, f.total_cent, f.lineas])).toEqual([
      [901, 6510, [{ concepto: 'Gestoría mensual · octubre 2026', base_cent: 5000, iva_cent: 1050, retencion_cent: 750 },
        { concepto: 'Vigilancia de notificaciones · octubre 2026', base_cent: 1000, iva_cent: 210 }]],
      [902, 16200, [{ concepto: 'Gestoría mensual · octubre 2026', base_cent: 7000, iva_cent: 1470, retencion_cent: 1050 },
        { concepto: 'Gestión laboral · octubre 2026 · Ana Prueba', base_cent: 2000, iva_cent: 420, retencion_cent: 300 },
        { concepto: 'Gestión laboral · octubre 2026 · Luis Demo', base_cent: 2000, iva_cent: 420 },
        { concepto: 'Gestión laboral · octubre 2026 · Eva Prueba', base_cent: 2000, iva_cent: 420, retencion_cent: 300 },
        { concepto: 'Gestión laboral · octubre 2026 · Raul Ejemplo', base_cent: 2000, iva_cent: 420, retencion_cent: 300 }]],
    ])
    expect(lote.totalCent).toBe(5300 + 1210 + 7420 + 2120 + 2420 + 4240)
  })
  it('la retención de cada línea es el 15 % de su base redondeado en la línea (lo que pide conta_qbo_emitir)', () => {
    for (const f of lote.facturas) for (const x of f.lineas) if (x.retencion_cent) expect(x.retencion_cent).toBe(Math.round(x.base_cent * 0.15))
  })
  it('el asiento: la 430 por lo cobrado, la 473 al debe por la retención, la 705 y la 477 al haber', () => {
    const ap = asientoDe(lote.facturas[0], { c430: '43000901', c705: '70500000', c477: '47700021', c521: [] })
    expect(ap).toEqual([{ cuenta: '43000901', debe: 6510, haber: 0 }, { cuenta: '47300000', debe: 750, haber: 0 }, { cuenta: '70500000', debe: 0, haber: 6000 }, { cuenta: '47700021', debe: 0, haber: 1260 }])
    expect(ap.reduce((t, a) => t + a.debe - a.haber, 0)).toBe(0)
  })
  it('QBO, sin retención: las líneas no llevan retencion_cent y el asiento, sin 473', () => {
    const q = loteAEmitir(armarRevision(entrada([l(901, '00001', 'GESTORIA MENSUAL', 60, 72.6)], { retiene: false, comoQbo: null })).facturas)
    expect(q.facturas[0].lineas.every((x) => !('retencion_cent' in x))).toBe(true)
    expect(asientoDe(q.facturas[0], { c430: '43000901', c705: '70500000', c477: '47700021', c521: [] }).map((a) => a.cuenta)).toEqual(['43000901', '70500000', '47700021'])
  })
  it('la factura de la laboral, en su grupo como QBO: la fila «Gestión laboral · octubre 2026» y un trabajador por línea', () => {
    const g = r.facturas.find((f) => f.cliente.codigo === 902)!.filas.map((a) => a.fila).find((x) => x.tipo === 'grupo')
    expect(g).toMatchObject({ tipo: 'grupo', nombre: 'Gestión laboral', mes: 'octubre 2026' })
    expect(g && g.tipo === 'grupo' ? g.trabajadores.map((t) => t.nombre) : []).toEqual(['Ana Prueba', 'Luis Demo', 'Eva Prueba', 'Raul Ejemplo'])
  })
})
