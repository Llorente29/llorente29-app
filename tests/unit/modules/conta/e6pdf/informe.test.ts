// tests/unit/modules/conta/e6pdf/informe.test.ts
//
// E6pdf · El «Informe para el cliente» completo, como la maqueta (Informe_octubre_2026_LLORENTE29_FOOD.pdf) y con la
// lectura del asesor (lectura.ts). Las cifras de informe_completo.json y plataformas_completo.json son las de octubre de
// 2026 de una empresa de hostelería real (las de la maqueta, leídas en producción en solo lectura el 08/12), con los
// nombres cambiados: locales «Local Norte/Sur/Este», marcas «Marca A…I», empresa inventada.
//   1. Las cifras que pide la maqueta: ingresos 75.803,36; resultado 22.620,69; ene–oct −39.158,17; 2025 −5.410,69;
//      fondos propios −37.569. Plataformas: la maqueta daba 24.499,73 = 46 % de 53.279,68 contando Catcher; Julio (08/12):
//      Catcher es reparto, no plataforma → 24.145,81 = 45 %, y Catcher (353,92) aparte.
//   2. La lectura por reglas: el diagnóstico, los tres párrafos, «Lo bueno» / «Lo que pesa», los indicadores, las
//      recomendaciones y el glosario; y que cambian con las cifras (una empresa sana no recibe alarmas).
//   3. El PDF leído de vuelta, página a página; sin las plataformas, lo dice.
//   4. El Excel: las hojas nuevas, con fórmulas.

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import completo from './informe_completo.json'
import plataformasJson from './plataformas_completo.json'
import { aInformeCliente, type InformeCliente } from '@/modules/conta/lib/informeCliente'
import { aInformePlataformas } from '@/modules/conta/lib/informePlataformas'
import { nombreComercialCanal } from '@/modules/conta/lib/plataformas'
import type { ImagenInforme } from '@/modules/conta/analisis/imagen'
import { contenidoInforme, SECCIONES, textosDe } from '@/modules/conta/analisis/informe'
import { informePdf } from '@/modules/conta/analisis/informePdf'
import { informeExcel } from '@/modules/conta/analisis/informeExcel'
import { claves, cuantoMas, diagnostico, recomendaciones, textoCrece, type Trozo } from '@/modules/conta/analisis/lectura'
import { UMBRALES } from '@/modules/conta/analisis/umbrales'
import { aTesoreria } from '@/modules/conta/lib/tesoreria'
import { TESORERIA_FOODINT } from '../e6p/datosBalanceTesoreria'

const inf = (): InformeCliente => aInformeCliente(structuredClone(completo))
const plat = () => aInformePlataformas(structuredClone(plataformasJson))
const DESPACHO: ImagenInforme = { deQuien: 'despacho', nombre: 'Asesoría de Prueba E6pdf', contacto: 'hola@asesoria-prueba.invalid', pie: null, principal: '#00828a', acento: '#12bfae', logo: null }
const tr = (t: Trozo[] | null | undefined) => (t ?? []).map((x) => x.t).join('')

async function textos(pdf: Uint8Array): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: false }).promise
  const out: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    out.push(((await (await doc.getPage(p)).getTextContent()).items as { str?: string }[]).map((x) => x.str ?? '').join(' ').replace(/\s+/g, ' '))
  }
  return out
}

/** Una empresa sana: sin pérdidas, con fondos propios y con lo que tiene a corto por encima de lo que debe a corto. */
function sana(): InformeCliente {
  const x = inf()
  for (const l of x.pyg.lineas.filter((q) => q.total)) { l.anio = 40000; l.anioAnterior = 30000 }
  x.ratios.actual = { ...x.ratios.actual, fondosPropios: 80000, patrimonioNeto: 80000, liquidez: { valor: 1.6, motivo: null }, fondoManiobra: { valor: 30000, motivo: null },
    activoCorriente: 80000, pasivoCorriente: 50000, pasivo: 60000, activo: 140000, diasPago: { valor: 40, motivo: null } }
  // Lo que pesa, a la par que los ingresos.
  for (const c of ['6']) { const l = x.pyg.lineas.find((q) => q.codigo === c)!; l.anio = l.anioAnterior * 1.4 }
  for (const c of ['621', '623']) { const g = x.pyg.subgrupos.find((q) => q.codigo === c)!; g.anio = g.anioAnterior * 1.4 }
  const l7 = x.pyg.lineas.find((q) => q.codigo === '7')!; l7.anio = l7.anioAnterior * 1.4
  return x
}

describe('E6pdf · las cifras de la maqueta', () => {
  const c = contenidoInforme(inf(), DESPACHO, { local: 'Local', marca: 'Marca' }, plat())
  it('ingresos, resultado del mes y del año, y el año pasado', () => {
    expect(c.portada.cifras.map((k) => k.valor).slice(0, 3)).toEqual([75803.36, 22620.69, -39158.17])
    expect(c.portada.cifras[2].nota).toBe('2025: −5.411 €')
    expect(c.pyg.filas.at(-1)).toMatchObject({ mes: 22620.69, anio: -39158.17, anioAnterior: -5410.69 })
  })
  it('fondos propios −37.569 en el balance y en los indicadores', () => {
    expect(c.balance.financia[0]).toMatchObject({ texto: 'Fondos propios (incluye el resultado del año)', actual: -37569.17, anterior: 15313.97 })
    expect(c.balance.tiene.at(-1)).toMatchObject({ texto: 'Total', actual: 140780.4 })
    expect(c.balance.financia.at(-1)).toMatchObject({ texto: 'Total', actual: 140780.4 })
    expect(c.balance.indicadores.find((i) => i.id === 'fondosPropios')).toMatchObject({ actual: -37569.17, punto: 'corregir' })
  })
  it('plataformas 24.145,81 = 45 % de las ventas de marcas (53.279,68), sin el reparto (Catcher) y con su nombre comercial', () => {
    const p = c.marcasLocales.plataformas!
    expect(p.filas.at(-1)).toEqual({ nombre: 'Total', comision: 13331.36, promociones: 10814.45, total: 24145.81, tipo: 'total' })
    expect(p.filas.map((f) => f.nombre)).toEqual(['Glovo', 'Uber Eats', 'Just Eat', 'Total'])
    expect(tr(p.fuera)).toBe('No cuenta aquí lo que no es de una plataforma: Reparto Rápido, S.L. (353,92 €), apuntado también en servicios profesionales (623).')
    expect(p.filas[0]).toMatchObject({ nombre: 'Glovo', comision: 8813.3, promociones: 5737.61, total: 14550.91 })
    expect(tr(p.frase)).toBe('Comisiones y promociones juntas son 24.146 €: el 45 % de lo que venden las marcas.')
    const m = c.marcasLocales.marcas!
    expect(m.filas.at(-1)).toMatchObject({ nombre: 'Ventas de marcas (antes de promociones)', ventas: 53279.68, pct: 100 })
    expect(m.columnaPct).toBe('% de las ventas de marcas')
    // Las marcas de menos del 2 %, juntas en una fila, como la maqueta.
    expect(m.filas.find((f) => f.nombre.includes(','))).toMatchObject({ nombre: 'Marca I, Marca G, Marca B', ventas: 581.14 })
    expect(m.filas.find((f) => f.tipo === 'sin_asignar')).toMatchObject({ nombre: 'Sin marca (cuenta general de ventas)', ventas: 22005.81 })
  })
  it('por local, con «Común (sin repartir entre locales)» y el total', () => {
    expect(c.marcasLocales.locales?.filas.map((f) => [f.nombre, f.resultado])).toEqual([
      ['Local Norte', 5268.27], ['Local Sur', 13792.76], ['Local Este', 2877.82], ['Común (sin repartir entre locales)', 681.84], ['Total', 22620.69]])
  })
})

describe('E6pdf · la lectura, por reglas', () => {
  const c = contenidoInforme(inf(), DESPACHO, { local: 'Local', marca: 'Marca' }, plat())
  it('el diagnóstico de arriba: delicado, con sus cifras y lo prioritario', () => {
    expect(c.portada.diagnostico.tono).toBe('delicado')
    expect(tr(c.portada.diagnostico.trozos)).toBe('Octubre ha sido un buen mes (22.621 € de beneficio), pero el año va en pérdidas (−39.158 €), las pérdidas acumuladas ya se han comido lo que pusieron los socios y lo que vence en el año supera lo que tiene para pagarlo. Lo prioritario: reforzar los fondos propios y ordenar los pagos de los próximos meses.')
  })
  it('los tres párrafos de la maqueta: el mes, el año y por qué, y lo más delicado del balance', () => {
    const p = c.portada.parrafos.map(tr)
    expect(p[0]).toBe('Octubre cierra con 75.803 € de ingresos, casi el triple que octubre del año pasado (27.350 €), y un beneficio de 22.621 €: el mejor mes del año y el primero en positivo desde mayo.')
    expect(p[1]).toBe('Aun así, el año va en pérdidas: de enero a octubre la empresa pierde 39.158 € (el año pasado, en las mismas fechas, perdía 5.411 €). Los ingresos han crecido un 45 %, pero otros gastos se han multiplicado por 3,9, el personal casi se ha duplicado y los alquileres casi se han duplicado.')
    expect(p[2]).toBe('Lo más delicado está en el balance: las pérdidas acumuladas dejan los fondos propios (lo que es de los socios) en −37.569 € y las deudas a corto (120.277 €) superan todo lo que tiene a corto plazo (92.581 €). Al final del informe están 5 recomendaciones concretas.')
  })
  it('la cuenta de resultados en llano, «Lo bueno» y «Lo que pesa»', () => {
    expect(tr(c.pyg.llano)).toBe('De cada 100 € que ha ingresado de enero a octubre, 35 € se van en materia prima, 31 € en personal y 42 € en el resto de gastos; faltan 8 € para cubrirlo todo.')
    expect(tr(c.pyg.bueno)).toBe('Los ingresos han crecido un 45 % y la materia prima baja un 5 %: pasa del 54 % al 35 % de lo ingresado. Octubre demuestra que el negocio puede ganar dinero.')
    expect(tr(c.pyg.pesa)).toBe('Otros gastos (×3,9), personal (+97 %), alquileres (+93 %) y plataformas y otros servicios (+50 %) crecen más que los ingresos (+45 %). Juntos se llevan el 71 % de lo ingresado en el año.')
    // El punto del «% ingresos» frente a la referencia de la pantalla.
    expect(c.pyg.filas.filter((f) => f.punto).map((f) => [f.texto, f.punto])).toEqual([['4. Aprovisionamientos', 'vigilar'], ['6. Gastos de personal', 'bien'], ['D) Resultado del ejercicio', 'corregir']])
  })
  it('el balance en llano, sus indicadores con «qué significa» y el resumen', () => {
    expect(tr(c.balance.llano)).toBe('Lo que la empresa tiene (140.780 €) se paga con deudas (178.350 €) y con lo que es de los socios, los fondos propios (−37.569 €). Como los fondos propios son negativos, hoy la empresa debe más de lo que tiene.')
    const ind = Object.fromEntries(c.balance.indicadores.map((i) => [i.id, i]))
    expect(ind.liquidez).toMatchObject({ actual: 0.77, anterior: 0.83, punto: 'corregir', significa: 'Por cada euro que debe a corto tiene 77 céntimos para pagarlo (bien: desde 1,2).' })
    expect(ind.fondoManiobra).toMatchObject({ actual: -27695.85, punto: 'corregir' })
    expect(ind.deudaSobreActivo.punto).toBe('corregir')
    expect(ind.caja.significa).toBe('Más dinero en el banco que hace un año; a la vez, la deuda a largo ha pasado de 0 a 58.072 €. Da para menos de 2 semanas de gastos de un mes medio (49.435 €).')
    expect(tr(c.balance.resumen)).toBe('En resumen: la empresa tiene hoy más caja que hace un año, pero también más deuda y los fondos propios son negativos. Es un punto para revisar con la asesoría.')
  })
  it('marcas, locales y plataformas en llano', () => {
    expect(tr(c.marcasLocales.llano)).toBe('Las marcas venden 53.280 € en octubre, y las plataformas se quedan 24.146 € en comisiones y promociones: el 45 % de lo que venden. Por local, el que más deja es Local Sur (13.793 €), aunque no tiene personal apuntado y su resultado real es menor.')
  })
  it('las recomendaciones: lo delicado primero, cada una con su cifra', () => {
    const r = c.revisar.recomendaciones
    expect(r.map((x) => [x.id, x.tono])).toEqual([['fondosPropios', 'delicado'], ['liquidez', 'delicado'], ['personal', 'vigilar'], ['plataformas', 'vigilar'], ['diasPago', 'vigilar']])
    expect(tr(r[0].resto)).toContain('−37.569 €')
    expect(tr(r[0].resto)).toContain('causa de disolución')
    expect(tr(r[1].resto)).toContain('(120.277 €) supera lo que tiene a corto (92.581 €)')
    expect(tr(r[2].resto)).toContain('97 %')
    expect(tr(r[3].resto)).toContain('45 % de lo que venden las marcas (24.146 € en octubre)')
    expect(tr(r[3].resto)).toContain('en Glovo y Uber Eats:')
    expect(tr(r[4].resto)).toContain('92 días')
  })
  it('los avisos de la contabilidad, con los gastos excepcionales del mes (678), como la maqueta', () => {
    expect(c.revisar.frases.map((f) => f.fuerte)).toContain('Gastos excepcionales de octubre (6.808 €).')
    expect(c.revisar.intro).toContain('la asesoría recomienda')
  })
  it('el glosario: solo los términos que aparecen', () => {
    expect(c.glosario.map((g) => g.termino)).toEqual(['Fondos propios', 'Liquidez', 'Fondo de maniobra', 'A corto / a largo', 'Amortización', 'Promociones', 'Causa de disolución', 'Común (sin repartir)'])
    const sinPlat = contenidoInforme(inf(), DESPACHO)
    expect(sinPlat.glosario.map((g) => g.termino)).not.toContain('Promociones')
    // «Activo / pasivo» no sale: el informe dice «lo que tiene» y «deudas».
    expect(textosDe(c).join(' ')).not.toMatch(/\bactivo\b|\bpasivo\b/i)
  })
  it('una empresa sana no recibe alarmas: el diagnóstico va bien y no hay recomendaciones de balance', () => {
    const x = sana()
    const k = claves(x, plat())
    expect(diagnostico(k).tono).toBe('bien')
    expect(tr(diagnostico(k).trozos)).toBe('Octubre ha sido un buen mes (22.621 € de beneficio) y el año va bien: 40.000 € de beneficio de enero a octubre.')
    const ids = recomendaciones(k, plat()).map((r) => r.id)
    expect(ids).not.toContain('fondosPropios')
    expect(ids).not.toContain('liquidez')
    expect(ids).not.toContain('personal')
    expect(ids).not.toContain('diasPago')
    expect(ids).toContain('plataformas')   // las plataformas siguen llevándose el 45 %
  })
  it('los umbrales mandan: con el de plataformas al 50 % no se recomienda revisarlas', () => {
    const antes = UMBRALES.plataformasSobreVentas
    ;(UMBRALES as { plataformasSobreVentas: number }).plataformasSobreVentas = 50
    try { expect(recomendaciones(claves(inf(), plat()), plat()).map((r) => r.id)).not.toContain('plataformas') }
    finally { (UMBRALES as { plataformasSobreVentas: number }).plataformasSobreVentas = antes }
  })
  it('el nombre comercial de cada plataforma, sin tocar el canal de Folvy', () => {
    expect(nombreComercialCanal('Uber', 'uber')).toBe('Uber Eats')
    expect(nombreComercialCanal('JustEat', 'justeat')).toBe('Just Eat')
    expect(nombreComercialCanal('Glovo', 'glovo')).toBe('Glovo')
    expect(nombreComercialCanal('Mostrador', 'tpv-mostrador')).toBe('Mostrador')
    expect(nombreComercialCanal('Uber', null)).toBe('Uber')
  })
  it('las palabras de las comparaciones', () => {
    expect(cuantoMas(75803.36, 27349.52)).toBe('casi el triple que')
    expect(cuantoMas(64672, 62125)).toBe('casi lo mismo que')
    expect(cuantoMas(145, 100)).toBe('un 45 % más que')
    expect(cuantoMas(2300, 1000)).toBe('más del doble que')
    expect(cuantoMas(90, 100)).toBe('un 10 % menos que')
    expect(cuantoMas(75803, 1000)).toBe('75,8 veces lo de')
    expect(cuantoMas(10, 0)).toBeNull()
    expect(textoCrece(97.2, false)).toBe('casi se ha duplicado')
    expect(textoCrece(292, true)).toBe('se han multiplicado por 3,9')
    expect(textoCrece(45.1, true)).toBe('han crecido un 45 %')
    expect(textoCrece(-5.3, false)).toBe('ha bajado un 5 %')
  })
})

describe('E6pdf · la caja que viene (la previsión de la pestaña «Tesorería», #1053)', () => {
  const c = contenidoInforme(inf(), DESPACHO, { local: 'Local', marca: 'Marca' }, plat(), aTesoreria(structuredClone(TESORERIA_FOODINT)))
  it('su página en el índice, la frase llana, el día más justo y los pagos grandes', () => {
    expect(c.indice).toEqual([SECCIONES.pyg, SECCIONES.balance, SECCIONES.caja, SECCIONES.marcas, SECCIONES.avisos])
    const cj = c.balance.caja!
    expect(cj.hoy).toBe('2026-12-08')
    expect(tr(cj.llano)).toMatch(/^Hoy hay −34 € en los bancos\. En los próximos 90 días se prevé que entren unos [\d.]+ € y salgan unos [\d.]+ €\. El momento más justo sería el 3 de marzo, con −20\.702 €/)
    expect(cj.minimo).toMatchObject({ fecha: '2027-03-03' })
    expect(cj.barras).toHaveLength(13)
    expect(cj.salidas[0]).toMatchObject({ importe: -7215.22, estimado: true })
  })
  it('si la caja baja de cero, es la primera recomendación', () => {
    expect(c.revisar.recomendaciones[0]).toMatchObject({ id: 'cajaNegativa', tono: 'delicado', fuerte: 'Prever el 3 de marzo.' })
    expect(tr(c.revisar.recomendaciones[0].resto)).toContain('−20.702 €')
  })
  it('en el PDF, su página con el título que dice que es de hoy', async () => {
    const t = await textos(informePdf(jsPDF as never, c, DESPACHO))
    expect(t[0]).toMatch(/Balance y salud financiera 3 Caja: lo que entra y lo que sale 4 Marcas, locales y plataformas 5 Lo que conviene revisar 6/)
    expect(t[3]).toContain('Caja: lo que entra y lo que sale')
    expect(t[3]).toContain('hecha hoy (08/12/2026)')
    expect(t[3]).toContain('Los pagos grandes que vienen')
  })
})

describe('E6pdf · el PDF', () => {
  it('cinco partes y el glosario, como la maqueta, con sus cifras', async () => {
    const t = await textos(informePdf(jsPDF as never, contenidoInforme(inf(), DESPACHO, { local: 'Local', marca: 'Marca' }, plat()), DESPACHO))
    expect(t.length).toBeGreaterThanOrEqual(5)
    expect(t.length).toBeLessThanOrEqual(6)
    expect(t[0]).toContain('Octubre, en pocas palabras')
    expect(t[0]).toContain('En resumen, es un momento delicado:')
    expect(t[0]).toContain('casi el triple que octubre del año pasado (27.350 €)')
    expect(t[0]).toContain('75.803 €')
    expect(t[0]).toContain('–39.158 €')
    expect(t[0]).toMatch(/Cuenta de pérdidas y ganancias 2 Balance y salud financiera 3 Marcas, locales y plataformas 4 Lo que conviene revisar 5/)
    expect(t[1]).toContain(SECCIONES.pyg)
    expect(t[1]).toContain('D) Resultado del ejercicio 22.620,69')
    expect(t[1]).toContain('–5.410,69')
    expect(t[1]).toContain('Lo bueno')
    expect(t[1]).toContain('Lo que pesa')
    expect(t[2]).toContain(SECCIONES.balance)
    expect(t[2]).toContain('Fondos propios (incluye el resultado del año) –37.569 15.314')
    expect(t[2]).toContain('Los indicadores')
    expect(t[2]).toContain('En resumen:')
    expect(t[3]).toContain(SECCIONES.marcas)
    expect(t[3]).toContain('Ventas de marcas (antes de promociones) 53.279,68 100,0 %')
    expect(t[3]).toContain('Total 13.331,36 10.814,45 24.145,81')
    expect(t[3]).toContain('el 45 % de lo que venden las marcas')
    expect(t[3]).toContain('Uber Eats')
    expect(t[3]).toContain('Reparto Rápido, S.L. (353,92 €)')
    expect(t[3]).toContain('Común (sin repartir entre locales) 16.578,35 –15.896,51 681,84')
    const fin = t.slice(4).join(' ')
    expect(fin).toContain(SECCIONES.avisos)
    expect(fin).toContain('Reforzar los fondos propios.')
    expect(fin).toContain('En la contabilidad')
    expect(fin).toContain('Gastos excepcionales de octubre (6.808 €).')
    expect(fin).toContain('Las palabras de este informe')
    expect(t.join(' ')).not.toContain('−')   // el signo que no está en las letras no se cuela
    expect(t.join(' ')).not.toMatch(/[→]/)    // ni las flechas
  })
  it('sin la función de plataformas: las ventas por marca de la analítica y la frase de que falta', async () => {
    const c = contenidoInforme(inf(), DESPACHO)
    expect(c.marcasLocales.plataformas).toBeNull()
    expect(c.marcasLocales.sinPlataformas).toContain('saldrá aquí')
    expect(c.marcasLocales.marcas?.filas.at(-1)).toMatchObject({ nombre: 'Total', ventas: 75879.85 })
    const t = await textos(informePdf(jsPDF as never, c, DESPACHO))
    expect(t[3]).toContain('saldrá aquí en cuanto Sumied lo tenga')
  })
})

describe('E6pdf · el Excel', () => {
  it('las hojas de la maqueta, con fórmulas en las plataformas', async () => {
    const x = inf()
    const c = contenidoInforme(x, DESPACHO, { local: 'Local', marca: 'Marca' }, plat())
    const bytes = await informeExcel(x, c, DESPACHO, new Date('2026-12-08T10:00:00Z'))
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(bytes.buffer as ArrayBuffer)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Resumen', 'Cuenta de resultados', 'Balance y salud financiera', 'Marcas, locales y plataformas', 'Lo que conviene revisar'])
    const ml = wb.getWorksheet('Marcas, locales y plataformas')!
    let tot = 0, glovo = 0
    ml.eachRow((row, n) => { const v = String(row.getCell(1).value); if (v === 'Glovo') glovo = n; if (v === 'Total' && glovo && !tot) tot = n })
    expect(ml.getCell(`D${glovo}`).value).toMatchObject({ formula: `B${glovo}+C${glovo}`, result: 14550.91 })
    expect(ml.getCell(`D${tot}`).value).toMatchObject({ formula: `SUM(D${glovo}:D${tot - 1})`, result: 24145.81 })
    const bal = wb.getWorksheet('Balance y salud financiera')!
    let fp = 0
    bal.eachRow((row, n) => { if (String(row.getCell(1).value).startsWith('Fondos propios (incluye')) fp = n })
    expect(bal.getCell(`B${fp}`).value).toBe(-37569.17)
    const res = wb.getWorksheet('Resumen')!
    expect(String(res.getCell('A5').value)).toContain('Octubre ha sido un buen mes')
    const av = wb.getWorksheet('Lo que conviene revisar')!
    const todo: string[] = []
    av.eachRow((row) => todo.push(String(row.getCell(2).value)))
    expect(todo.join(' ')).toContain('Reforzar los fondos propios.')
    expect(todo.join(' ')).toContain('Las palabras de este informe')
  })
})
