// src/modules/conta/facturacion/recibos/situacionPdf.ts
//
// E9c · El PDF «Situación de cobros», fiel a la maqueta aprobada por Julio el 11/12 (frentes/diseno/e9_pdf_v2,
// situacion_cobros_qbo_v2.html): A4, una página 1 para decidir y un anexo.
//   · Página 1: la cabecera (el logo de la empresa —el de Ajustes, el mismo de su factura—; sin logo, su nombre),
//     «Situación de cobros» y «A fecha de dd/mm/aaaa»; las cuatro cifras (Te deben hoy, el impago de los dos últimos
//     meses y lo recuperado del mes cerrado); la antigüedad (barra) y la concentración; «Qué hacer, en este orden» (cuatro
//     grupos que suman «Te deben») y los 10 que más deben, con sus etiquetas.
//   · Anexo: todos los que deben (motivo, importe por mes, total), «Pagado después de devolverse» y «Cómo se cuenta».
//   · Pie de cada página: «Pagado: el dinero está en el banco o en GoCardless. Debe: no ha llegado por ninguna vía.» y
//     «Hecho con Sumied · n / N».
// Con jsPDF, como la factura de QBO (_shared/facturaQboPdf.ts) y con sus mismas letras (Inter incrustada): las medidas son
// los píxeles de la maqueta (794 × 1123). Si las cifras no cuadran (comprobar), no hay PDF: lanza y dice qué.
// jsPDF entra desde fuera (la pantalla pone el suyo; las pruebas, también).

import { INTER_400, INTER_600, INTER_700 } from '../../../../../supabase/functions/_shared/fuentes/sumied.ts'
import { medidasDelLogo, tamanoDelLogo, type LogoEmpresa } from '../../../../../supabase/functions/_shared/factura/logo.ts'
import { comprobar, etiquetas, euros, fraseSinFicha, mesesEnPalabras, nombreMes, porcentaje, type ClienteDebe, type Situacion } from './situacion'
import { letrasSeguras } from '../../../../../supabase/functions/_shared/pdfLetras'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type JsPdfCtor = new (o: { unit: 'mm'; format: 'a4'; orientation: 'portrait' }) => any
type Rgb = readonly [number, number, number]

const MM = 210 / 794
const PT = MM / 0.352778
const ALTO = 1123
const IZQ = 44
const DER = 794 - 44
const ANCHO = DER - IZQ
const FIN = ALTO - 56
const LH = 1.45
const ASC = 0.96875
const DESC = 0.2421875

const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const C = {
  texto: hex('#1d2b36'), azul: hex('#0d4f6b'), gris: hex('#5b6b78'), gris2: hex('#3b4b57'), gris3: hex('#4a5a66'), gris4: hex('#8696a2'), nada: hex('#c3ccd3'),
  linea: hex('#d7dee4'), linea2: hex('#c9d3db'), linea3: hex('#eef2f5'), verdeCab: hex('#13897f'),
  rojo: hex('#b3261e'), verde: hex('#1e7a3a'), ambarBarra: hex('#e8a33d'), granate: hex('#7a1712'), blanco: hex('#ffffff'),
  morado: hex('#7b3fa0'), ambar: hex('#d08a1e'), azulCaja: hex('#2f6fb3'),
  chipR: [hex('#fbe0de'), hex('#8c1d18')] as const, chipM: [hex('#efe3f7'), hex('#5d2a80')] as const, chipA: [hex('#fdf0d8'), hex('#8a5a00')] as const,
}
const COLOR_GRUPO = { repiten: C.rojo, reclaman: C.morado, mas30: C.ambar, nuevos: C.azulCaja } as const

const fechaLarga = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
/** «24.094 €» (sin decimales). */
const euros0 = (cent: number) => `${Math.round(cent / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`

/** El PDF «Situación de cobros», en bytes. Lanza si las cifras no cuadran. */
export function situacionCobrosPdf(JsPDF: JsPdfCtor, s: Situacion, logo: LogoEmpresa | null): Uint8Array {
  const mal = comprobar(s)
  if (mal.length) throw new Error(`La situación de cobros no cuadra: ${mal.join('; ')}. No se hace el PDF.`)
  const doc = letrasSeguras(new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' }))
  for (const [fichero, nombre, b64] of [['Inter-400.ttf', 'Inter', INTER_400], ['Inter-600.ttf', 'InterSemi', INTER_600], ['Inter-700.ttf', 'InterBold', INTER_700]] as const) {
    doc.addFileToVFS(fichero, b64); doc.addFont(fichero, nombre, 'normal')
  }
  type Letra = 'Inter' | 'InterSemi' | 'InterBold'
  const usar = (l: Letra, px: number) => { doc.setFont(l, 'normal'); doc.setFontSize(px * PT) }
  const ancho = (t: string, l: Letra, px: number) => { usar(l, px); return doc.getTextWidth(t) / MM }
  /** Texto en una caja de línea que empieza en `arriba` (px). */
  const texto = (t: string, x: number, arriba: number, l: Letra, px: number, c: Rgb, o: { derecha?: boolean; centro?: boolean; lh?: number } = {}) => {
    usar(l, px); doc.setTextColor(c[0], c[1], c[2])
    const caja = px * (o.lh ?? LH)
    const base = arriba + (caja - (ASC + DESC) * px) / 2 + ASC * px
    doc.text(t, x * MM, base * MM, { baseline: 'alphabetic', ...(o.derecha ? { align: 'right' } : o.centro ? { align: 'center' } : {}) })
  }
  const partir = (t: string, l: Letra, px: number, w: number): string[] => { usar(l, px); return doc.splitTextToSize(t, w * MM) as string[] }
  const raya = (y: number, c: Rgb, g: number, x0 = IZQ, x1 = DER) => { doc.setDrawColor(c[0], c[1], c[2]); doc.setLineWidth(g * MM); doc.line(x0 * MM, y * MM, x1 * MM, y * MM) }
  const caja = (x: number, y: number, w: number, h: number, r: number, o: { relleno?: Rgb; borde?: Rgb }) => {
    if (o.relleno) doc.setFillColor(o.relleno[0], o.relleno[1], o.relleno[2])
    if (o.borde) { doc.setDrawColor(o.borde[0], o.borde[1], o.borde[2]); doc.setLineWidth(1 * MM) }
    doc.roundedRect(x * MM, y * MM, w * MM, h * MM, r * MM, r * MM, o.relleno && o.borde ? 'FD' : o.relleno ? 'F' : 'S')
  }
  const rect = (x: number, y: number, w: number, h: number, c: Rgb) => { doc.setFillColor(c[0], c[1], c[2]); doc.rect(x * MM, y * MM, w * MM, h * MM, 'F') }
  /** Una etiqueta («Repite», «Reclamó a su banco», «+30 días») a partir de x, en una fila que empieza en `arriba`. Devuelve su fin. */
  const chip = (t: string, x: number, arriba: number, alto: number) => {
    const [fondo, letra] = t === 'Repite' ? C.chipR : t === 'Reclamó a su banco' ? C.chipM : C.chipA
    const w = ancho(t, 'InterSemi', 8.5) + 12
    const h = 8.5 * LH
    const y = arriba + (alto - h) / 2 + 0.5
    caja(x, y, w, h, h / 2, { relleno: fondo })
    texto(t, x + 6, y, 'InterSemi', 8.5, letra)
    return x + w
  }
  const chips = (c: ClienteDebe, x: number, arriba: number, alto: number) => { let fin = x; for (const t of etiquetas(c)) fin = chip(t, fin + 6, arriba, alto); return fin }
  /** Lo que cabe de un texto en `w` px; si no cabe entero, con «…». */
  const recorte = (t: string, l: Letra, px: number, w: number) => {
    if (ancho(t, l, px) <= w) return t
    let x = t
    while (x.length > 1 && ancho(`${x}…`, l, px) > w) x = x.slice(0, -1)
    return `${x.trimEnd()}…`
  }
  const anchoChips = (c: ClienteDebe) => etiquetas(c).reduce((t, e) => t + 6 + ancho(e, 'InterSemi', 8.5) + 12, 0)
  /** Lo que añade a la fila el nombre del pagador sin ficha (una línea más, pequeña y gris). */
  const extraPagador = (c: ClienteDebe) => (c.pagador ? 8.8 * LH : 0)
  /** El nombre con sus etiquetas, sin pasar de `w`; y, si es un pagador sin ficha, su nombre de GoCardless debajo. */
  const cliente = (c: ClienteDebe, x: number, top: number, w: number) => {
    const n = recorte(c.nombre, 'Inter', 10, w - anchoChips(c))
    texto(n, x, top, 'Inter', 10, C.texto)
    chips(c, x + ancho(n, 'Inter', 10), top, 10 * LH)
    if (c.pagador) texto(recorte(`Pagador en GoCardless: ${c.pagador}`, 'Inter', 8.8, w), x, top + 10 * LH, 'Inter', 8.8, C.gris4)
  }

  // ── La cabecera de cada página ────────────────────────────────────────────────────────────────────────────────────
  const medidas = medidasDelLogo(logo)
  const tLogo = logo ? tamanoDelLogo(medidas, 58, 232) : null
  const cabecera = (sub: string): number => {
    const y = 34
    let x = IZQ
    if (logo && tLogo) {
      doc.addImage(logo.base64, logo.formato, IZQ * MM, (y + (58 - tLogo.alto) / 2) * MM, tLogo.ancho * MM, tLogo.alto * MM)
      x += tLogo.ancho + 18
    } else {
      // Sin logo, el nombre de la empresa en su sitio.
      const lineas = partir(s.empresa, 'InterBold', 13, 150).slice(0, 2)
      const alto = lineas.length * 13 * 1.25
      lineas.forEach((l, i) => texto(l, IZQ, y + (58 - alto) / 2 + i * 13 * 1.25, 'InterBold', 13, C.azul, { lh: 1.25 }))
      x += Math.max(...lineas.map((l) => ancho(l, 'InterBold', 13))) + 18
    }
    const hTit = 20 * LH, hSub = 11 * LH
    const top = y + (58 - (hTit + 2 + hSub)) / 2
    texto('Situación de cobros', x, top, 'InterSemi', 20, C.azul)
    texto(sub, x, top + hTit + 2, 'Inter', 11, C.gris)
    const hF = 10.5 * LH + 13 * LH
    const topF = y + (58 - hF) / 2
    texto('A fecha de', DER, topF, 'Inter', 10.5, C.gris, { derecha: true })
    texto(fechaLarga(s.hoy), DER, topF + 10.5 * LH, 'InterBold', 13, C.texto, { derecha: true })
    raya(y + 58 + 12 + 1, C.verdeCab, 2)
    return y + 58 + 12 + 2
  }
  const titulo = (t: string, y: number, arribaExtra = 14): number => {
    const top = y + arribaExtra
    texto(t, IZQ, top, 'InterSemi', 12.5, C.azul)
    const fin = top + 12.5 * LH + 4
    raya(fin + 0.5, C.linea, 1)
    return fin + 1 + 6
  }

  // ── Página 1 ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const desde = nombreMes(s.desde.slice(0, 7))
  let y = cabecera(`${s.empresa} · recibos devueltos desde ${desde}`)

  // Las cuatro cifras.
  y += 16
  const fr = [1.15, 1, 1, 1]
  const libre = ANCHO - 10 * 3
  const anchos = fr.map((f) => (libre * f) / fr.reduce((a, b) => a + b, 0))
  type Tarjeta = { t: string; v: string; d: string; c: Rgb }
  const [nov, dic] = s.impago.length === 2 ? s.impago : [null, s.impago[0] ?? null]
  const tarjetaImpago = (m: typeof nov): Tarjeta | null => m && ({
    t: `Impago de ${nombreMes(m.mes)}`, v: porcentaje(m.devueltoCent, m.cargadoCent), c: C.texto,
    // E9d · «cargados por GoCardless»: no es «Se tenía que cobrar» de la pantalla (que lleva también lo que se paga por
    // transferencia, tarjeta o Bizum), y no se puede confundir con ella.
    d: m.abierto ? `${euros(m.devueltoCent)} de ${euros0(m.cargadoCent)} cargados por GoCardless · aún llegan devoluciones` : `${euros(m.devueltoCent)} devueltos de ${euros0(m.cargadoCent)} cargados por GoCardless`,
  })
  const r = s.recuperado
  const tarjetas: Tarjeta[] = [
    { t: 'Te deben hoy', v: euros(s.teDeben.cent), d: `${s.teDeben.clientes} ${s.teDeben.clientes === 1 ? 'cliente' : 'clientes'}`, c: C.rojo },
    ...[tarjetaImpago(nov), tarjetaImpago(dic)].filter((x): x is Tarjeta => !!x),
    // E9d · Lo pagado de lo que se devolvió en ese mes, cuando sea: no es «Recuperado este mes» de la pantalla.
    { t: `Recuperado de los devueltos de ${nombreMes(r.mes)}`, v: porcentaje(r.pagadoCent, r.devueltoCent), d: `${euros(r.pagadoCent)} de ${euros(r.devueltoCent)} devueltos`,
      c: r.devueltoCent > 0 && r.pagadoCent / r.devueltoCent < 0.2 ? C.rojo : C.verde },
  ]
  const detalles = tarjetas.map((k, i) => partir(k.d, 'Inter', 9, anchos[i] - 24))
  // E9d · El título puede ir en dos líneas («Recuperado de los devueltos de noviembre»): todas las cajas, del mismo alto.
  const titulos = tarjetas.map((k, i) => partir(k.t, 'Inter', 10, anchos[i] - 24))
  const lineasTitulo = Math.max(...titulos.map((t) => t.length))
  const altoTarjeta = 10 + lineasTitulo * 10 * LH + 3 + 19 * 1.3 + 3 + Math.max(...detalles.map((d) => d.length)) * 9 * LH + 10 + 2
  let x = IZQ
  tarjetas.forEach((k, i) => {
    caja(x, y, anchos[i], altoTarjeta, 8, { borde: C.linea })
    let yy = y + 11
    titulos[i].forEach((l, j) => texto(l, x + 13, yy + j * 10 * LH, 'Inter', 10, C.gris)); yy += lineasTitulo * 10 * LH + 3
    texto(k.v, x + 13, yy, 'InterSemi', 19, k.c, { lh: 1.3 }); yy += 19 * 1.3 + 3
    detalles[i].forEach((l) => { texto(l, x + 13, yy, 'Inter', 9, C.gris); yy += 9 * LH })
    x += anchos[i] + 10
  })
  y += altoTarjeta + 4

  // Antigüedad y concentración, en dos columnas (1,4 : 1).
  const wIzq = ((ANCHO - 20) * 1.4) / 2.4
  const xDer = IZQ + wIzq + 20
  const wDer = ANCHO - wIzq - 20
  const tituloEn = (t: string, x0: number, w: number, y0: number) => {
    const top = y0 + 14
    texto(t, x0, top, 'InterSemi', 12.5, C.azul)
    const fin = top + 12.5 * LH + 4
    raya(fin + 0.5, C.linea, 1, x0, x0 + w)
    return fin + 1 + 6
  }
  let yI = tituloEn('Antigüedad de la deuda', IZQ, wIzq, y)
  const tramos = s.antiguedad.filter((a) => a.cent > 0)
  const colorTramo = (k: string) => (k === '>60' ? C.granate : k === '31-60' ? C.rojo : C.ambarBarra)
  // La barra: redondeada por fuera, cada tramo con su % dentro (si cabe).
  caja(IZQ, yI, wIzq, 22, 5, { relleno: C.linea3 })
  let xb = IZQ
  tramos.forEach((a, i) => {
    const w = (wIzq * a.cent) / Math.max(1, s.teDeben.cent)
    const ultimo = i === tramos.length - 1
    if (i === 0 || ultimo) {
      caja(xb, yI, w, 22, 5, { relleno: colorTramo(a.clave) })
      // Las esquinas de dentro, rectas.
      if (tramos.length > 1) rect(i === 0 ? xb + w - 6 : xb, yI, Math.min(6, w), 22, colorTramo(a.clave))
    } else rect(xb, yI, w, 22, colorTramo(a.clave))
    const p = porcentaje(a.cent, s.teDeben.cent)
    if (ancho(p, 'InterSemi', 10) + 10 < w) texto(p, xb + 8, yI + (22 - 10 * LH) / 2, 'InterSemi', 10, C.blanco)
    xb += w
  })
  yI += 22 + 6
  for (const a of s.antiguedad) {
    rect(IZQ, yI + (10 * LH - 9) / 2, 9, 9, colorTramo(a.clave))
    const meses = a.meses.length ? ` (${mesesEnPalabras(a.meses)})` : ''
    const t = `${a.texto}${meses} · `
    texto(t, IZQ + 15, yI, 'Inter', 10, C.gris2)
    texto(euros(a.cent), IZQ + 15 + ancho(t, 'Inter', 10), yI, 'InterBold', 10, C.gris2)
    yI += 10 * LH + 2
  }
  let yD = tituloEn('Concentración', xDer, wDer, y)
  texto(porcentaje(s.concentracion.cent, s.teDeben.cent), xDer, yD + 2, 'InterSemi', 18, C.texto, { lh: 1.3 })
  yD += 2 + 18 * 1.3
  const fraseConc = s.concentracion.clientes === 0 ? 'No hay deuda.'
    : `de la deuda está en ${s.concentracion.clientes} ${s.concentracion.clientes === 1 ? 'cliente' : 'clientes'}. Cobrar a ${s.concentracion.clientes === 1 ? 'ese' : `esos ${s.concentracion.clientes}`} es recuperar ${euros(s.concentracion.cent)}.`
  for (const l of partir(fraseConc, 'Inter', 11, wDer)) { texto(l, xDer, yD, 'Inter', 11, C.gris2); yD += 11 * LH }
  y = Math.max(yI, yD)

  // Qué hacer, en este orden.
  y = titulo('Qué hacer, en este orden', y)
  const wCaja = (ANCHO - 8) / 2
  for (let fila = 0; fila < 2; fila++) {
    const par = s.grupos.slice(fila * 2, fila * 2 + 2)
    const medidasCaja = par.map((g) => {
      const cifra = `${g.clientes} ${g.clientes === 1 ? 'cliente' : 'clientes'} · ${euros(g.cent)}`
      const wCifra = ancho(cifra, 'InterSemi', 10.5)
      const tit = partir(g.titulo, 'InterBold', 11, wCaja - 14 - 10 - wCifra - 8)
      const que = partir(g.que, 'Inter', 9.6, wCaja - 14 - 10)
      return { g, cifra, tit, que, alto: 8 + Math.max(tit.length * 11 * LH, 10.5 * LH) + 3 + que.length * 9.6 * LH + 8 }
    })
    const altoFila = Math.max(...medidasCaja.map((m) => m.alto))
    medidasCaja.forEach((m, i) => {
      const x0 = IZQ + i * (wCaja + 8)
      caja(x0, y, wCaja, altoFila, 6, { borde: C.linea })
      const col = COLOR_GRUPO[m.g.grupo]
      caja(x0, y, 6, altoFila, 3, { relleno: col })
      rect(x0 + 2, y + 0.5, 4, altoFila - 1, col)
      let yy = y + 8
      m.tit.forEach((l, j) => texto(l, x0 + 14, yy + j * 11 * LH, 'InterBold', 11, m.g.grupo === 'repiten' ? C.rojo : C.texto))
      texto(m.cifra, x0 + wCaja - 10, yy, 'InterSemi', 10.5, m.g.grupo === 'repiten' ? C.rojo : C.texto, { derecha: true })
      yy += Math.max(m.tit.length * 11 * LH, 10.5 * LH) + 3
      m.que.forEach((l) => { texto(l, x0 + 14, yy, 'Inter', 9.6, C.gris3); yy += 9.6 * LH })
    })
    y += altoFila + 8
  }
  y -= 8
  // Opción A (Julio, 11/12): las sin ficha están dentro de los grupos; se dice cuántas y que hay que asignarlas.
  const frase = fraseSinFicha(s)
  if (frase) { texto(frase, IZQ, y + 5, 'Inter', 9.6, C.gris3); y += 5 + 9.6 * LH }

  // Los 10 que más deben.
  y = titulo('Los 10 que más deben', y)
  const T = { num: IZQ + 6, cli: IZQ + 34, de: 430, debe: 626, pct: DER - 6 }
  const altoFilaTabla = 10 * LH + 6
  const cabTabla = (cols: [string, number, boolean][], y0: number) => {
    for (const [t, x0, der] of cols) texto(t, x0, y0 + 4, 'InterSemi', 10, C.gris, der ? { derecha: true } : {})
    const fin = y0 + 4 + 10 * LH + 4
    raya(fin + 0.5, C.linea2, 1)
    return fin + 1
  }
  y = cabTabla([['Cliente', T.cli, false], ['Recibos de', T.de, false], ['Debe', T.debe, true], ['De la deuda', T.pct, true]], y)
  s.deben.slice(0, 10).forEach((c, i) => {
    const top = y + 3
    texto(String(i + 1), T.num, top, 'Inter', 10, C.gris4)
    cliente(c, T.cli, top, T.de - 12 - T.cli)
    texto(mesesEnPalabras(Object.keys(c.porMes)), T.de, top, 'Inter', 10, C.gris)
    texto(euros(c.debeCent), T.debe, top, 'InterBold', 10, C.texto, { derecha: true })
    texto(porcentaje(c.debeCent, s.teDeben.cent), T.pct, top, 'Inter', 10, C.gris, { derecha: true })
    y += altoFilaTabla + extraPagador(c)
    raya(y + 0.5, C.linea3, 1)
    y += 1
  })
  if (!s.deben.length) { texto('Nadie debe nada.', T.cli, y + 3, 'Inter', 10, C.gris); y += altoFilaTabla }
  texto(`La lista completa de ${s.teDeben.clientes === 1 ? 'el cliente' : `los ${s.teDeben.clientes} clientes`}, con el motivo de cada devolución, va en las páginas siguientes.`, DER, y + 6, 'Inter', 9.5, C.gris, { derecha: true })

  // ── Anexo ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  const nueva = () => { doc.addPage(); return cabecera('Anexo') }
  const sigue = (yy: number) => {
    const t = `Sigue en la página ${doc.getNumberOfPages() + 1}`
    texto(t, DER - 9, yy + 6, 'Inter', 9.5, C.gris, { derecha: true })
    // El «›» de la maqueta, dibujado (no está en las letras incrustadas).
    const cy = yy + 6 + (9.5 * LH) / 2
    doc.setDrawColor(C.gris[0], C.gris[1], C.gris[2]); doc.setLineWidth(0.9 * MM)
    doc.line((DER - 5) * MM, (cy - 3) * MM, (DER - 2) * MM, cy * MM); doc.line((DER - 2) * MM, cy * MM, (DER - 5) * MM, (cy + 3) * MM)
  }
  const meses = s.mesesAnexo
  // Columnas: Cliente, Por qué se devolvió (150 px), un importe por mes y Debe.
  const xDebe = DER - 6
  const wImp = 84
  const xMeses = meses.map((_, i) => xDebe - wImp * (meses.length - i))
  const xMot = Math.min(354, xMeses[0] - wImp - 150 + 60)
  const wMot = 150
  const cabAnexo = (yy: number) => cabTabla([['Cliente', IZQ + 6, false], ['Por qué se devolvió', xMot, false],
    ...meses.map((m, i): [string, number, boolean] => [nombreMes(m).replace(/^./, (l) => l.toUpperCase()), xMeses[i], true]), ['Debe', xDebe, true]], yy)

  y = titulo('Anexo · todos los que deben', nueva(), 14)
  y = cabAnexo(y)
  for (const c of s.deben) {
    const mot = partir(c.motivos.join(' · '), 'Inter', 8.8, wMot)
    const alto = Math.max(10 * LH + extraPagador(c), mot.length * 8.8 * LH) + 6
    if (y + alto + 1 > FIN - 22) {
      sigue(y)
      y = titulo('Anexo · todos los que deben (sigue)', nueva(), 14)
      y = cabAnexo(y)
    }
    const top = y + 3
    cliente(c, IZQ + 6, top, xMot - 12 - (IZQ + 6))
    mot.forEach((l, j) => texto(l, xMot, top + 1 + j * 8.8 * LH, 'Inter', 8.8, C.gris4))
    meses.forEach((m, i) => {
      const v = c.porMes[m] ?? 0
      texto(v ? euros(v) : '—', xMeses[i], top, 'Inter', 10, v ? C.rojo : C.nada, { derecha: true })
    })
    texto(euros(c.debeCent), xDebe, top, 'InterBold', 10, C.rojo, { derecha: true })
    y += alto
    raya(y + 0.5, C.linea3, 1)
    y += 1
  }
  // El total.
  raya(y, C.linea2, 1)
  const totalMes = (m: string) => s.deben.reduce((t, c) => t + (c.porMes[m] ?? 0), 0)
  texto(`${s.teDeben.clientes} ${s.teDeben.clientes === 1 ? 'cliente' : 'clientes'}`, IZQ + 6, y + 4, 'InterBold', 10, C.texto)
  meses.forEach((m, i) => texto(euros(totalMes(m)), xMeses[i], y + 4, 'InterBold', 10, C.texto, { derecha: true }))
  texto(euros(s.teDeben.cent), xDebe, y + 4, 'InterBold', 10, C.texto, { derecha: true })
  y += 10 * LH + 8

  // Pagado después de devolverse.
  const sitio = (alto: number) => { if (y + alto > FIN - 22) { y = nueva() } }
  sitio(14 + 12.5 * LH + 11 + 10 * LH + 9 + altoFilaTabla * Math.min(3, s.pagados.length + 1))
  y = titulo('Pagado después de devolverse', y)
  y = cabTabla([['Cliente', IZQ + 6, false], ['Pagado', DER - 6, true]], y)
  for (const p of s.pagados) {
    if (y + altoFilaTabla + 1 > FIN - 22) { sigue(y); y = cabTabla([['Cliente', IZQ + 6, false], ['Pagado', DER - 6, true]], titulo('Pagado después de devolverse (sigue)', nueva(), 14)) }
    texto(p.nombre, IZQ + 6, y + 3, 'Inter', 10, C.texto)
    texto(euros(p.cent), DER - 6, y + 3, 'Inter', 10, C.verde, { derecha: true })
    y += altoFilaTabla
    raya(y + 0.5, C.linea3, 1)
    y += 1
  }
  raya(y, C.linea2, 1)
  texto(`${s.pagados.length} ${s.pagados.length === 1 ? 'cliente' : 'clientes'}`, IZQ + 6, y + 4, 'InterBold', 10, C.texto)
  texto(euros(s.pagadoCent), DER - 6, y + 4, 'InterBold', 10, C.texto, { derecha: true })
  y += 10 * LH + 8

  // Cómo se cuenta.
  const mesesRepite = mesesEnPalabras(s.impago.map((m) => m.mes))
  const puntos: [string, string][][] = [
    [['Debe', ': el recibo se devolvió y el dinero no ha llegado ni por GoCardless ni por el banco. '], ['Pagado', ': el dinero ya está, con su fecha. No hay término medio.']],
    [['Impago del mes', ': lo devuelto de los cargos de ese mes, sobre lo cargado por GoCardless ese mes.']],
    [['Recuperado de los devueltos de un mes', ': de lo que se devolvió de los cargos de ese mes, lo que ya se ha pagado.']],
    [['Repite', `: devolvió en dos meses o más${mesesRepite.includes(' y ') ? ` (${mesesRepite})` : ''}. `], ['Reclamó a su banco', ': rechazó el cargo (no es falta de saldo).']],
    [['', `Solo recibos desde ${desde} de ${s.desde.slice(0, 4)}.${s.lectura ? ` ${s.lectura}` : ''}`]],
    // Opción A (Julio, 11/12): lo de los pagadores sin ficha es deuda y cuenta; se dice cómo, con su cifra.
    ...(s.sinFicha ? [[['Sin ficha', `: ${s.sinFicha.cuotas === 1 ? 'una cuota devuelta de un pagador de GoCardless que aún no está atado a su cliente; cuenta' : `${s.sinFicha.cuotas} cuotas devueltas de pagadores de GoCardless que aún no están atados a su cliente; cuentan`} en «Te deben» (${euros(s.sinFicha.cent)}), por pagador. Se asignan en «Recibos y cobros».`]] as [string, string][]] : []),
  ]
  // Cada punto en palabras con su letra, partido a mano para mezclar negrita y normal.
  const lineasDe = (partes: [string, string][], w: number) => {
    const palabras: { t: string; l: Letra }[] = []
    for (const [b, n] of partes) {
      if (b) b.split(' ').forEach((p) => palabras.push({ t: p, l: 'InterBold' }))
      n.split(' ').filter(Boolean).forEach((p) => palabras.push({ t: p, l: 'Inter' }))
    }
    const lineas: { t: string; l: Letra; x: number }[][] = [[]]
    let xx = 0
    const esp = ancho(' ', 'Inter', 10)
    for (const p of palabras) {
      const pegada = /^[:,.)]/.test(p.t)
      const w0 = ancho(p.t, p.l, 10)
      const sep = lineas[lineas.length - 1].length && !pegada ? esp : 0
      if (xx + sep + w0 > w && lineas[lineas.length - 1].length) { lineas.push([]); xx = 0 }
      const s0 = lineas[lineas.length - 1].length && !pegada ? esp : 0
      lineas[lineas.length - 1].push({ ...p, x: xx + s0 })
      xx += s0 + w0
    }
    return lineas
  }
  const todas = puntos.map((p) => lineasDe(p, ANCHO - 16))
  sitio(14 + 12.5 * LH + 11 + todas.reduce((t, l) => t + l.length * 10 * LH + 3, 0))
  y = titulo('Cómo se cuenta', y)
  for (const lineas of todas) {
    texto('•', IZQ + 4, y, 'Inter', 10, C.gris2)
    for (const l of lineas) {
      for (const p of l) texto(p.t, IZQ + 16 + p.x, y, p.l, 10, C.gris2)
      y += 10 * LH
    }
    y += 3
  }

  // ── El pie de cada página ─────────────────────────────────────────────────────────────────────────────────────────
  const n = doc.getNumberOfPages()
  for (let p = 1; p <= n; p++) {
    doc.setPage(p)
    const yp = ALTO - 20 - 9 * LH
    raya(yp - 6, C.linea3, 1)
    texto('Pagado: el dinero está en el banco o en GoCardless. Debe: no ha llegado por ninguna vía.', IZQ, yp, 'Inter', 9, C.gris4)
    texto(`Hecho con Sumied · ${p} / ${n}`, DER, yp, 'Inter', 9, C.gris4, { derecha: true })
  }
  return new Uint8Array(doc.output('arraybuffer') as ArrayBuffer)
}
