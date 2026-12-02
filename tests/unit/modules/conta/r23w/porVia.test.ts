// tests/unit/modules/conta/r23w/porVia.test.ts
//
// R23w (Julio, 01/12: QBO ha visto errores) · «Lo que se factura en <mes>», separado por cómo se cobró: GoCardless por un lado;
// banco y tarjeta por otro, con su desglose. La forma y las cifras son las de producción de noviembre (conta_qbo_relacion_del_mes,
// 01/12): GoCardless 274 cobros, 20.113,24 €, todo en facturas nuevas; Banco 33 cobros, 7.009,69 € (nuevas 3.542,45, ya existían
// 3.467,24); Tarjeta 17 cobros, 1.947,85 € (nuevas 423,00, ya existían 524,85, suplido 1.000,00); total 29.070,78 €. Los
// clientes, nombres y números, inventados (T11). Comprueba que las vías suman lo cobrado, que cada apartado suma por vías lo mismo
// que en el cuadre, y que una factura con cobros de GoCardless y de banco se ve y cuenta una vez. Y el Excel y el PDF.

import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { jsPDF } from 'jspdf'
import { relacionDe } from '@/modules/conta/gestoria/r23/relacion'
import { apartadosDeVia, facturasEnPalabras, filasPorVia, lineasCuadre, resumenDelMes, tablasPorVia, tablasResumen, type ViaResumen } from '@/modules/conta/gestoria/r23n/resumen'
import { excelQbo, hojasExcelQbo } from '@/modules/conta/gestoria/r23n/excelQbo'
import { resumenPdf } from '@/modules/conta/gestoria/r23n/resumenPdf'

/** Reparte `total` céntimos en `n` cobros (el último se lleva el resto). */
const repartir = (total: number, n: number) => Array.from({ length: n }, (_, i) => (i < n - 1 ? Math.floor(total / n) : total - Math.floor(total / n) * (n - 1)))
type Cobro = Record<string, unknown>
const cobros: Cobro[] = []
const nueva = (clave: string, via: string, cliente: number, cent: number): Cobro =>
  ({ clave, fecha: '2026-11-04', via, cliente, nombre: `Cliente ${cliente} de prueba`, importe_cent: cent, nueva_cent: cent, partes: [{ que: 'nueva', cent, factura: null, serie: '1', porque: '' }] })
const existente = (clave: string, via: string, cliente: number, cent: number, factura: string): Cobro =>
  ({ clave, fecha: '2026-11-12', via, cliente, nombre: `Cliente ${cliente} de prueba`, importe_cent: cent, existente_cent: cent, partes: [{ que: 'existente', cent, factura, porque: '' }] })

// GoCardless: 274 cobros, 20.113,24 €, en facturas nuevas. Varios clientes tienen dos recibos (una factura con dos cobros).
repartir(2011324, 274).forEach((c, i) => cobros.push(nueva(`GC${i}`, 'GoCardless', 800000 + (i % 250), c)))
// Banco: 33 cobros. 20 a facturas nuevas (3.542,45 €), uno de ellos del cliente 800000, que también paga por GoCardless (la
// factura mezcla las dos vías); 13 pagan facturas que ya existían (3.467,24 €).
repartir(354245, 20).forEach((c, i) => cobros.push(nueva(`mov:N${i}`, 'Banco', i === 0 ? 800000 : 810000 + i, c)))
repartir(346724, 13).forEach((c, i) => cobros.push(existente(`mov:E${i}`, 'Banco', 820000 + i, c, `2026/1/${2500 + i}`)))
// Tarjeta: 17 cobros. 6 a facturas nuevas (423,00 €), 10 pagan facturas que ya existían (524,85 €) y un suplido de 1.000,00 €.
repartir(42300, 6).forEach((c, i) => cobros.push(nueva(`tpv:N${i}`, 'Tarjeta', 830000 + i, c)))
repartir(52485, 10).forEach((c, i) => cobros.push(existente(`tpv:E${i}`, 'Tarjeta', 840000 + i, c, `2026/1/${2600 + i}`)))
cobros.push({ clave: 'tpv:SUP', fecha: '2026-11-05', via: 'Tarjeta', cliente: 850000, nombre: 'Cliente 850000 de prueba', importe_cent: 100000, suplido_recibido_cent: 100000,
  partes: [{ que: 'suplido_recibido', cent: 100000, cuenta: '55500001', titular: 'Sociedad de Prueba SL', porque: '' }] })

const NUEVA = 2011324 + 354245 + 42300
const EXISTENTE = 346724 + 52485
const rel = relacionDe({ mes: '2026-11', total_cobros: 0, total_facturas: 0, cobrado_cent: 2907078, con_factura_nueva_cent: NUEVA, con_factura_existente_cent: EXISTENTE,
  pendiente_cent: 0, suplido_recibido_cent: 100000, diferencia_cent: 0, cuadra: true, frase: '', cobros, facturas: [], pagos_a_cuenta: [] })
const r = resumenDelMes(rel, null, null)
const pv = r.porVia
const via = (v: string) => pv.vias.find((x) => x.via === v)!
const suma = (xs: readonly ViaResumen[], k: keyof ViaResumen) => xs.reduce((t, x) => t + (x[k] as number), 0)

describe('R23w · lo cobrado, separado por GoCardless y por banco y tarjeta', () => {
  it('cada vía, con sus cobros y su importe, como en producción', () => {
    expect(pv.vias.map((x) => [x.via, x.cobros, x.cent])).toEqual([['GoCardless', 274, 2011324], ['Banco', 33, 700969], ['Tarjeta', 17, 194785]])
    expect([via('Banco').normalesCent, via('Banco').pagosCent]).toEqual([354245, 346724])
    expect([via('Tarjeta').normalesCent, via('Tarjeta').pagosCent, via('Tarjeta').suplidosCent]).toEqual([42300, 52485, 100000])
    expect(pv.gocardless.normalesCent).toBe(2011324)
    expect(apartadosDeVia(pv.gocardless)).toEqual([['Facturas nuevas del mes', 2011324], ['Pendientes (falta saber de quién son)', 0]])
  })
  it('los subtotales por vía suman lo cobrado: total 29.070,78 €, diferencia 0', () => {
    expect(pv.cobradoCent).toBe(2907078)
    expect(suma(pv.vias, 'cent')).toBe(pv.cobradoCent)
    expect(pv.gocardless.cent + pv.bancoYTarjeta.cent).toBe(pv.cobradoCent)
    expect(pv.bancoYTarjeta.cent).toBe(700969 + 194785)
    expect(pv.diferenciaCent).toBe(0)
    expect(pv.cuadra).toBe(true)
    // Cada vía reparte todo lo suyo: nada sin repartir.
    for (const v of pv.vias) {
      expect(v.sinRepartirCent).toBe(0)
      expect(v.normalesCent + v.simplificadasCent + v.suplidosCent + v.pagosCent + v.porAnadirCent + v.pendientesCent).toBe(v.cent)
    }
  })
  it('cada apartado, sumado por vías, es el del cuadre', () => {
    const c = r.cuadre
    expect(suma(pv.vias, 'normalesCent')).toBe(c.normalesCent)
    expect(suma(pv.vias, 'simplificadasCent')).toBe(c.simplificadasCent)
    expect(suma(pv.vias, 'suplidosCent')).toBe(c.suplidosCent)
    expect(suma(pv.vias, 'pagosCent')).toBe(c.pagosCent)
    expect(suma(pv.vias, 'porAnadirCent')).toBe(c.porAnadirCent)
    expect(suma(pv.vias, 'pendientesCent')).toBe(c.pendientesCent)
    expect(lineasCuadre(r).at(-1)).toEqual(['Diferencia', 0])
  })
  it('una factura con cobros de GoCardless y de banco se ve, y en el total cuenta una vez', () => {
    expect(pv.mixtas).toHaveLength(1)
    const m = pv.mixtas[0]
    expect(m.factura).toBe('Cliente 800000 de prueba (800000)')
    expect(m.vias.map((x) => [x.via, x.cobros])).toEqual([['GoCardless', 2], ['Banco', 1]])
    expect(m.cent).toBe(m.vias.reduce((t, x) => t + x.cent, 0))
    // GoCardless: 274 cobros en 250 facturas (24 clientes con dos recibos). Banco y tarjeta: 20 + 6 nuevas y 13 + 10 anteriores.
    expect(pv.gocardless.facturas).toBe(250)
    expect(pv.bancoYTarjeta.facturas).toBe(20 + 6 + 13 + 10)
    const total = filasPorVia(pv).at(-1)!
    expect(total.titulo).toBe('Total cobrado')
    expect(total.v.facturas).toBe(250 + 49 - 1)
    expect(total.v.cent).toBe(2907078)
    expect(pv.viasDeFactura.get('1|800000')).toEqual(['GoCardless', 'Banco'])
  })
  it('en palabras de oficina', () => {
    expect(facturasEnPalabras(pv.gocardless)).toBe('en 250 facturas nuevas del mes')
    expect(facturasEnPalabras(via('Tarjeta'))).toBe('en 16 facturas: 6 nuevas del mes y 10 que ya existían')
    for (const t of tablasPorVia(r)) expect(`${t.titulo} ${t.frase} ${t.total}`).not.toMatch(/cegid/i)
    expect(tablasPorVia(r)[0].total).toBe('Cobrado 29.070,78 € = GoCardless 20.113,24 € + banco y tarjeta 8.957,54 € · diferencia 0,00 €')
  })
  it('sin cobros: las vías a cero y la diferencia también', () => {
    const vacio = resumenDelMes(relacionDe({ mes: '2026-11', total_cobros: 0, total_facturas: 0, cobrado_cent: 0, facturas: [], cobros: [] }), null, null)
    expect([vacio.porVia.gocardless.cent, vacio.porVia.bancoYTarjeta.cent, vacio.porVia.diferenciaCent]).toEqual([0, 0, 0])
  })
})

describe('R23w · el Excel y el PDF, con «Cobrado por» y sus subtotales', () => {
  const datos = { empresa: 'GESTORÍA DE PRUEBA S.L.', mes: '2026-11', hecho: new Date('2026-12-01T07:30:00Z'), resumen: r, relacion: rel,
    noPendientes: { contasimple: [], porAnadir: [] } }
  it('la hoja «Cobros»: un cobro por fila, con «Cobrado por», y cada vía suma lo suyo', () => {
    const h = hojasExcelQbo(datos).hojas.find((x) => x.nombre === 'Cobros')!
    expect(h.columnas[0].titulo).toBe('Cobrado por')
    expect(h.filas).toHaveLength(274 + 33 + 17)
    const por = new Map<string, number>()
    for (const f of h.filas) por.set(String(f[0]), Math.round(((por.get(String(f[0])) ?? 0) + (f[4] as number)) * 100) / 100)
    expect([...por.entries()]).toEqual([['GoCardless', 20113.24], ['Banco', 7009.69], ['Tarjeta', 1947.85]])
    // Cada fila: lo repartido en los apartados es su importe.
    for (const f of h.filas) expect(Math.round((f.slice(5, 11) as number[]).reduce((t, x) => t + x, 0) * 100)).toBe(Math.round((f[4] as number) * 100))
  })
  it('el libro: «Cobrado por» en el Resumen, con el subtotal de banco y tarjeta y el total', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load((await excelQbo(datos)).buffer as ArrayBuffer)
    const res = wb.getWorksheet('Resumen')!
    const filas: (string | number)[][] = []
    res.eachRow((row) => filas.push((row.values as (string | number)[]).slice(1)))
    const i = filas.findIndex((x) => x[0] === 'Cobrado por: GoCardless, banco y tarjeta')
    expect(i).toBeGreaterThan(0)
    expect(filas.slice(i + 2, i + 7).map((x) => [x[0], x[1], x[2]])).toEqual([['GoCardless', 274, 20113.24], ['Banco', 33, 7009.69], ['Tarjeta', 17, 1947.85],
      ['Subtotal banco y tarjeta', 50, 8957.54], ['Total cobrado', 324, 29070.78]])
    expect(String(filas[i + 7][0])).toMatch(/^Diferencia: 0,00 €, cuadra al céntimo\. 1 factura lleva cobros de GoCardless y de banco o tarjeta/)
    expect(wb.getWorksheet('Cobros')).toBeTruthy()
  })
  it('el PDF lleva «Cobrado por» y la factura que mezcla vías', () => {
    const textos: string[] = []
    const Espia = function (o: ConstructorParameters<typeof jsPDF>[0]) {
      const doc = new jsPDF(o)
      const text = doc.text.bind(doc)
      doc.text = ((x: string | string[], ...resto: unknown[]) => { textos.push(...(Array.isArray(x) ? x : [x])); return (text as (...a: unknown[]) => typeof doc)(x, ...resto) }) as typeof doc.text
      return doc
    }
    resumenPdf(Espia as unknown as typeof jsPDF, r, { titulo: 'Lo que se factura en noviembre de 2026', subtitulo: 'Empresa de prueba · para QBO' })
    for (const t of tablasPorVia(r)) expect(textos).toContain(t.titulo)
    expect(textos).toContain('Subtotal banco y tarjeta')
    expect(textos).toContain('Total cobrado')
    expect(tablasResumen(r)[0].titulo).toBe('Cobrado por: GoCardless, banco y tarjeta')
  })
})
