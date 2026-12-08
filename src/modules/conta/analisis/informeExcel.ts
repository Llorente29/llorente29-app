// src/modules/conta/analisis/informeExcel.ts
//
// E6i · El Excel del «Informe para el cliente» de un mes: las mismas tablas que el PDF (informe.ts), una hoja por parte, con
// la imagen del despacho (su nombre, su color en las cabeceras y su logotipo arriba) y FÓRMULAS donde la cifra es un total:
//   · Cuenta de resultados: cada total del modelo oficial (A, B, C, D) es la suma de sus líneas y de los totales que lleva
//     dentro, con la fórmula que lo comprueba al céntimo (si no cuadrara, va la cifra de la base, no una fórmula que
//     mienta).
//   · Resultado mes a mes, por local y por marca: el resultado de cada fila (ingresos + gastos), la fila «Total» (SUMA) y el
//     % de cada marca sobre su total.
//   · E6pdf: las plataformas (comisión + promociones = total, y su SUMA) y las hojas nuevas: «Balance y salud
//     financiera» (lo que tiene, cómo se financia, los indicadores con «qué significa») y «Marcas, locales y
//     plataformas»; en cada hoja, las frases llanas del PDF, y en «Lo que conviene revisar», las recomendaciones y el
//     glosario.
// Cada fórmula lleva también su resultado (lo calculado por la base), para que se vea bien sin recalcular. exceljs se carga
// solo al bajar (como excelQbo.ts). Lo prueba tests/unit/modules/conta/e6i/informe.test.ts, que abre el libro y lee sus
// fórmulas.

import { medidasDelLogo, tamanoDelLogo } from '../../../../supabase/functions/_shared/factura/logo'
import { nombreMes, textoReferencia } from '@/modules/conta/lib/analisis'
import type { InformeCliente } from '@/modules/conta/lib/informeCliente'
import type { ContenidoInforme, FilaPygInforme, Trozo } from './informe'
import type { ImagenInforme } from './imagen'

const EUROS = '#,##0.00 "€";-#,##0.00 "€"'
const CIFRA = '#,##0.00;-#,##0.00'
const PCT = '0.0%'
const ALTO_LOGO = 40
const centimos = (n: number) => Math.round(n * 100)
const plano = (ts: readonly Trozo[]) => ts.map((x) => x.t).join('')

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
  /** Una frase del informe en una fila (celdas unidas, con el alto que pide su largo); devuelve la fila siguiente. */
  const frase = (ws: Ws, fila: number, trozos: readonly Trozo[], ancho: number, negrita = false) => {
    if (!trozos.length) return fila
    ws.mergeCells(fila, 1, fila, ancho)
    const cell = ws.getCell(`A${fila}`)
    cell.value = plano(trozos)
    cell.alignment = { wrapText: true, vertical: 'top' }
    if (negrita) cell.font = { bold: true }
    ws.getRow(fila).height = Math.max(18, Math.ceil(plano(trozos).length / 105) * 15)
    return fila + 1
  }
  const formula = (f: string, result: number) => ({ formula: f, result: Math.round(result * 100) / 100 })

  // ── Resumen: las cifras de arriba y el resultado mes a mes ──
  const res = wb.addWorksheet('Resumen', { views: [{ showGridLines: false }] })
  res.columns = [{ width: 34 }, { width: 18 }, { width: 18 }, { width: 18 }]
  arriba(res, true)
  let f = 4
  apartado(res, f, c.portada.titulo); f++
  f = frase(res, f, c.portada.diagnostico.trozos, 4, true)
  for (const p of c.portada.parrafos) f = frase(res, f, p, 4)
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
  f = notaPyg + 2
  f = frase(pyg, f, c.pyg.llano, 7)
  if (c.pyg.bueno) f = frase(pyg, f, [{ t: 'Lo bueno: ', b: true }, ...c.pyg.bueno], 7)
  if (c.pyg.pesa) f = frase(pyg, f, [{ t: 'Lo que pesa: ', b: true }, ...c.pyg.pesa], 7)

  // ── Balance y salud financiera ──
  const bal = wb.addWorksheet('Balance y salud financiera', { views: [{ showGridLines: false }] })
  bal.columns = [{ width: 46 }, { width: 16 }, { width: 16 }, { width: 70 }]
  arriba(bal)
  f = 4
  f = frase(bal, f, c.balance.llano, 4)
  f++
  for (const [t, filas] of [['Lo que tiene', c.balance.tiene], ['Cómo se financia', c.balance.financia]] as const) {
    cabecera(bal, f, [t, c.balance.fechas[0], c.balance.fechas[1]]); f++
    for (const x of filas) {
      const row = bal.getRow(f)
      row.getCell(1).value = x.clase === 'parte' ? `   ${x.texto}` : x.texto
      row.getCell(2).value = x.actual; row.getCell(3).value = x.anterior
      for (const i of [2, 3]) row.getCell(i).numFmt = CIFRA
      if (x.clase !== 'parte') fuerte(bal, f, 3, x.clase === 'total' ? 'FFE6F4F4' : 'FFF3F6F9')
      f++
    }
    f++
  }
  apartado(bal, f, 'Los indicadores'); f++
  cabecera(bal, f, ['', c.balance.anios[0], c.balance.anios[1], 'Qué significa']); f++
  const PUNTO_TXT: Record<string, string> = { bien: 'bien', vigilar: 'a vigilar', corregir: 'a corregir', sinDato: 'sin dato' }
  for (const i of c.balance.indicadores) {
    const row = bal.getRow(f)
    row.getCell(1).value = `${i.texto}${i.punto ? ` (${PUNTO_TXT[i.punto]})` : ''}`
    const fmt = i.unidad === 'veces' ? '0.00' : i.unidad === 'pct' ? '0%' : i.unidad === 'dias' ? '0' : '#,##0;-#,##0'
    for (const [col, v] of [[2, i.actual], [3, i.anterior]] as const) {
      if (v === null) row.getCell(col).value = '—'
      else { row.getCell(col).value = i.unidad === 'pct' ? v / 100 : v; row.getCell(col).numFmt = fmt }
      row.getCell(col).alignment = { horizontal: 'right' }
    }
    row.getCell(4).value = i.significa; row.getCell(4).alignment = { wrapText: true, vertical: 'top' }
    f++
  }
  f++
  f = frase(bal, f, c.balance.resumen, 4)
  if (c.balance.caja) {
    const cj = c.balance.caja
    f++
    apartado(bal, f, `Caja: lo que viene (previsión de 90 días desde ${cj.hoy.slice(8, 10)}/${cj.hoy.slice(5, 7)}/${cj.hoy.slice(0, 4)})`); f++
    f = frase(bal, f, cj.llano, 4)
    cabecera(bal, f, ['Los pagos grandes que vienen', 'Fecha', 'Importe']); f++
    for (const x of cj.salidas) {
      const row = bal.getRow(f)
      row.getCell(1).value = `${x.concepto}${x.estimado ? ' · estimado' : ''}`
      row.getCell(2).value = `${x.fecha.slice(8, 10)}/${x.fecha.slice(5, 7)}/${x.fecha.slice(0, 4)}`; row.getCell(2).alignment = { horizontal: 'right' }
      row.getCell(3).value = x.importe; row.getCell(3).numFmt = EUROS
      f++
    }
  }

  // ── Marcas, locales y plataformas ──
  const ml = c.marcasLocales
  const rep = wb.addWorksheet('Marcas, locales y plataformas', { views: [{ showGridLines: false }] })
  const nCol = ml.reparto.columnas.length
  rep.columns = [{ width: 46 }, ...Array.from({ length: Math.max(3, nCol + 1) }, () => ({ width: 16 }))]
  arriba(rep)
  f = 4
  f = frase(rep, f, ml.llano, Math.max(4, nCol + 2))
  f++
  if (ml.marcas) {
    apartado(rep, f, ml.marcas.titulo); f++
    cabecera(rep, f, [ml.marcas.nombreEje, 'Ventas', ml.marcas.columnaPct]); f++
    const desde = f
    const filaTotal = desde + ml.marcas.filas.length - 1
    for (const x of ml.marcas.filas) {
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
  if (ml.plataformas) {
    apartado(rep, f, ml.plataformas.titulo); f++
    cabecera(rep, f, ['Plataforma', 'Comisión', 'Promociones', 'Total']); f++
    const desde = f
    for (const x of ml.plataformas.filas) {
      const row = rep.getRow(f)
      row.getCell(1).value = x.nombre
      if (x.tipo === 'total') {
        row.getCell(2).value = formula(`SUM(B${desde}:B${f - 1})`, x.comision)
        row.getCell(3).value = formula(`SUM(C${desde}:C${f - 1})`, x.promociones)
        row.getCell(4).value = formula(`SUM(D${desde}:D${f - 1})`, x.total)
        fuerte(rep, f, 4)
      } else {
        row.getCell(2).value = x.comision; row.getCell(3).value = x.promociones
        row.getCell(4).value = formula(`B${f}+C${f}`, x.total)
      }
      for (const i of [2, 3, 4]) row.getCell(i).numFmt = EUROS
      f++
    }
    f = frase(rep, f, ml.plataformas.frase, 4)
    if (ml.plataformas.fuera) f = frase(rep, f, ml.plataformas.fuera, 4)
    f++
  } else if (ml.sinPlataformas) { rep.getCell(`A${f}`).value = ml.sinPlataformas; rep.getCell(`A${f}`).font = { italic: true, color: { argb: 'FF555555' } }; f += 2 }
  if (ml.locales) {
    apartado(rep, f, ml.locales.titulo); f++
    cabecera(rep, f, [ml.locales.nombreEje, 'Ingresos', 'Gastos', 'Resultado']); f++
    const desde = f
    for (const x of ml.locales.filas) {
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
  apartado(rep, f, ml.reparto.titulo); f++
  cabecera(rep, f, ['', ...ml.reparto.columnas.map((k) => k.nombre), 'Referencia']); f++
  for (const x of ml.reparto.filas) {
    const row = rep.getRow(f)
    row.getCell(1).value = x.texto
    x.valores.forEach((v, i) => { const cell = row.getCell(i + 2); cell.value = v === null ? '—' : v / 100; cell.numFmt = PCT; cell.alignment = { horizontal: 'right' } })
    row.getCell(nCol + 2).value = x.referencia ? textoReferencia(x.referencia) : ''
    row.getCell(nCol + 2).alignment = { horizontal: 'right' }
    if (x.fuerte) fuerte(rep, f, nCol + 2)
    f++
  }
  rep.getCell(`A${f}`).value = ml.reparto.nota; rep.getCell(`A${f}`).font = { italic: true, color: { argb: 'FF555555' } }
  f += 2
  if (ml.canales) {
    apartado(rep, f, ml.canales.titulo); f++
    cabecera(rep, f, ['Canal', 'Lo que queda de cada 100 €']); f++
    for (const x of ml.canales.filas) { rep.getRow(f).getCell(1).value = x.nombre; rep.getRow(f).getCell(2).value = x.queda; rep.getRow(f).getCell(2).numFmt = EUROS; f++ }
  }

  // ── Lo que conviene revisar ──
  const av = wb.addWorksheet('Lo que conviene revisar', { views: [{ showGridLines: false }] })
  av.columns = [{ width: 16 }, { width: 110 }]
  arriba(av)
  av.mergeCells(4, 1, 4, 2); av.getCell('A4').value = c.revisar.intro; av.getCell('A4').alignment = { wrapText: true }
  f = 6
  const TONO: Record<string, string> = { mal: 'No cuadra', aviso: 'A revisar', info: 'Para saber', bien: 'Bien', delicado: 'Prioritario', vigilar: 'A vigilar' }
  const COLOR_TONO: Record<string, string> = { mal: 'FFB42318', delicado: 'FFB42318', aviso: 'FFB86E00', vigilar: 'FFB86E00', bien: 'FF0E8A7A', info: 'FF555555' }
  const linea = (tono: string, t: string) => {
    const row = av.getRow(f)
    row.getCell(1).value = TONO[tono]; row.getCell(1).font = { bold: true, color: { argb: COLOR_TONO[tono] } }; row.getCell(1).alignment = { vertical: 'top' }
    row.getCell(2).value = t; row.getCell(2).alignment = { wrapText: true, vertical: 'top' }
    row.height = Math.max(15, Math.ceil(t.length / 120) * 15)
    f++
  }
  if (c.revisar.recomendaciones.length) {
    cabecera(av, f, ['', 'Para el negocio']); f++
    for (const r of c.revisar.recomendaciones) linea(r.tono, `${r.fuerte} ${plano(r.resto)}`)
    f++
  }
  cabecera(av, f, ['', 'En la contabilidad']); f++
  for (const x of c.revisar.frases) linea(x.tono, `${x.fuerte} ${x.resto}`)
  f++
  av.getCell(`B${f}`).value = plano(c.revisar.sumied); av.getCell(`B${f}`).alignment = { wrapText: true }; av.getRow(f).height = 30; f++
  av.getCell(`B${f}`).value = c.revisar.cierre; av.getCell(`B${f}`).font = { italic: true, color: { argb: 'FF555555' } }
  f += 2
  if (c.glosario.length) {
    cabecera(av, f, ['', 'Las palabras de este informe']); f++
    for (const g of c.glosario) {
      const row = av.getRow(f)
      row.getCell(1).value = g.termino; row.getCell(1).font = { bold: true }; row.getCell(1).alignment = { vertical: 'top', wrapText: true }
      row.getCell(2).value = g.definicion; row.getCell(2).alignment = { wrapText: true, vertical: 'top' }
      f++
    }
  }

  const buf = await wb.xlsx.writeBuffer()
  return new Uint8Array(buf as ArrayBuffer)
}
