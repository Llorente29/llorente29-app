// tests/unit/modules/conta/r23p/resumen.test.ts
//
// R23p · Tres arreglos en «Lo que se factura en <mes>» (pantalla, Excel y PDF para QBO):
//   1. En «Pagos de facturas que ya existían», el nombre es el de la factura: su ficha de Sumied y, sin ficha, su nombre fiscal
//      de Cegid con su código. Nunca «Sin cliente» si Cegid tiene nombre.
//   2. Dos pagos sin número de factura no se juntan en una fila «Factura sin número»: cada uno en la suya, con su cobro y por qué.
//   3. En el cuadre, los cobros ya resueltos que aún no están en una factura (los de «Añadir N cobros») van aparte de los
//      pendientes de verdad, y la diferencia sigue en 0,00 €. Y la tarjeta del paso 3 (sin listas).
// La forma es la de producción del 30/11 (dos pagos con tarjeta de 60,00 € el mismo día, sin cliente en el CRM, y una sola
// factura de Cegid de ese importe ese día); los nombres, códigos y números, inventados (T11).

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { relacionDe } from '@/modules/conta/gestoria/r23/relacion'
import { claveDelCobro, cuantasNormales, filasExcelResumen, filasTarjeta, lineasCuadre, nombreDeFactura, resumenDelMes, textoVer } from '@/modules/conta/gestoria/r23n/resumen'
import { resumenPdf } from '@/modules/conta/gestoria/r23n/resumenPdf'

const POSIBLES = 'El CRM la da por facturada; falta saber cuál es. Puede ser: 2026/1/900537, 2026/1/900738.'
const rel = relacionDe({
  mes: '2026-11', total_cobros: 0, total_facturas: 0, cobrado_cent: 108900 + 24438 + 6000 + 6000 + 12100 + 6050 + 5000, con_factura_nueva_cent: 0,
  con_factura_existente_cent: 108900 + 24438 + 12000, pendiente_cent: 12100 + 6050 + 5000, suplido_recibido_cent: 0, diferencia_cent: 0, cuadra: true, frase: '',
  cobros: [
    // Sin ficha en Sumied: el cobro no tiene cliente; la factura de Cegid, sí.
    { clave: 'mov:A', fecha: '2026-11-18', via: 'Banco', cliente: null, nombre: null, importe_cent: 108900, partes: [{ que: 'existente', cent: 108900, factura: '2026/1/902745', porque: '' }] },
    // El cobro tiene su código, sin ficha: salía «Cliente 900718».
    { clave: 'mov:B', fecha: '2026-11-28', via: 'Banco', cliente: 900718, nombre: null, importe_cent: 24438, partes: [{ que: 'existente', cent: 24438, factura: '2026/4/900012', porque: '' }] },
    // Dos pagos con tarjeta de 60,00 € sin cliente y sin número: salían juntos, «Factura sin número · Sin cliente · 120,00 €».
    { clave: 'tpv:2026-11-03T14:14:23Z|60.00', fecha: '2026-11-03', via: 'Tarjeta', cliente: null, nombre: null, importe_cent: 6000,
      partes: [{ que: 'existente', cent: 6000, factura: null, porque: POSIBLES }] },
    { clave: 'tpv:2026-11-03T15:55:30Z|60.00', fecha: '2026-11-03', via: 'Tarjeta', cliente: null, nombre: null, importe_cent: 6000,
      partes: [{ que: 'existente', cent: 6000, factura: null, porque: POSIBLES }] },
    // Dos cobros ya resueltos que aún no están en una factura (GoCardless y banco con recargo) y uno pendiente de verdad.
    { clave: 'GC1', fecha: '2026-11-04', via: 'GoCardless', cliente: 900001, nombre: 'Cliente Uno', importe_cent: 12100, partes: [{ que: 'pendiente', cent: 12100, factura: null, porque: '' }] },
    { clave: 'mov:R', fecha: '2026-11-10', via: 'Banco', cliente: 900002, nombre: 'Cliente Dos', importe_cent: 6050, partes: [{ que: 'pendiente', cent: 6050, factura: null, porque: '' }] },
    { clave: 'mov:Q', fecha: '2026-11-20', via: 'Banco', cliente: null, nombre: null, importe_cent: 5000, partes: [{ que: 'pendiente', cent: 5000, factura: null, porque: 'Falta saber.' }] },
  ],
  facturas: [], pagos_a_cuenta: [],
})
const facturasCegid = new Map([
  ['2026/1/902745', { cliente: 901262, nombreFicha: null, nombreFiscal: 'ASESORÍA INVENTADA S.L.' }],
  ['2026/4/900012', { cliente: 900718, nombreFicha: null, nombreFiscal: 'SEGUROS INVENTADOS, S.A.' }],
])
const porAnadir = { cobros: 2, claves: ['GC1', 'mov:R', 'mov:R:recargo'] }

describe('R23p · lo que se factura en el mes: nombres, pagos sin número y cobros por añadir', () => {
  const r = resumenDelMes(rel, null, null, { facturasCegid, porAnadir })

  it('1 · el nombre de una factura que ya existía es el de Cegid (o su ficha), con su código; nunca «Sin cliente»', () => {
    const fila = (f: string) => r.pagos.lista.find((x) => x.factura === f)?.nombre
    expect(fila('2026/1/902745')).toBe('ASESORÍA INVENTADA S.L. (901262)')
    expect(fila('2026/4/900012')).toBe('SEGUROS INVENTADOS, S.A. (900718)')
    // La ficha de Sumied manda sobre el nombre fiscal; sin nada de Cegid, el del cobro.
    expect(nombreDeFactura({ cliente: 900718, nombreFicha: 'Seguros (ficha)', nombreFiscal: 'SEGUROS INVENTADOS, S.A.' }, 'Sin cliente')).toBe('Seguros (ficha) (900718)')
    expect(nombreDeFactura({ cliente: 900718, nombreFicha: null, nombreFiscal: '  ' }, 'Sin cliente')).toBe('Cliente 900718')
    expect(nombreDeFactura(null, 'Cliente Uno (900001)')).toBe('Cliente Uno (900001)')
    // Por su número corto también («1/902745», como lo guarda QBO).
    const corto = resumenDelMes(relacionDe({ ...rel, total_cobros: 0, total_facturas: 0, facturas: [], pagos_a_cuenta: [],
      cobros: [{ clave: 'mov:C', fecha: '2026-11-18', via: 'Banco', cliente: null, nombre: null, importe_cent: 100, partes: [{ que: 'existente', cent: 100, factura: '2026/1/902745', porque: '' }] }] }),
    null, null, { facturasCegid: new Map([['1/902745', facturasCegid.get('2026/1/902745')!]]) })
    expect(corto.pagos.lista[0].nombre).toBe('ASESORÍA INVENTADA S.L. (901262)')
    expect(r.pagos.lista.some((x) => x.nombre === 'Sin cliente')).toBe(false)
  })

  it('2 · dos pagos sin número de factura, cada uno en su fila, con su cobro y por qué no tiene número', () => {
    const sin = r.pagos.lista.filter((x) => x.factura === 'Sin número')
    expect(sin).toHaveLength(2)
    expect(sin.map((x) => x.pagadoMesCent)).toEqual([6000, 6000])
    for (const x of sin) {
      expect(x.nombre).toBe('Sin cliente en el CRM')
      expect(x.queda).toContain('03/11/2026 · 60,00 €')
      expect(x.queda).toContain(POSIBLES)
    }
    expect(r.pagos.totalCent).toBe(108900 + 24438 + 12000)
    expect(r.pagos.lista.some((x) => x.factura === 'Factura sin número')).toBe(false)
  })

  it('3 · los cobros ya resueltos sin factura, aparte de los pendientes; la diferencia, 0,00 €', () => {
    expect(claveDelCobro('mov:R:recargo')).toBe('mov:R')
    expect(claveDelCobro('tpv:2026-11-03T14:14:23Z|60.00:l2')).toBe('tpv:2026-11-03T14:14:23Z|60.00')
    expect(lineasCuadre(r).slice(-3)).toEqual([
      ['− Cobros decididos que aún no están en una factura (2 cobros)', 18150],
      ['− Pendientes (falta saber de quién son)', 5000],
      ['Diferencia', 0]])
    expect(r.cuadre.cuadra).toBe(true)
    // Sin cobros por añadir (o ya añadidos), la fila no sale y todo va a pendientes, como antes.
    const antes = resumenDelMes(rel, null, null, { facturasCegid })
    expect(lineasCuadre(antes).map(([t]) => t)).not.toContain('− Cobros decididos que aún no están en una factura (2 cobros)')
    expect(antes.cuadre.pendientesCent).toBe(23150)
    expect(antes.cuadre.diferenciaCent).toBe(0)
    // Uno solo: «(1 cobro)». F3b-2 · Sin «Añadir»: ningún texto pide pulsarlo.
    const uno = resumenDelMes(rel, null, null, { porAnadir: { cobros: 1, claves: ['GC1'] } })
    expect(lineasCuadre(uno).find(([t]) => t.includes('aún no están en una factura'))).toEqual(['− Cobros decididos que aún no están en una factura (1 cobro)', 12100])
    expect(lineasCuadre(uno).some(([t]) => /Añadir|pulsa/.test(t))).toBe(false)
  })

  it('3 · el Excel y el PDF llevan las dos filas', () => {
    const f = filasExcelResumen(r, { titulo: 'Lo que se factura en noviembre de 2026', subtitulo: 'Empresa Inventada' })
    expect(f).toContainEqual(['− Cobros decididos que aún no están en una factura (2 cobros)', 181.5])
    expect(f).toContainEqual(['− Pendientes (falta saber de quién son)', 50])
    expect(f.at(-2)).toEqual(['Diferencia', 0])
    const textos: string[] = []
    const Espia = function (o: ConstructorParameters<typeof jsPDF>[0]) {
      const doc = new jsPDF(o)
      const text = doc.text.bind(doc)
      doc.text = ((x: string | string[], ...resto: unknown[]) => { textos.push(...(Array.isArray(x) ? x : [x])); return (text as (...a: unknown[]) => typeof doc)(x, ...resto) }) as typeof doc.text
      return doc
    }
    resumenPdf(Espia as unknown as typeof jsPDF, r, { titulo: 'Lo que se factura en noviembre de 2026', subtitulo: 'Empresa Inventada · para QBO' })
    const todo = textos.join(' ').replace(/\s+/g, ' ')
    expect(todo).toContain('- Cobros decididos que aún no están en una factura (2 cobros)')
    expect(todo).toContain('- Pendientes (falta saber de quién son)')
    expect(todo).toContain('ASESORÍA INVENTADA S.L. (901262)')
    expect(textos).toContain('Cuadra al céntimo.')
  })

  it('la tarjeta del paso 3: una fila por apartado, los cobros por añadir y los pendientes, que suman lo cobrado', () => {
    const t = filasTarjeta(r)
    expect(t.map((x) => [x.id, x.cuantas, x.cent])).toEqual([
      ['normales', '0 facturas', 0], ['simplificadas', '0 facturas', 0], ['suplidos', '0 cobros', 0], ['pagos', '4 facturas', 145338],
      ['anadir', '2 cobros', 18150], ['pendientes', '1 cobro', 5000]])
    expect(t.reduce((s, x) => s + x.cent, 0)).toBe(r.cuadre.cobradoCent - r.cuadre.diferenciaCent)
    expect(t.find((x) => x.id === 'pagos')!.tablas).toHaveLength(1)
    expect(t.find((x) => x.id === 'anadir')!.titulo).toBe('Cobros decididos que aún no están en una factura (2 cobros)')
  })

  it('R23q · el enlace de cada fila dice qué abre: «Ver el cobro» / «Ver los N cobros» en los suplidos; «Ver la» / «Ver las N» en las facturas', () => {
    expect(textoVer(1, 'cobro')).toBe('Ver el cobro')
    expect(textoVer(3, 'cobro')).toBe('Ver los 3 cobros')
    expect(textoVer(1, 'factura')).toBe('Ver la')
    expect(textoVer(208, 'factura')).toBe('Ver las 208')
    const t = filasTarjeta(r)
    expect(t.find((x) => x.id === 'suplidos')!.ver).toBe('Ver los 0 cobros')
    expect(t.find((x) => x.id === 'pagos')!.ver).toBe('Ver las 4')
  })

  it('R23q · las facturas normales, por serie: la de la serie 1 es la del botón «Revisar las N facturas»', () => {
    const f = (n: number) => Array.from({ length: n }, () => ({}))
    expect(cuantasNormales([{ serie: '1', facturas: f(197) }, { serie: '3', facturas: f(11) }])).toBe('197 de la serie 1 · 11 de Contasimple')
    expect(cuantasNormales([{ serie: '1', facturas: f(1) }])).toBe('1 factura')
    expect(cuantasNormales([])).toBe('0 facturas')
  })
})
