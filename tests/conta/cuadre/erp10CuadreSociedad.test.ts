// tests/conta/cuadre/erp10CuadreSociedad.test.ts
// CN5a · El cuadre de las facturas emitidas de una sociedad con ERP10. Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  cuadrarEmitidas, deFacturaT, empezandoPor, enQueDifieren, facturasDesde, fraseSociedad, repartirFacturas, trozosDeLectura, trozosPorLineas,
  type EmitidaSociedad, type EmitidaSumied, type TrozoErp10,
} from '../../../supabase/functions/_shared/erp10CuadreSociedad.ts'
import { facturaT } from '../../../supabase/functions/_shared/erp10Traer.ts'

const LEIDO = '2026-12-22T02:10:00Z'
const f = (n: number, p: Partial<EmitidaSociedad> = {}): EmitidaSociedad => ({
  factura: `2026/1/${n}`, ejercicio: 2026, serie: '1', documento: 1000 + n, fecha: '2026-12-01', fechaFactura: '2026-12-01', nif: 'B00000000',
  tramos: [{ base: 10000, tipo: 21, cuota: 2100 }], retencion: 0, total: 12100, ...p,
})
const s = (n: number, p: Partial<EmitidaSumied> = {}): EmitidaSumied => ({
  ...f(n), facturaId: `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`, origen: 'sumied', emitidaEn: '2026-12-01T09:00:00Z', entroEn: '2026-12-01T09:05:00Z', ...p,
})
const trozo = (emitidas: EmitidaSociedad[], sinSaber: EmitidaSociedad[] = []): TrozoErp10[] => [{ desde: '2026-12-01', hasta: '2026-12-31', leidoEn: LEIDO, emitidas, sinSaber }]
/** Regla 9: las cifras suman a la vista. */
const suma = (r: Record<string, number>) => {
  const n = (k: string) => r[`emitida.${k}`]
  expect(n('iguales') + n('distintas') + n('solo_sumied') + n('en_camino')).toBe(n('sumied'))
  expect(n('iguales') + n('distintas') + n('solo_erp10') + n('sin_libro') + n('sin_saber')).toBe(n('erp10'))
  expect(n('distintas') + n('solo_sumied') + n('solo_erp10') + n('sin_libro') + n('sin_saber')).toBe(n('diferencias'))
}

describe('CN5a · emitidas de una sociedad', () => {
  it('iguales: cuadra y lo dice con su cifra', () => {
    const c = cuadrarEmitidas([s(1), s(2)], trozo([f(2), f(1)]))
    expect(c.diferencias).toEqual([])
    expect(fraseSociedad(c.recuentos)).toBe('Cuadra: 2 facturas emitidas iguales al céntimo en Sumied y en ERP10.')
    suma(c.recuentos)
  })
  it('falta una en ERP10: una diferencia con su número (el caso de las 192)', () => {
    const c = cuadrarEmitidas([s(1), s(2, { ejercicio: null, serie: null, documento: null, entroEn: null })], trozo([f(1)]))
    expect(c.diferencias).toHaveLength(1)
    expect(c.diferencias[0]).toMatchObject({ campo: 'solo_sumied', factura: '2026/1/2', valor_sumied: '12100', diferencia: 12100, ejercicio: 2026, trimestre: 4, origen: 'sumied' })
    suma(c.recuentos)
  })
  it('un céntimo de diferencia sale, y una factura es UNA diferencia aunque cambien tres cosas', () => {
    const c = cuadrarEmitidas([s(1)], trozo([f(1, { total: 12101, tramos: [{ base: 10000, tipo: 21, cuota: 2101 }], fechaFactura: '2026-12-02' })]))
    expect(c.diferencias).toHaveLength(1)
    expect(c.diferencias[0]).toMatchObject({ campo: 'distinta', factura: '2026/1/1', diferencia: -1 })
    expect(c.diferencias[0].valor_sumied).toBe('total: 121,00 € · IVA al 21 %: 21,00 € · fecha de la factura: 01/12/2026')
    expect(c.diferencias[0].valor_erp10).toBe('total: 121,01 € · IVA al 21 %: 21,01 € · fecha de la factura: 02/12/2026')
    suma(c.recuentos)
  })
  it('VEX3 · la casilla de una venta sin IVA traída se compara, desde el 4T de 2026 y solo si se sabe en los dos lados', () => {
    const cruda = (TipoFactura: number, p: Record<string, unknown> = {}) => deFacturaT(facturaT({ Serie: '1', Documento: 1001, Fecha: 20261201, NumeroFactura: '2026/1/1', CuentaCliente: '43000001', CifCliente: 'B00000000',
      NombreCliente: 'INVENTADA', BaseImponible1: 100, PorcentajeIVA1: 0, CuotaIVA1: 0, TotalFactura: 100, TipoFactura, ...p }))
    expect([1, 6, 7, 4].map((t) => cruda(t).operacion)).toEqual(['E1', 'S2', 'E5', undefined])
    expect(cruda(6, { PorcentajeIVA1: 21, CuotaIVA1: 21, TotalFactura: 121 }).operacion).toBeUndefined()
    const mia = (p: Partial<EmitidaSumied>) => s(1, { origen: 'erp10', tramos: [{ base: 10000, tipo: 0, cuota: 0 }], total: 10000, ...p })
    const c = cuadrarEmitidas([mia({ operacion: 'E1' })], trozo([cruda(6)]))
    expect(c.diferencias).toHaveLength(1)
    expect(c.diferencias[0]).toMatchObject({ campo: 'distinta', valor_sumied: 'sin I.V.A.: exenta, sin casilla', valor_erp10: 'sin I.V.A.: inversión del sujeto pasivo, a la 122', diferencia: 0 })
    suma(c.recuentos)
    // Igual en los dos, sin saberlo en uno, nacida en Sumied o de lo ya presentado: no es una diferencia.
    const antes = { fecha: '2026-09-30', fechaFactura: '2026-09-30' }
    expect(enQueDifieren(mia({ operacion: 'S2' }), cruda(6))).toEqual([])
    expect(enQueDifieren(mia({ operacion: null }), cruda(6))).toEqual([])
    expect(enQueDifieren(mia({ operacion: 'E1' }), cruda(4))).toEqual([])
    expect(enQueDifieren(mia({ operacion: 'E2', origen: 'sumied' }), cruda(1))).toEqual([])
    expect(enQueDifieren(mia({ operacion: 'E1', ...antes }), { ...cruda(6), ...antes })).toEqual([])
  })
  it('VEX1 · una venta sin IVA fuera del libro dice cómo la marca ERP10; con IVA, o de códigos vacíos, no lleva marcas; y nunca un NIF ni un nombre', () => {
    const cruda = (n: number, p: Record<string, unknown>) => ({ Serie: '1', Documento: 1000 + n, Fecha: 20261014, NumeroFactura: `2026/1/${n}`, CuentaCliente: '43000001', CifCliente: 'US00000000',
      NombreCliente: 'INVENTADA', BaseImponible1: 100, PorcentajeIVA1: 0, CuotaIVA1: 0, TotalFactura: 100, ...p })
    const marcada = deFacturaT(facturaT(cruda(8, { TipoFactura: 4, ClaveRegimenIva1: '02', ClaveTipoFactura: 'F1', No303: false, Clave340: 0, TipoExencion: '', ClaveCifTercero: 'X0000000T', TipoOperacionTexto: 'una frase larga' })))
    expect(marcada.marcas).toBe('TipoFactura 4 · ClaveRegimenIva1 02 · ClaveTipoFactura F1')
    expect(deFacturaT(facturaT(cruda(7, { TipoFactura: 1, PorcentajeIVA1: 21, CuotaIVA1: 21, TotalFactura: 121 }))).marcas).toBeUndefined()
    const c = cuadrarEmitidas([s(0, { factura: '', documento: 1008, fueraDelLibro: true, total: 0, tramos: [], origen: 'erp10' })], trozo([marcada]))
    expect(c.diferencias.map((d) => [d.campo, d.detalle])).toEqual([['sin_libro', 'En ERP10: 100,00 € al 0 % (0,00 €) · TipoFactura 4 · ClaveRegimenIva1 02 · ClaveTipoFactura F1']])
    suma(c.recuentos)
    // ALT10 · La que lleva varios tipos dice la base y la cuota de cada uno; la que no tiene ni asiento, no.
    const dos = cuadrarEmitidas([s(0, { factura: '', documento: 1008, fueraDelLibro: true, total: 0, tramos: [], origen: 'erp10' })],
      trozo([f(8, { tramos: [{ base: 16738, tipo: 21, cuota: 3515 }, { base: 4171, tipo: 4, cuota: 167 }] }), f(9)]))
    expect(dos.diferencias.map((d) => d.detalle ?? null)).toEqual(['En ERP10: 167,38 € al 21 % (35,15 €) · 41,71 € al 4 % (1,67 €)', null])
  })
  it('está en ERP10 y no en Sumied; y si su asiento sí está, lo dice', () => {
    const c = cuadrarEmitidas([s(1), s(0, { factura: '', documento: 1008, fueraDelLibro: true, total: 0, tramos: [], origen: 'erp10' })], trozo([f(1), f(8), f(9)]))
    expect(c.diferencias.map((d) => [d.factura, d.campo])).toEqual([['2026/1/8', 'sin_libro'], ['2026/1/9', 'solo_erp10']])
    expect(c.recuentos['emitida.sumied']).toBe(1)
    suma(c.recuentos)
  })
  it('ERP10 renumera sus asientos: casa por el n.º de factura, se cuenta y no es una diferencia', () => {
    const c = cuadrarEmitidas([s(1), s(2)], trozo([f(1, { documento: 1002 }), f(2, { documento: 1001 })]))
    expect(c.diferencias).toEqual([])
    expect(c.recuentos['emitida.renumeradas']).toBe(2)
  })
  it('un número repetido en Sumied: son dos con el número mal, no una que falta en cada lado', () => {
    const c = cuadrarEmitidas([s(1), s(2, { factura: '2026/1/1' }), s(3, { factura: '2026/1/2' })], trozo([f(1), f(2), f(3)]))
    expect(c.diferencias.map((d) => [d.campo, d.numero, d.valor_sumied, d.valor_erp10])).toEqual([
      ['distinta', 1002, 'n.º de factura: 2026/1/1', 'n.º de factura: 2026/1/2'], ['distinta', 1003, 'n.º de factura: 2026/1/2', 'n.º de factura: 2026/1/3'],
    ])
    expect(c.recuentos['emitida.renumeradas']).toBe(0)
    suma(c.recuentos)
  })
  it('la metida a mano (sin clave en Sumied) casa por su número, con espacios y minúsculas de más', () => {
    const c = cuadrarEmitidas([s(1, { factura: '2026/s/38', ejercicio: null, serie: null, documento: null })], trozo([f(1, { factura: ' 2026/S/38 ' })]))
    expect(c.diferencias).toEqual([])
    expect(c.recuentos['emitida.renumeradas']).toBe(0)
  })
  it('un número repetido no sale cruzado, y la repetida que sobra en ERP10 sale', () => {
    const c = cuadrarEmitidas([s(1, { documento: 5, total: 100 }), s(1, { documento: 6, total: 200 })], trozo([f(1, { documento: 8, total: 200 }), f(1, { documento: 9, total: 100 }), f(1, { documento: 10, total: 200 })]))
    expect(c.recuentos['emitida.iguales']).toBe(2)
    expect(c.diferencias.map((d) => d.campo)).toEqual(['solo_erp10'])
    suma(c.recuentos)
  })
  it('la misma clave con otro número es la misma factura, con el número distinto', () => {
    const c = cuadrarEmitidas([s(1)], trozo([f(1, { factura: '2026/1/77' })]))
    expect(c.diferencias).toHaveLength(1)
    expect(c.diferencias[0].valor_erp10).toBe('n.º de factura: 2026/1/77')
  })
  it('recién emitida o que entró mientras se leía: en camino, no falta; a las dos horas, sí', () => {
    const sin = { ejercicio: null, serie: null, documento: null }
    const c = cuadrarEmitidas([
      s(1, { ...sin, emitidaEn: '2026-12-22T01:00:00Z', entroEn: null }), s(2, { entroEn: '2026-12-22T02:11:00Z' }), s(3, { ...sin, emitidaEn: '2026-12-22T00:09:00Z', entroEn: null }),
    ], trozo([]))
    expect(c.recuentos['emitida.en_camino']).toBe(2)
    expect(c.diferencias.map((d) => d.factura)).toEqual(['2026/1/3'])
    suma(c.recuentos)
  })
  it('emitida sin su asiento validado', () => {
    const c = cuadrarEmitidas([s(1, { sinAsiento: true, ejercicio: null, serie: null, documento: null, entroEn: null })], trozo([]))
    expect(c.diferencias[0].campo).toBe('sin_asiento')
  })
  it('las claves de las diferencias son únicas y estables de una noche a otra', () => {
    const dos = () => cuadrarEmitidas([], trozo([f(1, { documento: 8 }), f(1, { documento: 9 })])).diferencias.map((d) => d.clave)
    expect(new Set(dos()).size).toBe(2)
    expect(dos()).toEqual(dos())
  })
  it('compara por tipo de IVA, no por el hueco; y la retención y el NIF', () => {
    const a = f(1, { tramos: [{ base: 1, tipo: 10, cuota: 1 }, { base: 2, tipo: 21, cuota: 2 }] })
    expect(enQueDifieren(a, { ...a, tramos: [...a.tramos].reverse() })).toEqual([])
    expect(enQueDifieren(a, { ...a, nif: ' b-00000000' })).toEqual([])
    // CN5f · Con y sin «ES» es el mismo; el de otro país, no; y un NIF que empieza por ES sin ser un prefijo se queda como está.
    expect(enQueDifieren(a, { ...a, nif: 'ESB00000000' })).toEqual([])
    expect(enQueDifieren(a, { ...a, nif: 'PTB00000000' }).map((x) => x.que)).toEqual(['NIF'])
    expect(enQueDifieren({ ...a, nif: 'ES0000000' }, { ...a, nif: '0000000' }).map((x) => x.que)).toEqual(['NIF'])
    // CN5f · Sin NIF en ERP10 ni en la factura de Sumied (el que se enseña es el del proveedor): iguales. Si ERP10 tiene otro, no.
    expect(enQueDifieren({ ...a, nifHeredado: true }, { ...a, nif: '' })).toEqual([])
    expect(enQueDifieren({ ...a, nifHeredado: true }, { ...a, nif: 'B00000001' }).map((x) => x.que)).toEqual(['NIF'])
    expect(enQueDifieren(a, { ...a, nif: '' }).map((x) => x.que)).toEqual(['NIF'])
    // SOC4 · Sin número en ERP10, Sumied le pone el de su asiento: iguales. Con cualquier otro, no.
    expect(enQueDifieren({ ...a, factura: String(a.documento) }, { ...a, factura: '' })).toEqual([])
    expect(enQueDifieren({ ...a, factura: '77' }, { ...a, factura: '' }).map((x) => x.que)).toEqual(['n.º de factura'])
    expect(enQueDifieren(a, { ...a, retencion: 15, nif: '' }).map((x) => x.que)).toEqual(['retención', 'NIF'])
  })
  it('de la fila de ERP10: cliente es emitida, proveedor no, y otra cuenta no se adivina', () => {
    const fila = (c: string) => facturaT({ Serie: '1', Documento: 7, Fecha: 20261201, FechaFactura: 0, CuentaCliente: c, NumeroFactura: '2026/1/7', CifCliente: 'B00000000', BaseImponible1: 100, PorcentajeIVA1: 21, CuotaIVA1: 21, TotalFactura: 121 })
    const r = repartirFacturas([fila('43000001'), fila('44000001'), fila('40000001'), fila('41000001'), fila('55500000')])
    expect([r.emitidas.length, r.sinSaber.length]).toEqual([2, 1])
    expect(deFacturaT(fila('43000001'))).toEqual(f(7, { documento: 7 }))
  })
  it('los trozos: medio mes cada uno, sin huecos, y el último llega a fin de año', () => {
    const t = trozosDeLectura([2027, 2026], '2027-01-04')
    expect(t).toHaveLength(25)
    expect(t.slice(0, 2)).toEqual([{ desde: '2026-01-01', hasta: '2026-01-15' }, { desde: '2026-01-16', hasta: '2026-01-31' }])
    expect(t[3].hasta).toBe('2026-02-28')
    expect(t[23]).toEqual({ desde: '2026-12-16', hasta: '2026-12-31' })
    expect(t[24]).toEqual({ desde: '2027-01-01', hasta: '2027-12-31' })
    for (let i = 1; i < t.length; i++) expect(Date.parse(t[i].desde) - Date.parse(t[i - 1].hasta)).toBe(86_400_000)
    expect(trozosDeLectura([2026], '2026-12-22').slice(-2)).toEqual([{ desde: '2026-12-01', hasta: '2026-12-15' }, { desde: '2026-12-16', hasta: '2026-12-31' }])
  })

  describe('CN6 · los trozos de una sociedad dada de alta desde ERP10, por las líneas de cada mes', () => {
    const mes = (ejercicio: number, m: number, lineas: number) => ({ ejercicio, mes: m, lineas })
    const seguidos = (t: { desde: string; hasta: string }[]) => {
      expect([t[0].desde.slice(5), t[t.length - 1].hasta.slice(5)]).toEqual(['01-01', '12-31'])
      for (let i = 1; i < t.length; i++) expect(Date.parse(t[i].desde) - Date.parse(t[i - 1].hasta)).toBe(86_400_000)
    }
    it('con pocas o ninguna, un trozo por año: los años enteros', () => {
      expect(trozosPorLineas([2026, 2025], [mes(2026, 3, 40), mes(2026, 12, 9)])).toEqual([{ desde: '2025-01-01', hasta: '2025-12-31' }, { desde: '2026-01-01', hasta: '2026-12-31' }])
    })
    it('se juntan meses hasta 500 líneas (sumando sus tipos), sin huecos', () => {
      const t = trozosPorLineas([2026], [mes(2026, 1, 200), mes(2026, 1, 100), mes(2026, 2, 200), mes(2026, 3, 1), mes(2026, 9, 499)])
      expect(t).toEqual([{ desde: '2026-01-01', hasta: '2026-02-28' }, { desde: '2026-03-01', hasta: '2026-12-31' }])
      seguidos(t)
    })
    it('un mes de más de 1.500, en dos mitades; esté donde esté', () => {
      for (const m of [1, 2, 6, 12]) {
        const t = trozosPorLineas([2026], [mes(2026, m, 1501), mes(2026, 4, 300)])
        seguidos(t)
        expect(t.filter((x) => x.hasta.endsWith('-15'))).toEqual([{ desde: `2026-${String(m).padStart(2, '0')}-01`, hasta: `2026-${String(m).padStart(2, '0')}-15` }])
      }
      expect(trozosPorLineas([2026], Array.from({ length: 12 }, (_, i) => mes(2026, i + 1, 2000)))).toEqual(trozosDeLectura([2026], '2026-12-31'))
    })
  })
  it('CN6 · las facturas se comparan una a una desde un día: las de antes, fuera en los dos lados y contadas', () => {
    const vieja = { fecha: '2026-09-30', fechaFactura: '2026-09-30' }
    const t = trozo([f(1, vieja), f(2)])
    const x = facturasDesde('2026-10-01', [[s(1, vieja), s(2)], []], t)
    expect([x.antes, x.deSumied[0].length, x.trozos[0].emitidas.length]).toEqual([1, 1, 1])
    expect(cuadrarEmitidas(x.deSumied[0], x.trozos).diferencias).toEqual([])
    expect(t[0].emitidas).toHaveLength(2)
    const todo = facturasDesde(null, [[s(1, vieja)], []], t)
    expect([todo.antes, todo.deSumied[0].length, todo.trozos[0].emitidas.length]).toEqual([0, 1, 2])
  })

  it('CN5e · cada vuelta empieza por un trozo distinto, y los lee todos', () => {
    expect(empezandoPor(['a', 'b', 'c'], 0)).toEqual(['a', 'b', 'c'])
    expect(empezandoPor(['a', 'b', 'c'], 4)).toEqual(['b', 'c', 'a'])
    expect(empezandoPor([], 7)).toEqual([])
    expect(new Set([10, 11, 12].map((v) => empezandoPor(['a', 'b', 'c'], v)[0])).size).toBe(3)
  })
  it('la frase dice qué pasa y suma', () => {
    const c = cuadrarEmitidas([s(1), s(2, { emitidaEn: null, entroEn: null })], trozo([f(1, { total: 1 }), f(9)]))
    expect(fraseSociedad(c.recuentos)).toBe('No cuadra: 3 facturas (1 no está en ERP10, 1 está en ERP10 y no en Sumied, 1 no coincide). Iguales al céntimo: 0.')
  })
  it('una factura que en ERP10 lleva una cuenta que no es de cliente: es la misma, y sale una vez', () => {
    const c = cuadrarEmitidas([s(1), s(2, { ejercicio: null, serie: null, documento: null, entroEn: null })], trozo([], [f(1), f(2), f(9)]))
    expect(c.diferencias.map((x) => [x.campo, x.factura])).toEqual([['sin_saber', '2026/1/9']])
    suma(c.recuentos)
  })
  it('una recibida con el mismo número que una de Sumied no la tapa', () => {
    const c = cuadrarEmitidas([s(1, { ejercicio: null, serie: null, documento: null, entroEn: null })], trozo([], [f(1, { total: 500 })]))
    expect(c.diferencias.map((x) => x.campo).sort()).toEqual(['sin_saber', 'solo_sumied'])
    suma(c.recuentos)
  })
  it('la frase dice qué años miró', () => {
    expect(fraseSociedad({ 'emitida.iguales': 3 }, [2026, 2025])).toBe('Cuadra: 3 facturas emitidas de 2025 y 2026 iguales al céntimo en Sumied y en ERP10.')
  })
})
