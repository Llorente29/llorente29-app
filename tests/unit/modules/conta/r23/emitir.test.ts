// tests/unit/modules/conta/r23/emitir.test.ts
//
// R23 · PR 3 · De la revisión de QBO a lo que se emite (r23/emitir.ts): las líneas como las filas del PDF (la laboral, un
// trabajador por línea), el IVA de cada línea el de la revisión (R23r: línea a línea, r22/iva.ts), y fuera lo que aún no se emite
// (suplidos, retención), con su porqué. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { asientoDe, cuentaDeSuplido, loteAEmitir, type Cuenta521 } from '@/modules/conta/gestoria/r23/emitir'
import { ivaDeLinea } from '@/modules/conta/gestoria/r22/iva'
import type { Borrador } from '@/modules/conta/gestoria/r22/borradores'
import { filasDeFactura } from '@/modules/conta/gestoria/r22/lineas'
import { datosBorrador } from '@/modules/conta/gestoria/r22/pdf'
import { jsPDF } from 'jspdf'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { facturaQboPdf } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const linea = (gc: string, baseCent: number, totalCent: number) => ({ gcCobroId: gc, texto: 'X', concepto: { codigo: '00001', nombre: null }, baseCent, ivaPct: 21, totalCent, origen: null })
function borrador(codigo: number, filas: Borrador['filas'], lineas: ReturnType<typeof linea>[], extra: Partial<Borrador> = {}): Borrador {
  const baseCent = lineas.reduce((s, l) => s + l.baseCent, 0), totalCent = lineas.reduce((s, l) => s + l.totalCent, 0)
  // R23r · La cuota de cada línea de la factura, como la calcula la revisión (iva.ts): la de cada fila, redondeada.
  const ivaFilas = filas.flatMap((a) => (a.fila.tipo === 'linea' ? [ivaDeLinea(a.fila.importeCent, 21)] : a.fila.trabajadores.map((t) => ivaDeLinea(t.importeCent, 21))))
  return { clave: `1:${codigo}`, serie: '1', cliente: { codigo, nombre: `Cliente ${codigo}`, nif: 'B00000000', conNombre: true }, lineas, porTipo: [], ivaFilas, baseCent, ivaCent: totalCent - baseCent,
    retencion: null, totalCent, forma: 'Domiciliación bancaria SEPA', filas, pagadoEl: null, cuenta: null, anteriores: [], avisos: [], suplidos: [], suplidosAt: null,
    mandadoCent: totalCent, fuera: [], correccionesAt: null, ...extra } as Borrador
}
const fl = (nombre: string, mes: string | null, importeCent: number) => ({ fila: { tipo: 'linea' as const, nombre, mes, explicacion: null, cantidad: 1, precioCent: importeCent, importeCent }, claves: [], avisos: [] })
const grupo = (nombre: string, mes: string, ts: [string, number][]) => ({ fila: { tipo: 'grupo' as const, nombre, mes, explicacion: null,
  trabajadores: ts.map(([n, c]) => ({ nombre: n, cantidad: 1, precioCent: c, importeCent: c })) }, claves: [], avisos: [] })

describe('R23r · el IVA de cada línea emitida es el de la revisión (línea a línea)', () => {
  it('cada línea, su base al 21 % redondeada; la cuota de la factura y la 477, su suma', () => {
    // Vemporti (inventado): 20,00 + 400,00 + 200,00 + dos recargos de 1,65 → 4,20 + 84,00 + 42,00 + 0,35 + 0,35 = 130,90.
    const f = borrador(968, [fl('Gestión laboral', 'octubre 2026', 2000), fl('Otros trámites', null, 40000), fl('Gestoría mensual', 'octubre 2026', 20000),
      fl('Recargo por cobro devuelto', null, 165), fl('Recargo por cobro devuelto', null, 165)],
      [linea('A', 2000, 2420), linea('B', 40000, 48400), linea('C', 20000, 24200), linea('D', 165, 200), linea('E', 165, 200)])
    const l = loteAEmitir([f])
    expect(l.fuera).toEqual([])
    expect(l.facturas[0].lineas.map((x) => x.iva_cent)).toEqual([420, 8400, 4200, 35, 35])
    expect(l.facturas[0].total_cent).toBe(75420)
    const iva = asientoDe(l.facturas[0], { c430: '43000968', c705: '70500000', c477: '47700021', c521: [] }).find((x) => x.cuenta === '47700021')
    expect(iva?.haber).toBe(13090)
  })
  it('si la cuota de sus líneas no da lo cobrado, no se emite y se dice por qué (ya no se reparte ningún céntimo)', () => {
    const f = borrador(9, [fl('Gestoría mensual', 'octubre 2026', 3306), fl('Gestoría mensual', 'octubre 2026', 3306), fl('Gestoría mensual', 'octubre 2026', 3306)],
      [linea('A', 3306, 4000), linea('B', 3306, 4000), linea('C', 3306, 4001)])
    const l = loteAEmitir([f])
    expect(l.facturas).toEqual([])
    expect(l.fuera[0].porque).toBe('El IVA de sus líneas no da lo cobrado: míralo en la revisión.')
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
    expect(l.facturas[0]).toEqual({ cliente: 901, nombre: 'Cliente 901', cobros: ['PM1', 'PM2'], total_cent: 18150, suplidos: [], lineas: [
      { concepto: 'Gestoría mensual · octubre 2026', base_cent: 10000, iva_cent: 2100 },
      { concepto: 'Gestión laboral · octubre 2026 · TRABAJADOR UNO', base_cent: 2500, iva_cent: 525 },
      { concepto: 'Gestión laboral · octubre 2026 · TRABAJADOR DOS', base_cent: 2500, iva_cent: 525 }] })
    // La factura cuadra con sus cobros al céntimo.
    const x = l.facturas[0]
    expect(x.lineas.reduce((s, y) => s + y.base_cent + y.iva_cent, 0)).toBe(18150)
    expect(l.totalCent).toBe(18150)
  })
  it('fuera, con su porqué: la retención y lo que no cuadra; las que no tienen líneas no cuentan', () => {
    const ok = borrador(1, [fl('Gestoría mensual', 'octubre 2026', 10000)], [linea('A', 10000, 12100)])
    const ret = borrador(3, [fl('Gestoría mensual', 'octubre 2026', 10000)], [linea('C', 10000, 12100)], { retencion: { pct: 15, cent: 1500 } as unknown as null })
    const mal = borrador(4, [fl('Gestoría mensual', 'octubre 2026', 9000)], [linea('D', 10000, 12100)])
    const vacia = borrador(5, [], [])
    const l = loteAEmitir([ok, ret, mal, vacia])
    expect(l.facturas.map((f) => f.cliente)).toEqual([1])
    expect(l.fuera.map((f) => f.cliente)).toEqual([3, 4])
    // A03 · Una factura con retención que sus líneas no llevan: fuera, con las dos cifras.
    expect(l.fuera[0].porque).toMatch(/^Sus líneas suman 0,00 € de retención y la factura 15,00 €/)
    expect(l.fuera[1].porque).toMatch(/^Sus líneas suman 90,00 € de base y la factura 100,00 €/)
  })
})

describe('R23d · los suplidos', () => {
  // Un trámite cobrado por 1.000,00 €, con 300,00 € de suplido (notaría y registro): el resto, 700,00 €, es base 578,51 +
  // IVA 121,49 (r22/suplidos.ts). Así lo deja la revisión de QBO.
  const conSuplido = () => borrador(2, [fl('Constitución de sociedades', null, 57851)], [linea('B', 82645, 100000)],
    { baseCent: 57851, ivaCent: 12149, porTipo: [{ tipo: 21, baseCent: 57851, ivaCent: 12149 }], suplidos: [{ clave: 'B', cent: 30000, frase: 'Notaría y registro' }] })

  it('una factura con suplido: su línea con IVA, su «Suplidos» sin IVA y fuera de la base, y da lo cobrado al céntimo; su asiento', () => {
    const l = loteAEmitir([conSuplido()])
    expect(l.fuera).toEqual([])
    const f = l.facturas[0]
    expect(f.lineas).toEqual([{ concepto: 'Constitución de sociedades', base_cent: 57851, iva_cent: 12149 }])
    expect(f.suplidos).toEqual([{ frase: 'Notaría y registro', cent: 30000 }])
    expect(f.lineas[0].base_cent + f.lineas[0].iva_cent + f.suplidos[0].cent).toBe(100000)
    expect(asientoDe(f, { c430: '43000002', c705: '70500000', c477: '47700021', c521: ['52100077'] })).toEqual([
      { cuenta: '43000002', debe: 100000, haber: 0 }, { cuenta: '70500000', debe: 0, haber: 57851 },
      { cuenta: '47700021', debe: 0, haber: 12149 }, { cuenta: '52100077', debe: 0, haber: 30000 }])
  })

  it('el PDF de la factura emitida lleva la línea «Suplidos» fuera de la base, y el total de lo cobrado', async () => {
    const emisor = { nombre: 'Gestoría de Prueba, S.L.', nif: 'B00000001', direccion: ['Calle Ejemplo 1', '28000 Madrid'], contacto: null, logo: null }
    const pdf = facturaQboPdf(jsPDF as never, { ...datosBorrador(conSuplido(), emisor, { direccion: ['Calle Inventada 2', '28000 Madrid'] }), numero: '2026/1/2750', fecha: '2026-12-04' })
    const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: false }).promise
    const texto = ((await (await doc.getPage(1)).getTextContent()).items as { str?: string }[]).map((x) => x.str ?? '').join(' ').replace(/\s+/g, ' ')
    for (const x of ['Suplidos', 'Notaría y registro', '2026/1/2750', '578,51', '121,49', '300,00', '1.000,00']) expect(texto).toContain(x)
  })

  const c = (code: string, saldo: number, name = 'Suplidos CLIENTE DE PRUEBA, SL'): Cuenta521 => ({ id: `id-${code}`, code, name, saldo_cent: saldo })
  it('un cliente con una 521: ésa', () => {
    expect(cuentaDeSuplido([c('52100077', 0)], 30000)).toMatchObject({ tipo: 'esta', cuenta: { code: '52100077' } })
  })
  it('un cliente con dos 521: la que tiene el saldo deudor que cuadra con el suplido', () => {
    const r = cuentaDeSuplido([c('52100076', 12000, 'CONSTITUCION DE SOCIEDADES CLIENTE DE PRUEBA, SL'), c('52100077', 30000)], 30000)
    expect(r).toMatchObject({ tipo: 'esta', cuenta: { code: '52100077' } })
  })
  it('un cliente con dos 521 y ninguna (o las dos) cuadra: hay que elegir, con sus saldos', () => {
    expect(cuentaDeSuplido([c('52100076', 0), c('52100077', 12000)], 30000)).toEqual({ tipo: 'elegir', cuentas: [c('52100076', 0), c('52100077', 12000)] })
    expect(cuentaDeSuplido([c('52100076', 30000), c('52100077', 30000)], 30000).tipo).toBe('elegir')
  })
  it('un cliente sin ninguna 521: se abre la siguiente libre; nunca la genérica 52100000 sin elegirla', () => {
    expect(cuentaDeSuplido([], 30000)).toEqual({ tipo: 'abrir' })
    expect(cuentaDeSuplido([c('52100000', 30000, 'Suplidos')], 30000)).toEqual({ tipo: 'abrir' })
  })
})
