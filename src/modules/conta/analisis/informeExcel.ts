// src/modules/conta/analisis/informeExcel.ts
//
// E6i · El Excel del «Informe para el cliente» de un mes: las mismas tablas que el PDF (informe.ts), una hoja por parte, con
// la imagen del despacho (su nombre, su color en las cabeceras y su logotipo arriba) y FÓRMULAS donde la cifra es un total:
//   · Cuenta de resultados: cada total del modelo oficial (A, B, C, D) es la suma de sus líneas y de los totales que lleva
//     dentro, con la fórmula que lo comprueba al céntimo (si no cuadrara, va la cifra de la base, no una fórmula que
//     mienta).
//   · Resultado mes a mes, por local y por marca: el resultado de cada fila (ingresos + gastos), la fila «Total» (SUMA) y el
//     % de cada marca sobre su total.
// Cada fórmula lleva también su resultado (lo calculado por la base), para que se vea bien sin recalcular. exceljs se carga
// solo al bajar (como excelQbo.ts). Lo prueba tests/unit/modules/conta/e6i/informe.test.ts, que abre el libro y lee sus
// fórmulas.

import { medidasDelLogo, tamanoDelLogo } from '../../../../supabase/functions/_shared/factura/logo'
import { nombreMes, textoReferencia } from '@/modules/conta/lib/analisis'
import type { InformeCliente } from '@/modules/conta/lib/informeCliente'
import type { ContenidoInforme, FilaPygInforme } from './informe'
import type { ImagenInforme } from './imagen'

const EUROS = '#,##0.00 "€";-#,##0.00 "€"'
const CIFRA = '#,##0.00;-#,##0.00'
const PCT = '0.0%'
const ALTO_LOGO = 40
const centimos = (n: number) => Math.round(n * 100)

/**
 * Pura · De qué filas es suma cada total de la cuenta de resultados (índices en `filas`), o null si no es total o no cuadra.
 * Primero, solo sus líneas desde el total anterior (A = 1 … 11 y otros resultados; B = 12 … 16); si no cuadra, esas líneas
 * y los totales aún sin sumar (C = A + B; D = C + 17). Cuadrar es dar lo mismo, al céntimo, en las cuatro columnas.
 */
export function sumandosPyg(filas: readonly Pick<FilaPygInforme, 'clase' | 'mes' | 'mesAnioAnterior' | 'anio' | 'anioAnterior'>[]): (number[] | null)[] {
  const cols = ['mes', 'mesAnioAnterior', 'anio', 'anioAnterior'] as const
  const cuadra = (i: number, idx: number[]) => cols.every((k) => centimos(idx.reduce((a, j) => a + filas[j][k], 0)) === centimos(filas[i][k]))
  const out: (number[] | null)[] = filas.map(() => null)
  let lineas: number[] = []
  let abiertos: number[] = []
  filas.forEach((f, i) => {
    if (f.clase === 'linea') { lineas.push(i); return }
    if (lineas.length && cuadra(i, lineas)) { out[i] = [...lineas]; abiertos.push(i) }
    else if (cuadra(i, [...abiertos, ...lineas]) && abiertos.length + lineas.length > 0) { out[i] = [...abiertos, ...lineas]; abiertos = [i] }
    else abiertos.push(i)
    lineas = []
  })
  return out
}

/** «#0b4f7c» → «FF0B4F7C» (el ARGB de exceljs). */
const argb = (hex: string) => `FF${(/^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? '0b4f7c').toUpperCase()}`

/** El libro, con su formato: los bytes del .xlsx. */
export async function informeExcel(inf: InformeCliente, c: ContenidoInforme, imagen: ImagenInforme, hecho = new Date()): Promise<Uint8Array> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Sumied'; wb.created = hecho
  type Ws = ReturnType<typeof wb.addWorksheet>
  const COLOR = argb(imagen.principal)
  const titulo = `${c.empresa} · Informe de ${nombreMes(c.mes)}`
  const sub = `${imagen.nombre} · contabilidad a ${c.hasta}`

  const arriba = (ws: Ws, conLogo = false) => {
    ws.getCell('A1').value = titulo; ws.getCell('A1').font = { bold: true, size: 14, color: { argb: COLOR } }
    ws.getCell('A2').value = sub; ws.getCell('A2').font = { italic: true, color: { argb: 'FF555555' } }
    const tam = conLogo && imagen.logo ? tamanoDelLogo(medidasDelLogo(imagen.logo), ALTO_LOGO) : null
    if (imagen.logo && tam) {
      const id = wb.addImage({ base64: imagen.logo.base64.replace(/^data:[^,]*,/, ''), extension: imagen.logo.formato === 'PNG' ? 'png' : 'jpeg' })
      ws.getRow(1).height = Math.ceil(((ALTO_LOGO + 12) * 3) / 4)
      ws.addImage(id, { tl: { col: 0.02, row: 0.12 }, ext: { width: Math.round(tam.ancho), height: Math.round(tam.alto) }, editAs: 'oneCell' })
      ws.getCell('A1').alignment = { horizontal: 'left', vertical: 'middle', indent: Math.ceil((tam.ancho + 14) / 10) }
    }
  }
  const apartado = (ws: Ws, fila: number, t: string) => { ws.getCell(`A${fila}`).value = t; ws.getCell(`A${fila}`).font = { bold: true, size: 12, color: { argb: COLOR } } }
  const cabecera = (ws: Ws, fila: number, valores: string[]) => {
    const row = ws.getRow(fila)
    row.values = valores
    valores.forEach((_, i) => {
      const cell = row.getCell(i + 1)
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR } }
      cell.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'right', wrapText: true }
    })
    row.height = 22
  }
  const fuerte = (ws: Ws, fila: number, n: number, fondo = 'FFF3F6F9') => {
    const row = ws.getRow(fila)
    row.font = { bold: true }
    for (let i = 1; i <= n; i++) { row.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fondo } }; row.getCell(i).border = { top: { style: 'thin', color: { argb: COLOR } } } }
  }
  const formula = (f: string, result: number) => ({ formula: f, result: Math.round(result * 100) / 100 })

  // ── Resumen: las cifras de arriba y el resultado mes a mes ──
  const res = wb.addWorksheet('Resumen', { views: [{ showGridLines: false }] })
  res.columns = [{ width: 34 }, { width: 18 }, { width: 18 }, { width: 18 }]
  arriba(res, true)
  let f = 4
  apartado(res, f, c.portada.titulo); f++
  for (const p of c.portada.parrafos) {
    res.mergeCells(f, 1, f, 4)
    res.getCell(`A${f}`).value = p.map((x) => x.t).join('')
    res.getCell(`A${f}`).alignment = { wrapText: true, vertical: 'top' }
    res.getRow(f).height = 30
    f++
  }
  f++
  cabecera(res, f, ['Cifras del mes', 'Importe', 'Nota']); res.mergeCells(f, 3, f, 4); f++
  for (const k of c.portada.cifras) {
    const row = res.getRow(f)
    row.getCell(1).value = k.titulo
    row.getCell(2).value = k.valor === null ? '—' : k.valor
    row.getCell(2).numFmt = EUROS
    if (k.tono === 'mal') row.getCell(2).font = { color: { argb: 'FFB42318' } }
    row.getCell(3).value = k.nota
    f++
  }
  f++
  apartado(res, f, 'Resultado mes a mes'); f++
  cabecera(res, f, ['Mes', 'Ingresos', 'Gastos', 'Resultado']); f++
  const primeraSerie = f
  for (const s of inf.serie) {
    const row = res.getRow(f)
    row.getCell(1).value = nombreMes(s.mes)
    row.getCell(2).value = s.ingresos
    row.getCell(3).value = -s.gastos
    row.getCell(4).value = centimos(s.ingresos - s.gastos) === centimos(s.resultado) ? formula(`B${f}+C${f}`, s.resultado) : s.resultado
    for (const i of [2, 3, 4]) row.getCell(i).numFmt = EUROS
    if (s.mes === inf.mes) row.font = { bold: true }
    f++
  }
  if (inf.serie.length) {
    const row = res.getRow(f)
    row.getCell(1).value = `Total ${inf.serie.length} meses`
    const sum = (k: 'ingresos' | 'gastos' | 'resultado', sg = 1) => inf.serie.reduce((a, s) => a + sg * s[k], 0)
    row.getCell(2).value = formula(`SUM(B${primeraSerie}:B${f - 1})`, sum('ingresos'))
    row.getCell(3).value = formula(`SUM(C${primeraSerie}:C${f - 1})`, sum('gastos', -1))
    row.getCell(4).value = formula(`SUM(D${primeraSerie}:D${f - 1})`, sum('resultado'))
    for (const i of [2, 3, 4]) row.getCell(i).numFmt = EUROS
    fuerte(res, f, 4)
  }

  // ── Cuenta de resultados ──
  const pyg = wb.addWorksheet('Cuenta de resultados', { views: [{ state: 'frozen', ySplit: 4, showGridLines: false }] })
  pyg.columns = [{ width: 52 }, { width: 15 }, { width: 15 }, { width: 16 }, { width: 11 }, { width: 16 }, { width: 11 }]
  arriba(pyg)
  cabecera(pyg, 4, ['Cuenta de pérdidas y ganancias', ...c.pyg.columnas])
  const primera = 5
  const sumandos = sumandosPyg(c.pyg.filas)
  const ventasAnio = inf.pyg.lineas.find((l) => l.codigo === '1')?.anio ?? 0
  c.pyg.filas.forEach((x, i) => {
    const r = primera + i
    const row = pyg.getRow(r)
    row.getCell(1).value = x.texto
    const s = sumandos[i]
    ;(['mes', 'mesAnioAnterior', 'anio', 'anioAnterior'] as const).forEach((k, j) => {
      const col = [2, 3, 4, 6][j]
      const L = pyg.getColumn(col).letter
      const cell = row.getCell(col)
      cell.value = s ? formula(s.map((q) => `${L}${primera + q}`).join('+'), x[k]) : x[k]
      cell.numFmt = CIFRA
    })
    if (ventasAnio > 0 && centimos(x.anio) !== 0) { row.getCell(5).value = (x.clase === 'linea' ? Math.abs(x.anio) : x.anio) / ventasAnio; row.getCell(5).numFmt = PCT }
    row.getCell(7).value = x.variacion
    row.getCell(7).alignment = { horizontal: 'right' }
    if (x.clase !== 'linea') fuerte(pyg, r, 7, x.clase === 'resultado' ? 'FFE6F4F4' : 'FFF3F6F9')
  })
  const notaPyg = primera + c.pyg.filas.length + 1
  pyg.getCell(`A${notaPyg}`).value = c.pyg.subtitulo
  pyg.getCell(`A${notaPyg}`).font = { italic: true, color: { argb: 'FF555555' } }

  // ── Quién se lleva cada cosa ──
  const rep = wb.addWorksheet('Quién se lleva cada cosa', { views: [{ showGridLines: false }] })
  const nCol = c.reparto.columnas.length
  rep.columns = [{ width: 40 }, ...c.reparto.columnas.map(() => ({ width: 16 })), { width: 16 }]
  arriba(rep)
  f = 4
  apartado(rep, f, 'Lo que se lleva cada cosa, en % de los ingresos del mes'); f++
  cabecera(rep, f, ['', ...c.reparto.columnas.map((k) => k.nombre), 'Referencia']); f++
  for (const x of c.reparto.filas) {
    const row = rep.getRow(f)
    row.getCell(1).value = x.texto
    x.valores.forEach((v, i) => { const cell = row.getCell(i + 2); cell.value = v === null ? '—' : v / 100; cell.numFmt = PCT; cell.alignment = { horizontal: 'right' } })
    row.getCell(nCol + 2).value = x.referencia ? textoReferencia(x.referencia) : ''
    row.getCell(nCol + 2).alignment = { horizontal: 'right' }
    if (x.fuerte) fuerte(rep, f, nCol + 2)
    f++
  }
  rep.getCell(`A${f}`).value = c.reparto.nota; rep.getCell(`A${f}`).font = { italic: true, color: { argb: 'FF555555' } }
  f += 2
  if (c.locales) {
    apartado(rep, f, c.locales.titulo); f++
    cabecera(rep, f, [c.locales.nombreEje, 'Ingresos', 'Gastos', 'Resultado']); f++
    const desde = f
    for (const x of c.locales.filas) {
      const row = rep.getRow(f)
      row.getCell(1).value = x.nombre
      if (x.tipo === 'total') {
        row.getCell(2).value = formula(`SUM(B${desde}:B${f - 1})`, x.ingresos)
        row.getCell(3).value = formula(`SUM(C${desde}:C${f - 1})`, x.gastos)
        row.getCell(4).value = formula(`SUM(D${desde}:D${f - 1})`, x.resultado)
        fuerte(rep, f, 4)
      } else {
        row.getCell(2).value = x.ingresos
        row.getCell(3).value = x.gastos
        row.getCell(4).value = centimos(x.ingresos + x.gastos) === centimos(x.resultado) ? formula(`B${f}+C${f}`, x.resultado) : x.resultado
      }
      for (const i of [2, 3, 4]) row.getCell(i).numFmt = EUROS
      f++
    }
    f++
  }
  if (c.marcas) {
    apartado(rep, f, c.marcas.titulo); f++
    cabecera(rep, f, [c.marcas.nombreEje, 'Ventas', '% de las ventas']); f++
    const desde = f
    const filaTotal = desde + c.marcas.filas.length - 1
    for (const x of c.marcas.filas) {
      const row = rep.getRow(f)
      row.getCell(1).value = x.nombre
      row.getCell(2).value = x.tipo === 'total' ? formula(`SUM(B${desde}:B${f - 1})`, x.ventas) : x.ventas
      row.getCell(2).numFmt = EUROS
      if (x.pct !== null) { row.getCell(3).value = formula(`B${f}/B$${filaTotal}`, x.pct / 100); row.getCell(3).numFmt = PCT }
      if (x.tipo === 'total') fuerte(rep, f, 3)
      f++
    }
    f++
  }
  if (c.canales) {
    apartado(rep, f, c.canales.titulo); f++
    cabecera(rep, f, ['Canal', 'Lo que queda de cada 100 €']); f++
    for (const x of c.canales.filas) { rep.getRow(f).getCell(1).value = x.nombre; rep.getRow(f).getCell(2).value = x.queda; rep.getRow(f).getCell(2).numFmt = EUROS; f++ }
  }

  // ── Lo que conviene revisar ──
  const av = wb.addWorksheet('Lo que conviene revisar', { views: [{ showGridLines: false }] })
  av.columns = [{ width: 16 }, { width: 110 }]
  arriba(av)
  av.mergeCells(4, 1, 4, 2); av.getCell('A4').value = c.avisos.intro; av.getCell('A4').alignment = { wrapText: true }
  cabecera(av, 6, ['', 'Qué mirar'])
  const TONO: Record<string, string> = { mal: 'No cuadra', aviso: 'A revisar', info: 'Para saber', bien: 'Bien' }
  c.avisos.frases.forEach((x, i) => {
    const row = av.getRow(7 + i)
    row.getCell(1).value = TONO[x.tono]
    row.getCell(1).font = { bold: true, color: { argb: x.tono === 'mal' ? 'FFB42318' : x.tono === 'aviso' ? 'FFB86E00' : x.tono === 'bien' ? 'FF0E8A7A' : 'FF555555' } }
    row.getCell(2).value = `${x.fuerte} ${x.resto}`
    row.getCell(2).alignment = { wrapText: true, vertical: 'top' }
    row.getCell(1).alignment = { vertical: 'top' }
  })
  const cierre = 8 + c.avisos.frases.length
  av.getCell(`B${cierre}`).value = c.avisos.cierre; av.getCell(`B${cierre}`).font = { italic: true, color: { argb: 'FF555555' } }

  const buf = await wb.xlsx.writeBuffer()
  return new Uint8Array(buf as ArrayBuffer)
}
