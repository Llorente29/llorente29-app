// tests/unit/modules/conta/e6i/informe.test.ts
//
// E6i · El «Informe para el cliente» en PDF y en Excel (Listados › Analítica › Análisis). Las cifras son las de la prueba
// de E6d (tests/unit/modules/conta/e6d/informe_octubre_prueba.json): lo que devuelve conta_informe_cliente para la empresa
// INVENTADA de su prueba de staging, con las cifras de octubre de 2026 de Llorente29 Food (ingresos 75.803,36 y resultado
// 22.620,69). Aquí: la imagen (despacho o empresa), lo que dice el informe, el PDF leído de vuelta con pdfjs y el Excel
// abierto con exceljs (con sus fórmulas).

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import octubre from '../e6d/informe_octubre_prueba.json'
import { aInformeCliente, type InformeCliente } from '@/modules/conta/lib/informeCliente'
import { hayDespacho, imagenDelInforme, type ImagenInforme } from '@/modules/conta/analisis/imagen'
import { contenidoInforme, ficheroInforme, SECCIONES } from '@/modules/conta/analisis/informe'
import { corto, informePdf, rgb } from '@/modules/conta/analisis/informePdf'
import { informeExcel, sumandosPyg } from '@/modules/conta/analisis/informeExcel'
import { pngDePrueba } from '../r23n/logoDePrueba'

const inf = (): InformeCliente => aInformeCliente(structuredClone(octubre))
const DESPACHO: ImagenInforme = { deQuien: 'despacho', nombre: 'Asesoría de Prueba E6i', contacto: 'hola@asesoria-prueba.invalid', pie: null, principal: '#00828a', acento: '#12bfae', logo: null }
const EMPRESA = { nombre: 'Prueba E6d Informe, S.L.', correo: 'empresa@prueba.invalid', telefono: null, color: '#7a3e9d', logoPath: 'cuenta/logo-empresa.png' }

async function textos(pdf: Uint8Array): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: false }).promise
  const out: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    out.push(((await (await doc.getPage(p)).getTextContent()).items as { str?: string }[]).map((x) => x.str ?? '').join(' ').replace(/\s+/g, ' '))
  }
  return out
}

describe('E6i · el nombre del fichero', () => {
  it('«Informe_<mes>_<año>_<EMPRESA>»: mayúsculas, sin tildes y sin la forma jurídica', () => {
    expect(ficheroInforme('2026-10', 'LLORENTE29 FOOD, S.L.', 'pdf')).toBe('Informe_octubre_2026_LLORENTE29_FOOD.pdf')
    expect(ficheroInforme('2026-11', 'Empresa de Ejemplo S.L.', 'pdf')).toBe('Informe_noviembre_2026_EMPRESA_DE_EJEMPLO.pdf')
    expect(ficheroInforme('2026-10', 'Prueba E6d Informe, S.L.', 'xlsx')).toBe('Informe_octubre_2026_PRUEBA_E6D_INFORME.xlsx')
    expect(ficheroInforme('2026-03', 'Cañas y Tapas SLU', 'pdf')).toBe('Informe_marzo_2026_CANAS_Y_TAPAS.pdf')
    expect(ficheroInforme('2026-01', 'Construcciones Pérez, S.A.', 'pdf')).toBe('Informe_enero_2026_CONSTRUCCIONES_PEREZ.pdf')
    expect(ficheroInforme('2026-01', '', 'pdf')).toBe('Informe_enero_2026_EMPRESA.pdf')
  })
})

describe('E6i · con qué imagen sale: la del despacho o, sin despacho, la de la empresa', () => {
  const cuentaDespacho = { name: 'Asesoría QBO', legal_name: 'QBO INTEGRITY S.L.', contacto_email: 'contacto@asesoriaqbo.es', despacho_empresa_id: 'emp-despacho',
    despacho_color_principal: '#00828A', despacho_color_acento: '#12BFAE', despacho_pie: '' }
  it('una asesoría: su nombre, su correo, sus colores y su logotipo (el de la cuenta antes que el de su empresa)', () => {
    const r = imagenDelInforme({ cuenta: { ...cuentaDespacho, logo_url: 'https://x.invalid/account-logos/c/despacho-1.png' }, asesoria: true, empresa: EMPRESA, rutaLogoEmpresaDespacho: 'c/qbo.png' })
    expect(r.imagen).toEqual({ deQuien: 'despacho', nombre: 'Asesoría QBO', contacto: 'contacto@asesoriaqbo.es', pie: null, principal: '#00828a', acento: '#12bfae' })
    expect(r.logo).toEqual({ tipo: 'url', url: 'https://x.invalid/account-logos/c/despacho-1.png' })
    expect(imagenDelInforme({ cuenta: cuentaDespacho, asesoria: true, empresa: EMPRESA, rutaLogoEmpresaDespacho: 'c/qbo.png' }).logo).toEqual({ tipo: 'ruta', ruta: 'c/qbo.png' })
  })
  it('un despacho sin colores: los de Sumied; sin correo de contacto, el de cobro; con texto al pie, ese', () => {
    const r = imagenDelInforme({ cuenta: { name: 'Gestoría Uno', billing_email: 'cobros@uno.invalid', despacho_empresa_id: 'e1', despacho_pie: 'Gestoría Uno · Madrid' }, asesoria: false, empresa: EMPRESA })
    expect(r.imagen).toMatchObject({ deQuien: 'despacho', nombre: 'Gestoría Uno', contacto: 'cobros@uno.invalid', pie: 'Gestoría Uno · Madrid', principal: '#0b4f7c', acento: '#12bfae' })
    expect(r.logo).toBeNull()
  })
  it('sin despacho (ni asesoría ni «Datos e imagen» puestos): la propia empresa, con su color y su logotipo de Ajustes', () => {
    expect(hayDespacho({ name: 'Foodint' }, false)).toBe(false)
    expect(hayDespacho(null, false)).toBe(false)
    expect(hayDespacho({ name: 'X', despacho_color_principal: '#112233' }, false)).toBe(true)
    const r = imagenDelInforme({ cuenta: { name: 'Foodint', billing_email: 'no-sale@x.invalid' }, asesoria: false, empresa: EMPRESA })
    expect(r.imagen).toEqual({ deQuien: 'empresa', nombre: 'Prueba E6d Informe, S.L.', contacto: 'empresa@prueba.invalid', pie: null, principal: '#7a3e9d', acento: '#12bfae' })
    expect(r.logo).toEqual({ tipo: 'ruta', ruta: 'cuenta/logo-empresa.png' })
    expect(imagenDelInforme({ cuenta: null, asesoria: false, empresa: { ...EMPRESA, color: null, logoPath: null } }).imagen.principal).toBe('#0b4f7c')
  })
})

describe('E6i · lo que dice el informe', () => {
  const c = contenidoInforme(inf(), DESPACHO)
  const frase = (i: number) => c.portada.parrafos[i].map((t) => t.t).join('')
  it('en pocas palabras: los ingresos, el resultado, el año y cuántos puntos revisar', () => {
    expect(c.portada.titulo).toBe('Octubre, en pocas palabras')
    expect(frase(0)).toBe('Octubre cierra con 75.803 € de ingresos, 75,8 veces lo de octubre del año pasado (1.000 €), y un beneficio de 22.621 €: el mejor mes del año.')
    expect(frase(1)).toBe('Aun así, el año va en pérdidas: de enero a octubre la empresa pierde 39.158 € (el año pasado, en las mismas fechas, perdía 5.411 €). Los ingresos se han multiplicado por 160,3, y ningún gasto crece más que ellos.')
    expect(frase(2)).toMatch(/^Lo más delicado está en el balance: .* Al final del informe están 4 recomendaciones concretas\.$/)
    expect(c.portada.cifras.map((k) => k.valor)).toEqual([75803.36, 22620.69, -39158.17, expect.any(Number)])
    expect(c.portada.cifras[2].nota).toBe('2025: −5.411 €')
    expect(c.portada.barras).toHaveLength(12)
    expect(c.pie).toBe('Asesoría de Prueba E6i · hola@asesoria-prueba.invalid · contabilidad a 31/10/2026')
    expect(c.indice).toEqual([SECCIONES.pyg, SECCIONES.balance, SECCIONES.marcas, SECCIONES.avisos])
  })
  it('la cuenta de resultados: sin las líneas a cero, con sus columnas y la variación que mejora o empeora', () => {
    expect(c.pyg.columnas).toEqual(['Oct. 2026', 'Oct. 2025', 'Ene–oct 2026', '% ingresos', 'Ene–oct 2025', 'Variación'])
    expect(c.pyg.filas.map((f) => f.texto)).toEqual(['1. Importe neto de la cifra de negocios', '4. Aprovisionamientos', '6. Gastos de personal', '7. Otros gastos de explotación',
      'Otros resultados', 'A) Resultado de explotación', '12. Ingresos financieros', '13. Gastos financieros', 'B) Resultado financiero', 'C) Resultado antes de impuestos', 'D) Resultado del ejercicio'])
    const d = c.pyg.filas.at(-1)!
    expect(d).toMatchObject({ clase: 'resultado', mes: 22620.69, anio: -39158.17, pct: '−24,4 %' })
    const ventas = c.pyg.filas[0]
    expect(ventas.mejora).toBe(true)
    expect(c.pyg.filas[1].mejora).toBe(false)   // las compras crecen: empeora
  })
  it('quién se lleva cada cosa: por local (con lo común sin repartir y lo sin local) y por marca, con sus totales', () => {
    expect(c.marcasLocales.reparto.columnas.map((k) => k.nombre)).toEqual(['Local E6d dos', 'Local E6d uno', 'Sin asignar', 'Total'])
    expect(c.marcasLocales.locales?.filas.map((f) => [f.nombre, f.ingresos, f.gastos, f.resultado])).toEqual([
      ['Local E6d uno', 40079.54, -24172.11, 15907.43], ['Local E6d dos', 2000, -1591, 409], ['Común (sin repartir entre locales)', 0, -13685.28, -13685.28],
      ['Sin local', 33800.31, -13810.77, 19989.54], ['Total', 75879.85, -53259.16, 22620.69]])
    expect(c.marcasLocales.marcas?.titulo).toBe('Ventas de octubre por marca')
    expect(c.marcasLocales.marcas?.filas.map((f) => [f.nombre, f.ventas, Math.round((f.pct ?? 0) * 10) / 10])).toEqual([['Marca E6d', 42079.54, 55.5], ['Sin marca', 33800.31, 44.5], ['Total', 75879.85, 100]])
    expect(c.marcasLocales.canales).toBeNull()   // las ventas llevan canal y los gastos no: no se enseña lo que «deja» cada canal
  })
  it('sin locales: solo la columna del total; sin marcas, sin su tabla', () => {
    const x = inf()
    x.analitica.porLocal = x.analitica.porLocal.filter((f) => f.tipo !== 'asignado')
    x.analitica.porMarca = x.analitica.porMarca.filter((f) => f.tipo !== 'asignado')
    const s = contenidoInforme(x, DESPACHO)
    expect(s.marcasLocales.reparto.columnas.map((k) => k.nombre)).toEqual(['Total'])
    expect(s.marcasLocales.reparto.filas.every((f) => f.valores.length === 1)).toBe(true)
    expect(s.marcasLocales.locales).toBeNull()
    expect(s.marcasLocales.marcas).toBeNull()
  })
  it('los avisos, en frases; quién los revisa depende de si hay despacho', () => {
    expect(c.revisar.frases[0]).toMatchObject({ fuerte: '27.496,05 € de gasto sin local.' })
    expect(c.revisar.intro).toContain('la asesoría recomienda')
    expect(contenidoInforme(inf(), { ...DESPACHO, deQuien: 'empresa' }).revisar.intro).toContain('conviene mirar esto primero')
    expect(c.revisar.incoherencias).toBe(0)
  })
  it('el valor corto bajo las barras y los colores', () => {
    expect(corto(22620.69)).toBe('+22,6k')
    expect(corto(-409)).toBe('–409')
    expect(corto(0.2)).toBe('0')
    expect(rgb('#00828A')).toEqual([0, 130, 138])
    expect(rgb('mal')).toEqual([11, 79, 124])
  })
})

describe('E6i · el PDF', () => {
  it('lleva el nombre del despacho, las cifras de arriba, la cuenta de resultados, el balance, los locales y los avisos', async () => {
    const pdf = informePdf(jsPDF as never, contenidoInforme(inf(), DESPACHO), DESPACHO)
    const t = await textos(pdf)
    expect(t.length).toBeGreaterThanOrEqual(5)
    expect(t[0]).toContain('Asesoría de Prueba E6i')
    expect(t[0]).toContain('Prueba E6d Informe, S.L.')
    expect(t[0]).toContain('Informe de gestión · octubre 2026')
    expect(t[0]).toContain('Octubre, en pocas palabras')
    expect(t[0]).toContain('75.803 €')
    expect(t[0]).toContain('–39.158 €')
    expect(t[0]).toContain('Resultado mes a mes')
    expect(t[0]).toMatch(/Cuenta de pérdidas y ganancias 2 Balance y salud financiera 3 Marcas, locales y plataformas 4 Lo que conviene revisar 5/)
    expect(t[0]).toContain('contabilidad a 31/10/2026')
    expect(t[0]).toContain(`página 1 de ${t.length}`)
    expect(t[1]).toContain('75.803,36')
    expect(t[1]).toContain('D) Resultado del ejercicio 22.620,69')
    expect(t[1]).toContain('–39.158,17')
    expect(t[2]).toContain('Balance y salud financiera')
    expect(t[3]).toContain('Local E6d uno')
    expect(t[3]).toContain('Ventas de octubre por marca')
    const fin = t.slice(4).join(' ')
    expect(fin).toContain('27.496,05 € de gasto sin local.')
    expect(fin).toContain('Faltan las nóminas de febrero 2026.')
    expect(t.join(' ')).not.toContain('−')   // el signo que no está en las letras no se cuela
  })
  it('con logotipo: va la imagen; sin despacho: arriba sale la propia empresa', async () => {
    const conLogo = informePdf(jsPDF as never, contenidoInforme(inf(), DESPACHO), { ...DESPACHO, logo: { base64: pngDePrueba(120, 120), formato: 'PNG' } })
    expect(Buffer.from(conLogo).toString('latin1')).toContain('/Subtype /Image')
    const sinDespacho: ImagenInforme = { deQuien: 'empresa', nombre: 'Prueba E6d Informe, S.L.', contacto: null, pie: null, principal: '#0b4f7c', acento: '#12bfae', logo: null }
    const t = await textos(informePdf(jsPDF as never, contenidoInforme(inf(), sinDespacho), sinDespacho))
    expect(t[0]).not.toContain('Asesoría')
    expect(t[0].match(/Prueba E6d Informe, S\.L\./g)?.length).toBeGreaterThanOrEqual(2)   // arriba a la izquierda y a la derecha
    expect(t.slice(4).join(' ')).toContain('conviene mirar esto primero')
  })
})

describe('E6i · el Excel', () => {
  it('cada total de la cuenta de resultados, suma de sus líneas y de sus totales (A, B; C = A + B; D = C + 17)', () => {
    const filas = contenidoInforme(inf(), DESPACHO).pyg.filas
    const s = sumandosPyg(filas)
    const nombre = (i: number) => filas[i].texto.slice(0, 2)
    const de = (t: string) => s[filas.findIndex((f) => f.texto.startsWith(t))]?.map(nombre)
    expect(de('A)')).toEqual(['1.', '4.', '6.', '7.', 'Ot'])
    expect(de('B)')).toEqual(['12', '13'])
    expect(de('C)')).toEqual(['A)', 'B)'])
    expect(de('D)')).toEqual(['C)'])
    expect(s[0]).toBeNull()
    // Un total que no cuadra con sus líneas no lleva fórmula (va la cifra de la base).
    expect(sumandosPyg([{ clase: 'linea', mes: 1, mesAnioAnterior: 0, anio: 1, anioAnterior: 0 }, { clase: 'total', mes: 2, mesAnioAnterior: 0, anio: 2, anioAnterior: 0 }])).toEqual([null, null])
  })
  it('las mismas tablas, con fórmulas en los totales y su resultado', async () => {
    const x = inf()
    const bytes = await informeExcel(x, contenidoInforme(x, DESPACHO), DESPACHO, new Date('2026-12-08T10:00:00Z'))
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(bytes.buffer as ArrayBuffer)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Resumen', 'Cuenta de resultados', 'Balance y salud financiera', 'Marcas, locales y plataformas', 'Lo que conviene revisar'])
    const pyg = wb.getWorksheet('Cuenta de resultados')!
    expect(String(pyg.getCell('A1').value)).toBe('Prueba E6d Informe, S.L. · Informe de octubre 2026')
    expect(String(pyg.getCell('A2').value)).toBe('Asesoría de Prueba E6i · contabilidad a 31/10/2026')
    const fila = (t: string) => { let r = 0; pyg.eachRow((row, n) => { if (String(row.getCell(1).value).startsWith(t)) r = n }); return r }
    expect(pyg.getCell(`B${fila('1.')}`).value).toBe(75803.36)
    expect(pyg.getCell(`B${fila('A)')}`).value).toMatchObject({ formula: `B${fila('1.')}+B${fila('4.')}+B${fila('6.')}+B${fila('7.')}+B${fila('Otros')}`, result: 23679.55 })
    expect(pyg.getCell(`D${fila('C)')}`).value).toMatchObject({ formula: `D${fila('A)')}+D${fila('B)')}`, result: -39158.17 })
    expect(pyg.getCell(`B${fila('D)')}`).value).toMatchObject({ formula: `B${fila('C)')}`, result: 22620.69 })

    const rep = wb.getWorksheet('Marcas, locales y plataformas')!
    let total = 0, marca = 0
    let uno = 0
    rep.eachRow((row, n) => { const v = String(row.getCell(1).value); if (v === 'Local E6d uno') uno = n; if (v === 'Total' && uno && !total) total = n; if (v === 'Marca E6d') marca = n })
    expect(rep.getCell(`B${total}`).value).toMatchObject({ formula: expect.stringMatching(/^SUM\(B\d+:B\d+\)$/), result: 75879.85 })
    expect(rep.getCell(`D${total}`).value).toMatchObject({ result: 22620.69 })
    expect(rep.getCell(`D${total - 1}`).value).toMatchObject({ formula: `B${total - 1}+C${total - 1}`, result: 19989.54 })
    expect(rep.getCell(`C${marca}`).value).toMatchObject({ formula: `B${marca}/B$${marca + 2}` })

    const res = wb.getWorksheet('Resumen')!
    let doce = 0
    res.eachRow((row, n) => { if (String(row.getCell(1).value) === 'Total 12 meses') doce = n })
    expect(res.getCell(`D${doce}`).value).toMatchObject({ formula: `SUM(D${doce - 12}:D${doce - 1})` })
    const av = wb.getWorksheet('Lo que conviene revisar')!
    const todo: string[] = []
    av.eachRow((row) => todo.push(String(row.getCell(2).value)))
    expect(todo.join(' ')).toContain('27.496,05 € de gasto sin local.')
  })
})
